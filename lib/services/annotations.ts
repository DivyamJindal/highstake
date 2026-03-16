import { z } from "zod";
import { VAGUE_PATTERNS, containsQuantSignal, truncate } from "@/lib/utils/text";
import { topicAddressed } from "@/lib/services/scoring";
import type {
  TranscriptSegment,
  PersonaProfile,
  SessionReport,
  TranscriptAnnotation,
  AnnotationType
} from "@/lib/types/domain";

// ---------------------------------------------------------------------------
// Gemini configuration (mirrors coaching.ts pattern)
// ---------------------------------------------------------------------------

const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

function hasGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

function debugAnnotations(reason: string, detail?: string): void {
  if (process.env.NODE_ENV === "production") return;
  if (detail) {
    console.warn(`[annotations] ${reason}: ${detail}`);
    return;
  }
  console.warn(`[annotations] ${reason}`);
}

// ---------------------------------------------------------------------------
// Types for internal pipeline
// ---------------------------------------------------------------------------

interface AnnotationCandidate {
  segmentId: string;
  segmentText: string;
  type: AnnotationType;
  label: string;
  confidence: number;
  timestampMs: number;
}

// ---------------------------------------------------------------------------
// Zod schema for LLM enrichment response
// ---------------------------------------------------------------------------

const enrichmentItemSchema = z.object({
  segmentId: z.string(),
  explanation: z.string().max(300)
});

const enrichmentResponseSchema = z.object({
  annotations: z.array(enrichmentItemSchema)
});

// ---------------------------------------------------------------------------
// Heuristic fallback explanation builders
// ---------------------------------------------------------------------------

function heuristicExplanation(candidate: AnnotationCandidate, executiveName: string): string {
  switch (candidate.type) {
    case "weakness":
      return `You said "${truncate(candidate.segmentText, 60)}" which uses hedge language. Replace with specific metrics or timelines.`;
    case "strength":
      if (candidate.label.startsWith("Addressed:")) {
        return `Good coverage of a key priority: "${truncate(candidate.segmentText, 60)}". This shows preparation for ${executiveName}'s concerns.`;
      }
      return `Strong use of concrete data: "${truncate(candidate.segmentText, 60)}". This builds credibility with analytical executives.`;
    case "opportunity":
      if (candidate.label.startsWith("Missed opportunity:")) {
        const detail = candidate.label.replace("Missed opportunity: ", "");
        return `This was a chance to address "${detail}" which is a known concern for ${executiveName}.`;
      }
      if (candidate.label.startsWith("Evidence gap:")) {
        const detail = candidate.label.replace("Evidence gap: ", "");
        return `This was a chance to address "${detail}" which is a known priority for ${executiveName}.`;
      }
      return `An opportunity to strengthen your pitch was missed here. Consider adding specific data or addressing ${executiveName}'s priorities.`;
  }
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

export async function generateAnnotations(input: {
  segments: TranscriptSegment[];
  persona?: PersonaProfile;
  scores: SessionReport["scores"];
  executiveName: string;
}): Promise<TranscriptAnnotation[]> {
  const { segments, persona, executiveName } = input;

  // Phase 1: Heuristic detection (synchronous)
  const userSegments = segments.filter((s) => s.speaker === "user");
  if (userSegments.length === 0) return [];

  const candidates: AnnotationCandidate[] = [];

  for (const segment of userSegments) {
    const text = segment.text;

    // Detect STRENGTH: quantified data
    if (containsQuantSignal(text)) {
      candidates.push({
        segmentId: segment.id,
        segmentText: text,
        type: "strength",
        label: "Data-backed claim",
        confidence: 0.85,
        timestampMs: segment.startedAtMs
      });
    }

    // Detect WEAKNESS: vague language
    if (VAGUE_PATTERNS.some((p) => p.test(text))) {
      candidates.push({
        segmentId: segment.id,
        segmentText: text,
        type: "weakness",
        label: "Vague claim -- no data",
        confidence: 0.85,
        timestampMs: segment.startedAtMs
      });
    }

    // Persona-dependent detections
    if (persona) {
      // Detect STRENGTH: strategic priority addressed
      for (const priority of persona.strategicPriorities) {
        if (topicAddressed(text, priority)) {
          candidates.push({
            segmentId: segment.id,
            segmentText: text,
            type: "strength",
            label: `Addressed: "${truncate(priority, 50)}"`,
            confidence: 0.7,
            timestampMs: segment.startedAtMs
          });
          break; // One priority-addressed annotation per segment
        }
      }

      // Detect OPPORTUNITY: missed objections
      const allUserText = userSegments.map((s) => s.text).join(" ");
      for (const objection of persona.typicalObjections) {
        if (!topicAddressed(allUserText, objection)) {
          candidates.push({
            segmentId: segment.id,
            segmentText: text,
            type: "opportunity",
            label: `Missed opportunity: "${truncate(objection, 50)}"`,
            confidence: 0.75,
            timestampMs: segment.startedAtMs
          });
          break; // One missed-objection annotation per segment
        }
      }

      // Detect OPPORTUNITY: evidence gaps
      for (const expectation of persona.evidenceExpectations) {
        if (!topicAddressed(allUserText, expectation)) {
          candidates.push({
            segmentId: segment.id,
            segmentText: text,
            type: "opportunity",
            label: `Evidence gap: "${truncate(expectation, 50)}"`,
            confidence: 0.7,
            timestampMs: segment.startedAtMs
          });
          break; // One evidence-gap annotation per segment
        }
      }
    }
  }

  // Deduplicate by segmentId + type (keep highest confidence)
  const deduped = new Map<string, AnnotationCandidate>();
  for (const c of candidates) {
    const key = `${c.segmentId}|${c.type}`;
    const existing = deduped.get(key);
    if (!existing || c.confidence > existing.confidence) {
      deduped.set(key, c);
    }
  }

  // Sort by confidence descending, keep top 10
  const top = Array.from(deduped.values())
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 10);

  // Phase 2: LLM enrichment (optional)
  if (hasGeminiConfigured() && top.length > 0) {
    try {
      const enriched = await enrichWithGemini(top, executiveName, persona);
      if (enriched) return enriched;
    } catch (err) {
      debugAnnotations(
        "gemini_enrichment_failed",
        err instanceof Error ? err.message : "unknown"
      );
    }
  }

  // Heuristic fallback explanations
  return top.map((c) => ({
    segmentId: c.segmentId,
    type: c.type,
    label: c.label,
    explanation: heuristicExplanation(c, executiveName),
    timestampMs: c.timestampMs
  }));
}

// ---------------------------------------------------------------------------
// Gemini enrichment (single batch call)
// ---------------------------------------------------------------------------

async function enrichWithGemini(
  candidates: AnnotationCandidate[],
  executiveName: string,
  persona?: PersonaProfile
): Promise<TranscriptAnnotation[] | null> {
  if (!hasGeminiConfigured()) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;

  const systemPrompt =
    "You are analyzing a pitch rehearsal transcript. For each annotation candidate, write a 1-2 sentence explanation that is specific to the conversation and the executive's known priorities. Return JSON: { \"annotations\": [{ \"segmentId\": \"...\", \"explanation\": \"...\" }] }";

  const items = candidates.map((c, i) => [
    `${i + 1}. Segment ID: ${c.segmentId}`,
    `   Type: ${c.type}`,
    `   Label: ${c.label}`,
    `   Text: "${truncate(c.segmentText, 120)}"`,
  ].join("\n")).join("\n\n");

  const userPrompt = [
    `Executive: ${executiveName}`,
    persona ? `Persona summary: ${truncate(persona.summary, 200)}` : "",
    `\nAnnotation candidates:\n${items}`,
    `\nReturn exactly ${candidates.length} explanation objects.`
  ].filter(Boolean).join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }]
      })
    });

    if (!response.ok) {
      debugAnnotations("gemini_http_error", `${response.status}`);
      return null;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      debugAnnotations("gemini_empty_content");
      return null;
    }

    // Parse JSON
    const trimmed = content.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const start = trimmed.indexOf("{");
      const end = trimmed.lastIndexOf("}");
      if (start === -1 || end === -1) return null;
      parsed = JSON.parse(trimmed.slice(start, end + 1));
    }

    const result = enrichmentResponseSchema.safeParse(parsed);
    if (!result.success) {
      debugAnnotations("gemini_schema_failed", result.error.message.slice(0, 200));
      return null;
    }

    // Merge LLM explanations with heuristic candidates
    const explanationMap = new Map(
      result.data.annotations.map((a) => [a.segmentId, a.explanation])
    );

    return candidates.map((c) => ({
      segmentId: c.segmentId,
      type: c.type,
      label: c.label,
      explanation: explanationMap.get(c.segmentId) || heuristicExplanation(c, executiveName),
      timestampMs: c.timestampMs
    }));
  } catch (err) {
    debugAnnotations(
      "gemini_request_error",
      err instanceof Error ? err.message : "unknown"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

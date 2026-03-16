import { z } from "zod";
import { createId } from "@/lib/utils/id";
import { VAGUE_PATTERNS, containsQuantSignal, truncate } from "@/lib/utils/text";
import { topicAddressed } from "@/lib/services/scoring";
import type { PersonaProfile } from "@/lib/types/domain";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type HintCategory = "gap" | "opportunity" | "priority";
export type HintUrgency = "tip" | "alert" | "critical";

export interface CoachingHint {
  id: string;
  category: HintCategory;
  urgency: HintUrgency;
  text: string;
  sourceRef?: string;
  generatedAt: number;
}

export interface CoachingTrigger {
  type: "vague_claim" | "missing_metrics" | "evidence_gap" | "priority_opened";
  category: HintCategory;
  urgency: HintUrgency;
  detail?: string;
  citation?: { sourceId: string; snippet: string };
}

// ---------------------------------------------------------------------------
// Gemini configuration (mirrors llm.ts private helpers)
// ---------------------------------------------------------------------------

const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

function hasGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

function debugCoaching(reason: string, detail?: string): void {
  if (process.env.NODE_ENV === "production") return;
  if (detail) {
    console.warn(`[coaching] ${reason}: ${detail}`);
    return;
  }
  console.warn(`[coaching] ${reason}`);
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const directCandidate = trimmed.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();

  try {
    return JSON.parse(directCandidate) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      // Try array parse for batch hints
      const arrStart = trimmed.indexOf("[");
      const arrEnd = trimmed.lastIndexOf("]");
      if (arrStart !== -1 && arrEnd > arrStart) {
        try {
          const arr = JSON.parse(trimmed.slice(arrStart, arrEnd + 1));
          return { items: arr } as Record<string, unknown>;
        } catch {
          return null;
        }
      }
      return null;
    }

    try {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function parseJsonArray(text: string): unknown[] | null {
  const trimmed = text.trim();
  const cleaned = trimmed.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // fallback: extract array
  }

  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  if (arrStart === -1 || arrEnd === -1 || arrEnd <= arrStart) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // give up
  }

  return null;
}

async function requestGemini<T>(input: {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}): Promise<T | null> {
  if (!hasGeminiConfigured()) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 1500);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: input.system }] },
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
        contents: [{ role: "user", parts: [{ text: input.user }] }]
      })
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => "");
      debugCoaching("gemini_http_error", `${response.status} ${raw.slice(0, 240)}`);
      return null;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      debugCoaching("gemini_empty_content");
      return null;
    }

    const raw = parseJsonObject(content);
    if (!raw) {
      debugCoaching("gemini_json_parse_failed", content.slice(0, 220));
      return null;
    }

    const parsed = input.schema.safeParse(raw);
    if (!parsed.success) {
      debugCoaching("gemini_schema_parse_failed", parsed.error.message.slice(0, 220));
      return null;
    }

    return parsed.data;
  } catch (caught) {
    debugCoaching(
      "gemini_request_exception",
      caught instanceof Error ? caught.message : "unknown_error"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function requestGeminiArray(input: {
  system: string;
  user: string;
  timeoutMs?: number;
}): Promise<unknown[] | null> {
  if (!hasGeminiConfigured()) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 4000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: input.system }] },
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
        contents: [{ role: "user", parts: [{ text: input.user }] }]
      })
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => "");
      debugCoaching("gemini_array_http_error", `${response.status} ${raw.slice(0, 240)}`);
      return null;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      debugCoaching("gemini_array_empty_content");
      return null;
    }

    return parseJsonArray(content);
  } catch (caught) {
    debugCoaching(
      "gemini_array_request_exception",
      caught instanceof Error ? caught.message : "unknown_error"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Zod schemas for LLM responses
// ---------------------------------------------------------------------------

const hintResponseSchema = z.object({
  text: z.string().max(200),
  sourceRef: z.string().max(120).optional()
});

const batchHintItemSchema = z.object({
  text: z.string().max(200),
  sourceRef: z.string().max(120).optional(),
  category: z.enum(["gap", "opportunity", "priority"]),
  urgency: z.enum(["tip", "alert", "critical"])
});

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

const HINT_COOLDOWN_MS = 15_000;

export function shouldEmitHint(lastHintAt: number): boolean {
  return Date.now() - lastHintAt >= HINT_COOLDOWN_MS;
}

// ---------------------------------------------------------------------------
// Trigger detection (synchronous, <1ms)
// ---------------------------------------------------------------------------

const URGENCY_ORDER: Record<HintUrgency, number> = { tip: 0, alert: 1, critical: 2 };

export function detectTriggers(input: {
  userMessage: string;
  executiveMessage: string;
  persona: PersonaProfile;
  coveredTopics: string[];
}): CoachingTrigger[] {
  const triggers: CoachingTrigger[] = [];
  const userLower = input.userMessage.toLowerCase();
  const allCoveredText = [...input.coveredTopics, input.userMessage].join(" ").toLowerCase();

  // 1. Vague claim detection
  const hasVague = VAGUE_PATTERNS.some((p) => p.test(input.userMessage));
  if (hasVague) {
    triggers.push({
      type: "vague_claim",
      category: "gap",
      urgency: "alert"
    });
  }

  // 2. Missing metrics detection
  const hasQuant = containsQuantSignal(input.userMessage);
  if (!hasQuant && input.coveredTopics.length > 1) {
    triggers.push({
      type: "missing_metrics",
      category: "gap",
      urgency: "tip"
    });
  }

  // 3. Evidence gap detection (first uncovered strategic priority)
  let evidenceGapAdded = false;
  for (const priority of input.persona.strategicPriorities) {
    if (!topicAddressed(allCoveredText, priority)) {
      const matchingCitation = input.persona.citations.find((c) => {
        const snippetLower = c.snippet.toLowerCase();
        const priorityWords = priority.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
        return priorityWords.some((w) => snippetLower.includes(w));
      });

      triggers.push({
        type: "evidence_gap",
        category: "priority",
        urgency: "critical",
        detail: priority,
        citation: matchingCitation
          ? { sourceId: matchingCitation.sourceId, snippet: matchingCitation.snippet }
          : undefined
      });
      evidenceGapAdded = true;
      break; // Limit to 1 evidence_gap per cycle
    }
  }

  // 4. Priority opened detection (executive raised an objection user hasn't addressed)
  if (!evidenceGapAdded || triggers.length < 4) {
    for (const objection of input.persona.typicalObjections) {
      const execRaisedIt = topicAddressed(input.executiveMessage.toLowerCase(), objection);
      const userAddressedIt = topicAddressed(userLower, objection);
      if (execRaisedIt && !userAddressedIt) {
        triggers.push({
          type: "priority_opened",
          category: "opportunity",
          urgency: "alert",
          detail: objection
        });
        break; // Limit to 1 priority_opened per cycle
      }
    }
  }

  return triggers;
}

/**
 * Select the highest-urgency trigger from a list.
 */
export function pickHighestUrgency(triggers: CoachingTrigger[]): CoachingTrigger | undefined {
  if (triggers.length === 0) return undefined;
  return triggers.reduce((best, current) =>
    URGENCY_ORDER[current.urgency] > URGENCY_ORDER[best.urgency] ? current : best
  );
}

// ---------------------------------------------------------------------------
// Hint generation (async, with Gemini + heuristic fallback)
// ---------------------------------------------------------------------------

function heuristicHintText(trigger: CoachingTrigger): string {
  switch (trigger.type) {
    case "vague_claim":
      return "Be more specific -- quantify the impact with real numbers.";
    case "missing_metrics":
      return "Add data points to strengthen your argument.";
    case "evidence_gap":
      return `They care about ${trigger.detail ?? "this area"} -- address it now.`;
    case "priority_opened":
      return `This is a good moment to address ${trigger.detail ?? "their concern"}.`;
  }
}

export async function generateHint(input: {
  trigger: CoachingTrigger;
  persona: PersonaProfile;
  executiveName: string;
  sourceTitles: Map<string, string>;
  timeoutMs?: number;
}): Promise<CoachingHint | null> {
  const { trigger, persona, executiveName, sourceTitles } = input;

  const citationSnippet = trigger.citation?.snippet
    ? `\nRelevant citation: "${truncate(trigger.citation.snippet, 200)}"`
    : "";
  const sourceTitle = trigger.citation?.sourceId
    ? sourceTitles.get(trigger.citation.sourceId)
    : undefined;
  const sourceTitleClause = sourceTitle ? `\nSource: ${sourceTitle}` : "";
  const priorities = persona.strategicPriorities.slice(0, 4).join(", ");

  const systemPrompt = `You are a real-time coaching assistant for someone pitching to ${executiveName}. Generate a single coaching hint -- one sentence, suggestive not directive. Include a brief source reference if relevant. Return JSON: { "text": "...", "sourceRef": "..." }`;

  const userPrompt = [
    `Trigger: ${trigger.type}`,
    trigger.detail ? `Detail: ${trigger.detail}` : "",
    citationSnippet,
    sourceTitleClause,
    `Strategic priorities: ${priorities}`,
    "Return a concise coaching hint as JSON."
  ].filter(Boolean).join("\n");

  const result = await requestGemini({
    system: systemPrompt,
    user: userPrompt,
    schema: hintResponseSchema,
    timeoutMs: input.timeoutMs ?? 1500
  });

  if (result) {
    return {
      id: createId("hint"),
      category: trigger.category,
      urgency: trigger.urgency,
      text: result.text,
      sourceRef: result.sourceRef,
      generatedAt: Date.now()
    };
  }

  // Heuristic fallback
  debugCoaching("fallback_to_heuristic", trigger.type);
  return {
    id: createId("hint"),
    category: trigger.category,
    urgency: trigger.urgency,
    text: heuristicHintText(trigger),
    generatedAt: Date.now()
  };
}

// ---------------------------------------------------------------------------
// Persona-primed hints for live avatar mode (batch generation)
// ---------------------------------------------------------------------------

export async function generatePersonaPrimedHints(input: {
  persona: PersonaProfile;
  executiveName: string;
  sessionContext: string;
  sourceTitles: Map<string, string>;
}): Promise<CoachingHint[]> {
  const { persona, executiveName, sessionContext, sourceTitles } = input;

  // Build items to generate hints for
  const items: Array<{ label: string; category: HintCategory; urgency: HintUrgency }> = [];

  for (const priority of persona.strategicPriorities.slice(0, 4)) {
    items.push({ label: priority, category: "priority", urgency: "tip" });
  }
  for (const objection of persona.typicalObjections.slice(0, 2)) {
    items.push({ label: objection, category: "opportunity", urgency: "alert" });
  }
  for (const expectation of persona.evidenceExpectations.slice(0, 2)) {
    items.push({ label: expectation, category: "gap", urgency: "tip" });
  }

  // Try LLM batch generation
  const sourceTitleList = Array.from(sourceTitles.values()).slice(0, 5).join("; ");
  const itemList = items.map((item, i) => `${i + 1}. [${item.category}/${item.urgency}] ${item.label}`).join("\n");

  const systemPrompt = `You are a coaching assistant for someone about to pitch to ${executiveName}. Generate one coaching hint per item below. Each hint should be one sentence, suggestive not directive, and persona-aware. Include a brief source reference if relevant. Return a JSON array of objects with keys: text, sourceRef, category, urgency.`;

  const userPrompt = [
    `Pitch context: ${truncate(sessionContext, 300)}`,
    `Available source references: ${sourceTitleList || "none"}`,
    `Items to generate hints for:\n${itemList}`,
    `Return a JSON array of ${items.length} hint objects.`
  ].join("\n\n");

  const rawArray = await requestGeminiArray({
    system: systemPrompt,
    user: userPrompt,
    timeoutMs: 4000
  });

  if (rawArray && rawArray.length > 0) {
    const hints: CoachingHint[] = [];
    for (let i = 0; i < rawArray.length && i < items.length; i++) {
      const parsed = batchHintItemSchema.safeParse(rawArray[i]);
      if (parsed.success) {
        hints.push({
          id: createId("hint"),
          category: parsed.data.category,
          urgency: parsed.data.urgency,
          text: parsed.data.text,
          sourceRef: parsed.data.sourceRef,
          generatedAt: Date.now()
        });
      }
    }
    if (hints.length >= 3) {
      debugCoaching("batch_hints_generated", `${hints.length} hints from LLM`);
      return hints;
    }
  }

  // Heuristic fallback
  debugCoaching("batch_hints_fallback", "generating heuristic hints from persona fields");
  const fallbackHints: CoachingHint[] = [];

  for (const priority of persona.strategicPriorities.slice(0, 4)) {
    fallbackHints.push({
      id: createId("hint"),
      category: "priority",
      urgency: "tip",
      text: `They prioritize ${truncate(priority, 80)} -- be ready to address this.`,
      generatedAt: Date.now()
    });
  }
  for (const objection of persona.typicalObjections.slice(0, 2)) {
    fallbackHints.push({
      id: createId("hint"),
      category: "opportunity",
      urgency: "alert",
      text: `Expect them to ask: "${truncate(objection, 80)}" -- prepare your response.`,
      generatedAt: Date.now()
    });
  }
  for (const expectation of persona.evidenceExpectations.slice(0, 2)) {
    fallbackHints.push({
      id: createId("hint"),
      category: "gap",
      urgency: "tip",
      text: `Have data ready for: ${truncate(expectation, 80)}.`,
      generatedAt: Date.now()
    });
  }

  return fallbackHints;
}

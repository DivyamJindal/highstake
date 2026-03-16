import { z } from "zod";
import { VAGUE_PATTERNS, containsQuantSignal, truncate } from "@/lib/utils/text";
import type {
  Executive,
  ExecutivePersona,
  PitchSession,
  SessionReport,
  TranscriptSegment,
  Playbook,
  PlaybookRewrite
} from "@/lib/types/domain";

// ---------------------------------------------------------------------------
// Gemini configuration (mirrors coaching.ts pattern)
// ---------------------------------------------------------------------------

const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

function hasGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

function debugPlaybook(reason: string, detail?: string): void {
  if (process.env.NODE_ENV === "production") return;
  if (detail) {
    console.warn(`[playbook] ${reason}: ${detail}`);
    return;
  }
  console.warn(`[playbook] ${reason}`);
}

// ---------------------------------------------------------------------------
// Zod schema for Gemini response
// ---------------------------------------------------------------------------

const playbookRewriteSchema = z.object({
  originalQuote: z.string().min(1),
  weakness: z.string().min(1),
  alternative: z.string().min(1)
});

const geminiPlaybookSchema = z.object({
  rewrites: z.array(playbookRewriteSchema).min(1).max(5),
  talkingPoints: z.array(z.string().min(4)).min(3).max(7),
  strategy: z.string().min(50)
});

// ---------------------------------------------------------------------------
// Weakness scoring for segment ranking
// ---------------------------------------------------------------------------

function segmentWeaknessScore(text: string): number {
  let score = 0;
  const vagueCount = VAGUE_PATTERNS.filter((p) => p.test(text)).length;
  score += vagueCount * 2;
  if (!containsQuantSignal(text)) score += 3;
  if (text.length < 40) score += 1; // very short response
  return score;
}

// ---------------------------------------------------------------------------
// Heuristic playbook generation (always available)
// ---------------------------------------------------------------------------

function heuristicPlaybook(input: {
  executive: Executive;
  persona?: ExecutivePersona;
  report: SessionReport;
  segments: TranscriptSegment[];
}): Playbook {
  const { executive, persona, report, segments } = input;
  const profile = persona?.profile;

  // -- Rewrites: find 3-5 weakest user segments --
  const userSegments = segments.filter((s) => s.speaker === "user");
  const ranked = userSegments
    .map((s) => ({ segment: s, weakness: segmentWeaknessScore(s.text) }))
    .sort((a, b) => b.weakness - a.weakness)
    .slice(0, 5);

  const rewrites: PlaybookRewrite[] = ranked
    .filter((r) => r.weakness > 0)
    .slice(0, 5)
    .map((r) => {
      const text = r.segment.text;
      const hasVague = VAGUE_PATTERNS.some((p) => p.test(text));
      const hasData = containsQuantSignal(text);

      let weakness: string;
      if (hasVague && !hasData) {
        weakness = "Uses hedge language with no supporting data";
      } else if (hasVague) {
        weakness = "Contains hedge words that undermine confidence";
      } else if (!hasData) {
        weakness = "Lacks quantified evidence or metrics";
      } else {
        weakness = "Could be more specific and direct";
      }

      let alternative: string;
      if (!hasData) {
        alternative = "Add specific metrics: costs, timelines, percentages, or named owners to make this concrete.";
      } else if (hasVague) {
        alternative = "Remove hedge words and state your position with conviction. Replace 'maybe' and 'probably' with definitive claims.";
      } else {
        alternative = "Tighten the structure: lead with the key number, state the impact, then the timeline.";
      }

      return {
        originalQuote: truncate(text, 120),
        weakness,
        alternative,
        segmentId: r.segment.id
      };
    });

  // Ensure at least 1 rewrite
  if (rewrites.length === 0) {
    rewrites.push({
      originalQuote: truncate(userSegments[0]?.text ?? "Your opening statement", 120),
      weakness: "Could be stronger with specific data",
      alternative: "Open with your strongest metric and the decision you need."
    });
  }

  // -- Talking Points: derive from persona --
  const talkingPoints: string[] = [];

  if (profile) {
    for (const priority of profile.strategicPriorities.slice(0, 4)) {
      const citation = profile.citations.find((c) => {
        const words = priority.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
        return words.some((w) => c.snippet.toLowerCase().includes(w));
      });

      if (citation) {
        talkingPoints.push(
          `Based on "${truncate(citation.snippet, 60)}", lead with how your proposal addresses ${truncate(priority, 60)}.`
        );
      } else {
        talkingPoints.push(`Address ${executive.name}'s priority: ${truncate(priority, 80)}.`);
      }
    }

    for (const expectation of profile.evidenceExpectations.slice(0, 3)) {
      talkingPoints.push(`Prepare hard data for: ${truncate(expectation, 80)}.`);
    }
  }

  // Ensure minimum talking points
  if (talkingPoints.length < 3) {
    const defaults = [
      "Anchor every claim with a specific number, date, or named owner.",
      "Address the biggest objection before it is raised.",
      `Research ${executive.name}'s recent public statements for alignment opportunities.`
    ];
    for (const d of defaults) {
      if (talkingPoints.length >= 5) break;
      if (!talkingPoints.includes(d)) talkingPoints.push(d);
    }
  }

  // -- Strategy: build from communication style + score profile --
  let strategy: string;

  const style = profile?.communicationStyle ?? "direct";
  const scores = report.scores;
  const weakestDim = (Object.entries(scores) as [string, number][])
    .filter(([k]) => k !== "executiveReadiness")
    .sort((a, b) => a[1] - b[1])[0];
  const weakestName = weakestDim?.[0] ?? "evidence";

  switch (style) {
    case "analytical":
      strategy = `Lead with data and ROI projections. Open with your strongest metric, then walk through the financial model before discussing qualitative benefits. ${executive.name} values analytical rigor, so every claim needs a number. Your weakest area is ${weakestName} (${weakestDim?.[1] ?? 0}/100) -- prepare extra evidence here. Structure each answer as: data point, impact, timeline, risk mitigation.`;
      break;
    case "collaborative":
      strategy = `Frame your pitch as a partnership, not a presentation. Open with shared goals and invite ${executive.name}'s perspective early. Use "we" language and reference past collaboration patterns. Your weakest area is ${weakestName} (${weakestDim?.[1] ?? 0}/100) -- address this by connecting it to mutual objectives. Build consensus through iterative agreement on smaller points before the big ask.`;
      break;
    case "direct":
    default:
      strategy = `Get to the point fast. Open with a one-sentence recommendation and the key metric that supports it. ${executive.name} prefers directness -- avoid preamble and lead with decisions, not context. Your weakest area is ${weakestName} (${weakestDim?.[1] ?? 0}/100) -- prepare a crisp 30-second answer for pushback here. Structure: recommendation, evidence, timeline, ask.`;
      break;
  }

  return {
    rewrites,
    talkingPoints: talkingPoints.slice(0, 7),
    strategy,
    executiveName: executive.name,
    generatedBy: "heuristic"
  };
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

export async function generatePlaybook(input: {
  executive: Executive;
  session: PitchSession;
  persona?: ExecutivePersona;
  report: SessionReport;
  segments: TranscriptSegment[];
}): Promise<Playbook> {
  // Try Gemini path
  if (hasGeminiConfigured()) {
    try {
      const result = await requestGeminiPlaybook(input);
      if (result) return result;
    } catch (err) {
      debugPlaybook(
        "gemini_playbook_failed",
        err instanceof Error ? err.message : "unknown"
      );
    }
  }

  // Heuristic fallback
  debugPlaybook("using_heuristic_fallback");
  return heuristicPlaybook(input);
}

// ---------------------------------------------------------------------------
// Gemini playbook generation
// ---------------------------------------------------------------------------

async function requestGeminiPlaybook(input: {
  executive: Executive;
  session: PitchSession;
  persona?: ExecutivePersona;
  report: SessionReport;
  segments: TranscriptSegment[];
}): Promise<Playbook | null> {
  const { executive, persona, report, segments } = input;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;

  // Find weakest user segments
  const userSegments = segments.filter((s) => s.speaker === "user");
  const weakest = userSegments
    .map((s) => ({ text: truncate(s.text, 150), score: segmentWeaknessScore(s.text), id: s.id }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const systemPrompt =
    "You are a pitch preparation coach. Generate a structured playbook to help someone improve their pitch to an executive. Return strict JSON with keys: rewrites (array of {originalQuote, weakness, alternative}), talkingPoints (string[]), strategy (string, min 50 chars).";

  const citations = persona?.profile.citations?.slice(0, 3)
    .map((c) => `"${truncate(c.snippet, 80)}"`)
    .join("; ") ?? "none";

  const userPrompt = [
    `Executive: ${executive.name} (${executive.company})`,
    `Persona: ${truncate(persona?.profile.summary ?? "No persona available", 200)}`,
    `Scores: ${JSON.stringify(report.scores)}`,
    `Vulnerabilities: ${report.findings.vulnerabilities.join(" | ")}`,
    `Missing evidence: ${report.findings.missingEvidence.join(" | ")}`,
    `Citations: ${citations}`,
    `\nWeakest transcript segments:`,
    ...weakest.map((w, i) => `${i + 1}. "${w.text}"`),
    `\nGenerate a playbook with 3-5 rewrites, 5-7 talking points, and a strategy paragraph.`
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }]
      })
    });

    if (!response.ok) {
      debugPlaybook("gemini_http_error", `${response.status}`);
      return null;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      debugPlaybook("gemini_empty_content");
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

    const result = geminiPlaybookSchema.safeParse(parsed);
    if (!result.success) {
      debugPlaybook("gemini_schema_failed", result.error.message.slice(0, 200));
      return null;
    }

    const data = result.data;

    // Validate minimums
    if (data.rewrites.length < 1 || data.talkingPoints.length < 3 || data.strategy.length < 50) {
      debugPlaybook("gemini_validation_failed", "below minimums");
      return null;
    }

    return {
      rewrites: data.rewrites.slice(0, 5),
      talkingPoints: data.talkingPoints.slice(0, 7),
      strategy: data.strategy,
      executiveName: executive.name,
      generatedBy: "gemini"
    };
  } catch (err) {
    debugPlaybook(
      "gemini_request_error",
      err instanceof Error ? err.message : "unknown"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

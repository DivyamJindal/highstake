import { z } from "zod";
import {
  Executive,
  ExecutivePersona,
  PitchSession,
  SessionAiSuggestion,
  SessionAnalytics,
  SessionReport
} from "@/lib/types/domain";
import { truncate } from "@/lib/utils/text";

const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

const geminiSuggestionSchema = z.object({
  summary: z.string().min(20),
  openingRewrite: z.string().min(12),
  objectionPlaybook: z.array(z.string().min(6)).min(3).max(8),
  missingEvidenceActions: z.array(z.string().min(6)).min(3).max(8),
  nextRehearsalDrills: z.array(z.string().min(6)).min(3).max(8)
});

const relaxedGeminiSuggestionSchema = z.object({
  summary: z.string().optional(),
  openingRewrite: z.string().optional(),
  objectionPlaybook: z.array(z.string()).optional(),
  missingEvidenceActions: z.array(z.string()).optional(),
  nextRehearsalDrills: z.array(z.string()).optional()
});

function hasGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function debugGeminiFallback(reason: string, detail?: string): void {
  if (process.env.NODE_ENV === "production") return;
  if (detail) {
    console.warn(`[suggestions] Gemini fallback: ${reason} (${detail})`);
    return;
  }
  console.warn(`[suggestions] Gemini fallback: ${reason}`);
}

function heuristicSuggestion(input: {
  report: SessionReport | Omit<SessionReport, "id" | "generatedAt">;
}): Omit<SessionAiSuggestion, "id" | "createdAt"> {
  const { findings, scores } = input.report;

  // Dynamic opening rewrite based on weakest score
  const scoreEntries = Object.entries(scores) as [string, number][];
  const weakest = scoreEntries
    .filter(([k]) => k !== "executiveReadiness")
    .sort((a, b) => a[1] - b[1])[0];

  const openingHints: Record<string, string> = {
    clarity:
      "Lead with a single, unambiguous recommendation and the measurable outcome it delivers.",
    persuasion:
      "Open with the strongest quantified proof point and the decision you need approved.",
    evidenceDepth:
      "Start by anchoring on a baseline metric, the projected improvement, and the payback window.",
    objectionHandling:
      "Pre-empt the most likely pushback in your opening line — state the risk and your mitigation."
  };
  const openingRewrite =
    openingHints[weakest?.[0] ?? "clarity"] ?? openingHints.clarity;

  // Dynamic objection playbook from actual vulnerabilities
  const objectionPlaybook = findings.vulnerabilities.map((vuln) => {
    if (/metric|number|quantif|data/i.test(vuln)) {
      return "Lead with baseline, investment, and payback window before solution detail.";
    }
    if (/interrupt|gap|clarity/i.test(vuln)) {
      return "Structure responses as: claim, evidence, timeline — eliminate ambiguity.";
    }
    if (/objection|address/i.test(vuln)) {
      return "Name the objection, state worst-case impact, then your mitigation path.";
    }
    if (/vague|language/i.test(vuln)) {
      return "Replace every hedge word with a specific number, date, or named owner.";
    }
    return `Address: ${vuln.slice(0, 80)}`;
  });

  // Ensure minimum 3 playbook items
  if (objectionPlaybook.length < 3) {
    const fallbacks = [
      "Define failure mode, mitigation owner, and escalation trigger in one sentence.",
      "Assign a single accountable owner and weekly operating cadence.",
      "Quantify the cost of inaction to reframe risk as opportunity cost."
    ];
    for (const fb of fallbacks) {
      if (objectionPlaybook.length >= 3) break;
      if (!objectionPlaybook.includes(fb)) objectionPlaybook.push(fb);
    }
  }

  // Summary based on actual score profile
  const avgScore = Math.round(
    scoreEntries.reduce((s, [, v]) => s + v, 0) / scoreEntries.length
  );
  const summaryPrefix =
    avgScore >= 75
      ? "Strong session overall."
      : avgScore >= 55
        ? "Solid foundation with clear areas to sharpen."
        : "Session exposed key gaps that need targeted practice.";

  return {
    sessionId: input.report.sessionId,
    provider: "heuristic",
    model: "deterministic-playbook-v2",
    variantLabel: "Heuristic Baseline",
    summary: `${summaryPrefix} Focus on ${weakest?.[0] ?? "evidence"} (scored ${weakest?.[1] ?? "—"}) and prepare hard data for blind spots.`,
    suggestions: {
      openingRewrite,
      objectionPlaybook: objectionPlaybook.slice(0, 5),
      missingEvidenceActions: input.report.findings.missingEvidence.map(
        (item) => `Bring one hard datapoint for: ${item}`
      ),
      nextRehearsalDrills: input.report.recommendations.map(
        (item) => `Drill: ${item}`
      )
    }
  };
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const directCandidate = trimmed.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();

  try {
    return JSON.parse(directCandidate) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) return null;
    const candidate = trimmed.slice(start, end + 1);
    try {
      return JSON.parse(candidate) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function sanitizeList(input: unknown, fallback: string[]): string[] {
  if (!Array.isArray(input)) return fallback;
  const cleaned = input
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 4);

  if (cleaned.length >= 3) return cleaned.slice(0, 8);
  return fallback;
}

function normalizeGeminiPayload(input: {
  parsedJson: Record<string, unknown>;
  report: SessionReport | Omit<SessionReport, "id" | "generatedAt">;
}): z.infer<typeof geminiSuggestionSchema> {
  const fallback = heuristicSuggestion({ report: input.report }).suggestions;
  const relaxed = relaxedGeminiSuggestionSchema.safeParse(input.parsedJson);
  const source = relaxed.success ? relaxed.data : {};

  const summaryRaw =
    typeof source.summary === "string"
      ? source.summary.trim()
      : "AI coaching guidance generated from session report and timeline.";
  const openingRaw =
    typeof source.openingRewrite === "string"
      ? source.openingRewrite.trim()
      : fallback.openingRewrite;

  const normalized: z.infer<typeof geminiSuggestionSchema> = {
    summary: summaryRaw.length >= 20 ? summaryRaw : `${summaryRaw} Focus on measurable outcomes and ownership clarity.`,
    openingRewrite: openingRaw.length >= 12 ? openingRaw : fallback.openingRewrite,
    objectionPlaybook: sanitizeList(source.objectionPlaybook, fallback.objectionPlaybook),
    missingEvidenceActions: sanitizeList(
      source.missingEvidenceActions,
      fallback.missingEvidenceActions
    ),
    nextRehearsalDrills: sanitizeList(source.nextRehearsalDrills, fallback.nextRehearsalDrills)
  };

  const strict = geminiSuggestionSchema.safeParse(normalized);
  if (strict.success) return strict.data;
  return {
    summary: "AI coaching guidance generated from your session report and behavior timeline.",
    openingRewrite: fallback.openingRewrite,
    objectionPlaybook: fallback.objectionPlaybook,
    missingEvidenceActions: fallback.missingEvidenceActions,
    nextRehearsalDrills: fallback.nextRehearsalDrills
  };
}

async function requestGeminiSuggestions(input: {
  executive: Executive;
  session: PitchSession;
  persona?: ExecutivePersona;
  report: SessionReport | Omit<SessionReport, "id" | "generatedAt">;
  analytics?: SessionAnalytics;
  minuteSummaries: string[];
  timeoutMs?: number;
}): Promise<Omit<SessionAiSuggestion, "id" | "createdAt"> | null> {
  if (!hasGeminiConfigured()) {
    debugGeminiFallback("gemini_key_missing");
    return null;
  }

  const apiKey = String(process.env.GEMINI_API_KEY);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent?key=${apiKey}`;

  const systemPrompt = [
    "You are an executive pitch coach.",
    "Behavioral simulation only; do not impersonate real identities.",
    "Return strict JSON only."
  ].join(" ");

  const userPrompt = [
    `Executive: ${input.executive.name} (${input.executive.company})`,
    `Session context: ${truncate(input.session.contextText, 450)}`,
    `Persona summary: ${truncate(input.persona?.profile.summary ?? "No persona summary available.", 240)}`,
    `Scores: ${JSON.stringify(input.report.scores)}`,
    `Key vulnerabilities: ${input.report.findings.vulnerabilities.join(" | ")}`,
    `Missing evidence: ${input.report.findings.missingEvidence.join(" | ")}`,
    `Blind spots: ${input.report.findings.blindSpots.join(" | ")}`,
    input.analytics
      ? `Analytics: quantified coverage=${input.analytics.metrics.quantifiedCoverage}, interruptions=${input.analytics.metrics.interruptionCount}`
      : "Analytics: unavailable",
    input.minuteSummaries.length > 0
      ? `Minute timeline:\n${input.minuteSummaries.join("\n")}`
      : "Minute timeline: unavailable",
    "Output JSON keys exactly: summary, openingRewrite, objectionPlaybook, missingEvidenceActions, nextRehearsalDrills."
  ].join("\n\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 7000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt }]
        },
        generationConfig: {
          temperature: 0.35,
          responseMimeType: "application/json"
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }]
          }
        ]
      })
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => "");
      debugGeminiFallback("http_error", `${response.status} ${raw.slice(0, 180)}`);
      return null;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      debugGeminiFallback("empty_candidate_text");
      return null;
    }

    const parsedJson = parseJsonObject(text);
    if (!parsedJson) {
      debugGeminiFallback("json_parse_failed", text.slice(0, 180));
      return null;
    }

    const parsed = normalizeGeminiPayload({
      parsedJson,
      report: input.report
    });

    return {
      sessionId: input.session.id,
      provider: "gemini",
      model: DEFAULT_GEMINI_MODEL,
      variantLabel: "Gemini Coaching",
      summary: parsed.summary,
      suggestions: {
        openingRewrite: parsed.openingRewrite,
        objectionPlaybook: parsed.objectionPlaybook,
        missingEvidenceActions: parsed.missingEvidenceActions,
        nextRehearsalDrills: parsed.nextRehearsalDrills
      }
    };
  } catch {
    debugGeminiFallback("request_exception");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateAiSuggestions(input: {
  executive: Executive;
  session: PitchSession;
  persona?: ExecutivePersona;
  report: SessionReport | Omit<SessionReport, "id" | "generatedAt">;
  analytics?: SessionAnalytics;
  minuteSummaries: string[];
}): Promise<Omit<SessionAiSuggestion, "id" | "createdAt">> {
  const gemini = await requestGeminiSuggestions({
    executive: input.executive,
    session: input.session,
    persona: input.persona,
    report: input.report,
    analytics: input.analytics,
    minuteSummaries: input.minuteSummaries
  });

  if (gemini) return gemini;
  return heuristicSuggestion({ report: input.report });
}

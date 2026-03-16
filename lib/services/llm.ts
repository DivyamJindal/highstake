import { z } from "zod";
import {
  Executive,
  ExecutivePersona,
  ExecutiveSource,
  PersonaProfile,
  SessionEvent
} from "@/lib/types/domain";
import {
  computePersonaEvidenceStats,
  synthesizePersonaProfileHeuristic
} from "@/lib/services/persona";
import { simulateTurn } from "@/lib/services/simulation";
import { truncate } from "@/lib/utils/text";
import type { ExtractionResults } from "@/lib/services/extraction";

const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";
const OPENAI_MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-4-6";

const personaRawSchema = z.record(z.unknown());

const turnSchema = z.object({
  assistantMessage: z.string().min(12),
  interrupt: z.string().optional()
});

const hintSchema = z.object({
  hint: z.string().max(200)
});

export type MeetingPhase = "opening" | "substantive" | "challenge" | "closing";

function phaseInstruction(phase: MeetingPhase): string {
  switch (phase) {
    case "opening":
      return "Opening phase: set the scene, ask open-ended questions to understand the proposal.";
    case "substantive":
      return "Substantive phase: deep-dive on specific claims, ask pointed follow-ups on key assertions.";
    case "challenge":
      return "Challenge phase: aggressively probe weak points, challenge assumptions, interrupt if needed. This is pressure testing.";
    case "closing":
      return "Closing phase: force a decision. Are they prepared to commit? Demand clarity on next steps and ownership.";
  }
}

function hasGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

function debugLlm(reason: string, detail?: string): void {
  if (process.env.NODE_ENV === "production") return;
  if (detail) {
    console.warn(`[llm] ${reason}: ${detail}`);
    return;
  }
  console.warn(`[llm] ${reason}`);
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

    try {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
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
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 6500);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: input.system }]
        },
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json"
        },
        contents: [
          {
            role: "user",
            parts: [{ text: input.user }]
          }
        ]
      })
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => "");
      debugLlm("gemini_http_error", `${response.status} ${raw.slice(0, 240)}`);
      return null;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      debugLlm("gemini_empty_content");
      return null;
    }

    const raw = parseJsonObject(content);
    if (!raw) {
      debugLlm("gemini_json_parse_failed", content.slice(0, 220));
      return null;
    }

    const parsed = input.schema.safeParse(raw);
    if (!parsed.success) {
      debugLlm("gemini_schema_parse_failed", parsed.error.message.slice(0, 220));
      return null;
    }

    return parsed.data;
  } catch (caught) {
    debugLlm(
      "gemini_request_exception",
      caught instanceof Error ? caught.message : "unknown_error"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function hasOpenAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

async function requestOpenAI<T>(input: {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}): Promise<T | null> {
  if (!hasOpenAIConfigured()) return null;

  const endpoint = "https://api.openai.com/v1/chat/completions";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 6500);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        temperature: 0.35,
        max_tokens: 400,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user }
        ]
      })
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => "");
      debugLlm("openai_http_error", `${response.status} ${raw.slice(0, 240)}`);
      return null;
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      debugLlm("openai_empty_content");
      return null;
    }

    const raw = parseJsonObject(content);
    if (!raw) {
      debugLlm("openai_json_parse_failed", content.slice(0, 220));
      return null;
    }

    const parsed = input.schema.safeParse(raw);
    if (!parsed.success) {
      debugLlm("openai_schema_parse_failed", parsed.error.message.slice(0, 220));
      return null;
    }

    return parsed.data;
  } catch (caught) {
    debugLlm(
      "openai_request_exception",
      caught instanceof Error ? caught.message : "unknown_error"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function requestStructuredJson<T>(input: {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}): Promise<T | null> {
  return requestGemini(input);
}

// ---------------------------------------------------------------------------
// Claude Opus persona synthesis
// ---------------------------------------------------------------------------

function hasAnthropicConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export async function synthesizePersonaWithClaude(input: {
  executive: Executive;
  extractions: ExtractionResults;
  rawEvidence: string;
  existingProfile?: PersonaProfile;
}): Promise<PersonaProfile | null> {
  if (!hasAnthropicConfigured()) {
    debugLlm("anthropic_not_configured", "ANTHROPIC_API_KEY not set, skipping Claude synthesis");
    return null;
  }

  let Anthropic: typeof import("@anthropic-ai/sdk").default;
  try {
    const mod = await import("@anthropic-ai/sdk");
    Anthropic = mod.default;
  } catch (err) {
    debugLlm("anthropic_import_failed", err instanceof Error ? err.message : "unknown");
    return null;
  }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const extractionSummary = JSON.stringify({
    communicationStyle: input.extractions.communicationStyle,
    strategicPriorities: input.extractions.strategicPriorities,
    behavioralPatterns: input.extractions.behavioralPatterns,
    vocabulary: input.extractions.vocabulary
  }, null, 2);

  const systemPrompt = `You are an expert executive behavioral profiler. Your task is to synthesize a unified persona profile from multiple extraction passes and raw evidence. Be specific, evidence-grounded, and preserve ALL citations from the extraction passes.

Return a strict JSON object with exactly these keys:
- riskTolerance: "low" | "medium" | "high"
- strategicPriorities: string[] (ranked by evidence strength)
- communicationStyle: "direct" | "analytical" | "collaborative"
- typicalObjections: string[] (specific questions this person would ask)
- evidenceExpectations: string[] (what proof/data they demand)
- pressureTraits: string[] (how they apply pressure)
- summary: string (2-3 sentences capturing this person's essence)
- citations: Array<{ sourceId: string; snippet: string }> (preserve ALL citations from extraction passes)
- vocabularyFingerprint: { frequentPhrases: string[], formalityLevel: number (1-10), technicalDensity: number (1-10), sentenceComplexity: "simple" | "moderate" | "complex" }
- conversationPatterns: { openingStyle: string, questioningStyle: string, redirectionTriggers: string[], closingPatterns: string[] }
- emotionalTriggers: { positiveReactions: string[], negativeReactions: string[], neutralZones: string[] }

Resolve any conflicts between extraction passes by favoring the most well-cited dimension. If a field has no evidence, use reasonable defaults based on available data.`;

  const userPrompt = `Executive: ${input.executive.name} (${input.executive.company})

## Extraction Pass Results
${extractionSummary}

## Raw Evidence
${input.rawEvidence.slice(0, 180000)}

Synthesize a unified PersonaProfile. Return strict JSON only.`;

  try {
    const response = await client.messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: 4096,
      messages: [
        { role: "user", content: userPrompt }
      ],
      system: systemPrompt
    });

    const textBlock = response.content.find((block) => block.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      debugLlm("anthropic_empty_response");
      return null;
    }

    const raw = parseJsonObject(textBlock.text);
    if (!raw) {
      debugLlm("anthropic_json_parse_failed", textBlock.text.slice(0, 220));
      return null;
    }

    // Validate required fields
    const riskTolerance = typeof raw.riskTolerance === "string" && ["low", "medium", "high"].includes(raw.riskTolerance)
      ? (raw.riskTolerance as PersonaProfile["riskTolerance"])
      : "medium";

    const communicationStyle = typeof raw.communicationStyle === "string" && ["direct", "analytical", "collaborative"].includes(raw.communicationStyle)
      ? (raw.communicationStyle as PersonaProfile["communicationStyle"])
      : "direct";

    const toStrArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];

    const citations = Array.isArray(raw.citations)
      ? (raw.citations as Array<Record<string, unknown>>)
          .filter((c) => typeof c.sourceId === "string" && typeof c.snippet === "string")
          .map((c) => ({ sourceId: c.sourceId as string, snippet: truncate(c.snippet as string, 260) }))
      : [];

    // Parse extended fields
    const vocabRaw = raw.vocabularyFingerprint as Record<string, unknown> | undefined;
    const convRaw = raw.conversationPatterns as Record<string, unknown> | undefined;
    const emotRaw = raw.emotionalTriggers as Record<string, unknown> | undefined;

    const profile: PersonaProfile = {
      riskTolerance,
      strategicPriorities: toStrArr(raw.strategicPriorities).length > 0 ? toStrArr(raw.strategicPriorities) : ["Strategic execution", "Measurable business impact"],
      communicationStyle,
      typicalObjections: toStrArr(raw.typicalObjections),
      evidenceExpectations: toStrArr(raw.evidenceExpectations),
      pressureTraits: toStrArr(raw.pressureTraits),
      summary: typeof raw.summary === "string" && raw.summary.length >= 20 ? raw.summary : `${input.executive.name} is a ${communicationStyle} communicator with ${riskTolerance} risk tolerance.`,
      citations,
      vocabularyFingerprint: vocabRaw ? {
        frequentPhrases: toStrArr(vocabRaw.frequentPhrases),
        formalityLevel: typeof vocabRaw.formalityLevel === "number" ? Math.max(1, Math.min(10, vocabRaw.formalityLevel)) : 5,
        technicalDensity: typeof vocabRaw.technicalDensity === "number" ? Math.max(1, Math.min(10, vocabRaw.technicalDensity)) : 5,
        sentenceComplexity: typeof vocabRaw.sentenceComplexity === "string" && ["simple", "moderate", "complex"].includes(vocabRaw.sentenceComplexity)
          ? (vocabRaw.sentenceComplexity as "simple" | "moderate" | "complex")
          : "moderate"
      } : undefined,
      conversationPatterns: convRaw ? {
        openingStyle: typeof convRaw.openingStyle === "string" ? convRaw.openingStyle : "",
        questioningStyle: typeof convRaw.questioningStyle === "string" ? convRaw.questioningStyle : "",
        redirectionTriggers: toStrArr(convRaw.redirectionTriggers),
        closingPatterns: toStrArr(convRaw.closingPatterns)
      } : undefined,
      emotionalTriggers: emotRaw ? {
        positiveReactions: toStrArr(emotRaw.positiveReactions),
        negativeReactions: toStrArr(emotRaw.negativeReactions),
        neutralZones: toStrArr(emotRaw.neutralZones)
      } : undefined
    };

    return profile;
  } catch (caught) {
    debugLlm(
      "anthropic_request_exception",
      caught instanceof Error ? caught.message : "unknown_error"
    );
    return null;
  }
}

const PERSONA_EXCLUDED_DOMAIN_HINTS = [
  /duckduckgo\.com/i,
  /jobrapido\.com/i,
  /rocketreach\.co/i,
  /zoominfo\.com/i,
  /facebook\.com/i,
  /instagram\.com/i
];

function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}

function isPersonaSourceExcluded(source: ExecutiveSource): boolean {
  const domain = source.metadata.sourceDomain ?? domainFromUrl(source.url);
  return PERSONA_EXCLUDED_DOMAIN_HINTS.some((pattern) => pattern.test(domain));
}

function executiveKeywords(input: { executive: Executive }): string[] {
  return [input.executive.name, input.executive.company]
    .flatMap((value) => value.toLowerCase().split(/\s+/))
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
}

function scoreSourceRelevance(input: {
  source: ExecutiveSource;
  keywords: string[];
}): number {
  const title = (input.source.title ?? "").toLowerCase();
  const text = (input.source.rawText ?? "").toLowerCase();
  const domain = (input.source.metadata.sourceDomain ?? domainFromUrl(input.source.url)).toLowerCase();

  const titleHits = input.keywords.filter((keyword) => title.includes(keyword)).length;
  const textHits = input.keywords.filter((keyword) => text.includes(keyword)).length;
  const trustedBonus = input.source.metadata.trusted ? 1.5 : 0;
  const domainBonus = /(kpmg|bcg|mckinsey|forbes|fortune|youtube|reuters|indiatimes|financialexpress)/i.test(
    domain
  )
    ? 0.8
    : 0;

  return (
    input.source.metadata.qualityScore * 5 +
    titleHits * 2.2 +
    Math.min(8, textHits * 0.6) +
    trustedBonus +
    domainBonus
  );
}

function excerptRelevantEvidence(input: {
  text: string;
  keywords: string[];
  maxChars?: number;
}): string {
  const limit = input.maxChars ?? 1500;
  const cleaned = input.text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  if (input.keywords.length === 0) {
    return truncate(cleaned, limit);
  }

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  const focused = sentences
    .map((sentence) => {
      const lowered = sentence.toLowerCase();
      const hits = input.keywords.reduce(
        (count, keyword) => count + (lowered.includes(keyword) ? 1 : 0),
        0
      );
      return { sentence, hits };
    })
    .filter((row) => row.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 40)
    .map((row) => row.sentence)
    .join(" ");

  if (focused.length < 120) {
    return truncate(cleaned, limit);
  }

  return truncate(focused, limit);
}

function selectPersonaSources(input: {
  executive: Executive;
  sources: ExecutiveSource[];
}): ExecutiveSource[] {
  const keywords = executiveKeywords({ executive: input.executive });

  const ingested = input.sources.filter(
    (source) =>
      source.status === "ingested" &&
      Boolean(source.rawText) &&
      (source.rawText?.length ?? 0) >= 350 &&
      !isPersonaSourceExcluded(source)
  );

  const ranked = ingested
    .map((source) => ({
      source,
      score: scoreSourceRelevance({ source, keywords })
    }))
    .sort((a, b) => b.score - a.score);

  const domainCounts = new Map<string, number>();
  const selected: ExecutiveSource[] = [];

  for (const row of ranked) {
    const domain = row.source.metadata.sourceDomain ?? domainFromUrl(row.source.url);
    const used = domainCounts.get(domain) ?? 0;
    if (used >= 2) continue;
    domainCounts.set(domain, used + 1);
    selected.push(row.source);
    if (selected.length >= 8) break;
  }

  return selected;
}

function formatSourceDigest(input: {
  executive: Executive;
  sources: ExecutiveSource[];
}): string {
  const keywords = executiveKeywords({ executive: input.executive });
  const selectedSources = selectPersonaSources(input);

  return selectedSources
    .map((source, index) => {
      const isTrusted = source.metadata.trusted;
      const digest = excerptRelevantEvidence({
        text: source.rawText ?? "",
        keywords,
        maxChars: isTrusted ? 3000 : 1500
      });
      return [
        `[S${index + 1}] ${truncate(source.title ?? source.url, 180)}`,
        `URL: ${source.url}`,
        `Type: ${source.sourceType} | Trusted: ${isTrusted ? "yes" : "no"}`,
        `Evidence: ${digest}`
      ].join("\n");
    })
    .join("\n\n----\n\n");
}

function toStringArray(input: unknown, minLength = 3, maxItems = 10): string[] {
  if (Array.isArray(input)) {
    return input
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter((item) => item.length >= minLength)
      .slice(0, maxItems);
  }

  if (typeof input === "string") {
    return input
      .split(/\n|;|•|(?:^|\n)\s*-\s/m)
      .map((item) => item.trim())
      .filter((item) => item.length >= minLength)
      .slice(0, maxItems);
  }

  return [];
}

function normalizeRiskTolerance(
  input: unknown,
  fallback: ExecutivePersona["profile"]["riskTolerance"]
): ExecutivePersona["profile"]["riskTolerance"] {
  if (typeof input !== "string") return fallback;
  const lowered = input.toLowerCase();
  if (["low", "medium", "high"].includes(lowered)) {
    return lowered as ExecutivePersona["profile"]["riskTolerance"];
  }
  return fallback;
}

function normalizeCommunicationStyle(
  input: unknown,
  fallback: ExecutivePersona["profile"]["communicationStyle"]
): ExecutivePersona["profile"]["communicationStyle"] {
  if (typeof input !== "string") return fallback;
  const lowered = input.toLowerCase();
  if (["direct", "analytical", "collaborative"].includes(lowered)) {
    return lowered as ExecutivePersona["profile"]["communicationStyle"];
  }
  return fallback;
}

function normalizeConfidence(input: unknown, fallback: number): number {
  if (typeof input === "number" && Number.isFinite(input)) {
    return Math.max(0, Math.min(1, input));
  }

  if (typeof input === "string") {
    const parsed = Number(input);
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      return Math.max(0, Math.min(1, parsed));
    }
  }

  return fallback;
}

function sanitizeCitations(input: {
  citations: unknown;
  sources: ExecutiveSource[];
}): Array<{ sourceId: string; snippet: string }> {
  if (!Array.isArray(input.citations)) return [];

  const sourceIds = new Set(input.sources.map((source) => source.id));
  const sourceByUrl = new Map<string, string>();
  for (const source of input.sources) {
    sourceByUrl.set(source.url, source.id);
    sourceByUrl.set(source.url.replace(/^https?:\/\//i, ""), source.id);
  }

  const normalized: Array<{ sourceId: string; snippet: string }> = [];

  for (const raw of input.citations) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const snippetCandidate = row.snippet ?? row.quote ?? row.text;
    const snippet =
      typeof snippetCandidate === "string" ? snippetCandidate.trim() : "";
    if (snippet.length < 8) continue;

    const directSourceId =
      typeof row.sourceId === "string" ? row.sourceId.trim() : "";
    const sourceUrlCandidate =
      typeof row.sourceUrl === "string"
        ? row.sourceUrl.trim()
        : typeof row.url === "string"
          ? row.url.trim()
          : "";

    let sourceId = "";
    if (directSourceId && sourceIds.has(directSourceId)) {
      sourceId = directSourceId;
    } else if (sourceUrlCandidate) {
      const normalizedUrl = sourceUrlCandidate.replace(/^https?:\/\//i, "");
      sourceId =
        sourceByUrl.get(sourceUrlCandidate) ??
        sourceByUrl.get(normalizedUrl) ??
        "";
    }

    if (!sourceId) continue;
    normalized.push({
      sourceId,
      snippet: truncate(snippet, 260)
    });
  }

  return normalized.slice(0, 10);
}

function normalizePersonaFromLlm(input: {
  raw: Record<string, unknown>;
  fallbackProfile: ExecutivePersona["profile"];
  sources: ExecutiveSource[];
}): {
  profile: ExecutivePersona["profile"];
  confidence: number;
  llmSignal: number;
} {
  const fallback = input.fallbackProfile;
  const strategicPriorityCandidates = toStringArray(input.raw.strategicPriorities, 3, 8);
  const objectionCandidates = toStringArray(input.raw.typicalObjections, 6, 10);
  const expectationCandidates = toStringArray(input.raw.evidenceExpectations, 4, 10);
  const pressureTraitCandidates = toStringArray(input.raw.pressureTraits, 4, 10);

  const strategicPriorities =
    strategicPriorityCandidates.length >= 2
      ? strategicPriorityCandidates
      : fallback.strategicPriorities;
  let typicalObjections =
    objectionCandidates.length >= 3 ? objectionCandidates : fallback.typicalObjections;

  // Augment with scenario-generic objections if still under 3
  if (typicalObjections.length < 3) {
    const defaultObjections = [
      "Walk me through the specific metrics that prove this will work.",
      "Who owns execution on this, and what happens if they miss the first milestone?",
      "What's the biggest assumption in your plan, and what breaks if it's wrong?"
    ];
    const existing = new Set(typicalObjections.map((o) => o.toLowerCase()));
    for (const obj of defaultObjections) {
      if (typicalObjections.length >= 3) break;
      if (!existing.has(obj.toLowerCase())) {
        typicalObjections = [...typicalObjections, obj];
      }
    }
  }
  const evidenceExpectations =
    expectationCandidates.length >= 3
      ? expectationCandidates
      : fallback.evidenceExpectations;
  const pressureTraits =
    pressureTraitCandidates.length >= 3 ? pressureTraitCandidates : fallback.pressureTraits;

  const summaryRaw = typeof input.raw.summary === "string" ? input.raw.summary.trim() : "";
  const summary = summaryRaw.length >= 20 ? summaryRaw : fallback.summary;
  const customContextRaw =
    typeof input.raw.customContext === "string" ? input.raw.customContext.trim() : "";
  const customContext = customContextRaw.length >= 8 ? truncate(customContextRaw, 800) : fallback.customContext;

  const citations = sanitizeCitations({
    citations: input.raw.citations,
    sources: input.sources
  });

  const profile: ExecutivePersona["profile"] = {
    ...fallback,
    riskTolerance: normalizeRiskTolerance(input.raw.riskTolerance, fallback.riskTolerance),
    communicationStyle: normalizeCommunicationStyle(
      input.raw.communicationStyle,
      fallback.communicationStyle
    ),
    strategicPriorities,
    typicalObjections,
    evidenceExpectations,
    pressureTraits,
    summary,
    customContext,
    citations: citations.length > 0 ? citations : fallback.citations
  };

  const llmSignal =
    (summaryRaw.length >= 20 ? 1 : 0) +
    (strategicPriorityCandidates.length >= 2 ? 1 : 0) +
    (objectionCandidates.length >= 2 ? 1 : 0) +
    (expectationCandidates.length >= 2 ? 1 : 0);

  return {
    profile,
    confidence: normalizeConfidence(input.raw.confidence, 0.68),
    llmSignal
  };
}

export async function buildPersonaWithLlm(input: {
  executive: Executive;
  sources: ExecutiveSource[];
}): Promise<{
  profile: ExecutivePersona["profile"];
  confidence: number;
  mode: "llm" | "heuristic" | "degraded";
  evidence: {
    evidenceScore: number;
    sourceCoverage: number;
    degradedMode: boolean;
    missingEvidenceReasons: string[];
    ingestedCount: number;
    trustedCount: number;
    sourceDiversity: number;
    totalChars: number;
  };
}> {
  const fallback = synthesizePersonaProfileHeuristic(input);
  const evidence = computePersonaEvidenceStats(input.sources);

  const digestedSources = formatSourceDigest({
    executive: input.executive,
    sources: input.sources
  });
  if (!digestedSources) {
    return {
      ...fallback,
      mode: "degraded",
      evidence
    };
  }

  const systemPrompt =
    "You build behavioral executive profiles from public data. Be specific, evidence-grounded, and avoid generic templates. Return strict JSON only.";

  const userPrompt = [
    `Executive: ${input.executive.name} (${input.executive.company})`,
    "Task: infer risk tolerance, priorities, communication style, objections, evidence expectations, pressure traits, and concise custom context tied to this executive.",
    "Use citations referencing source numbers [S1], [S2] etc. Citation objects should include sourceUrl plus snippet.",
    "Behavioral simulation only: never suggest identity impersonation.",
    "Output JSON keys exactly:",
    "riskTolerance, strategicPriorities, communicationStyle, typicalObjections, evidenceExpectations, pressureTraits, summary, citations, customContext, confidence",
    "Avoid generic lines like 'show quantified ROI' unless your evidence indicates this style.",
    "Sources:",
    digestedSources
  ].join("\n\n");

  const response = await requestStructuredJson({
    system: systemPrompt,
    user: userPrompt,
    schema: personaRawSchema,
    timeoutMs: 20000
  });

  if (!response) {
    return {
      ...fallback,
      mode: evidence.degradedMode ? "degraded" : "heuristic",
      evidence
    };
  }

  const normalized = normalizePersonaFromLlm({
    raw: response,
    fallbackProfile: fallback.profile,
    sources: input.sources
  });

  if (normalized.llmSignal < 2) {
    return {
      ...fallback,
      mode: evidence.degradedMode ? "degraded" : "heuristic",
      evidence
    };
  }

  const calibratedConfidence = Number(
    Math.min(
      0.99,
      Math.max(
        0.2,
        normalized.confidence * 0.55 + (evidence.evidenceScore / 100) * 0.45
      )
    ).toFixed(2)
  );

  const profile: ExecutivePersona["profile"] = {
    ...normalized.profile,
    summary: evidence.degradedMode
      ? `${normalized.profile.summary} Evidence is currently limited; behavior calibration is provisional.`
      : normalized.profile.summary,
    calibration: {
      degradedMode: evidence.degradedMode,
      evidenceScore: evidence.evidenceScore,
      sourceCoverage: evidence.sourceCoverage,
      missingEvidenceReasons: evidence.missingEvidenceReasons
    }
  };

  return {
    profile,
    confidence: calibratedConfidence,
    mode: evidence.degradedMode ? "degraded" : "llm",
    evidence
  };
}

function recentConversation(events: SessionEvent[]): string {
  return events
    .slice(-14)
    .map((event) => {
      const text = String(event.payload.text ?? "").trim();
      if (!text) return null;
      if (event.eventType === "user_turn") return `[User]: ${text}`;
      if (event.eventType === "ai_turn") return `[Executive]: ${text}`;
      if (event.eventType === "interrupt") return `[Executive interrupts]: ${text}`;
      return null;
    })
    .filter(Boolean)
    .join("\n");
}

function normalizeQuestionKey(question: string): string {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 90);
}

function extractQuestions(input: string): string[] {
  const matches = input.match(/[^?]+\?/g) ?? [];
  return matches.map((question) => question.trim()).filter(Boolean);
}

function recentQuestions(events: SessionEvent[]): string[] {
  return events
    .filter((event) => event.eventType === "ai_turn" || event.eventType === "interrupt")
    .slice(-12)
    .flatMap((event) => extractQuestions(String(event.payload.text ?? "")))
    .slice(-10);
}

function enforceExecutiveBrevity(message: string): string {
  const normalized = message.replace(/\s+/g, " ").trim();
  if (!normalized) return normalized;

  const sentences = normalized.match(/[^.!?]+[.!?]?/g) ?? [normalized];
  const limitedSentences = sentences.slice(0, 2).join(" ").trim();
  const words = limitedSentences.split(/\s+/).filter(Boolean);
  if (words.length <= 95) return limitedSentences;

  return `${words.slice(0, 95).join(" ")}...`;
}

export async function generateCoachingHint(input: {
  executiveResponse: string;
  userMessage: string;
  pressureLevel: number;
  executiveName?: string;
  topObjections?: string[];
}): Promise<string | null> {
  const nameClause = input.executiveName ? `You are coaching someone pitching to ${input.executiveName}. ` : "";
  const objectionsClause = input.topObjections && input.topObjections.length > 0
    ? `\nTheir known objections: ${input.topObjections.slice(0, 2).join("; ")}`
    : "";

  const result = await requestGemini({
    system:
      `${nameClause}You are a pitch coach. Return a single coaching hint (max 20 words) for what the presenter should address next. Be specific to the executive's concerns.`,
    user: `Executive said: "${truncate(input.executiveResponse, 200)}"\nPresenter said: "${truncate(input.userMessage, 200)}"\nPressure: ${input.pressureLevel}/5${objectionsClause}\nReturn JSON: { "hint": "..." }`,
    schema: hintSchema,
    timeoutMs: 1200
  });
  return result?.hint ?? null;
}

export async function generateExecutiveTurn(input: {
  userMessage: string;
  priorEvents: SessionEvent[];
  currentPressureLevel: number;
  persona?: ExecutivePersona;
  sessionContext: string;
  scenarioType?: string;
  userRole?: string;
  meetingPhase?: MeetingPhase;
  timeoutMs?: number;
}): Promise<{
  assistantMessage: string;
  interrupt?: string;
  pressureLevel: number;
  pressureReason?: string;
  mode: "llm" | "heuristic";
}> {
  const baseline = simulateTurn({
    userMessage: input.userMessage,
    priorEvents: input.priorEvents,
    currentPressureLevel: input.currentPressureLevel,
    persona: input.persona,
    sessionContext: input.sessionContext
  });

  const useOpenAI = hasOpenAIConfigured();
  const useGemini = !useOpenAI && hasGeminiConfigured();

  if (!useOpenAI && !useGemini) {
    return {
      ...baseline,
      mode: "heuristic"
    };
  }

  const profile = input.persona?.profile;
  const allPriorities = profile?.strategicPriorities ?? [];
  const allExpectations = profile?.evidenceExpectations ?? [];
  const blockedQuestions = recentQuestions(input.priorEvents);

  // Full persona-injected system prompt for GPT-4.1
  const systemPrompt = useOpenAI
    ? [
        `You are ${input.persona?.profile.summary ? input.persona.profile.summary.split(".")[0] : "a senior executive"}. Behavioral simulation only.`,
        "You have these characteristics:",
        `- Communication style: ${profile?.communicationStyle ?? "direct"}`,
        `- Risk tolerance: ${profile?.riskTolerance ?? "medium"}`,
        allPriorities.length > 0
          ? `- Strategic priorities: ${allPriorities.join("; ")}`
          : "",
        allExpectations.length > 0
          ? `- Evidence you require: ${allExpectations.join("; ")}`
          : "",
        profile?.customContext
          ? `- Custom context: ${truncate(profile.customContext, 500)}`
          : "",
        "",
        "CRITICAL RULES:",
        `- The pitch topic is: "${truncate(input.sessionContext, 300)}". ALL your questions and challenges MUST relate to this specific topic.`,
        "- Do NOT ask about revenue growth, market share, or other topics unless they directly relate to the pitch context above.",
        "- Challenge the specific claims the presenter is making. If they mention AI, challenge their AI approach. If they mention a product, challenge product-market fit.",
        "- React to what the presenter actually said in their last turn, not to generic business topics.",
        "Keep responses under 2 sentences. Be specific to this executive's lens.",
        "Return JSON with keys: assistantMessage, interrupt (optional string, only if you cut them off)."
      ].filter(Boolean).join("\n")
    : [
        "You are an executive simulation engine. Keep responses sharp, boardroom-like, and under 95 words. Behavioral simulation only; no voice or identity impersonation.",
        `CRITICAL: The pitch topic is "${truncate(input.sessionContext, 300)}". ALL responses must relate to this specific topic. Do NOT drift to unrelated business topics.`
      ].join("\n");

  const userPrompt = [
    `Pressure level (1-5): ${baseline.pressureLevel}`,
    input.meetingPhase ? `Meeting phase: ${input.meetingPhase}. ${phaseInstruction(input.meetingPhase)}` : "",
    `Session context: ${truncate(input.sessionContext, 1200)}`,
    input.scenarioType ? `Scenario type: ${input.scenarioType}` : "",
    input.userRole ? `Presenter role: ${input.userRole}` : "",
    !useOpenAI ? `Persona summary: ${profile?.summary ?? "Use a direct senior executive style."}` : "",
    !useOpenAI && allPriorities.length > 0
      ? `Active strategic priorities (use as lens): ${allPriorities.slice(0, 2).join("; ")}`
      : "",
    !useOpenAI && profile?.customContext
      ? `Custom context from user: ${truncate(profile.customContext, 400)}`
      : "",
    !useOpenAI ? `Evidence expectations: ${allExpectations.join("; ")}` : "",
    blockedQuestions.length > 0
      ? `Recent questions already asked (do not repeat verbatim): ${blockedQuestions.join(" | ")}`
      : "",
    `Recent conversation:\n${recentConversation(input.priorEvents) || "(none)"}`,
    `User turn: ${input.userMessage}`,
    "Challenge the specific claims from the user's last message. If they made a concrete claim, probe it. If they were vague, demand specifics.",
    "Advance to the next unresolved risk when possible. Write a fresh response — do not repeat prior wording.",
    useOpenAI ? "" : "Return JSON with keys: assistantMessage, interrupt (optional)."
  ].filter(Boolean).join("\n\n");

  const response = useOpenAI
    ? await requestOpenAI({
        system: systemPrompt,
        user: userPrompt,
        schema: turnSchema,
        timeoutMs: input.timeoutMs ?? 5000
      })
    : await requestStructuredJson({
        system: systemPrompt,
        user: userPrompt,
        schema: turnSchema,
        timeoutMs: input.timeoutMs ?? 3600
      });

  if (!response) {
    return {
      ...baseline,
      mode: "heuristic"
    };
  }

  const candidateMessage = enforceExecutiveBrevity(response.assistantMessage);
  const candidateQuestions = extractQuestions(candidateMessage).map(normalizeQuestionKey);
  const blockedKeys = new Set(blockedQuestions.map(normalizeQuestionKey));
  const repeatsBlocked = candidateQuestions.some((question) => blockedKeys.has(question));

  return {
    assistantMessage: repeatsBlocked
      ? enforceExecutiveBrevity(baseline.assistantMessage)
      : candidateMessage,
    interrupt: response.interrupt ?? baseline.interrupt,
    pressureLevel: baseline.pressureLevel,
    pressureReason: baseline.pressureReason,
    mode: "llm"
  };
}

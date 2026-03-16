/**
 * Multi-pass Gemini Flash extraction service.
 *
 * Runs four focused extraction passes in parallel, each targeting a specific
 * persona dimension. Each pass requires citations referencing source IDs.
 */

import { z } from "zod";
import { Executive, ExecutiveSource } from "@/lib/types/domain";

// ---------------------------------------------------------------------------
// Extraction result interfaces
// ---------------------------------------------------------------------------

export interface CommunicationStyleExtraction {
  style: "direct" | "analytical" | "collaborative";
  vocabulary: {
    frequentPhrases: string[];
    formalityLevel: number;
    technicalDensity: number;
    sentenceComplexity: "simple" | "moderate" | "complex";
  };
  conversationPatterns: {
    openingStyle: string;
    questioningStyle: string;
    redirectionTriggers: string[];
    closingPatterns: string[];
  };
  citations: Array<{ sourceId: string; snippet: string }>;
}

export interface StrategicPrioritiesExtraction {
  priorities: string[];
  evidenceExpectations: string[];
  riskTolerance: "low" | "medium" | "high";
  citations: Array<{ sourceId: string; snippet: string }>;
}

export interface BehavioralPatternsExtraction {
  typicalObjections: string[];
  pressureTraits: string[];
  emotionalTriggers: {
    positiveReactions: string[];
    negativeReactions: string[];
    neutralZones: string[];
  };
  citations: Array<{ sourceId: string; snippet: string }>;
}

export interface VocabularyExtraction {
  keyPhrases: string[];
  jargonPatterns: string[];
  rhetoricalDevices: string[];
  citations: Array<{ sourceId: string; snippet: string }>;
}

export interface ExtractionResults {
  communicationStyle: CommunicationStyleExtraction;
  strategicPriorities: StrategicPrioritiesExtraction;
  behavioralPatterns: BehavioralPatternsExtraction;
  vocabulary: VocabularyExtraction;
}

// ---------------------------------------------------------------------------
// Loose schema for Gemini JSON output validation
// ---------------------------------------------------------------------------

const looseSchema = z.record(z.unknown());

// ---------------------------------------------------------------------------
// Type coercion helpers
// ---------------------------------------------------------------------------

function toStrArr(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string" && x.length > 0);
  return [];
}

function toStr(v: unknown, fallback: string): string {
  return typeof v === "string" ? v : fallback;
}

function toNum(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v === "number" && Number.isFinite(v)) return Math.max(min, Math.min(max, v));
  return fallback;
}

function toCitations(v: unknown): Array<{ sourceId: string; snippet: string }> {
  if (!Array.isArray(v)) return [];
  return v
    .filter((c): c is Record<string, unknown> => c !== null && typeof c === "object")
    .filter((c) => typeof c.sourceId === "string" && typeof c.snippet === "string")
    .map((c) => ({ sourceId: c.sourceId as string, snippet: (c.snippet as string).slice(0, 260) }));
}

// ---------------------------------------------------------------------------
// Gemini Flash request helper (reuses project pattern)
// ---------------------------------------------------------------------------

const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

function hasGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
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

async function requestGeminiJson(input: {
  system: string;
  user: string;
  timeoutMs?: number;
}): Promise<Record<string, unknown> | null> {
  if (!hasGeminiConfigured()) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 15000);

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

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) return null;

    const raw = parseJsonObject(content);
    if (!raw) return null;

    const parsed = looseSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Source evidence formatting
// ---------------------------------------------------------------------------

function formatSourceEvidence(sources: ExecutiveSource[]): string {
  return sources
    .filter((s) => s.status === "ingested" && s.rawText)
    .map((s) => {
      const text = (s.rawText ?? "").slice(0, 4000);
      return `[SOURCE_ID: ${s.id}]\nTitle: ${s.title ?? s.url}\nType: ${s.sourceType}\n\n${text}`;
    })
    .join("\n\n---\n\n");
}

// ---------------------------------------------------------------------------
// Default extraction results
// ---------------------------------------------------------------------------

const DEFAULT_COMM_STYLE: CommunicationStyleExtraction = {
  style: "direct",
  vocabulary: { frequentPhrases: [], formalityLevel: 5, technicalDensity: 5, sentenceComplexity: "moderate" },
  conversationPatterns: { openingStyle: "", questioningStyle: "", redirectionTriggers: [], closingPatterns: [] },
  citations: []
};

const DEFAULT_STRATEGIC: StrategicPrioritiesExtraction = {
  priorities: [],
  evidenceExpectations: [],
  riskTolerance: "medium",
  citations: []
};

const DEFAULT_BEHAVIORAL: BehavioralPatternsExtraction = {
  typicalObjections: [],
  pressureTraits: [],
  emotionalTriggers: { positiveReactions: [], negativeReactions: [], neutralZones: [] },
  citations: []
};

const DEFAULT_VOCABULARY: VocabularyExtraction = {
  keyPhrases: [],
  jargonPatterns: [],
  rhetoricalDevices: [],
  citations: []
};

// ---------------------------------------------------------------------------
// Extraction pass functions
// ---------------------------------------------------------------------------

export async function extractCommunicationStyle(
  sources: ExecutiveSource[],
  executive: Executive
): Promise<CommunicationStyleExtraction> {
  const evidence = formatSourceEvidence(sources);

  const raw = await requestGeminiJson({
    system: "You are an expert behavioral analyst. Extract ONLY communication style dimensions from the provided evidence. Be precise and evidence-grounded. If evidence is insufficient for any field, return empty arrays or default values rather than inferring. Return strict JSON.",
    user: `Executive: ${executive.name} (${executive.company})

Extract communication style analysis:
1. Overall style: direct, analytical, or collaborative
2. Vocabulary patterns: frequent phrases they actually use, formality level (1-10), technical density (1-10), sentence complexity
3. Conversation patterns: how they open discussions, how they probe/challenge, what causes them to redirect, how they close
4. Citations: for each finding, reference the SOURCE_ID and include a relevant snippet

Evidence:
${evidence}

Return JSON with keys: style, vocabulary, conversationPatterns, citations`,
    timeoutMs: 20000
  });

  if (!raw) return DEFAULT_COMM_STYLE;

  const styleVal = toStr(raw.style, "direct");
  const validStyles = ["direct", "analytical", "collaborative"] as const;
  const style = validStyles.includes(styleVal as typeof validStyles[number])
    ? (styleVal as CommunicationStyleExtraction["style"])
    : "direct";

  const vocabRaw = (raw.vocabulary ?? {}) as Record<string, unknown>;
  const convRaw = (raw.conversationPatterns ?? {}) as Record<string, unknown>;

  const complexityVal = toStr(vocabRaw.sentenceComplexity, "moderate");
  const validComplexity = ["simple", "moderate", "complex"] as const;

  return {
    style,
    vocabulary: {
      frequentPhrases: toStrArr(vocabRaw.frequentPhrases),
      formalityLevel: toNum(vocabRaw.formalityLevel, 5, 1, 10),
      technicalDensity: toNum(vocabRaw.technicalDensity, 5, 1, 10),
      sentenceComplexity: validComplexity.includes(complexityVal as typeof validComplexity[number])
        ? (complexityVal as "simple" | "moderate" | "complex")
        : "moderate"
    },
    conversationPatterns: {
      openingStyle: toStr(convRaw.openingStyle, ""),
      questioningStyle: toStr(convRaw.questioningStyle, ""),
      redirectionTriggers: toStrArr(convRaw.redirectionTriggers),
      closingPatterns: toStrArr(convRaw.closingPatterns)
    },
    citations: toCitations(raw.citations)
  };
}

export async function extractStrategicPriorities(
  sources: ExecutiveSource[],
  executive: Executive
): Promise<StrategicPrioritiesExtraction> {
  const evidence = formatSourceEvidence(sources);

  const raw = await requestGeminiJson({
    system: "You are an expert strategic analyst. Extract ONLY strategic priorities, evidence expectations, and risk tolerance from the provided evidence. Be precise and evidence-grounded. If evidence is insufficient for any field, return empty arrays or null rather than inferring. Return strict JSON.",
    user: `Executive: ${executive.name} (${executive.company})

Extract strategic priorities analysis:
1. Strategic priorities: what this person cares about most (ranked by evidence strength)
2. Evidence expectations: what kind of proof/data they demand in proposals
3. Risk tolerance: low, medium, or high based on their track record and statements
4. Citations: for each finding, reference the SOURCE_ID and include a relevant snippet

Evidence:
${evidence}

Return JSON with keys: priorities, evidenceExpectations, riskTolerance, citations`,
    timeoutMs: 20000
  });

  if (!raw) return DEFAULT_STRATEGIC;

  const riskVal = toStr(raw.riskTolerance, "medium");
  const validRisk = ["low", "medium", "high"] as const;

  return {
    priorities: toStrArr(raw.priorities),
    evidenceExpectations: toStrArr(raw.evidenceExpectations),
    riskTolerance: validRisk.includes(riskVal as typeof validRisk[number])
      ? (riskVal as "low" | "medium" | "high")
      : "medium",
    citations: toCitations(raw.citations)
  };
}

export async function extractBehavioralPatterns(
  sources: ExecutiveSource[],
  executive: Executive
): Promise<BehavioralPatternsExtraction> {
  const evidence = formatSourceEvidence(sources);

  const raw = await requestGeminiJson({
    system: "You are an expert behavioral psychologist. Extract ONLY behavioral patterns from the provided evidence: typical objections, pressure traits, and emotional triggers. Be precise and evidence-grounded. If evidence is insufficient for any field, return empty arrays rather than inferring. Return strict JSON.",
    user: `Executive: ${executive.name} (${executive.company})

Extract behavioral patterns:
1. Typical objections: questions/challenges this person commonly raises in meetings
2. Pressure traits: how they escalate pressure when unsatisfied
3. Emotional triggers: what topics/approaches generate positive engagement, negative pushback, or indifference
4. Citations: for each finding, reference the SOURCE_ID and include a relevant snippet

Evidence:
${evidence}

Return JSON with keys: typicalObjections, pressureTraits, emotionalTriggers, citations`,
    timeoutMs: 20000
  });

  if (!raw) return DEFAULT_BEHAVIORAL;

  const emotRaw = (raw.emotionalTriggers ?? {}) as Record<string, unknown>;

  return {
    typicalObjections: toStrArr(raw.typicalObjections),
    pressureTraits: toStrArr(raw.pressureTraits),
    emotionalTriggers: {
      positiveReactions: toStrArr(emotRaw.positiveReactions),
      negativeReactions: toStrArr(emotRaw.negativeReactions),
      neutralZones: toStrArr(emotRaw.neutralZones)
    },
    citations: toCitations(raw.citations)
  };
}

export async function extractVocabularyFingerprint(
  sources: ExecutiveSource[],
  executive: Executive
): Promise<VocabularyExtraction> {
  const evidence = formatSourceEvidence(sources);

  const raw = await requestGeminiJson({
    system: "You are a linguistic analysis expert. Extract ONLY vocabulary patterns from the provided evidence: key phrases, industry jargon, and rhetorical devices this person uses. Be precise and evidence-grounded. If evidence is insufficient for any field, return empty arrays rather than inferring. Return strict JSON.",
    user: `Executive: ${executive.name} (${executive.company})

Extract vocabulary fingerprint:
1. Key phrases: actual phrases and expressions this person repeatedly uses
2. Jargon patterns: industry-specific or company-specific terminology they favor
3. Rhetorical devices: patterns like metaphors, analogies, data-first arguments, etc.
4. Citations: for each finding, reference the SOURCE_ID and include a relevant snippet

Evidence:
${evidence}

Return JSON with keys: keyPhrases, jargonPatterns, rhetoricalDevices, citations`,
    timeoutMs: 20000
  });

  if (!raw) return DEFAULT_VOCABULARY;

  return {
    keyPhrases: toStrArr(raw.keyPhrases),
    jargonPatterns: toStrArr(raw.jargonPatterns),
    rhetoricalDevices: toStrArr(raw.rhetoricalDevices),
    citations: toCitations(raw.citations)
  };
}

// ---------------------------------------------------------------------------
// Combined extraction runner
// ---------------------------------------------------------------------------

export async function runExtractionPasses(
  sources: ExecutiveSource[],
  executive: Executive
): Promise<ExtractionResults> {
  const [communicationStyle, strategicPriorities, behavioralPatterns, vocabulary] =
    await Promise.all([
      extractCommunicationStyle(sources, executive),
      extractStrategicPriorities(sources, executive),
      extractBehavioralPatterns(sources, executive),
      extractVocabularyFingerprint(sources, executive)
    ]);

  return {
    communicationStyle,
    strategicPriorities,
    behavioralPatterns,
    vocabulary
  };
}

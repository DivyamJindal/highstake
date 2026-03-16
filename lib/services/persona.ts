import { Executive, ExecutiveSource, PersonaProfile } from "@/lib/types/domain";
import { countKeywordHits, truncate } from "@/lib/utils/text";

const RISK_LOW = ["compliance", "governance", "risk", "control", "regulation"];
const RISK_HIGH = ["bold", "aggressive", "disrupt", "speed", "moonshot", "leap"];

const PRIORITY_MAP: Array<{ key: string; labels: string[] }> = [
  { key: "Revenue and market growth", labels: ["revenue", "market share", "sales growth"] },
  { key: "Operational efficiency", labels: ["efficiency", "cost reduction", "margin", "productivity"] },
  { key: "AI transformation", labels: ["ai", "automation", "model", "genai"] },
  { key: "Customer outcomes", labels: ["customer", "retention", "experience", "nps"] },
  { key: "Risk and compliance", labels: ["security", "compliance", "regulatory", "trust"] }
];

/** Minimum number of sources with substantial text for LLM synthesis */
const MIN_SOURCES_FOR_LLM = 3;
/** Minimum chars per source to count as "substantial" */
const MIN_CHARS_PER_SOURCE = 500;

export interface PersonaEvidenceStats {
  ingestedCount: number;
  trustedCount: number;
  sourceDiversity: number;
  totalChars: number;
  sourceCoverage: number;
  evidenceScore: number;
  degradedMode: boolean;
  missingEvidenceReasons: string[];
  confidenceLevel: "high" | "medium" | "low";
}

function combineSourceText(sources: ExecutiveSource[]): string {
  return sources
    .map((source) => source.rawText ?? "")
    .join(" ")
    .toLowerCase();
}

export function computePersonaEvidenceStats(sources: ExecutiveSource[]): PersonaEvidenceStats {
  const ingested = sources.filter((source) => source.status === "ingested" && source.rawText);
  const trustedCount = ingested.filter((source) => source.metadata.trusted).length;
  const sourceDiversity = new Set(ingested.map((source) => source.sourceType)).size;
  const totalChars = ingested.reduce((sum, source) => sum + (source.rawText?.length ?? 0), 0);

  const sourceCoverage = Number(Math.min(1, ingested.length / 10).toFixed(2));

  const evidenceScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        ingested.length * 12 +
          trustedCount * 8 +
          sourceDiversity * 12 +
          Math.min(totalChars / 1700, 42)
      )
    )
  );

  const missingEvidenceReasons: string[] = [];
  if (ingested.length < 3) {
    missingEvidenceReasons.push("Too few ingested sources. Add more interviews, talks, or articles.");
  }
  if (sourceDiversity < 2) {
    missingEvidenceReasons.push("Low source diversity. Need multiple source types for realism.");
  }
  if (totalChars < 4500) {
    missingEvidenceReasons.push("Insufficient extracted text volume for high-confidence persona synthesis.");
  }

  const degradedMode = evidenceScore < 55 || ingested.length < 3;

  // Confidence level mapping:
  // HIGH: evidenceScore >= 70 AND sourceDiversity >= 3 AND not degraded
  // MEDIUM: evidenceScore >= 40 OR sourceDiversity >= 2
  // LOW: everything else
  let confidenceLevel: "high" | "medium" | "low";
  if (evidenceScore >= 70 && sourceDiversity >= 3 && !degradedMode) {
    confidenceLevel = "high";
  } else if (evidenceScore >= 40 || sourceDiversity >= 2) {
    confidenceLevel = "medium";
  } else {
    confidenceLevel = "low";
  }

  return {
    ingestedCount: ingested.length,
    trustedCount,
    sourceDiversity,
    totalChars,
    sourceCoverage,
    evidenceScore,
    degradedMode,
    missingEvidenceReasons,
    confidenceLevel
  };
}

function inferRiskTolerance(corpus: string): PersonaProfile["riskTolerance"] {
  const lowHits = countKeywordHits(corpus, RISK_LOW);
  const highHits = countKeywordHits(corpus, RISK_HIGH);

  if (highHits - lowHits >= 2) return "high";
  if (lowHits - highHits >= 2) return "low";
  return "medium";
}

function inferCommunicationStyle(corpus: string): PersonaProfile["communicationStyle"] {
  const directHits = countKeywordHits(corpus, ["direct", "bottom line", "decisive", "clear"]);
  const analyticalHits = countKeywordHits(corpus, ["data", "evidence", "model", "analysis"]);
  const collaborativeHits = countKeywordHits(corpus, ["team", "collaboration", "alignment", "partnership"]);

  const max = Math.max(directHits, analyticalHits, collaborativeHits);
  if (max === analyticalHits) return "analytical";
  if (max === collaborativeHits) return "collaborative";
  return "direct";
}

function inferPriorities(corpus: string): string[] {
  return PRIORITY_MAP.map((entry) => ({
    key: entry.key,
    score: countKeywordHits(corpus, entry.labels)
  }))
    .sort((a, b) => b.score - a.score)
    .filter((entry) => entry.score > 0)
    .slice(0, 4)
    .map((entry) => entry.key);
}

function inferObjections(
  risk: PersonaProfile["riskTolerance"],
  priorities: string[]
): string[] {
  const topPriority = priorities[0] ?? "your proposed initiative";
  const base = [
    `Walk me through the specific metrics that prove ${topPriority} will deliver measurable impact.`,
    "What is the downside scenario if execution slips by two quarters?",
    "Which assumptions in your plan are least reliable, and how will you de-risk them?"
  ];

  if (risk === "low") {
    base.push("How do you control governance and regulatory exposure while scaling?");
  }

  if (risk === "high") {
    base.push("If the upside is real, why is this pace aggressive enough?");
  }

  return base;
}

function inferEvidenceExpectations(style: PersonaProfile["communicationStyle"]): string[] {
  const base = [
    "Use baseline vs target metrics",
    "Name accountable owners and timelines",
    "Quantify cost and risk exposure"
  ];

  if (style === "analytical") {
    base.push("Bring scenario modeling and sensitivity bounds");
  }

  if (style === "direct") {
    base.push("Lead with decision recommendation in one sentence");
  }

  return base;
}

function inferPressureTraits(risk: PersonaProfile["riskTolerance"]): string[] {
  const traits = [
    "Interrupts when claims are vague",
    "Pushes for implementation details"
  ];

  if (risk === "low") {
    traits.push("Escalates on risk mitigation gaps");
  } else if (risk === "high") {
    traits.push("Escalates on weak ambition or slow timelines");
  } else {
    traits.push("Escalates when tradeoffs are not explicit");
  }

  return traits;
}

function buildCitations(sources: ExecutiveSource[]): PersonaProfile["citations"] {
  return sources
    .filter((source) => source.rawText)
    .slice(0, 6)
    .map((source) => ({
      sourceId: source.id,
      snippet: truncate(source.rawText ?? "", 220)
    }));
}

function inferEvidenceHighlights(input: {
  sources: ExecutiveSource[];
  executiveName: string;
  company: string;
}): string[] {
  const nameTokens = input.executiveName
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 4);
  const companyTokens = input.company
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 3);

  const candidates = input.sources
    .filter((source) => source.status === "ingested")
    .map((source) => {
      const title = cleanHeadline(source.title ?? "");
      const corpus = `${title} ${source.rawText ?? ""}`.toLowerCase();
      const hits =
        nameTokens.filter((token) => corpus.includes(token)).length +
        companyTokens.filter((token) => corpus.includes(token)).length;

      return {
        title,
        hits,
        quality: source.metadata.qualityScore
      };
    })
    .filter((row) => row.title.length > 0)
    .sort((a, b) => b.hits * 2 + b.quality - (a.hits * 2 + a.quality));

  const unique = new Set<string>();
  const highlights: string[] = [];

  for (const row of candidates) {
    const normalized = row.title.toLowerCase();
    if (unique.has(normalized)) continue;
    unique.add(normalized);
    highlights.push(row.title);
    if (highlights.length >= 3) break;
  }

  return highlights;
}

function cleanHeadline(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/- youtube$/i, "")
    .replace(/\|\s*linkedin$/i, "")
    .trim();
}

// ---------------------------------------------------------------------------
// Heuristic fallback (original implementation, preserved)
// ---------------------------------------------------------------------------

export function synthesizePersonaProfileHeuristic(input: {
  executive: Executive;
  sources: ExecutiveSource[];
}): { profile: PersonaProfile; confidence: number; evidence: PersonaEvidenceStats } {
  const ingested = input.sources.filter((source) => source.status === "ingested" && source.rawText);
  const corpus = combineSourceText(ingested);
  const evidence = computePersonaEvidenceStats(input.sources);

  const riskTolerance = inferRiskTolerance(corpus);
  const communicationStyle = inferCommunicationStyle(corpus);
  const strategicPriorities = inferPriorities(corpus);

  const summarySuffix = evidence.degradedMode
    ? "Evidence is limited; behavior calibration is provisional."
    : "Behavior calibration is grounded in current public evidence.";
  const highlights = inferEvidenceHighlights({
    sources: ingested,
    executiveName: input.executive.name,
    company: input.executive.company
  });
  const highlightText =
    highlights.length > 0 ? `Evidence signals: ${highlights.join("; ")}.` : "";

  const profile: PersonaProfile = {
    riskTolerance,
    strategicPriorities: strategicPriorities.length
      ? strategicPriorities
      : ["Strategic execution", "Measurable business impact"],
    communicationStyle,
    typicalObjections: inferObjections(
      riskTolerance,
      strategicPriorities.length
        ? strategicPriorities
        : ["Strategic execution", "Measurable business impact"]
    ),
    evidenceExpectations: inferEvidenceExpectations(communicationStyle),
    pressureTraits: inferPressureTraits(riskTolerance),
    summary: `${input.executive.name} appears ${communicationStyle} with ${riskTolerance} risk tolerance, focused on ${
      strategicPriorities[0] ?? "strategic execution"
    }. ${highlightText} ${summarySuffix}`.trim(),
    citations: buildCitations(ingested),
    calibration: {
      degradedMode: evidence.degradedMode,
      evidenceScore: evidence.evidenceScore,
      sourceCoverage: evidence.sourceCoverage,
      missingEvidenceReasons: evidence.missingEvidenceReasons
    }
  };

  const confidence = Number(
    (0.2 + evidence.sourceCoverage * 0.4 + Math.min(evidence.evidenceScore / 100, 1) * 0.4).toFixed(2)
  );

  return { profile, confidence, evidence };
}

// ---------------------------------------------------------------------------
// Multi-pass synthesis pipeline (primary path)
// ---------------------------------------------------------------------------

/**
 * Primary persona synthesis function.
 *
 * Pipeline:
 *  1. Check minimum evidence threshold
 *  2. Run Gemini Flash extraction passes (communication style, priorities, behavior, vocabulary)
 *  3. Synthesize via Claude Opus (with full raw evidence context)
 *  4. Fall back to heuristic if LLM unavailable
 *  5. Enforce citation quality
 *  6. Compute confidence indicator
 */
export async function synthesizePersonaProfile(input: {
  executive: Executive;
  sources: ExecutiveSource[];
}): Promise<{
  profile: PersonaProfile;
  confidence: number;
  evidence: PersonaEvidenceStats;
  modelVersion: string;
}> {
  const evidence = computePersonaEvidenceStats(input.sources);
  const ingested = input.sources.filter(
    (source) => source.status === "ingested" && source.rawText
  );

  // Check minimum evidence threshold: at least 3 sources with > 500 chars each
  const substantialSources = ingested.filter(
    (source) => (source.rawText?.length ?? 0) >= MIN_CHARS_PER_SOURCE
  );
  const belowThreshold = substantialSources.length < MIN_SOURCES_FOR_LLM;

  if (belowThreshold) {
    // Below minimum -- use heuristic with degradedMode
    const heuristic = synthesizePersonaProfileHeuristic(input);
    const profile: PersonaProfile = {
      ...heuristic.profile,
      calibration: {
        degradedMode: true,
        evidenceScore: evidence.evidenceScore,
        sourceCoverage: evidence.sourceCoverage,
        missingEvidenceReasons: [
          ...evidence.missingEvidenceReasons,
          ...(substantialSources.length < MIN_SOURCES_FOR_LLM
            ? [`Only ${substantialSources.length} source(s) with 500+ characters. Need at least ${MIN_SOURCES_FOR_LLM}.`]
            : [])
        ]
      }
    };
    return {
      profile,
      confidence: heuristic.confidence,
      evidence: { ...evidence, degradedMode: true, confidenceLevel: "low" },
      modelVersion: "heuristic-fallback-v1"
    };
  }

  // Run extraction passes
  let extractions;
  try {
    const { runExtractionPasses } = await import("@/lib/services/extraction");
    extractions = await runExtractionPasses(ingested, input.executive);
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[persona] extraction passes failed:", err instanceof Error ? err.message : err);
    }
    extractions = null;
  }

  if (!extractions) {
    // Extraction failed -- fall back to heuristic
    const heuristic = synthesizePersonaProfileHeuristic(input);
    return {
      ...heuristic,
      modelVersion: "heuristic-fallback-v1"
    };
  }

  // Concatenate raw evidence for Claude Opus context
  const rawEvidence = ingested
    .map((s) => `[SOURCE_ID: ${s.id}]\n${s.rawText ?? ""}`)
    .join("\n\n---\n\n");

  // Attempt Claude Opus synthesis
  let claudeProfile: PersonaProfile | null = null;
  try {
    const { synthesizePersonaWithClaude } = await import("@/lib/services/llm");
    claudeProfile = await synthesizePersonaWithClaude({
      executive: input.executive,
      extractions,
      rawEvidence,
      existingProfile: undefined
    });
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[persona] Claude synthesis failed:", err instanceof Error ? err.message : err);
    }
  }

  // If Claude failed, build profile from extraction results + heuristic
  if (!claudeProfile) {
    const heuristic = synthesizePersonaProfileHeuristic(input);
    const mergedProfile = mergeExtractionsIntoProfile(heuristic.profile, extractions);
    const validatedProfile = enforceCitationQuality(mergedProfile, input.sources);

    return {
      profile: {
        ...validatedProfile,
        calibration: {
          degradedMode: evidence.degradedMode,
          evidenceScore: evidence.evidenceScore,
          sourceCoverage: evidence.sourceCoverage,
          missingEvidenceReasons: evidence.missingEvidenceReasons
        }
      },
      confidence: heuristic.confidence,
      evidence,
      modelVersion: "extraction-only-v1"
    };
  }

  // Enforce citation quality on Claude's output
  const validatedProfile = enforceCitationQuality(claudeProfile, input.sources);

  // Check citation quality -- warn if citations empty despite sufficient sources
  if (validatedProfile.citations.length === 0 && ingested.length >= 3) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[persona] Claude synthesis returned no valid citations despite sufficient sources");
    }
  }

  // Set calibration
  const finalProfile: PersonaProfile = {
    ...validatedProfile,
    calibration: {
      degradedMode: evidence.degradedMode,
      evidenceScore: evidence.evidenceScore,
      sourceCoverage: evidence.sourceCoverage,
      missingEvidenceReasons: evidence.missingEvidenceReasons
    }
  };

  const confidence = Number(
    (0.2 + evidence.sourceCoverage * 0.4 + Math.min(evidence.evidenceScore / 100, 1) * 0.4).toFixed(2)
  );

  return {
    profile: finalProfile,
    confidence,
    evidence,
    modelVersion: "multi-pass-v1"
  };
}

// ---------------------------------------------------------------------------
// Helpers for merging extraction results into a profile
// ---------------------------------------------------------------------------

function mergeExtractionsIntoProfile(
  base: PersonaProfile,
  extractions: Awaited<ReturnType<typeof import("@/lib/services/extraction").runExtractionPasses>>
): PersonaProfile {
  const cs = extractions.communicationStyle;
  const sp = extractions.strategicPriorities;
  const bp = extractions.behavioralPatterns;
  const voc = extractions.vocabulary;

  // Merge citations from all extraction passes
  const allCitations = [
    ...cs.citations,
    ...sp.citations,
    ...bp.citations,
    ...voc.citations
  ];

  return {
    ...base,
    communicationStyle: cs.style || base.communicationStyle,
    riskTolerance: sp.riskTolerance || base.riskTolerance,
    strategicPriorities: sp.priorities.length > 0 ? sp.priorities : base.strategicPriorities,
    evidenceExpectations: sp.evidenceExpectations.length > 0 ? sp.evidenceExpectations : base.evidenceExpectations,
    typicalObjections: bp.typicalObjections.length > 0 ? bp.typicalObjections : base.typicalObjections,
    pressureTraits: bp.pressureTraits.length > 0 ? bp.pressureTraits : base.pressureTraits,
    citations: allCitations.length > 0 ? allCitations : base.citations,
    vocabularyFingerprint: cs.vocabulary.frequentPhrases.length > 0 || voc.keyPhrases.length > 0
      ? {
          frequentPhrases: [...cs.vocabulary.frequentPhrases, ...voc.keyPhrases].slice(0, 15),
          formalityLevel: cs.vocabulary.formalityLevel,
          technicalDensity: cs.vocabulary.technicalDensity,
          sentenceComplexity: cs.vocabulary.sentenceComplexity
        }
      : undefined,
    conversationPatterns: cs.conversationPatterns.openingStyle
      ? cs.conversationPatterns
      : undefined,
    emotionalTriggers: bp.emotionalTriggers.positiveReactions.length > 0 ||
      bp.emotionalTriggers.negativeReactions.length > 0
      ? bp.emotionalTriggers
      : undefined
  };
}

// ---------------------------------------------------------------------------
// Citation quality enforcement
// ---------------------------------------------------------------------------

function enforceCitationQuality(
  profile: PersonaProfile,
  sources: ExecutiveSource[]
): PersonaProfile {
  const validSourceIds = new Set(sources.map((s) => s.id));

  const validCitations = profile.citations.filter(
    (c) => validSourceIds.has(c.sourceId) && c.snippet.length >= 8
  );

  return {
    ...profile,
    citations: validCitations
  };
}

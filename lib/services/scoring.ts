import { ExecutivePersona, PitchSession, SessionEvent, SessionReport, ScoreRationale } from "@/lib/types/domain";
import { containsQuantSignal, VAGUE_PATTERNS } from "@/lib/utils/text";

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function extractUserTurns(events: SessionEvent[]): string[] {
  return events
    .filter((event) => event.eventType === "user_turn")
    .map((event) => String(event.payload.text ?? ""));
}

function extractInterruptCount(events: SessionEvent[]): number {
  return events.filter((event) => event.eventType === "interrupt").length;
}

// --- Text analysis helpers ---

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "have", "are",
  "was", "were", "been", "will", "would", "could", "should", "into", "about",
  "their", "they", "what", "when", "where", "which", "how", "not", "all",
  "each", "every", "both", "more", "most", "other", "some", "such", "than",
  "too", "very", "can", "just", "also", "need", "like", "make", "take"
]);

// VAGUE_PATTERNS imported from @/lib/utils/text

export function extractKeywords(phrase: string): string[] {
  return phrase
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w));
}

export function topicAddressed(allUserText: string, topic: string): boolean {
  const keywords = extractKeywords(topic);
  if (keywords.length === 0) return false;
  const threshold = Math.max(1, Math.ceil(keywords.length * 0.3));
  let hits = 0;
  for (const kw of keywords) {
    if (allUserText.includes(kw)) hits++;
  }
  return hits >= threshold;
}

function vagueRatio(userTurns: string[]): number {
  if (userTurns.length === 0) return 0;
  const vagueCount = userTurns.filter((turn) =>
    VAGUE_PATTERNS.some((p) => p.test(turn))
  ).length;
  return vagueCount / userTurns.length;
}

// --- Dynamic findings ---

function buildDynamicFindings(input: {
  userTurns: string[];
  interruptCount: number;
  quantifiedRatio: number;
  persona?: ExecutivePersona;
}): {
  strengths: string[];
  vulnerabilities: string[];
  missingEvidence: string[];
  blindSpots: string[];
} {
  const { userTurns, interruptCount, quantifiedRatio, persona } = input;
  const allText = userTurns.join(" ").toLowerCase();
  const vague = vagueRatio(userTurns);

  // --- Strengths ---
  const strengths: string[] = [];

  if (quantifiedRatio > 0.6) {
    strengths.push(
      "Strong quantified evidence — over 60% of responses included metrics, timelines, or ROI data."
    );
  } else if (quantifiedRatio > 0.3) {
    strengths.push(
      "Good use of data in some responses, with metrics or timelines appearing in roughly a third of turns."
    );
  }

  if (persona) {
    const covered = persona.profile.strategicPriorities.filter((p) =>
      topicAddressed(allText, p)
    );
    if (covered.length > 0) {
      const label =
        covered.length === 1
          ? `"${covered[0]}"`
          : `${covered.length} of ${persona.profile.strategicPriorities.length} strategic priorities`;
      strengths.push(
        `Addressed ${label}, showing awareness of what matters to this executive.`
      );
    }

    const handledObjections = persona.profile.typicalObjections.filter((o) =>
      topicAddressed(allText, o)
    );
    if (handledObjections.length > 0) {
      strengths.push(
        `Pre-handled ${handledObjections.length} likely objection${handledObjections.length > 1 ? "s" : ""} before they were raised.`
      );
    }

    if (
      persona.profile.communicationStyle === "analytical" &&
      quantifiedRatio > 0.4
    ) {
      strengths.push(
        "Data-driven framing aligned well with this executive's analytical communication style."
      );
    } else if (
      persona.profile.communicationStyle === "direct" &&
      vague < 0.2
    ) {
      strengths.push(
        "Communicated with directness and clarity, matching this executive's preferred style."
      );
    } else if (
      persona.profile.communicationStyle === "collaborative" &&
      interruptCount <= 1
    ) {
      strengths.push(
        "Maintained a collaborative tone with minimal friction, fitting this executive's style."
      );
    }
  }

  if (interruptCount === 0 && userTurns.length >= 3) {
    strengths.push(
      "Maintained clarity throughout — no interruptions triggered across all turns."
    );
  }

  if (strengths.length === 0) {
    strengths.push(
      "Completed the session and engaged with the executive's challenges."
    );
  }

  // --- Vulnerabilities ---
  const vulnerabilities: string[] = [];

  if (quantifiedRatio < 0.3) {
    vulnerabilities.push(
      `Only ${Math.round(quantifiedRatio * 100)}% of responses contained concrete metrics — executives expect hard numbers in every answer.`
    );
  }

  if (vague > 0.4) {
    vulnerabilities.push(
      `${Math.round(vague * 100)}% of turns used vague language ("maybe", "soon", "probably") — replace with specifics.`
    );
  }

  if (interruptCount >= 3) {
    vulnerabilities.push(
      `Triggered ${interruptCount} interruptions, indicating repeated gaps in evidence or clarity.`
    );
  }

  if (persona) {
    const missed = persona.profile.typicalObjections.filter(
      (o) => !topicAddressed(allText, o)
    );
    if (missed.length > 0) {
      vulnerabilities.push(
        `Did not address ${missed.length} likely objection${missed.length > 1 ? "s" : ""}: "${missed[0]}".`
      );
    }
  }

  if (vulnerabilities.length === 0) {
    vulnerabilities.push(
      "No major weaknesses detected — consider adding more specificity to strengthen the pitch."
    );
  }

  // --- Missing Evidence ---
  const missingEvidence: string[] = [];

  if (persona) {
    const missedEvidence = persona.profile.evidenceExpectations.filter(
      (e) => !topicAddressed(allText, e)
    );
    for (const item of missedEvidence.slice(0, 4)) {
      missingEvidence.push(item);
    }
  }

  if (quantifiedRatio < 0.2) {
    missingEvidence.push("Baseline metrics before and after the proposed intervention");
  }
  if (!/payback|roi|return.*invest/i.test(allText)) {
    missingEvidence.push("Expected payback period or ROI projection");
  }
  if (!/owner|accountab|responsible/i.test(allText)) {
    missingEvidence.push("Named execution owner with clear accountability");
  }
  if (!/timeline|milestone|quarter|deadline/i.test(allText)) {
    missingEvidence.push("Concrete timeline with quarterly milestones");
  }
  if (!/risk|downside|failure|fallback/i.test(allText)) {
    missingEvidence.push("Downside scenario and mitigation plan");
  }

  const uniqueMissing = [...new Set(missingEvidence)].slice(0, 5);
  if (uniqueMissing.length === 0) {
    uniqueMissing.push(
      "Consider adding case studies or third-party validation to strengthen credibility."
    );
  }

  // --- Blind Spots ---
  const blindSpots: string[] = [];

  if (persona) {
    const missedPriorities = persona.profile.strategicPriorities.filter(
      (p) => !topicAddressed(allText, p)
    );
    for (const priority of missedPriorities.slice(0, 3)) {
      blindSpots.push(`Strategic priority not addressed: "${priority}"`);
    }

    const missedTraits = (persona.profile.pressureTraits ?? []).filter(
      (t) => !topicAddressed(allText, t)
    );
    for (const trait of missedTraits.slice(0, 2)) {
      blindSpots.push(`Executive pressure point not addressed: "${trait}"`);
    }
  }

  if (!/regulat|compliance|governance|legal/i.test(allText)) {
    blindSpots.push("Regulatory and compliance implications not addressed");
  }
  if (!/adopt|change.?manage|training|onboard/i.test(allText)) {
    blindSpots.push("Adoption risk and change management not discussed");
  }
  if (!/compet|market.*position|differenti/i.test(allText)) {
    blindSpots.push("Competitive positioning or market differentiation not mentioned");
  }

  const uniqueBlindSpots = [...new Set(blindSpots)].slice(0, 5);
  if (uniqueBlindSpots.length === 0) {
    uniqueBlindSpots.push(
      "Good coverage — verify that second-order risks are also addressed."
    );
  }

  return {
    strengths: strengths.slice(0, 4),
    vulnerabilities: vulnerabilities.slice(0, 4),
    missingEvidence: uniqueMissing,
    blindSpots: uniqueBlindSpots
  };
}

// --- Dynamic recommendations ---

function buildDynamicRecommendations(input: {
  findings: ReturnType<typeof buildDynamicFindings>;
  quantifiedRatio: number;
  interruptCount: number;
  persona?: ExecutivePersona;
}): string[] {
  const { findings, quantifiedRatio, interruptCount, persona } = input;
  const recommendations: string[] = [];

  if (findings.missingEvidence.length > 0) {
    recommendations.push(
      `Prepare hard data for: ${findings.missingEvidence.slice(0, 2).join(" and ")}.`
    );
  }

  if (quantifiedRatio < 0.4) {
    recommendations.push(
      "Anchor each key claim with a specific metric, owner, and timeline."
    );
  }

  if (interruptCount >= 2) {
    recommendations.push(
      "Pre-answer the top objections with data and mitigation paths to reduce pushback."
    );
  }

  if (findings.blindSpots.length >= 2) {
    const labels = findings.blindSpots
      .slice(0, 2)
      .map((b) =>
        b
          .replace(/^Strategic priority not addressed:\s*/i, "")
          .replace(/^Executive pressure point not addressed:\s*/i, "")
          .replace(/^"/g, "")
          .replace(/"$/g, "")
      );
    recommendations.push(`Address uncovered areas: ${labels.join("; ")}.`);
  }

  if (persona?.profile.communicationStyle === "analytical" && quantifiedRatio < 0.5) {
    recommendations.push(
      "This executive favors analytical rigor — lead with data, models, and scenario analysis."
    );
  } else if (persona?.profile.communicationStyle === "direct") {
    recommendations.push(
      "Open with a one-line decision recommendation and target outcome — this executive values directness."
    );
  }

  if (recommendations.length < 2) {
    recommendations.push(
      "Structure each response as: recommendation, evidence, timeline, risk mitigation."
    );
  }

  return recommendations.slice(0, 4);
}

// --- Style alignment (computed, not hardcoded) ---

function computeStyleAlignment(input: {
  userTurns: string[];
  quantifiedRatio: number;
  interruptCount: number;
  persona?: ExecutivePersona;
}): number {
  if (!input.persona) return 70;

  const style = input.persona.profile.communicationStyle;
  const vague = vagueRatio(input.userTurns);
  let alignment = 55;

  switch (style) {
    case "analytical":
      alignment += input.quantifiedRatio * 30;
      alignment -= vague * 20;
      break;
    case "direct":
      alignment -= vague * 25;
      alignment += input.interruptCount === 0 ? 15 : -input.interruptCount * 5;
      {
        const avgLen =
          input.userTurns.reduce((s, t) => s + t.length, 0) /
          Math.max(1, input.userTurns.length);
        alignment += avgLen < 200 ? 15 : avgLen < 400 ? 5 : -5;
      }
      break;
    case "collaborative":
      alignment += Math.min(20, input.userTurns.length * 3);
      alignment -= input.interruptCount * 8;
      alignment += (1 - vague) * 10;
      break;
  }

  return clampScore(alignment);
}

// --- Main report generation ---

export function generateReport(input: {
  session: PitchSession;
  events: SessionEvent[];
  persona?: ExecutivePersona;
}): Omit<SessionReport, "id" | "generatedAt"> {
  const userTurns = extractUserTurns(input.events);
  const interruptCount = extractInterruptCount(input.events);

  // Minimum transcript threshold — without real data, scores are meaningless
  const hasTranscript = userTurns.length >= 2;

  const quantifiedTurns = userTurns.filter((turn) => containsQuantSignal(turn)).length;
  const quantifiedRatio = userTurns.length ? quantifiedTurns / userTurns.length : 0;
  const vague = vagueRatio(userTurns);
  const allText = userTurns.join(" ").toLowerCase();

  // Topic coverage ratios for scoring
  const priorities = input.persona?.profile.strategicPriorities ?? [];
  const objections = input.persona?.profile.typicalObjections ?? [];
  const evidenceExpectations = input.persona?.profile.evidenceExpectations ?? [];

  const priorityCoverage =
    priorities.length > 0
      ? priorities.filter((p) => topicAddressed(allText, p)).length / priorities.length
      : 0.5;
  const objectionCoverage =
    objections.length > 0
      ? objections.filter((o) => topicAddressed(allText, o)).length / objections.length
      : 0.5;
  const evidenceCoverage =
    evidenceExpectations.length > 0
      ? evidenceExpectations.filter((e) => topicAddressed(allText, e)).length /
        evidenceExpectations.length
      : 0.5;

  // When transcript is missing/insufficient, all scores are 0
  // This prevents fake-looking numbers from empty sessions
  const clarity = hasTranscript ? clampScore(
    50 +
      (1 - vague) * 25 -
      interruptCount * 7 +
      quantifiedRatio * 15 +
      (userTurns.length >= 3 ? 10 : 0)
  ) : 0;
  const persuasion = hasTranscript ? clampScore(
    45 +
      quantifiedRatio * 25 +
      priorityCoverage * 15 -
      interruptCount * 5 +
      (vague < 0.2 ? 10 : 0)
  ) : 0;
  const evidenceDepth = hasTranscript ? clampScore(
    30 +
      quantifiedRatio * 35 +
      evidenceCoverage * 20 +
      (userTurns.length >= 5 ? 10 : 0) +
      (interruptCount === 0 ? 5 : 0)
  ) : 0;
  const objectionHandling = hasTranscript ? clampScore(
    40 +
      objectionCoverage * 25 -
      interruptCount * 6 +
      quantifiedRatio * 10 +
      (userTurns.length >= 4 ? 10 : 0)
  ) : 0;
  const executiveReadiness = hasTranscript ? clampScore(
    clarity * 0.25 + persuasion * 0.3 + evidenceDepth * 0.2 + objectionHandling * 0.25
  ) : 0;

  const findings = buildDynamicFindings({
    userTurns,
    interruptCount,
    quantifiedRatio,
    persona: input.persona
  });

  const recommendations = buildDynamicRecommendations({
    findings,
    quantifiedRatio,
    interruptCount,
    persona: input.persona
  });

  const personaConfidence = Number((input.persona?.confidence ?? 0.5).toFixed(2));
  const transcriptConfidence = Number(
    Math.min(1, userTurns.length / 10 + (interruptCount > 0 ? 0.05 : 0)).toFixed(2)
  );
  const sourceCoverage = Number(
    Math.min(1, (input.persona?.profile.citations.length ?? 0) / 6).toFixed(2)
  );
  const overallConfidence = Number(
    (
      personaConfidence * 0.4 +
      transcriptConfidence * 0.35 +
      sourceCoverage * 0.25
    ).toFixed(2)
  );

  const styleAlignment = computeStyleAlignment({
    userTurns,
    quantifiedRatio,
    interruptCount,
    persona: input.persona
  });

  const explainability = {
    method: "deterministic_scoring_v3",
    factors: [
      {
        metric: "Quantified Response Ratio",
        value: Number((quantifiedRatio * 100).toFixed(1)),
        impact: "higher persuasion and evidence depth",
        rationale:
          "Turns with metrics and time bounds generally withstand executive scrutiny."
      },
      {
        metric: "Interrupt Frequency",
        value: interruptCount,
        impact: "reduces clarity and objection handling",
        rationale:
          "Frequent interruptions indicate unresolved ambiguity or weak support."
      },
      {
        metric: "Persona Style Alignment",
        value: styleAlignment,
        impact: "supports executive readiness",
        rationale:
          "Alignment with expected communication style improves decision confidence."
      },
      {
        metric: "Strategic Priority Coverage",
        value: Number((priorityCoverage * 100).toFixed(1)),
        impact: "boosts persuasion and readiness",
        rationale:
          "Addressing the executive's known priorities increases pitch relevance."
      },
      {
        metric: "Vague Language Ratio",
        value: Number((vague * 100).toFixed(1)),
        impact: "reduces clarity and persuasion",
        rationale:
          "Hedge words erode executive confidence in the presenter's conviction."
      }
    ],
    notes: [
      ...(hasTranscript
        ? ["Scores are calibrated for rehearsal feedback, not hiring or personnel decisions."]
        : ["INSUFFICIENT DATA: No transcript captured. All scores are 0. Ensure your microphone is working and speech is being captured during the call."]),
      "Low-source persona confidence can reduce reliability of objection realism."
    ]
  };

  return {
    sessionId: input.session.id,
    scores: {
      clarity,
      persuasion,
      evidenceDepth,
      objectionHandling,
      executiveReadiness
    },
    findings,
    recommendations,
    explainability,
    confidence: {
      persona: personaConfidence,
      transcript: transcriptConfidence,
      sourceCoverage,
      overall: overallConfidence
    },
    generatedBy: {
      scoringModel: "deterministic_scoring_v3",
      suggestionModel: process.env.GEMINI_MODEL || undefined
    }
  };
}

// ---------------------------------------------------------------------------
// Score rationale generation
// ---------------------------------------------------------------------------

function findFactor(
  factors: NonNullable<SessionReport["explainability"]>["factors"],
  metric: string
): number | undefined {
  const f = factors.find((item) => item.metric === metric);
  return f?.value;
}

export function generateScoreRationales(input: {
  scores: SessionReport["scores"];
  explainability: SessionReport["explainability"];
  findings: SessionReport["findings"];
  persona?: ExecutivePersona;
}): ScoreRationale[] {
  const { scores, explainability, findings } = input;
  const factors = explainability?.factors ?? [];

  const quantRatio = findFactor(factors, "Quantified Response Ratio") ?? 0;
  const interruptFreq = findFactor(factors, "Interrupt Frequency") ?? 0;
  const priorityCoverage = findFactor(factors, "Strategic Priority Coverage") ?? 0;
  const vagueRatio = findFactor(factors, "Vague Language Ratio") ?? 0;

  const rationales: ScoreRationale[] = [];

  // Clarity
  {
    const parts: string[] = [];
    if (vagueRatio > 0) {
      parts.push(`${vagueRatio}% of turns used hedge language`);
    }
    if (interruptFreq > 0) {
      parts.push(`${interruptFreq} interruption${interruptFreq > 1 ? "s were" : " was"} triggered`);
    }
    if (parts.length === 0) {
      parts.push("responses were clear and specific throughout");
    }
    const connector = scores.clarity >= 70 ? ", maintaining strong clarity" : ", reducing clarity";
    rationales.push({
      dimension: "clarity",
      score: scores.clarity,
      rationale: `Your responses: ${parts.join(" and ")}${connector}.`
    });
  }

  // Persuasion
  {
    const parts: string[] = [];
    parts.push(`${quantRatio}% of responses included metrics`);
    if (priorityCoverage > 0) {
      parts.push(`you addressed ${priorityCoverage}% of strategic priorities`);
    }
    const quality = scores.persuasion >= 70 ? "building a compelling case" : "leaving room to strengthen your argument";
    rationales.push({
      dimension: "persuasion",
      score: scores.persuasion,
      rationale: `${parts.join(", and ")} -- ${quality}.`
    });
  }

  // Evidence Depth
  {
    const parts: string[] = [];
    parts.push(`${quantRatio}% of turns contained hard data`);
    const evidenceGaps = findings.missingEvidence.length;
    if (evidenceGaps > 0) {
      parts.push(`${evidenceGaps} evidence gap${evidenceGaps > 1 ? "s remain" : " remains"}`);
    }
    const quality = scores.evidenceDepth >= 70 ? "demonstrating solid preparation" : "indicating more data is needed";
    rationales.push({
      dimension: "evidenceDepth",
      score: scores.evidenceDepth,
      rationale: `${parts.join(", and ")} -- ${quality}.`
    });
  }

  // Objection Handling
  {
    const objectionsMissed = findings.vulnerabilities.filter((v) =>
      /objection|address/i.test(v)
    ).length;
    const parts: string[] = [];
    if (objectionsMissed > 0) {
      parts.push(`${objectionsMissed} likely objection${objectionsMissed > 1 ? "s were" : " was"} not pre-addressed`);
    } else {
      parts.push("key objections were pre-addressed");
    }
    if (interruptFreq > 0) {
      parts.push(`${interruptFreq} interruption${interruptFreq > 1 ? "s" : ""} indicate${interruptFreq === 1 ? "s" : ""} remaining gaps`);
    }
    const quality = scores.objectionHandling >= 70 ? "showing strong preparedness" : "suggesting more rehearsal on pushback scenarios";
    rationales.push({
      dimension: "objectionHandling",
      score: scores.objectionHandling,
      rationale: `${parts.join(". ")} -- ${quality}.`
    });
  }

  // Executive Readiness (composite)
  {
    const dims = (Object.entries(scores) as [string, number][])
      .filter(([k]) => k !== "executiveReadiness");
    const topContributor = dims.sort((a, b) => b[1] - a[1])[0];
    const topDetractor = dims.sort((a, b) => a[1] - b[1])[0];

    rationales.push({
      dimension: "executiveReadiness",
      score: scores.executiveReadiness,
      rationale: `Composite score driven by ${topContributor[0]} (${topContributor[1]}/100) as your strongest area and ${topDetractor[0]} (${topDetractor[1]}/100) as the primary area for improvement.`
    });
  }

  return rationales;
}

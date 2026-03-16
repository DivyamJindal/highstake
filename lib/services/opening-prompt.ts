import { Difficulty, Executive, ExecutivePersona, ScenarioType } from "@/lib/types/domain";
import { truncate } from "@/lib/utils/text";

function stripCitations(value: string | undefined): string {
  return (value ?? "").replace(/\[S\d+(?:,\s*S\d+)*\]/g, "").trim();
}

function scenarioInstruction(scenario?: ScenarioType): string {
  if (scenario === "sales_pitch") {
    return "This is a sales pitch. Challenge product-market fit, differentiation, pricing, and adoption risk.";
  }
  if (scenario === "internal_proposal") {
    return "This is an internal proposal. Challenge feasibility, resource ownership, timeline, and org alignment.";
  }
  return "This is a board/investor presentation. Challenge ROI, governance, risk controls, and capital allocation.";
}

function compact(value: string | undefined): string {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function toneByStyle(style: ExecutivePersona["profile"]["communicationStyle"] | undefined): string {
  if (style === "analytical") {
    return "Lead with baseline, target, and quantified payback.";
  }
  if (style === "collaborative") {
    return "Lead with decision, cross-functional ownership, and execution cadence.";
  }
  return "Lead with one-line recommendation and concrete business impact.";
}

function riskPrompt(risk: ExecutivePersona["profile"]["riskTolerance"] | undefined): string {
  if (risk === "low") {
    return "I will challenge governance, downside risk, and control plans.";
  }
  if (risk === "high") {
    return "I will challenge speed, ambition, and scale assumptions.";
  }
  return "I will challenge tradeoffs, sequencing, and execution realism.";
}

export function buildExecutiveGreeting(input: {
  executive: Executive;
  contextText: string;
  scenarioType?: ScenarioType;
  userRole?: string;
}): string {
  const firstName = input.executive.name.split(/\s+/)[0];
  const context = truncate(compact(input.contextText), 120);
  const roleClause = input.userRole ? ` I understand you're presenting as ${input.userRole}.` : "";

  return `${firstName} here. We're here to discuss ${context || "your proposal"}.${roleClause} I've had a chance to review the brief — walk me through what you're actually proposing. What's the core ask, and why now?`;
}

export function buildExecutiveOpeningPrompt(input: {
  executive: Executive;
  contextText: string;
  persona?: ExecutivePersona;
  scenarioType?: ScenarioType;
  userRole?: string;
  difficulty?: Difficulty;
}): string {
  const priority = stripCitations(compact(input.persona?.profile.strategicPriorities?.[0])) || "business outcome";
  const objection =
    stripCitations(compact(input.persona?.profile.typicalObjections?.[0])) ||
    "What measurable outcome do you expect in the first two quarters?";
  const evidenceBar =
    stripCitations(compact(input.persona?.profile.evidenceExpectations?.[0])) ||
    "Quantify ROI, owner, timeline, and risk mitigation.";
  const context = truncate(compact(input.contextText), 500);

  const difficultyTone =
    input.difficulty === "easy"
      ? "Start with a warm, open-ended question."
      : input.difficulty === "hard"
        ? "Start with a pointed, specific challenge."
        : "";

  return [
    `I am ${input.executive.name} at ${input.executive.company}.`,
    scenarioInstruction(input.scenarioType),
    input.userRole ? `The presenter is a ${input.userRole}.` : "",
    `Pitch context: ${context}.`,
    `Priority lens: ${priority}.`,
    toneByStyle(input.persona?.profile.communicationStyle),
    riskPrompt(input.persona?.profile.riskTolerance),
    `Start now. ${objection} ${evidenceBar}`,
    difficultyTone
  ]
    .filter(Boolean)
    .join(" ");
}

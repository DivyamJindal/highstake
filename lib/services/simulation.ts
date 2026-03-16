import { ExecutivePersona, SessionEvent } from "@/lib/types/domain";
import { containsQuantSignal, VAGUE_PATTERNS } from "@/lib/utils/text";

export interface SimulationOutput {
  interrupt?: string;
  assistantMessage: string;
  pressureLevel: number;
  pressureReason?: string;
}

function vaguenessScore(input: string): number {
  return VAGUE_PATTERNS.reduce((acc, pattern) => (pattern.test(input) ? acc + 1 : acc), 0);
}

function normalizePressure(level: number): number {
  return Math.min(5, Math.max(1, level));
}

function objectionKey(text: string): string {
  const normalized = text.toLowerCase();
  if (/(roi|payback|return|capital)/.test(normalized)) return "roi";
  if (/(risk|governance|regulat|compliance|security)/.test(normalized)) return "risk";
  if (/(timeline|quarter|milestone|cadence|deadline)/.test(normalized)) return "timeline";
  if (/(owner|team|execution|adoption|rollout)/.test(normalized)) return "execution";
  return normalized.replace(/[^a-z0-9]+/g, " ").trim().slice(0, 40);
}

function recentObjectionKeys(events: SessionEvent[]): Set<string> {
  const recentAiTurns = events
    .filter((event) => event.eventType === "ai_turn")
    .slice(-5)
    .map((event) => String(event.payload.text ?? ""))
    .filter(Boolean);

  return new Set(recentAiTurns.map(objectionKey));
}

function contextualObjections(sessionContext: string | undefined): string[] {
  if (!sessionContext || sessionContext.trim().length < 10) return [];
  const ctx = sessionContext.toLowerCase();
  const objections: string[] = [];

  // Generate objections relevant to what the user is actually pitching about
  objections.push(
    `Walk me through the specific metrics that prove this will work — what does success look like in 90 days?`
  );
  objections.push(
    `Who owns execution on this, and what happens if they miss the first milestone?`
  );

  if (/(ai|machine learning|automation|model|genai|llm|platform)/i.test(ctx)) {
    objections.push("What's the build-vs-buy analysis here, and why is your approach better than what's already on the market?");
    objections.push("How do you handle data quality and model reliability at scale?");
  }
  if (/(saas|subscription|pricing|revenue|sales)/i.test(ctx)) {
    objections.push("What's your unit economics breakdown — CAC, LTV, and payback period?");
    objections.push("How does churn risk factor into your projections?");
  }
  if (/(security|compliance|governance|risk|regulatory)/i.test(ctx)) {
    objections.push("What regulatory exposure are we taking on, and how do you mitigate it?");
  }
  if (/(partnership|integration|ecosystem)/i.test(ctx)) {
    objections.push("What happens if the partnership falls through — what's plan B?");
  }

  objections.push("What's the biggest assumption in your plan, and what breaks if it's wrong?");
  return objections;
}

function chooseObjection(
  persona: ExecutivePersona | undefined,
  pressureLevel: number,
  usedRecently: Set<string>,
  sessionContext?: string
): string {
  const personaObjections = persona?.profile.typicalObjections ?? [];
  const contextObjections = contextualObjections(sessionContext);

  // Prefer context-derived objections when persona objections look generic
  const objections = personaObjections.length >= 2
    ? [...personaObjections, ...contextObjections]
    : contextObjections.length > 0
      ? contextObjections
      : [
          "Walk me through the specific metrics that prove this will work.",
          "Who owns execution, and what happens when timelines slip?"
        ];

  const ranked = objections.slice(pressureLevel >= 4 ? 0 : 1).concat(objections.slice(0, pressureLevel >= 4 ? objections.length : 1));
  const firstFresh = ranked.find((candidate) => !usedRecently.has(objectionKey(candidate)));
  if (firstFresh) return firstFresh;

  return objections[(pressureLevel - 1) % objections.length];
}

const OPENINGS_BY_STYLE: Record<string, string[]> = {
  direct: [
    "This is still too soft for a board-level decision.",
    "I need sharper framing before I can back this.",
    "You haven't earned a yes yet — the argument is incomplete.",
    "Stop selling. Start proving.",
    "My board will reject this in its current form."
  ],
  analytical: [
    "Your narrative is directionally fine, but the model is incomplete.",
    "The logic has gaps — show me the numbers behind the claim.",
    "I need to see the sensitivity analysis before I commit.",
    "Interesting thesis, but the supporting data is thin.",
    "Walk me through the failure scenarios you've stress-tested."
  ],
  collaborative: [
    "I can work with this direction, but the decision logic is not ready.",
    "I want to support this — help me build the case internally.",
    "We're aligned on intent, but the proof points need work.",
    "My team will ask me tough questions — arm me with better data.",
    "Good start. Now make it bulletproof so I can champion it."
  ]
};

function pickOpening(
  style: string,
  pressureLevel: number,
  priorEvents: SessionEvent[]
): string {
  const pool = OPENINGS_BY_STYLE[style] ?? OPENINGS_BY_STYLE.direct;
  const recentOpenings = priorEvents
    .filter((e) => e.eventType === "ai_turn")
    .slice(-3)
    .map((e) => String(e.payload.text ?? "").split(".")[0] + ".");

  // Prefer high-pressure openers when pressure is high
  const startIdx = pressureLevel >= 4 ? 2 : 0;
  const candidates = [...pool.slice(startIdx), ...pool.slice(0, startIdx)];
  const fresh = candidates.find((c) => !recentOpenings.some((r) => r.includes(c.slice(0, 20))));
  return fresh ?? candidates[0];
}

// Response templates by pressure tier — rotated to avoid repetition
const RESPONSE_TEMPLATES: Record<string, ((opening: string, objection: string, firstName?: string) => string)[]> = {
  low: [
    (o, obj) => `${o} Before we move ahead, answer this in one line: ${obj}`,
    (o, obj) => `${o} Help me understand one thing: ${obj}`,
    (o, obj) => `${o} Walk me through this briefly: ${obj}`,
    (o, obj) => `${o} I want to get behind this, but first: ${obj}`
  ],
  mid: [
    (o, obj) => `${o} Before I can approve, answer this in one line: ${obj}`,
    (o, obj) => `${o} I need more than direction — be specific: ${obj}`,
    (o, obj) => `${o} My team will push back unless you answer: ${obj}`,
    (o, obj, name) => name ? `${o} ${name}, you're losing me. Address this: ${obj}` : `${o} You're losing me. Address this: ${obj}`
  ],
  high: [
    (o, obj) => `${o} I need a concrete answer now: ${obj}`,
    (o, obj, name) => name ? `${o} ${name}, that's not enough. Show me proof: ${obj}` : `${o} That's not enough. Show me proof: ${obj}`,
    (o, obj) => `${o} Last chance to convince me: ${obj}`,
    (o, obj) => `${o} I will not approve without a clear answer: ${obj}`
  ]
};

function pickTemplate(
  tier: "low" | "mid" | "high",
  priorEvents: SessionEvent[]
): (opening: string, objection: string, firstName?: string) => string {
  const pool = RESPONSE_TEMPLATES[tier];
  const recentTexts = priorEvents
    .filter((e) => e.eventType === "ai_turn")
    .slice(-3)
    .map((e) => String(e.payload.text ?? ""));

  // Pick the first template whose output fragment isn't in recent responses
  const signaturePhrases = [
    "Before we move ahead", "Help me understand", "Walk me through", "I want to get behind",
    "Before I can approve", "I need more than direction", "My team will push back", "You're losing me",
    "I need a concrete answer", "that's not enough", "Last chance", "I will not approve"
  ];
  const poolStart = tier === "low" ? 0 : tier === "mid" ? 4 : 8;
  for (let i = 0; i < pool.length; i++) {
    const sig = signaturePhrases[poolStart + i];
    if (sig && !recentTexts.some((t) => t.includes(sig))) return pool[i];
  }
  return pool[0];
}

// Interrupt pools by trigger type, with persona-style variants
const INTERRUPTS_VAGUE: Record<string, string[]> = {
  direct: [
    "Stop. That is vague. Give me explicit numbers and timeline.",
    "No. 'Soon' and 'maybe' don't cut it. Numbers. Now.",
    "I don't fund adjectives. Give me a figure.",
    "Vague language kills credibility. Restate with specifics.",
    "That tells me nothing actionable. Try again with data."
  ],
  analytical: [
    "Stop. That is vague. Give me explicit numbers and timeline.",
    "I can't model 'significant' — give me the actual figure.",
    "Where's the variance range? I need bounds, not buzzwords.",
    "Imprecise. Quantify the claim or withdraw it.",
    "That's a hypothesis, not evidence. Show me the model."
  ],
  collaborative: [
    "Stop. That is vague. Give me explicit numbers and timeline.",
    "Help me help you — give me something concrete to work with.",
    "I want to champion this, but 'probably' won't survive the board.",
    "Let's tighten this together — what are the real numbers?",
    "I need specifics to sell this internally. Try again."
  ]
};

const INTERRUPTS_METRICS: Record<string, string[]> = {
  direct: [
    "Pause. I do not hear ROI, payback, or execution milestones yet.",
    "Numbers. Now. I'm not hearing any.",
    "Where is the financial case? I see none.",
    "No metrics, no deal. Give me the unit economics.",
    "I need payback period and margins. Start there."
  ],
  analytical: [
    "Pause. I do not hear ROI, payback, or execution milestones yet.",
    "Where's the sensitivity analysis? I need the financial model.",
    "No NPV, no IRR, no discussion. Bring the numbers.",
    "I'm waiting for the quantitative framework. Where is it?",
    "The absence of data is itself a data point. Fix it."
  ],
  collaborative: [
    "Pause. I do not hear ROI, payback, or execution milestones yet.",
    "Let's pause — can you walk me through the financial picture?",
    "I need something quantifiable to take back to my team.",
    "The intent is clear but the numbers aren't. Help me see them.",
    "My finance team will ask for ROI first. What do we tell them?"
  ]
};

function pickInterrupt(
  pool: string[],
  priorEvents: SessionEvent[]
): string {
  const recentInterrupts = priorEvents
    .filter((e) => e.eventType === "interrupt")
    .slice(-3)
    .map((e) => String(e.payload.text ?? ""));

  const fresh = pool.find((i) => !recentInterrupts.some((r) => r === i));
  return fresh ?? pool[0];
}

function buildExecutiveResponse(input: {
  userMessage: string;
  pressureLevel: number;
  objection: string;
  persona?: ExecutivePersona;
  priorEvents: SessionEvent[];
}): string {
  const style = input.persona?.profile.communicationStyle ?? "direct";
  const opening = pickOpening(style, input.pressureLevel, input.priorEvents);
  const firstName: string | undefined = undefined; // Name not on persona type; templates degrade gracefully

  const tier: "low" | "mid" | "high" =
    input.pressureLevel >= 4 ? "high" : input.pressureLevel >= 3 ? "mid" : "low";
  const template = pickTemplate(tier, input.priorEvents);
  return template(opening, input.objection, firstName);
}

export function simulateTurn(input: {
  userMessage: string;
  priorEvents: SessionEvent[];
  currentPressureLevel: number;
  persona?: ExecutivePersona;
  sessionContext?: string;
}): SimulationOutput {
  const vagueScore = vaguenessScore(input.userMessage);
  const hasQuantSignal = containsQuantSignal(input.userMessage);

  let pressureLevel = input.currentPressureLevel;
  let pressureReason: string | undefined;
  let interrupt: string | undefined;

  const style = input.persona?.profile.communicationStyle ?? "direct";

  if (vagueScore > 0) {
    pressureLevel += 1;
    pressureReason = "vague_claims";
    const vaguePool = INTERRUPTS_VAGUE[style] ?? INTERRUPTS_VAGUE.direct;
    interrupt = pickInterrupt(vaguePool, input.priorEvents);
  }

  if (!hasQuantSignal) {
    pressureLevel += 1;
    pressureReason = pressureReason ?? "missing_metrics";
    if (!interrupt) {
      const metricsPool = INTERRUPTS_METRICS[style] ?? INTERRUPTS_METRICS.direct;
      interrupt = pickInterrupt(metricsPool, input.priorEvents);
    }
  }

  const recentInterrupts = input.priorEvents
    .slice(-6)
    .filter((event) => event.eventType === "interrupt").length;

  if (recentInterrupts >= 2 && pressureLevel < 5) {
    pressureLevel += 1;
    pressureReason = pressureReason ?? "repeated_gaps";
  }

  pressureLevel = normalizePressure(pressureLevel);
  const objection = chooseObjection(
    input.persona,
    pressureLevel,
    recentObjectionKeys(input.priorEvents),
    input.sessionContext
  );

  return {
    interrupt,
    assistantMessage: buildExecutiveResponse({
      userMessage: input.userMessage,
      pressureLevel,
      objection,
      persona: input.persona,
      priorEvents: input.priorEvents
    }),
    pressureLevel,
    pressureReason
  };
}

import { describe, expect, it } from "vitest";
import { simulateTurn } from "@/lib/services/simulation";
import { ExecutivePersona, SessionEvent } from "@/lib/types/domain";

describe("simulateTurn", () => {
  it("escalates pressure on vague non-quantified response", () => {
    const result = simulateTurn({
      userMessage: "We will probably improve things soon.",
      priorEvents: [],
      currentPressureLevel: 1
    });

    expect(result.pressureLevel).toBeGreaterThan(1);
    expect(result.interrupt).toBeTruthy();
  });

  it("keeps lower pressure when quantified", () => {
    const result = simulateTurn({
      userMessage: "We target $8M savings over 12 months with a 16% margin lift.",
      priorEvents: [],
      currentPressureLevel: 2
    });

    expect(result.pressureLevel).toBeLessThanOrEqual(2);
  });

  it("caps pressure at 5", () => {
    const result = simulateTurn({
      userMessage: "Maybe soon probably etc later kind of we think.",
      priorEvents: [],
      currentPressureLevel: 5
    });
    expect(result.pressureLevel).toBeLessThanOrEqual(5);
  });

  it("uses persona objections when provided", () => {
    const persona: ExecutivePersona = {
      id: "p1",
      executiveId: "e1",
      version: 1,
      confidence: 0.8,
      generatedAt: new Date().toISOString(),
      profile: {
        riskTolerance: "low",
        strategicPriorities: ["Risk and compliance"],
        communicationStyle: "analytical",
        typicalObjections: [
          "How does this comply with governance standards?",
          "What is the regulatory risk exposure?"
        ],
        evidenceExpectations: ["Quantify risk mitigation"],
        pressureTraits: ["Interrupts on vague claims"],
        summary: "Test persona",
        citations: []
      }
    };

    const result = simulateTurn({
      userMessage: "We will probably do something soon.",
      priorEvents: [],
      currentPressureLevel: 1,
      persona
    });

    // Should reference one of the persona's objections
    const matchesPersonaObjection = persona.profile.typicalObjections.some(
      (obj) => result.assistantMessage.includes(obj)
    );
    expect(matchesPersonaObjection).toBe(true);
  });

  it("uses fallback objections without persona", () => {
    const result = simulateTurn({
      userMessage: "We think maybe later.",
      priorEvents: [],
      currentPressureLevel: 1
    });

    // Fallback objections contain "metrics" or "execution" or "timelines"
    const hasFallback =
      result.assistantMessage.includes("metrics") ||
      result.assistantMessage.includes("execution") ||
      result.assistantMessage.includes("timelines");
    expect(hasFallback).toBe(true);
  });

  it("rotates objections to avoid recent repeats", () => {
    const persona: ExecutivePersona = {
      id: "p1",
      executiveId: "e1",
      version: 1,
      confidence: 0.8,
      generatedAt: new Date().toISOString(),
      profile: {
        riskTolerance: "medium",
        strategicPriorities: ["Revenue growth"],
        communicationStyle: "direct",
        typicalObjections: [
          "Show me the ROI payback period.",
          "What happens when the timeline slips by two quarters?",
          "Who owns execution and adoption rollout?"
        ],
        evidenceExpectations: ["Quantify everything"],
        pressureTraits: ["Pushes for details"],
        summary: "Test",
        citations: []
      }
    };

    // Simulate prior events where the first objection was already used
    const priorEvents: SessionEvent[] = [
      {
        id: "ev_1",
        sessionId: "s1",
        eventType: "ai_turn",
        payload: { text: "Show me the ROI payback period." },
        timestamp: new Date().toISOString()
      }
    ];

    const result = simulateTurn({
      userMessage: "We think maybe soon.",
      priorEvents,
      currentPressureLevel: 2,
      persona
    });

    // Should NOT repeat the exact ROI objection that was recently used
    expect(result.assistantMessage).not.toContain(
      "Show me the ROI payback period."
    );
  });

  it("uses high-pressure framing at level >= 4", () => {
    const result = simulateTurn({
      userMessage: "Maybe we think soon.",
      priorEvents: [],
      currentPressureLevel: 4
    });

    expect(result.assistantMessage).toContain("I need a concrete answer now");
  });

  it("uses low-pressure framing at level < 4", () => {
    const result = simulateTurn({
      userMessage: "We target $5M in 6 months.", // quantified, low vagueness
      priorEvents: [],
      currentPressureLevel: 1
    });

    // Level stays low, so should use "Before we move ahead" or lower-pressure framing
    // No "I need a concrete answer now"
    if (result.pressureLevel < 4) {
      expect(result.assistantMessage).not.toContain(
        "I need a concrete answer now"
      );
    }
  });

  it("communication style affects response opening", () => {
    const analyticalPersona: ExecutivePersona = {
      id: "p_an",
      executiveId: "e1",
      version: 1,
      confidence: 0.8,
      generatedAt: new Date().toISOString(),
      profile: {
        riskTolerance: "medium",
        strategicPriorities: ["AI transformation"],
        communicationStyle: "analytical",
        typicalObjections: ["Show data"],
        evidenceExpectations: ["Bring numbers"],
        pressureTraits: ["Detail oriented"],
        summary: "Analytical",
        citations: []
      }
    };

    const directPersona: ExecutivePersona = {
      ...analyticalPersona,
      id: "p_dr",
      profile: {
        ...analyticalPersona.profile,
        communicationStyle: "direct"
      }
    };

    const analyticalResult = simulateTurn({
      userMessage: "Maybe soon probably.",
      priorEvents: [],
      currentPressureLevel: 1,
      persona: analyticalPersona
    });

    const directResult = simulateTurn({
      userMessage: "Maybe soon probably.",
      priorEvents: [],
      currentPressureLevel: 1,
      persona: directPersona
    });

    // Analytical opening should differ from direct opening
    expect(analyticalResult.assistantMessage).not.toBe(
      directResult.assistantMessage
    );
  });

  it("repeated interrupts escalate pressure", () => {
    const recentInterrupts: SessionEvent[] = Array.from(
      { length: 3 },
      (_, i) => ({
        id: `int_${i}`,
        sessionId: "s1",
        eventType: "interrupt" as const,
        payload: {},
        timestamp: new Date().toISOString()
      })
    );

    const result = simulateTurn({
      userMessage: "Maybe later probably.",
      priorEvents: recentInterrupts,
      currentPressureLevel: 2
    });

    // With 3 recent interrupts and vague message, pressure should go up significantly
    expect(result.pressureLevel).toBeGreaterThan(2);
  });

  it("different personas produce different messages", () => {
    const personaA: ExecutivePersona = {
      id: "pA",
      executiveId: "e1",
      version: 1,
      confidence: 0.8,
      generatedAt: new Date().toISOString(),
      profile: {
        riskTolerance: "low",
        strategicPriorities: ["Risk and compliance"],
        communicationStyle: "analytical",
        typicalObjections: [
          "How do you control governance exposure?",
          "What compliance steps are planned?"
        ],
        evidenceExpectations: ["Scenario modeling"],
        pressureTraits: ["Interrupts on vague claims"],
        summary: "Analytical low risk",
        citations: []
      }
    };

    const personaB: ExecutivePersona = {
      id: "pB",
      executiveId: "e2",
      version: 1,
      confidence: 0.8,
      generatedAt: new Date().toISOString(),
      profile: {
        riskTolerance: "high",
        strategicPriorities: ["Revenue growth"],
        communicationStyle: "direct",
        typicalObjections: [
          "Why isn't this more aggressive?",
          "Where is the market capture plan?"
        ],
        evidenceExpectations: ["Lead with bottom line"],
        pressureTraits: ["Pushes for speed"],
        summary: "Direct high risk",
        citations: []
      }
    };

    const resultA = simulateTurn({
      userMessage: "We think maybe soon.",
      priorEvents: [],
      currentPressureLevel: 2,
      persona: personaA
    });

    const resultB = simulateTurn({
      userMessage: "We think maybe soon.",
      priorEvents: [],
      currentPressureLevel: 2,
      persona: personaB
    });

    expect(resultA.assistantMessage).not.toBe(resultB.assistantMessage);
  });
});

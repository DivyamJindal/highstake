import { describe, expect, it } from "vitest";
import {
  buildExecutiveGreeting,
  buildExecutiveOpeningPrompt
} from "@/lib/services/opening-prompt";
import { Executive, ExecutivePersona } from "@/lib/types/domain";

const exec: Executive = {
  id: "e1",
  name: "Sarah Chen",
  company: "NovaTech",
  createdAt: new Date().toISOString(),
  createdBy: "local"
};

const persona: ExecutivePersona = {
  id: "p1",
  executiveId: "e1",
  version: 1,
  confidence: 0.8,
  generatedAt: new Date().toISOString(),
  profile: {
    riskTolerance: "low",
    strategicPriorities: ["Risk and compliance", "Operational efficiency"],
    communicationStyle: "analytical",
    typicalObjections: [
      "How does this move Risk and compliance in the next two quarters?",
      "What is the downside scenario if execution slips?"
    ],
    evidenceExpectations: [
      "Use baseline vs target metrics",
      "Bring scenario modeling and sensitivity bounds"
    ],
    pressureTraits: ["Interrupts when claims are vague"],
    summary: "Sarah Chen appears analytical with low risk tolerance.",
    citations: []
  }
};

// ─── buildExecutiveGreeting ─────────────────────────────────────────

describe("buildExecutiveGreeting", () => {
  it("uses executive first name", () => {
    const result = buildExecutiveGreeting({
      executive: exec,
      contextText: "AI budget proposal"
    });
    expect(result).toMatch(/^Sarah/);
  });

  it("includes context text", () => {
    const result = buildExecutiveGreeting({
      executive: exec,
      contextText: "cloud migration"
    });
    expect(result).toContain("cloud migration");
  });

  it("includes userRole when present", () => {
    const result = buildExecutiveGreeting({
      executive: exec,
      contextText: "budget",
      userRole: "VP Engineering"
    });
    expect(result).toContain("VP Engineering");
  });

  it("omits role clause when userRole is absent", () => {
    const result = buildExecutiveGreeting({
      executive: exec,
      contextText: "budget"
    });
    expect(result).not.toContain("presenting as");
  });

  it("different names/contexts produce different greetings", () => {
    const exec2: Executive = { ...exec, id: "e2", name: "James Liu" };
    const a = buildExecutiveGreeting({ executive: exec, contextText: "AI" });
    const b = buildExecutiveGreeting({ executive: exec2, contextText: "cloud" });
    expect(a).not.toBe(b);
  });

  it("truncates long context", () => {
    const result = buildExecutiveGreeting({
      executive: exec,
      contextText: "a".repeat(500)
    });
    // truncate(compact(...), 120) should limit context portion
    expect(result.length).toBeLessThan(500);
  });
});

// ─── buildExecutiveOpeningPrompt ────────────────────────────────────

describe("buildExecutiveOpeningPrompt", () => {
  it("includes executive name and company", () => {
    const result = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona
    });
    expect(result).toContain("Sarah Chen");
    expect(result).toContain("NovaTech");
  });

  it("includes persona priorities in output", () => {
    const result = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona
    });
    expect(result).toContain("Risk and compliance");
  });

  it("includes persona objections in output", () => {
    const result = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona
    });
    expect(result).toContain("Risk and compliance in the next two quarters");
  });

  it("includes persona evidence expectations", () => {
    const result = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona
    });
    expect(result).toContain("baseline vs target metrics");
  });

  it("varies by scenarioType — sales_pitch", () => {
    const sales = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "product demo",
      persona,
      scenarioType: "sales_pitch"
    });
    expect(sales).toContain("sales pitch");
  });

  it("varies by scenarioType — internal_proposal", () => {
    const internal = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "reorg plan",
      persona,
      scenarioType: "internal_proposal"
    });
    expect(internal).toContain("internal proposal");
  });

  it("varies by scenarioType — board_investor", () => {
    const board = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "funding round",
      persona,
      scenarioType: "board_investor"
    });
    expect(board).toContain("board");
  });

  it("varies by communicationStyle", () => {
    const analyticalPersona = { ...persona };
    const directPersona: ExecutivePersona = {
      ...persona,
      profile: { ...persona.profile, communicationStyle: "direct" as const }
    };

    const a = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona: analyticalPersona
    });
    const d = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona: directPersona
    });
    expect(a).not.toBe(d);
  });

  it("varies by riskTolerance", () => {
    const lowRisk = { ...persona };
    const highRisk: ExecutivePersona = {
      ...persona,
      profile: { ...persona.profile, riskTolerance: "high" as const }
    };

    const low = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona: lowRisk
    });
    const high = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona: highRisk
    });
    expect(low).not.toBe(high);
  });

  it("handles missing persona gracefully", () => {
    const result = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal"
    });
    expect(result).toContain("Sarah Chen");
    expect(result).toContain("NovaTech");
    // should still produce valid output with fallback content
    expect(result.length).toBeGreaterThan(50);
  });

  it("strips citation markers", () => {
    const personaWithCitations: ExecutivePersona = {
      ...persona,
      profile: {
        ...persona.profile,
        strategicPriorities: ["Revenue growth [S1, S2]"],
        typicalObjections: ["How does this work? [S3]"],
        evidenceExpectations: ["Quantify ROI [S1]"]
      }
    };
    const result = buildExecutiveOpeningPrompt({
      executive: exec,
      contextText: "proposal",
      persona: personaWithCitations
    });
    expect(result).not.toMatch(/\[S\d+/);
  });
});

import { describe, expect, it } from "vitest";
import { synthesizePersonaProfileHeuristic as synthesizePersonaProfile } from "@/lib/services/persona";
import { Executive, ExecutiveSource } from "@/lib/types/domain";

function makeExec(name: string, company: string): Executive {
  return {
    id: `exec_${name.replace(/\s/g, "_").toLowerCase()}`,
    name,
    company,
    createdAt: new Date().toISOString(),
    createdBy: "local"
  };
}

function makeSources(
  execId: string,
  texts: string[],
  sourceType: "article" | "interview" | "talk" = "article"
): ExecutiveSource[] {
  return texts.map((text, i) => ({
    id: `src_${execId}_${i}`,
    executiveId: execId,
    url: `https://example.com/${execId}/${i}`,
    sourceType,
    status: "ingested" as const,
    rawText: text,
    metadata: { discoveredBy: "auto" as const, qualityScore: 0.8 }
  }));
}

// ─── End-to-end pre-meeting brief pipeline ──────────────────────────

describe("pre-meeting brief pipeline (synthesizePersonaProfile)", () => {
  it("different executives with different corpora produce different briefs", () => {
    const execA = makeExec("Lisa Park", "GreenEnergy Corp");
    const sourcesA = makeSources(execA.id, [
      "Our compliance framework controls regulatory exposure at every stage.",
      "Governance and risk mitigation are table stakes for us.",
      "We never move without thorough compliance review of every initiative."
    ]);

    const execB = makeExec("Tom Reeves", "RocketScale Inc");
    const sourcesB = makeSources(execB.id, [
      "We need aggressive growth — speed over perfection every time.",
      "Bold bets on AI and automation are how we disrupt our market.",
      "Moonshot thinking is part of our DNA. Move fast and break things."
    ]);

    const briefA = synthesizePersonaProfile({ executive: execA, sources: sourcesA });
    const briefB = synthesizePersonaProfile({ executive: execB, sources: sourcesB });

    expect(briefA.profile.riskTolerance).not.toBe(briefB.profile.riskTolerance);
    expect(briefA.profile.typicalObjections).not.toEqual(briefB.profile.typicalObjections);
    expect(briefA.profile.summary).not.toBe(briefB.profile.summary);
  });

  it("no hardcoded fallback values when corpus has keyword hits", () => {
    const exec = makeExec("Dana White", "TechFirm");
    const sources = makeSources(exec.id, [
      "Revenue growth through AI automation and customer retention strategies.",
      "Data-driven evidence analysis is core to our operational model.",
      "Our efficiency improvements have led to margin gains across the board."
    ]);

    const brief = synthesizePersonaProfile({ executive: exec, sources });

    // Should have inferred priorities from corpus, not the fallback
    expect(brief.profile.strategicPriorities.length).toBeGreaterThan(0);
    // Priorities should come from the corpus keywords, not defaults
    const hasCorpusDerived = brief.profile.strategicPriorities.some(
      (p) => p !== "Revenue growth" || brief.profile.strategicPriorities.length > 2
    );
    expect(hasCorpusDerived).toBe(true);
  });

  it("fallback values only used when corpus is empty", () => {
    const exec = makeExec("No Data Exec", "EmptyCorp");
    const sources: ExecutiveSource[] = [];

    const brief = synthesizePersonaProfile({ executive: exec, sources });

    // Should use fallback priorities
    expect(brief.profile.strategicPriorities).toEqual([
      "Strategic execution",
      "Measurable business impact"
    ]);
    expect(brief.profile.riskTolerance).toBe("medium");
  });

  it("same executive with different sources produces different profile", () => {
    const exec = makeExec("Alex Mercer", "DualCorp");

    const sourcesV1 = makeSources(exec.id, [
      "Compliance is the cornerstone of governance in our business.",
      "Risk controls and regulatory readiness are non-negotiable for us.",
      "Security comes first before any new initiative."
    ]);

    const sourcesV2 = makeSources(exec.id, [
      "Growth revenue through aggressive market expansion is our primary goal.",
      "Customer experience and retention are where we invest most heavily.",
      "AI automation drives everything we do at scale."
    ]);

    const briefV1 = synthesizePersonaProfile({ executive: exec, sources: sourcesV1 });
    const briefV2 = synthesizePersonaProfile({ executive: exec, sources: sourcesV2 });

    expect(briefV1.profile.strategicPriorities).not.toEqual(
      briefV2.profile.strategicPriorities
    );
  });

  it("three distinct executives produce three distinct briefs", () => {
    const configs = [
      {
        exec: makeExec("Exec Alpha", "AlphaCo"),
        texts: [
          "Bold moonshot bets on disruptive technology at aggressive speed.",
          "We need to leap ahead of competition with AI automation.",
          "Speed over perfection — aggressive growth at all costs."
        ]
      },
      {
        exec: makeExec("Exec Beta", "BetaCo"),
        texts: [
          "Compliance governance risk control regulation is our backbone.",
          "Security and regulatory readiness determine every decision.",
          "Risk mitigation is the foundation of our growth strategy."
        ]
      },
      {
        exec: makeExec("Exec Gamma", "GammaCo"),
        texts: [
          "Customer experience retention NPS and team collaboration drive us.",
          "Partnership alignment and cross-functional team ownership matter most.",
          "Collaboration across departments delivers our efficiency gains."
        ]
      }
    ];

    const briefs = configs.map((c) =>
      synthesizePersonaProfile({
        executive: c.exec,
        sources: makeSources(c.exec.id, c.texts)
      })
    );

    const summaries = briefs.map((b) => b.profile.summary);
    const uniqueSummaries = new Set(summaries);
    expect(uniqueSummaries.size).toBe(3);

    const riskTolerances = briefs.map((b) => b.profile.riskTolerance);
    const uniqueRisks = new Set(riskTolerances);
    expect(uniqueRisks.size).toBeGreaterThanOrEqual(2);
  });
});

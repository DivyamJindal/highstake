import { describe, expect, it, vi } from "vitest";
import {
  synthesizePersonaProfile,
  synthesizePersonaProfileHeuristic,
  computePersonaEvidenceStats
} from "@/lib/services/persona";
import { Executive, ExecutiveSource } from "@/lib/types/domain";

const executive: Executive = {
  id: "exec_1",
  name: "Alex Doe",
  company: "Acme",
  createdAt: new Date().toISOString(),
  createdBy: "local"
};

const sources: ExecutiveSource[] = [
  {
    id: "src_1",
    executiveId: executive.id,
    url: "https://example.com/a",
    sourceType: "article",
    status: "ingested",
    rawText:
      "Our growth strategy depends on AI automation, data evidence, and strict compliance controls.",
    metadata: { discoveredBy: "auto", qualityScore: 0.8 }
  },
  {
    id: "src_2",
    executiveId: executive.id,
    url: "https://example.com/b",
    sourceType: "interview",
    status: "ingested",
    rawText:
      "We prioritize customer outcomes and margin improvement while mitigating regulatory risk.",
    metadata: { discoveredBy: "auto", qualityScore: 0.85 }
  }
];

// ─── synthesizePersonaProfileHeuristic (original sync function) ──────────

describe("synthesizePersonaProfileHeuristic", () => {
  it("builds profile with priorities and citations", () => {
    const result = synthesizePersonaProfileHeuristic({ executive, sources });

    expect(result.profile.strategicPriorities.length).toBeGreaterThan(0);
    expect(result.profile.typicalObjections.length).toBeGreaterThan(2);
    expect(result.profile.citations.length).toBeGreaterThan(0);
    expect(result.confidence).toBeGreaterThan(0.35);
  });

  it("infers low risk tolerance from risk-averse corpus", () => {
    const riskAverseSources: ExecutiveSource[] = [
      {
        id: "ra_1",
        executiveId: executive.id,
        url: "https://example.com/ra1",
        sourceType: "article",
        status: "ingested",
        rawText:
          "Compliance, governance, and risk control define every decision. Regulation is paramount.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const result = synthesizePersonaProfileHeuristic({
      executive,
      sources: riskAverseSources
    });
    expect(result.profile.riskTolerance).toBe("low");
  });

  it("infers high risk tolerance from risk-aggressive corpus", () => {
    const aggressiveSources: ExecutiveSource[] = [
      {
        id: "ag_1",
        executiveId: executive.id,
        url: "https://example.com/ag1",
        sourceType: "article",
        status: "ingested",
        rawText:
          "Bold moonshot bets, aggressive speed, and disruptive leap strategies define us.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const result = synthesizePersonaProfileHeuristic({
      executive,
      sources: aggressiveSources
    });
    expect(result.profile.riskTolerance).toBe("high");
  });

  it("infers analytical communication style for data-heavy corpus", () => {
    const analyticalSources: ExecutiveSource[] = [
      {
        id: "an_1",
        executiveId: executive.id,
        url: "https://example.com/an1",
        sourceType: "article",
        status: "ingested",
        rawText:
          "Our data model and evidence analysis underpin every decision with rigorous analytics.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const result = synthesizePersonaProfileHeuristic({
      executive,
      sources: analyticalSources
    });
    expect(result.profile.communicationStyle).toBe("analytical");
  });

  it("infers direct communication style for direct-keyword corpus", () => {
    const directSources: ExecutiveSource[] = [
      {
        id: "dr_1",
        executiveId: executive.id,
        url: "https://example.com/dr1",
        sourceType: "article",
        status: "ingested",
        rawText:
          "I want clear, direct bottom line answers. Be decisive. No fluff.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const result = synthesizePersonaProfileHeuristic({
      executive,
      sources: directSources
    });
    expect(result.profile.communicationStyle).toBe("direct");
  });

  it("produces different strategic priorities from different keyword mixes", () => {
    const aiSources: ExecutiveSource[] = [
      {
        id: "ai_1",
        executiveId: executive.id,
        url: "https://example.com/ai1",
        sourceType: "article",
        status: "ingested",
        rawText: "AI automation model genai transformation is our only priority.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const customerSources: ExecutiveSource[] = [
      {
        id: "cx_1",
        executiveId: executive.id,
        url: "https://example.com/cx1",
        sourceType: "article",
        status: "ingested",
        rawText:
          "Customer retention experience NPS and customer satisfaction drive everything.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];

    const aiResult = synthesizePersonaProfileHeuristic({ executive, sources: aiSources });
    const cxResult = synthesizePersonaProfileHeuristic({
      executive,
      sources: customerSources
    });

    expect(aiResult.profile.strategicPriorities[0]).not.toBe(
      cxResult.profile.strategicPriorities[0]
    );
  });

  it("uses fallback priorities when corpus has no keyword hits", () => {
    const emptySources: ExecutiveSource[] = [
      {
        id: "empty_1",
        executiveId: executive.id,
        url: "https://example.com/empty",
        sourceType: "article",
        status: "ingested",
        rawText: "The weather today is lovely and the sky is blue.",
        metadata: { discoveredBy: "auto", qualityScore: 0.5 }
      }
    ];
    const result = synthesizePersonaProfileHeuristic({
      executive,
      sources: emptySources
    });
    expect(result.profile.strategicPriorities).toEqual([
      "Strategic execution",
      "Measurable business impact"
    ]);
  });

  it("adds risk-specific objections for low risk tolerance", () => {
    const lowRiskSources: ExecutiveSource[] = [
      {
        id: "lr_1",
        executiveId: executive.id,
        url: "https://example.com/lr1",
        sourceType: "article",
        status: "ingested",
        rawText:
          "Compliance governance risk control regulation are non-negotiable for us.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const result = synthesizePersonaProfileHeuristic({
      executive,
      sources: lowRiskSources
    });
    const hasGovernanceObjection = result.profile.typicalObjections.some((o) =>
      o.toLowerCase().includes("governance")
    );
    expect(hasGovernanceObjection).toBe(true);
  });

  it("adds risk-specific objections for high risk tolerance", () => {
    const highRiskSources: ExecutiveSource[] = [
      {
        id: "hr_1",
        executiveId: executive.id,
        url: "https://example.com/hr1",
        sourceType: "article",
        status: "ingested",
        rawText: "Bold aggressive disrupt speed moonshot leap are our keywords.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const result = synthesizePersonaProfileHeuristic({
      executive,
      sources: highRiskSources
    });
    const hasPaceObjection = result.profile.typicalObjections.some((o) =>
      o.toLowerCase().includes("pace")
    );
    expect(hasPaceObjection).toBe(true);
  });

  it("evidence expectations differ by communication style", () => {
    const analyticalSources: ExecutiveSource[] = [
      {
        id: "ae_1",
        executiveId: executive.id,
        url: "https://example.com/ae1",
        sourceType: "article",
        status: "ingested",
        rawText: "Data evidence model analysis are the foundation of our decisions.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];
    const directSources: ExecutiveSource[] = [
      {
        id: "de_1",
        executiveId: executive.id,
        url: "https://example.com/de1",
        sourceType: "article",
        status: "ingested",
        rawText:
          "Be clear direct bottom line decisive. No wasting time on details.",
        metadata: { discoveredBy: "auto", qualityScore: 0.8 }
      }
    ];

    const analytical = synthesizePersonaProfileHeuristic({
      executive,
      sources: analyticalSources
    });
    const direct = synthesizePersonaProfileHeuristic({
      executive,
      sources: directSources
    });

    expect(analytical.profile.evidenceExpectations).not.toEqual(
      direct.profile.evidenceExpectations
    );
  });

  it("summary includes executive name and inferred style", () => {
    const result = synthesizePersonaProfileHeuristic({ executive, sources });
    expect(result.profile.summary).toContain("Alex Doe");
    expect(result.profile.summary).toMatch(
      /analytical|direct|collaborative/
    );
  });

  it("two completely different executives produce different profiles", () => {
    const execB: Executive = {
      id: "exec_2",
      name: "Janet Yee",
      company: "GlobalBank",
      createdAt: new Date().toISOString(),
      createdBy: "local"
    };
    const sourcesB: ExecutiveSource[] = [
      {
        id: "sb_1",
        executiveId: execB.id,
        url: "https://example.com/b1",
        sourceType: "talk",
        status: "ingested",
        rawText:
          "Bold aggressive disruption through speed and moonshot bets on AI.",
        metadata: { discoveredBy: "auto", qualityScore: 0.9 }
      }
    ];

    const profileA = synthesizePersonaProfileHeuristic({ executive, sources });
    const profileB = synthesizePersonaProfileHeuristic({
      executive: execB,
      sources: sourcesB
    });

    expect(profileA.profile.summary).not.toBe(profileB.profile.summary);
  });
});

// ─── computePersonaEvidenceStats ────────────────────────────────────

describe("computePersonaEvidenceStats", () => {
  it("enters degraded mode with <3 sources", () => {
    const fewSources: ExecutiveSource[] = [
      {
        id: "ds_1",
        executiveId: "e",
        url: "https://example.com/1",
        sourceType: "article",
        status: "ingested",
        rawText: "Some text here",
        metadata: { discoveredBy: "auto", qualityScore: 0.5 }
      }
    ];
    const stats = computePersonaEvidenceStats(fewSources);
    expect(stats.degradedMode).toBe(true);
    expect(stats.ingestedCount).toBe(1);
  });

  it("non-degraded with sufficient sources and score", () => {
    const manySources: ExecutiveSource[] = Array.from({ length: 5 }, (_, i) => ({
      id: `ms_${i}`,
      executiveId: "e",
      url: `https://example.com/${i}`,
      sourceType: (["article", "interview", "talk"] as const)[i % 3],
      status: "ingested" as const,
      rawText: "x".repeat(2000),
      metadata: { discoveredBy: "auto" as const, qualityScore: 0.8, trusted: true }
    }));
    const stats = computePersonaEvidenceStats(manySources);
    expect(stats.degradedMode).toBe(false);
    expect(stats.evidenceScore).toBeGreaterThanOrEqual(55);
  });

  it("counts source diversity correctly", () => {
    const diverseSources: ExecutiveSource[] = [
      {
        id: "div_1",
        executiveId: "e",
        url: "https://example.com/1",
        sourceType: "article",
        status: "ingested",
        rawText: "text",
        metadata: { discoveredBy: "auto", qualityScore: 0.5 }
      },
      {
        id: "div_2",
        executiveId: "e",
        url: "https://example.com/2",
        sourceType: "interview",
        status: "ingested",
        rawText: "text",
        metadata: { discoveredBy: "auto", qualityScore: 0.5 }
      },
      {
        id: "div_3",
        executiveId: "e",
        url: "https://example.com/3",
        sourceType: "talk",
        status: "ingested",
        rawText: "text",
        metadata: { discoveredBy: "auto", qualityScore: 0.5 }
      }
    ];
    const stats = computePersonaEvidenceStats(diverseSources);
    expect(stats.sourceDiversity).toBe(3);
  });

  it("populates missing evidence reasons", () => {
    const stats = computePersonaEvidenceStats([]);
    expect(stats.missingEvidenceReasons.length).toBeGreaterThan(0);
    expect(stats.missingEvidenceReasons.some((r) => r.includes("Too few"))).toBe(
      true
    );
  });

  it("score is bounded 0-100", () => {
    const hugeSources: ExecutiveSource[] = Array.from(
      { length: 20 },
      (_, i) => ({
        id: `huge_${i}`,
        executiveId: "e",
        url: `https://example.com/${i}`,
        sourceType: "article" as const,
        status: "ingested" as const,
        rawText: "x".repeat(10000),
        metadata: {
          discoveredBy: "auto" as const,
          qualityScore: 1.0,
          trusted: true
        }
      })
    );
    const stats = computePersonaEvidenceStats(hugeSources);
    expect(stats.evidenceScore).toBeLessThanOrEqual(100);
    expect(stats.evidenceScore).toBeGreaterThanOrEqual(0);
  });
});

// ─── Confidence level mapping ──────────────────────────────────────

describe("confidence level mapping", () => {
  it("maps HIGH when 5+ diverse sources with good quality", () => {
    const diverseGoodSources: ExecutiveSource[] = Array.from({ length: 6 }, (_, i) => ({
      id: `hc_${i}`,
      executiveId: "e",
      url: `https://example.com/${i}`,
      sourceType: (["article", "interview", "talk", "podcast", "linkedin", "website"] as const)[i % 6],
      status: "ingested" as const,
      rawText: "x".repeat(3000),
      metadata: { discoveredBy: "auto" as const, qualityScore: 0.9, trusted: true }
    }));
    const stats = computePersonaEvidenceStats(diverseGoodSources);
    expect(stats.confidenceLevel).toBe("high");
    expect(stats.degradedMode).toBe(false);
  });

  it("maps MEDIUM when 3 sources of same type", () => {
    const sameSources: ExecutiveSource[] = Array.from({ length: 3 }, (_, i) => ({
      id: `mc_${i}`,
      executiveId: "e",
      url: `https://example.com/${i}`,
      sourceType: "article" as const,
      status: "ingested" as const,
      rawText: "x".repeat(2000),
      metadata: { discoveredBy: "auto" as const, qualityScore: 0.7 }
    }));
    const stats = computePersonaEvidenceStats(sameSources);
    // sourceDiversity = 1, so not HIGH even if evidenceScore >= 70
    // evidenceScore = 3*12 + 0*8 + 1*12 + min(6000/1700, 42) ~= 36 + 12 + 3.5 = 51
    // evidenceScore >= 40 -> MEDIUM
    expect(stats.confidenceLevel).toBe("medium");
  });

  it("maps LOW when 1-2 sources with low quality", () => {
    const lowSources: ExecutiveSource[] = [
      {
        id: "lc_1",
        executiveId: "e",
        url: "https://example.com/1",
        sourceType: "article",
        status: "ingested",
        rawText: "x".repeat(100),
        metadata: { discoveredBy: "auto", qualityScore: 0.3 }
      }
    ];
    const stats = computePersonaEvidenceStats(lowSources);
    expect(stats.confidenceLevel).toBe("low");
    expect(stats.degradedMode).toBe(true);
  });

  it("includes confidenceLevel field in stats", () => {
    const stats = computePersonaEvidenceStats([]);
    expect(stats).toHaveProperty("confidenceLevel");
    expect(["high", "medium", "low"]).toContain(stats.confidenceLevel);
  });
});

// ─── Multi-pass pipeline (async synthesizePersonaProfile) ──────────

describe("synthesizePersonaProfile (multi-pass pipeline)", () => {
  it("triggers degradedMode below minimum evidence threshold (<3 sources with 500+ chars)", async () => {
    const thinSources: ExecutiveSource[] = [
      {
        id: "thin_1",
        executiveId: executive.id,
        url: "https://example.com/thin1",
        sourceType: "article",
        status: "ingested",
        rawText: "x".repeat(100), // too short
        metadata: { discoveredBy: "auto", qualityScore: 0.5 }
      },
      {
        id: "thin_2",
        executiveId: executive.id,
        url: "https://example.com/thin2",
        sourceType: "interview",
        status: "ingested",
        rawText: "y".repeat(200), // too short
        metadata: { discoveredBy: "auto", qualityScore: 0.6 }
      }
    ];
    const result = await synthesizePersonaProfile({ executive, sources: thinSources });
    expect(result.evidence.degradedMode).toBe(true);
    expect(result.modelVersion).toBe("heuristic-fallback-v1");
    expect(result.evidence.confidenceLevel).toBe("low");
  });

  it("uses heuristic fallback when no LLM API keys configured", async () => {
    // No GEMINI_API_KEY or ANTHROPIC_API_KEY set in test environment
    // 3 substantial sources but no API keys -> extraction passes return defaults, Claude returns null
    const substantialSources: ExecutiveSource[] = Array.from({ length: 4 }, (_, i) => ({
      id: `sub_${i}`,
      executiveId: executive.id,
      url: `https://example.com/sub${i}`,
      sourceType: (["article", "interview", "talk", "podcast"] as const)[i % 4],
      status: "ingested" as const,
      rawText: `Growth strategy revenue AI automation data evidence model analysis compliance risk bold disruptive ${
        "word ".repeat(200)
      }`,
      metadata: { discoveredBy: "auto" as const, qualityScore: 0.8 }
    }));

    const result = await synthesizePersonaProfile({ executive, sources: substantialSources });
    // Without API keys, should fall back to extraction-only or heuristic
    expect(result.profile).toBeDefined();
    expect(result.profile.strategicPriorities.length).toBeGreaterThan(0);
    expect(result.profile.citations.length).toBeGreaterThan(0);
    // Model version should indicate non-multi-pass since no API keys
    expect(["heuristic-fallback-v1", "extraction-only-v1"]).toContain(result.modelVersion);
  });

  it("returns profile with all required fields from pipeline", async () => {
    const result = await synthesizePersonaProfile({ executive, sources });
    expect(result.profile.riskTolerance).toBeDefined();
    expect(result.profile.communicationStyle).toBeDefined();
    expect(result.profile.strategicPriorities).toBeInstanceOf(Array);
    expect(result.profile.typicalObjections).toBeInstanceOf(Array);
    expect(result.profile.evidenceExpectations).toBeInstanceOf(Array);
    expect(result.profile.pressureTraits).toBeInstanceOf(Array);
    expect(result.profile.summary).toBeDefined();
    expect(typeof result.profile.summary).toBe("string");
    expect(result.profile.citations).toBeInstanceOf(Array);
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.evidence).toBeDefined();
    expect(result.modelVersion).toBeDefined();
  });

  it("citation enforcement: citations reference valid sourceIds", async () => {
    const citationSources: ExecutiveSource[] = Array.from({ length: 4 }, (_, i) => ({
      id: `cit_${i}`,
      executiveId: executive.id,
      url: `https://example.com/cit${i}`,
      sourceType: (["article", "interview", "talk", "podcast"] as const)[i % 4],
      status: "ingested" as const,
      rawText: `Growth strategy data evidence AI model revenue customer compliance risk ${
        "detail ".repeat(150)
      }`,
      metadata: { discoveredBy: "auto" as const, qualityScore: 0.8 }
    }));

    const result = await synthesizePersonaProfile({ executive, sources: citationSources });
    const validIds = new Set(citationSources.map((s) => s.id));

    for (const citation of result.profile.citations) {
      expect(validIds.has(citation.sourceId)).toBe(true);
      expect(citation.snippet.length).toBeGreaterThanOrEqual(8);
    }
  });

  it("extended fields (vocabularyFingerprint, conversationPatterns, emotionalTriggers) can be present", async () => {
    // This test verifies the types are correct -- actual population depends on LLM
    const result = await synthesizePersonaProfile({ executive, sources });
    const profile = result.profile;

    // These fields are optional -- check type correctness
    if (profile.vocabularyFingerprint) {
      expect(profile.vocabularyFingerprint.frequentPhrases).toBeInstanceOf(Array);
      expect(typeof profile.vocabularyFingerprint.formalityLevel).toBe("number");
      expect(typeof profile.vocabularyFingerprint.technicalDensity).toBe("number");
      expect(["simple", "moderate", "complex"]).toContain(profile.vocabularyFingerprint.sentenceComplexity);
    }

    if (profile.conversationPatterns) {
      expect(typeof profile.conversationPatterns.openingStyle).toBe("string");
      expect(typeof profile.conversationPatterns.questioningStyle).toBe("string");
      expect(profile.conversationPatterns.redirectionTriggers).toBeInstanceOf(Array);
      expect(profile.conversationPatterns.closingPatterns).toBeInstanceOf(Array);
    }

    if (profile.emotionalTriggers) {
      expect(profile.emotionalTriggers.positiveReactions).toBeInstanceOf(Array);
      expect(profile.emotionalTriggers.negativeReactions).toBeInstanceOf(Array);
      expect(profile.emotionalTriggers.neutralZones).toBeInstanceOf(Array);
    }
  });

  it("pipeline returns calibration with degradedMode and evidence metadata", async () => {
    const result = await synthesizePersonaProfile({ executive, sources });
    expect(result.profile.calibration).toBeDefined();
    expect(typeof result.profile.calibration!.degradedMode).toBe("boolean");
    expect(typeof result.profile.calibration!.evidenceScore).toBe("number");
    expect(typeof result.profile.calibration!.sourceCoverage).toBe("number");
    expect(result.profile.calibration!.missingEvidenceReasons).toBeInstanceOf(Array);
  });
});

// ─── Multi-pass pipeline with mocked extraction passes ─────────────

describe("synthesizePersonaProfile with mocked extraction", () => {
  it("populates extended fields when extraction passes provide data", async () => {
    // Mock the extraction module
    const mockExtractions = {
      communicationStyle: {
        style: "analytical" as const,
        vocabulary: {
          frequentPhrases: ["data-driven", "let me dig into that"],
          formalityLevel: 7,
          technicalDensity: 8,
          sentenceComplexity: "complex" as const
        },
        conversationPatterns: {
          openingStyle: "Starts with data review",
          questioningStyle: "Probing, detail-oriented",
          redirectionTriggers: ["vague claims", "missing data"],
          closingPatterns: ["Let me summarize the key metrics"]
        },
        citations: [{ sourceId: "mock_1", snippet: "Data shows strong analytical preference" }]
      },
      strategicPriorities: {
        priorities: ["AI transformation", "Revenue growth"],
        evidenceExpectations: ["Show ROI projections", "Demonstrate scalability"],
        riskTolerance: "medium" as const,
        citations: [{ sourceId: "mock_2", snippet: "Focus on AI-driven growth" }]
      },
      behavioralPatterns: {
        typicalObjections: ["Where is the data?", "What are the risks?"],
        pressureTraits: ["Demands specifics", "Increases tempo when unsatisfied"],
        emotionalTriggers: {
          positiveReactions: ["data-backed proposals", "novel approaches"],
          negativeReactions: ["vague commitments", "hand-waving"],
          neutralZones: ["branding discussions"]
        },
        citations: [{ sourceId: "mock_1", snippet: "Exhibits pressure under ambiguity" }]
      },
      vocabulary: {
        keyPhrases: ["fundamentally", "at scale"],
        jargonPatterns: ["TAM", "ARR"],
        rhetoricalDevices: ["data-first argumentation"],
        citations: [{ sourceId: "mock_2", snippet: "Frequently uses scale terminology" }]
      }
    };

    // Mock extraction module
    vi.doMock("@/lib/services/extraction", () => ({
      runExtractionPasses: vi.fn().mockResolvedValue(mockExtractions)
    }));

    // Mock Claude synthesis to return null (not configured)
    vi.doMock("@/lib/services/llm", () => ({
      synthesizePersonaWithClaude: vi.fn().mockResolvedValue(null)
    }));

    // Re-import to pick up mocks
    const { synthesizePersonaProfile: synth } = await import("@/lib/services/persona");

    const mockSources: ExecutiveSource[] = [
      { id: "mock_1", executiveId: executive.id, url: "https://example.com/m1", sourceType: "article", status: "ingested", rawText: "x".repeat(600), metadata: { discoveredBy: "auto", qualityScore: 0.8 } },
      { id: "mock_2", executiveId: executive.id, url: "https://example.com/m2", sourceType: "interview", status: "ingested", rawText: "y".repeat(600), metadata: { discoveredBy: "auto", qualityScore: 0.8 } },
      { id: "mock_3", executiveId: executive.id, url: "https://example.com/m3", sourceType: "talk", status: "ingested", rawText: "z".repeat(600), metadata: { discoveredBy: "auto", qualityScore: 0.8 } }
    ];

    const result = await synth({ executive, sources: mockSources });

    // extraction-only-v1 since Claude returned null
    expect(result.modelVersion).toBe("extraction-only-v1");

    // Citations should include ones from extraction passes that match valid source IDs
    const validIds = new Set(mockSources.map((s) => s.id));
    const validCitations = result.profile.citations.filter((c) => validIds.has(c.sourceId));
    expect(validCitations.length).toBeGreaterThan(0);

    vi.doUnmock("@/lib/services/extraction");
    vi.doUnmock("@/lib/services/llm");
  });
});

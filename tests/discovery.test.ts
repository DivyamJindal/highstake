import { describe, expect, it } from "vitest";
import {
  dedupeAndRankDiscoveredSources,
  buildExaQueries,
  inferSourceType,
  computeRecencyWeight,
  DiscoveredSource
} from "@/lib/services/discovery";

describe("dedupeAndRankDiscoveredSources", () => {
  it("keeps highest quality record per URL and sorts descending", () => {
    const result = dedupeAndRankDiscoveredSources([
      {
        url: "https://example.com/interview",
        title: "Interview",
        sourceType: "interview",
        qualityScore: 0.62,
        trusted: false,
        provider: "exa",
        sourceDomain: "example.com"
      },
      {
        url: "https://example.com/interview",
        title: "Interview Updated",
        sourceType: "interview",
        qualityScore: 0.9,
        trusted: false,
        provider: "exa",
        sourceDomain: "example.com"
      },
      {
        url: "https://example.com/article",
        title: "Article",
        sourceType: "article",
        qualityScore: 0.7,
        trusted: false,
        provider: "exa",
        sourceDomain: "example.com"
      }
    ]);

    expect(result).toHaveLength(2);
    expect(result[0].url).toBe("https://example.com/interview");
    expect(result[0].qualityScore).toBe(0.9);
    expect(result[1].url).toBe("https://example.com/article");
  });

  it("trims to the specified limit", () => {
    const sources: DiscoveredSource[] = Array.from({ length: 20 }, (_, i) => ({
      url: `https://domain${i}.com/page`,
      title: `Source ${i}`,
      sourceType: "article" as const,
      qualityScore: 0.5 + (i * 0.02),
      trusted: false,
      provider: "exa",
      sourceDomain: `domain${i}.com`
    }));

    const result = dedupeAndRankDiscoveredSources(sources, 10);
    expect(result.length).toBeLessThanOrEqual(10);
  });

  it("defaults to limit of 15", () => {
    const sources: DiscoveredSource[] = Array.from({ length: 25 }, (_, i) => ({
      url: `https://domain${i}.com/page`,
      title: `Source ${i}`,
      sourceType: "article" as const,
      qualityScore: 0.5 + (i * 0.01),
      trusted: false,
      provider: "exa",
      sourceDomain: `domain${i}.com`
    }));

    const result = dedupeAndRankDiscoveredSources(sources);
    expect(result.length).toBeLessThanOrEqual(15);
  });
});

describe("buildExaQueries", () => {
  it("includes podcast-specific queries", () => {
    const queries = buildExaQueries("Satya Nadella", "Microsoft");
    const hasPodcastQuery = queries.some(
      (q) => q.toLowerCase().includes("podcast")
    );
    expect(hasPodcastQuery).toBe(true);
  });

  it("includes talk/conference query", () => {
    const queries = buildExaQueries("Satya Nadella", "Microsoft");
    const hasTalkQuery = queries.some(
      (q) => q.toLowerCase().includes("keynote") || q.toLowerCase().includes("talk")
    );
    expect(hasTalkQuery).toBe(true);
  });

  it("includes executive name and company in queries", () => {
    const queries = buildExaQueries("Tim Cook", "Apple");
    for (const query of queries) {
      expect(query).toContain("Tim Cook");
    }
    // At least the general query should mention company
    expect(queries[0]).toContain("Apple");
  });
});

describe("inferSourceType", () => {
  it("classifies YouTube URLs as talk", () => {
    expect(inferSourceType("https://youtube.com/watch?v=abc", "Some video")).toBe("talk");
    expect(inferSourceType("https://youtu.be/abc", "Some short")).toBe("talk");
  });

  it("classifies Spotify episode URLs as podcast", () => {
    expect(
      inferSourceType("https://open.spotify.com/episode/abc", "CEO Interview")
    ).toBe("podcast");
  });

  it("classifies Apple Podcasts URLs as podcast", () => {
    expect(
      inferSourceType("https://podcasts.apple.com/us/podcast/abc", "Leadership Talk")
    ).toBe("podcast");
  });

  it("classifies Anchor.fm URLs as podcast", () => {
    expect(
      inferSourceType("https://anchor.fm/my-show/episodes/abc", "Episode 42")
    ).toBe("podcast");
  });

  it("classifies general podcast URLs as podcast", () => {
    expect(
      inferSourceType("https://example.com/podcast/episode-5", "CEO Chat")
    ).toBe("podcast");
  });

  it("classifies LinkedIn as linkedin", () => {
    expect(
      inferSourceType("https://linkedin.com/in/john-doe", "John Doe")
    ).toBe("linkedin");
  });

  it("classifies news sites as article", () => {
    expect(
      inferSourceType("https://forbes.com/some-article", "Forbes Article")
    ).toBe("article");
  });

  it("returns website for unknown URLs", () => {
    expect(
      inferSourceType("https://random-site.com/page", "Some page")
    ).toBe("website");
  });
});

describe("computeRecencyWeight", () => {
  it("returns 1.0 for sources < 1 year old", () => {
    const recentDate = new Date();
    recentDate.setMonth(recentDate.getMonth() - 6);
    expect(computeRecencyWeight(recentDate.toISOString())).toBe(1.0);
  });

  it("returns 0.7 for sources 1-3 years old", () => {
    const date = new Date();
    date.setFullYear(date.getFullYear() - 2);
    expect(computeRecencyWeight(date.toISOString())).toBe(0.7);
  });

  it("returns 0.4 for sources 3-5 years old", () => {
    const date = new Date();
    date.setFullYear(date.getFullYear() - 4);
    expect(computeRecencyWeight(date.toISOString())).toBe(0.4);
  });

  it("returns 0.2 for sources 5+ years old", () => {
    const date = new Date();
    date.setFullYear(date.getFullYear() - 6);
    expect(computeRecencyWeight(date.toISOString())).toBe(0.2);
  });

  it("returns 0.7 for unknown/undefined dates", () => {
    expect(computeRecencyWeight(undefined)).toBe(0.7);
    expect(computeRecencyWeight("")).toBe(0.7);
    expect(computeRecencyWeight("not-a-date")).toBe(0.7);
  });
});

describe("recency weighting in ranking", () => {
  it("ranks recent high-priority sources above older ones", () => {
    const now = new Date();
    const recentDate = new Date(now);
    recentDate.setMonth(recentDate.getMonth() - 3);
    const oldDate = new Date(now);
    oldDate.setFullYear(oldDate.getFullYear() - 6);

    const sources: DiscoveredSource[] = [
      {
        url: "https://example.com/old-talk",
        title: "Old Keynote",
        sourceType: "talk",
        qualityScore: 0.85,
        trusted: true,
        provider: "exa",
        sourceDomain: "example.com",
        publishedDate: oldDate.toISOString()
      },
      {
        url: "https://other.com/recent-talk",
        title: "Recent Keynote",
        sourceType: "talk",
        qualityScore: 0.75,
        trusted: true,
        provider: "exa",
        sourceDomain: "other.com",
        publishedDate: recentDate.toISOString()
      }
    ];

    const result = dedupeAndRankDiscoveredSources(sources);

    // Recent talk (0.75 * 1.0 * 1.5 = 1.125) should rank above old talk (0.85 * 0.2 * 1.5 = 0.255)
    expect(result[0].url).toBe("https://other.com/recent-talk");
  });

  it("applies source type priority: talks > articles > websites", () => {
    const recentDate = new Date();
    recentDate.setMonth(recentDate.getMonth() - 3);

    const sources: DiscoveredSource[] = [
      {
        url: "https://a.com/website",
        title: "Website",
        sourceType: "website",
        qualityScore: 0.8,
        trusted: false,
        provider: "exa",
        sourceDomain: "a.com",
        publishedDate: recentDate.toISOString()
      },
      {
        url: "https://b.com/talk",
        title: "Talk",
        sourceType: "talk",
        qualityScore: 0.8,
        trusted: true,
        provider: "exa",
        sourceDomain: "b.com",
        publishedDate: recentDate.toISOString()
      },
      {
        url: "https://c.com/article",
        title: "Article",
        sourceType: "article",
        qualityScore: 0.8,
        trusted: false,
        provider: "exa",
        sourceDomain: "c.com",
        publishedDate: recentDate.toISOString()
      }
    ];

    const result = dedupeAndRankDiscoveredSources(sources);

    // talk (0.8 * 1.0 * 1.5 = 1.2) > article (0.8 * 1.0 * 1.0 = 0.8) > website (0.8 * 1.0 * 0.5 = 0.4)
    expect(result[0].sourceType).toBe("talk");
    expect(result[1].sourceType).toBe("article");
    expect(result[2].sourceType).toBe("website");
  });
});

describe("source count target range", () => {
  it("returns up to 15 sources by default", () => {
    const sources: DiscoveredSource[] = Array.from({ length: 25 }, (_, i) => ({
      url: `https://unique${i}.com/page`,
      title: `Source ${i}`,
      sourceType: "article" as const,
      qualityScore: 0.6,
      trusted: false,
      provider: "exa",
      sourceDomain: `unique${i}.com`
    }));

    const result = dedupeAndRankDiscoveredSources(sources);
    expect(result.length).toBeLessThanOrEqual(15);
  });

  it("returns fewer than 5 without error when not enough sources found", () => {
    const sources: DiscoveredSource[] = [
      {
        url: "https://only-source.com/page",
        title: "Only Source",
        sourceType: "article",
        qualityScore: 0.7,
        trusted: false,
        provider: "exa",
        sourceDomain: "only-source.com"
      }
    ];

    const result = dedupeAndRankDiscoveredSources(sources);
    expect(result).toHaveLength(1);
  });
});

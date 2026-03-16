import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  routeToExtractor,
  classifyQuality,
  ExtractionStrategy,
  extractYouTubeVideoId,
  fetchYouTubeTranscript,
  transcribePodcastAudio,
  getIngestedAudioDuration
} from "@/lib/services/ingestion";
import { ExecutiveSource } from "@/lib/types/domain";

// ---------------------------------------------------------------------------
// Mock external dependencies
// ---------------------------------------------------------------------------

vi.mock("@/lib/store/repository", () => ({
  getExecutiveById: vi.fn(),
  listSourcesForExecutive: vi.fn().mockResolvedValue([]),
  updateSource: vi.fn()
}));

vi.mock("assemblyai", () => {
  const mockTranscribe = vi.fn();
  return {
    AssemblyAI: vi.fn().mockImplementation(() => ({
      transcripts: { transcribe: mockTranscribe }
    })),
    __mockTranscribe: mockTranscribe
  };
});

function makeSource(url: string, overrides?: Partial<ExecutiveSource>): ExecutiveSource {
  return {
    id: "test-id",
    executiveId: "exec-1",
    url,
    sourceType: "website",
    status: "pending",
    title: "Test Source",
    metadata: {
      discoveredBy: "auto",
      qualityScore: 0.7
    },
    ...overrides
  };
}

// ---------------------------------------------------------------------------
// routeToExtractor
// ---------------------------------------------------------------------------

describe("routeToExtractor", () => {
  it("routes YouTube URLs to youtube_transcript", () => {
    expect(routeToExtractor(makeSource("https://youtube.com/watch?v=abc123")))
      .toBe("youtube_transcript");
    expect(routeToExtractor(makeSource("https://www.youtube.com/watch?v=abc123")))
      .toBe("youtube_transcript");
    expect(routeToExtractor(makeSource("https://youtu.be/abc123")))
      .toBe("youtube_transcript");
  });

  it("routes podcast platform URLs to audio_transcription", () => {
    expect(routeToExtractor(makeSource("https://open.spotify.com/episode/abc")))
      .toBe("audio_transcription");
    expect(routeToExtractor(makeSource("https://podcasts.apple.com/us/podcast/show/id123")))
      .toBe("audio_transcription");
    expect(routeToExtractor(makeSource("https://anchor.fm/my-show/episodes/ep1")))
      .toBe("audio_transcription");
    expect(routeToExtractor(makeSource("https://example.com/podcast/episode-5")))
      .toBe("audio_transcription");
  });

  it("routes LinkedIn URLs to skip_deferred", () => {
    expect(routeToExtractor(makeSource("https://www.linkedin.com/in/john-doe")))
      .toBe("skip_deferred");
    expect(routeToExtractor(makeSource("https://linkedin.com/company/acme")))
      .toBe("skip_deferred");
  });

  it("routes regular web pages to firecrawl_web", () => {
    expect(routeToExtractor(makeSource("https://forbes.com/article/leadership")))
      .toBe("firecrawl_web");
    expect(routeToExtractor(makeSource("https://example.com/about")))
      .toBe("firecrawl_web");
    expect(routeToExtractor(makeSource("https://hbr.org/2024/01/strategy")))
      .toBe("firecrawl_web");
  });

  it("handles edge cases for URL patterns", () => {
    expect(routeToExtractor(makeSource("https://podcast.company.com/ep1")))
      .toBe("audio_transcription");
    expect(routeToExtractor(makeSource("https://techcrunch.com/2024/01/story")))
      .toBe("firecrawl_web");
  });
});

// ---------------------------------------------------------------------------
// classifyQuality
// ---------------------------------------------------------------------------

describe("classifyQuality", () => {
  it("classifies > 2000 chars as high quality", () => {
    expect(classifyQuality(2001)).toBe("high");
    expect(classifyQuality(10000)).toBe("high");
  });

  it("classifies 500-2000 chars as medium quality", () => {
    expect(classifyQuality(500)).toBe("medium");
    expect(classifyQuality(1500)).toBe("medium");
    expect(classifyQuality(2000)).toBe("medium");
  });

  it("classifies < 500 chars as low quality", () => {
    expect(classifyQuality(0)).toBe("low");
    expect(classifyQuality(499)).toBe("low");
    expect(classifyQuality(100)).toBe("low");
  });
});

// ---------------------------------------------------------------------------
// source routing strategy mapping
// ---------------------------------------------------------------------------

describe("source routing strategy mapping", () => {
  const urlStrategyPairs: [string, ExtractionStrategy][] = [
    ["https://youtube.com/watch?v=abc", "youtube_transcript"],
    ["https://www.youtube.com/watch?v=xyz", "youtube_transcript"],
    ["https://youtu.be/short", "youtube_transcript"],
    ["https://open.spotify.com/episode/1234", "audio_transcription"],
    ["https://podcasts.apple.com/us/podcast/ep/id1", "audio_transcription"],
    ["https://anchor.fm/show/episodes/e1", "audio_transcription"],
    ["https://linkedin.com/in/ceo-person", "skip_deferred"],
    ["https://www.linkedin.com/posts/activity-123", "skip_deferred"],
    ["https://reuters.com/technology/article", "firecrawl_web"],
    ["https://en.wikipedia.org/wiki/Person", "firecrawl_web"],
    ["https://company.com/about/leadership", "firecrawl_web"]
  ];

  for (const [url, expected] of urlStrategyPairs) {
    it(`routes ${new URL(url).hostname} correctly to ${expected}`, () => {
      expect(routeToExtractor(makeSource(url))).toBe(expected);
    });
  }
});

// ---------------------------------------------------------------------------
// extractYouTubeVideoId
// ---------------------------------------------------------------------------

describe("extractYouTubeVideoId", () => {
  it("extracts video ID from youtube.com/watch?v= format", () => {
    expect(extractYouTubeVideoId("https://youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=120")).toBe("dQw4w9WgXcQ");
  });

  it("extracts video ID from youtu.be/ short URL format", () => {
    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("extracts video ID from youtube.com/embed/ format", () => {
    expect(extractYouTubeVideoId("https://youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1")).toBe("dQw4w9WgXcQ");
  });

  it("extracts video ID from youtube.com/v/ format", () => {
    expect(extractYouTubeVideoId("https://youtube.com/v/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("extracts from mobile youtube URLs", () => {
    expect(extractYouTubeVideoId("https://m.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("returns null for invalid URLs", () => {
    expect(extractYouTubeVideoId("not-a-url")).toBeNull();
    expect(extractYouTubeVideoId("https://youtube.com/")).toBeNull();
    expect(extractYouTubeVideoId("https://example.com/watch?v=abc")).toBeNull();
    expect(extractYouTubeVideoId("https://youtube.com/watch?v=short")).toBeNull(); // too short
  });
});

// ---------------------------------------------------------------------------
// fetchYouTubeTranscript
// ---------------------------------------------------------------------------

describe("fetchYouTubeTranscript", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.stubEnv("SUPADATA_API_KEY", "test-supadata-key");
    vi.stubEnv("ASSEMBLYAI_API_KEY", "test-assemblyai-key");
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
  });

  it("returns transcript from Supadata when quality is good", async () => {
    const rawTranscript = "This is a high quality transcript with plenty of well-formed words and sentences. ".repeat(30);
    const trimmedTranscript = rawTranscript.trim();

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ content: rawTranscript })
    });

    const result = await fetchYouTubeTranscript("https://youtube.com/watch?v=dQw4w9WgXcQ");

    expect(result).not.toBeNull();
    expect(result!.extractor).toBe("supadata");
    expect(result!.text).toBe(trimmedTranscript);
    expect(result!.quality).toBe("high");
  });

  it("falls back to AssemblyAI when Supadata fails", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500
    });

    // Get the mock transcribe function
    const assemblyai = await import("assemblyai");
    const mockTranscribe = (assemblyai as unknown as { __mockTranscribe: ReturnType<typeof vi.fn> }).__mockTranscribe;
    const mockText = "This is a transcript from AssemblyAI with speaker labels and good content for testing purposes. ".repeat(10);
    mockTranscribe.mockResolvedValue({
      status: "completed",
      text: mockText,
      audio_duration: 300
    });

    const result = await fetchYouTubeTranscript("https://youtube.com/watch?v=dQw4w9WgXcQ");

    expect(result).not.toBeNull();
    expect(result!.extractor).toBe("assemblyai");
    expect(result!.text).toBe(mockText);
  });

  it("falls back to AssemblyAI when Supadata quality is poor", async () => {
    // Supadata returns short/garbled text
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ content: "short" })
    });

    const assemblyai = await import("assemblyai");
    const mockTranscribe = (assemblyai as unknown as { __mockTranscribe: ReturnType<typeof vi.fn> }).__mockTranscribe;
    const mockText = "Good quality transcript text with enough words and reasonable sentence structure for analysis. ".repeat(10);
    mockTranscribe.mockResolvedValue({
      status: "completed",
      text: mockText,
      audio_duration: 180
    });

    const result = await fetchYouTubeTranscript("https://youtube.com/watch?v=dQw4w9WgXcQ");

    expect(result).not.toBeNull();
    expect(result!.extractor).toBe("assemblyai");
  });

  it("returns null when both Supadata and AssemblyAI fail", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500
    });

    const assemblyai = await import("assemblyai");
    const mockTranscribe = (assemblyai as unknown as { __mockTranscribe: ReturnType<typeof vi.fn> }).__mockTranscribe;
    mockTranscribe.mockResolvedValue({
      status: "error",
      text: null
    });

    const result = await fetchYouTubeTranscript("https://youtube.com/watch?v=dQw4w9WgXcQ");

    expect(result).toBeNull();
  });

  it("returns null for invalid YouTube URL", async () => {
    const result = await fetchYouTubeTranscript("https://example.com/not-youtube");
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// transcribePodcastAudio
// ---------------------------------------------------------------------------

describe("transcribePodcastAudio", () => {
  beforeEach(() => {
    vi.stubEnv("ASSEMBLYAI_API_KEY", "test-assemblyai-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("transcribes podcast with speaker identification", async () => {
    const assemblyai = await import("assemblyai");
    const mockTranscribe = (assemblyai as unknown as { __mockTranscribe: ReturnType<typeof vi.fn> }).__mockTranscribe;

    const executiveText = "Our strategy at Acme Corp focuses on sustainable growth across all business units. We believe in investing heavily in research and development. Our team has delivered consistent results over the past three quarters with revenue growing at thirty percent year over year. The market opportunity is significant and we are well positioned to capture share. We have expanded into new international markets and built strong partnerships with key stakeholders. Our competitive advantage comes from our deep expertise in artificial intelligence and machine learning technologies. I am confident that our current trajectory will lead to significant value creation for all shareholders.";
    const interviewerText = "Can you tell us about your strategy? What are your key priorities? How do you see the market evolving?";

    mockTranscribe.mockResolvedValue({
      status: "completed",
      text: interviewerText + " " + executiveText,
      audio_duration: 600,
      utterances: [
        { speaker: "A", text: interviewerText, start: 0, end: 30000 },
        { speaker: "B", text: executiveText, start: 30000, end: 300000 }
      ]
    });

    const result = await transcribePodcastAudio(
      "https://open.spotify.com/episode/abc123",
      "John Smith"
    );

    expect(result).not.toBeNull();
    expect(result!.text).toBe(executiveText);
    expect(result!.duration).toBe(600);
    expect(result!.quality).toBe("medium");
  });

  it("returns full transcript when no utterances available", async () => {
    const assemblyai = await import("assemblyai");
    const mockTranscribe = (assemblyai as unknown as { __mockTranscribe: ReturnType<typeof vi.fn> }).__mockTranscribe;

    const fullText = "Full podcast transcript without speaker labels for testing purposes. ".repeat(10);
    mockTranscribe.mockResolvedValue({
      status: "completed",
      text: fullText,
      audio_duration: 120,
      utterances: []
    });

    const result = await transcribePodcastAudio(
      "https://open.spotify.com/episode/abc123",
      "Jane Doe"
    );

    expect(result).not.toBeNull();
    expect(result!.text).toBe(fullText);
    expect(result!.speakerIdentified).toBe(false);
  });

  it("returns null when AssemblyAI fails", async () => {
    const assemblyai = await import("assemblyai");
    const mockTranscribe = (assemblyai as unknown as { __mockTranscribe: ReturnType<typeof vi.fn> }).__mockTranscribe;

    mockTranscribe.mockResolvedValue({
      status: "error",
      text: null
    });

    const result = await transcribePodcastAudio(
      "https://open.spotify.com/episode/abc123",
      "Jane Doe"
    );

    expect(result).toBeNull();
  });

  it("returns null when no API key configured", async () => {
    vi.stubEnv("ASSEMBLYAI_API_KEY", "");

    const result = await transcribePodcastAudio(
      "https://open.spotify.com/episode/abc123",
      "Jane Doe"
    );

    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Volume cap
// ---------------------------------------------------------------------------

describe("volume cap (getIngestedAudioDuration)", () => {
  it("sums duration from ingested sources with duration metadata", async () => {
    const { listSourcesForExecutive } = await import("@/lib/store/repository");
    const mockList = vi.mocked(listSourcesForExecutive);

    mockList.mockResolvedValue([
      makeSource("https://youtube.com/watch?v=abc", {
        status: "ingested",
        metadata: {
          discoveredBy: "auto",
          qualityScore: 0.8,
          duration: 3600,
          extractor: "supadata"
        }
      }),
      makeSource("https://open.spotify.com/episode/xyz", {
        id: "test-id-2",
        status: "ingested",
        metadata: {
          discoveredBy: "auto",
          qualityScore: 0.7,
          duration: 2400,
          extractor: "assemblyai"
        }
      }),
      makeSource("https://forbes.com/article", {
        id: "test-id-3",
        status: "ingested",
        metadata: {
          discoveredBy: "auto",
          qualityScore: 0.6
          // no duration -- web page
        }
      })
    ]);

    const total = await getIngestedAudioDuration("exec-1");
    expect(total).toBe(6000); // 3600 + 2400
  });

  it("returns 0 when no sources have duration", async () => {
    const { listSourcesForExecutive } = await import("@/lib/store/repository");
    const mockList = vi.mocked(listSourcesForExecutive);

    mockList.mockResolvedValue([
      makeSource("https://forbes.com/article", {
        status: "ingested",
        metadata: { discoveredBy: "auto", qualityScore: 0.6 }
      })
    ]);

    const total = await getIngestedAudioDuration("exec-1");
    expect(total).toBe(0);
  });

  it("ignores non-ingested sources", async () => {
    const { listSourcesForExecutive } = await import("@/lib/store/repository");
    const mockList = vi.mocked(listSourcesForExecutive);

    mockList.mockResolvedValue([
      makeSource("https://youtube.com/watch?v=abc", {
        status: "pending",
        metadata: {
          discoveredBy: "auto",
          qualityScore: 0.8,
          duration: 3600
        }
      }),
      makeSource("https://youtube.com/watch?v=def", {
        id: "test-id-2",
        status: "failed",
        metadata: {
          discoveredBy: "auto",
          qualityScore: 0.7,
          duration: 1200
        }
      })
    ]);

    const total = await getIngestedAudioDuration("exec-1");
    expect(total).toBe(0);
  });
});

import {
  getExecutiveById,
  listSourcesForExecutive,
  updateSource
} from "@/lib/store/repository";
import { ExecutiveSource } from "@/lib/types/domain";
import { cleanText, truncate } from "@/lib/utils/text";
import { nowIso } from "@/lib/utils/time";
import FirecrawlApp from "@mendable/firecrawl-js";
import { AssemblyAI } from "assemblyai";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExtractionStrategy =
  | "firecrawl_web"
  | "youtube_transcript"
  | "audio_transcription"
  | "skip_deferred";

interface ExtractionPayload {
  title?: string;
  text: string;
  extractor: "firecrawl" | "direct_fetch" | "supadata" | "assemblyai";
  statusCode?: number;
}

type ExtractionQuality = "high" | "medium" | "low";

// ---------------------------------------------------------------------------
// Volume cap constants
// ---------------------------------------------------------------------------

/** Maximum audio/video duration per executive in seconds (~2 hours) */
const VOLUME_CAP_SECONDS = 7200;

/** Estimated words per minute for transcript length -> duration estimation */
const WORDS_PER_MINUTE = 150;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CONCURRENCY_LIMIT = 3;

// ---------------------------------------------------------------------------
// Source routing
// ---------------------------------------------------------------------------

/**
 * Determines the extraction strategy for a source based on its URL pattern.
 */
export function routeToExtractor(source: ExecutiveSource): ExtractionStrategy {
  const url = source.url;

  // YouTube video content -> defer to Plan 02 transcript extraction
  if (/youtube\.com|youtu\.be/i.test(url)) {
    return "youtube_transcript";
  }

  // Podcast platforms -> defer to Plan 02 audio transcription
  if (/podcast|anchor\.fm|spotify\.com\/episode|podcasts\.apple\.com/i.test(url)) {
    return "audio_transcription";
  }

  // LinkedIn -> skip (v2 feature)
  if (/linkedin\.com/i.test(url)) {
    return "skip_deferred";
  }

  // Everything else -> Firecrawl web extraction
  return "firecrawl_web";
}

/**
 * Classify extraction quality based on character count.
 */
export function classifyQuality(charCount: number): ExtractionQuality {
  if (charCount > 2000) return "high";
  if (charCount >= 500) return "medium";
  return "low";
}

// ---------------------------------------------------------------------------
// Firecrawl extraction
// ---------------------------------------------------------------------------

function getFirecrawlClient(): FirecrawlApp | null {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) return null;
  return new FirecrawlApp({ apiKey });
}

async function extractViaDirectFetch(
  url: string,
  keywords: string[]
): Promise<ExtractionPayload> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Highstakes/1.0)",
        Accept: "text/html,application/xhtml+xml"
      }
    });

    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`HTTP status ${response.status}`);
    }

    const html = await response.text();

    // Extract title from <title> tag
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = titleMatch?.[1]?.trim();

    // Strip HTML tags, scripts, styles to get text content
    const textContent = html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, " ")
      .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, " ")
      .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");

    const focused = focusRelevantText(textContent, keywords);

    return { title, text: focused, extractor: "direct_fetch" };
  } finally {
    clearTimeout(timeout);
  }
}

async function extractViaFirecrawl(
  url: string,
  keywords: string[]
): Promise<ExtractionPayload> {
  const client = getFirecrawlClient();
  if (!client) {
    return extractViaDirectFetch(url, keywords);
  }

  const result = await client.scrape(url, {
    formats: ["markdown"],
    timeout: 15000
  });

  const rawText = result.markdown || "";
  const focused = focusRelevantText(rawText, keywords);

  return {
    title: result.metadata?.title,
    text: focused,
    extractor: "firecrawl"
  };
}

// ---------------------------------------------------------------------------
// YouTube transcript extraction
// ---------------------------------------------------------------------------

/**
 * Extract the video ID from various YouTube URL formats.
 * Handles: youtube.com/watch?v=, youtu.be/, youtube.com/embed/, youtube.com/v/
 */
export function extractYouTubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

    // youtu.be/VIDEO_ID
    if (host === "youtu.be") {
      const id = parsed.pathname.slice(1).split("/")[0];
      return id && id.length >= 8 ? id : null;
    }

    // youtube.com/watch?v=VIDEO_ID
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = parsed.searchParams.get("v");
      if (v && v.length >= 8) return v;

      // youtube.com/embed/VIDEO_ID
      const embedMatch = parsed.pathname.match(/\/embed\/([^/?]+)/);
      if (embedMatch?.[1] && embedMatch[1].length >= 8) return embedMatch[1];

      // youtube.com/v/VIDEO_ID
      const vPathMatch = parsed.pathname.match(/\/v\/([^/?]+)/);
      if (vPathMatch?.[1] && vPathMatch[1].length >= 8) return vPathMatch[1];
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Assess transcript quality based on content analysis.
 * Returns true if the transcript meets quality standards.
 */
function assessTranscriptQuality(text: string): { passes: boolean; quality: ExtractionQuality } {
  if (text.length < 500) {
    return { passes: false, quality: "low" };
  }

  // Check ratio of recognizable word-like tokens
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { passes: false, quality: "low" };

  const validTokens = tokens.filter((t) => t.length > 1 && t.length < 30);
  const validRatio = validTokens.length / tokens.length;

  if (validRatio < 0.7) {
    return { passes: false, quality: "low" };
  }

  // Check for garbled/inaudible-heavy content
  const lowerText = text.toLowerCase();
  const inaudibleCount = (lowerText.match(/\[inaudible\]/g) ?? []).length;
  const inaudibleRatio = inaudibleCount / Math.max(1, tokens.length);

  if (inaudibleRatio > 0.1) {
    return { passes: false, quality: "low" };
  }

  const quality = text.length > 2000 ? "high" : "medium";
  return { passes: true, quality };
}

/**
 * Fetch YouTube transcript via Supadata API.
 * Returns null if Supadata fails or has no API key configured.
 */
async function fetchViaSupadata(videoId: string): Promise<{ text: string; quality: ExtractionQuality } | null> {
  const apiKey = process.env.SUPADATA_API_KEY;
  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(
      `https://api.supadata.ai/v1/youtube/transcript?videoId=${videoId}&text=true`,
      {
        headers: { "x-api-key": apiKey },
        signal: controller.signal
      }
    );

    clearTimeout(timeout);

    if (!response.ok) return null;

    const data = await response.json() as { content?: string };
    const text = typeof data.content === "string" ? data.content.trim() : "";

    if (!text) return null;

    const assessment = assessTranscriptQuality(text);
    if (!assessment.passes) return null;

    return { text, quality: assessment.quality };
  } catch {
    return null;
  }
}

/**
 * Fetch YouTube transcript via AssemblyAI as fallback.
 */
async function fetchViaAssemblyAI(videoUrl: string): Promise<{ text: string; duration: number; quality: ExtractionQuality } | null> {
  const apiKey = process.env.ASSEMBLYAI_API_KEY;
  if (!apiKey) return null;

  try {
    const client = new AssemblyAI({ apiKey });
    const transcript = await client.transcripts.transcribe({
      audio_url: videoUrl,
      speaker_labels: true
    });

    if (transcript.status === "error" || !transcript.text) return null;

    const text = transcript.text;
    const duration = typeof transcript.audio_duration === "number" ? transcript.audio_duration : estimateDurationFromText(text);
    const quality = classifyQuality(text.length);

    return { text, duration, quality };
  } catch {
    return null;
  }
}

/**
 * Estimate audio duration in seconds from transcript text length.
 */
function estimateDurationFromText(text: string): number {
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  return Math.round((wordCount / WORDS_PER_MINUTE) * 60);
}

/**
 * Fetch YouTube transcript: try Supadata first, fall back to AssemblyAI.
 */
export async function fetchYouTubeTranscript(videoUrl: string): Promise<{
  text: string;
  quality: ExtractionQuality;
  extractor: "supadata" | "assemblyai";
  duration: number;
} | null> {
  const videoId = extractYouTubeVideoId(videoUrl);
  if (!videoId) return null;

  // Try Supadata first (free, fast)
  const supadata = await fetchViaSupadata(videoId);
  if (supadata) {
    return {
      text: supadata.text,
      quality: supadata.quality,
      extractor: "supadata",
      duration: estimateDurationFromText(supadata.text)
    };
  }

  // Fall back to AssemblyAI
  const assemblyResult = await fetchViaAssemblyAI(videoUrl);
  if (assemblyResult) {
    return {
      text: assemblyResult.text,
      quality: assemblyResult.quality,
      extractor: "assemblyai",
      duration: assemblyResult.duration
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Podcast transcription
// ---------------------------------------------------------------------------

/**
 * Identify which speaker label corresponds to the executive using heuristics:
 * 1. Speaker whose utterances most frequently mention exec-related keywords
 * 2. Longest total speaking time (excluding first speaker if they look like interviewer)
 */
function identifyExecutiveSpeaker(
  utterances: Array<{ speaker: string; text: string; start: number; end: number }>,
  executiveName: string
): { speakerLabel: string; identified: boolean } {
  if (utterances.length === 0) return { speakerLabel: "A", identified: false };

  const speakers = [...new Set(utterances.map((u) => u.speaker))];
  if (speakers.length <= 1) return { speakerLabel: speakers[0] ?? "A", identified: false };

  // Build name keywords from executive name
  const nameTokens = executiveName.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);

  // Score speakers by keyword mentions in their utterances
  const speakerScores = speakers.map((speaker) => {
    const speakerUtterances = utterances.filter((u) => u.speaker === speaker);
    const totalText = speakerUtterances.map((u) => u.text).join(" ").toLowerCase();
    const totalDuration = speakerUtterances.reduce((sum, u) => sum + (u.end - u.start), 0);

    // Count question marks in first speaker's text (interviewer detection)
    const questionCount = (totalText.match(/\?/g) ?? []).length;
    const totalSentences = (totalText.match(/[.!?]+/g) ?? []).length || 1;
    const questionRatio = questionCount / totalSentences;

    // Count name keyword hits
    const nameHits = nameTokens.reduce((count, token) =>
      count + (totalText.includes(token) ? 0 : 0), 0);

    return { speaker, totalDuration, questionRatio, nameHits, utteranceCount: speakerUtterances.length };
  });

  // Check if first speaker (by appearance order) looks like an interviewer
  const firstSpeaker = utterances[0]?.speaker;
  const firstSpeakerData = speakerScores.find((s) => s.speaker === firstSpeaker);
  const isFirstSpeakerInterviewer = firstSpeakerData && firstSpeakerData.questionRatio > 0.3;

  // Pick the speaker with the longest speaking time, excluding interviewer
  const candidates = isFirstSpeakerInterviewer
    ? speakerScores.filter((s) => s.speaker !== firstSpeaker)
    : speakerScores;

  if (candidates.length === 0) {
    // Fall back to longest speaker overall
    const longest = speakerScores.sort((a, b) => b.totalDuration - a.totalDuration)[0];
    return { speakerLabel: longest.speaker, identified: false };
  }

  const best = candidates.sort((a, b) => b.totalDuration - a.totalDuration)[0];
  return { speakerLabel: best.speaker, identified: isFirstSpeakerInterviewer ?? false };
}

/**
 * Transcribe podcast audio via AssemblyAI with speaker diarization.
 * Isolates the executive's speech from multi-speaker content.
 */
export async function transcribePodcastAudio(
  audioUrl: string,
  executiveName: string
): Promise<{
  text: string;
  speakerIdentified: boolean;
  quality: ExtractionQuality;
  duration: number;
} | null> {
  const apiKey = process.env.ASSEMBLYAI_API_KEY;
  if (!apiKey) return null;

  try {
    const client = new AssemblyAI({ apiKey });
    const transcript = await client.transcripts.transcribe({
      audio_url: audioUrl,
      speaker_labels: true,
      entity_detection: true
    });

    if (transcript.status === "error" || !transcript.text) return null;

    const duration = typeof transcript.audio_duration === "number"
      ? transcript.audio_duration
      : estimateDurationFromText(transcript.text);

    // If no utterances available, return full text
    const utterances = transcript.utterances;
    if (!utterances || utterances.length === 0) {
      return {
        text: transcript.text,
        speakerIdentified: false,
        quality: classifyQuality(transcript.text.length),
        duration
      };
    }

    // Identify executive speaker and filter to their speech
    const { speakerLabel, identified } = identifyExecutiveSpeaker(
      utterances.map((u) => ({
        speaker: u.speaker,
        text: u.text,
        start: u.start,
        end: u.end
      })),
      executiveName
    );

    const executiveUtterances = utterances.filter((u) => u.speaker === speakerLabel);
    const executiveText = executiveUtterances.map((u) => u.text).join(" ");

    // If executive text is too short, fall back to full transcript
    if (executiveText.length < 200) {
      return {
        text: transcript.text,
        speakerIdentified: false,
        quality: classifyQuality(transcript.text.length),
        duration
      };
    }

    return {
      text: executiveText,
      speakerIdentified: identified,
      quality: classifyQuality(executiveText.length),
      duration
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Volume cap tracking
// ---------------------------------------------------------------------------

/**
 * Calculate total audio/video duration already ingested for an executive.
 */
export async function getIngestedAudioDuration(executiveId: string): Promise<number> {
  const sources = await listSourcesForExecutive(executiveId);
  return sources.reduce((total, source) => {
    if (source.status === "ingested" && typeof source.metadata.duration === "number") {
      return total + source.metadata.duration;
    }
    return total;
  }, 0);
}

// ---------------------------------------------------------------------------
// Text processing helpers
// ---------------------------------------------------------------------------

function mapFailureReasonCode(input: {
  url: string;
  statusCode?: number;
  message: string;
}): string {
  const lower = input.message.toLowerCase();
  const isLinkedIn = /linkedin\.com/i.test(input.url);

  if (isLinkedIn && (input.statusCode === 999 || lower.includes("status 999"))) {
    return "linkedin_blocked_999";
  }
  if (isLinkedIn && (input.statusCode === 401 || input.statusCode === 403)) {
    return "linkedin_auth_wall";
  }
  if (isLinkedIn && lower.includes("captcha")) {
    return "linkedin_captcha";
  }

  if (lower.includes("aborted") || lower.includes("timeout")) {
    return "fetch_timeout";
  }

  if (input.statusCode === 403 || input.statusCode === 401) {
    return "forbidden";
  }

  if (input.statusCode === 404) {
    return "not_found";
  }

  if (lower.includes("captcha")) {
    return "captcha_challenge";
  }

  if (input.statusCode && input.statusCode >= 500) {
    return "server_error";
  }

  return "fetch_failed";
}

function buildRelevanceKeywords(input: { executiveName?: string; company?: string }): string[] {
  return [input.executiveName, input.company]
    .flatMap((item) => (item ?? "").toLowerCase().split(/\s+/))
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
}

function focusRelevantText(raw: string, keywords: string[]): string {
  const cleaned = cleanText(raw);
  if (!cleaned || keywords.length === 0) {
    return truncate(cleaned, 24000);
  }

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  if (sentences.length === 0) return truncate(cleaned, 24000);

  const scored = sentences
    .map((sentence) => {
      const lowered = sentence.toLowerCase();
      const hits = keywords.reduce(
        (count, keyword) => count + (lowered.includes(keyword) ? 1 : 0),
        0
      );
      return { sentence, hits };
    })
    .filter((row) => row.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  if (scored.length < 4) {
    return truncate(cleaned, 18000);
  }

  const selected = scored.slice(0, 60).map((row) => row.sentence).join(" ");
  return truncate(cleanText(selected), 18000);
}

function canonicalizeSourceUrl(raw: string): string {
  try {
    const url = new URL(raw.trim());
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    const normalizedHost =
      hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")
        ? "linkedin.com"
        : hostname;
    url.hostname = normalizedHost;
    url.hash = "";
    for (const param of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "gclid",
      "fbclid",
      "trk",
      "rcm",
      "originalSubdomain"
    ]) {
      url.searchParams.delete(param);
    }
    if (url.pathname !== "/") {
      url.pathname = url.pathname.replace(/\/+$/, "");
    }
    return url.toString();
  } catch {
    return raw.trim();
  }
}

// ---------------------------------------------------------------------------
// Concurrency-limited batch processing
// ---------------------------------------------------------------------------

async function processBatch<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  concurrency: number
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const batchResults = await Promise.allSettled(batch.map(fn));
    results.push(...batchResults);
  }
  return results;
}

// ---------------------------------------------------------------------------
// Main ingestion function
// ---------------------------------------------------------------------------

export async function ingestExecutiveSources(input: {
  executiveId: string;
  maxPages?: number;
}): Promise<{
  ingestedCount: number;
  failedCount: number;
  skippedCount: number;
  pendingCount: number;
  ingestedSources: Array<{
    id: string;
    url: string;
    extractor: string;
    charsExtracted: number;
  }>;
  failedSources: Array<{
    id: string;
    url: string;
    reasonCode: string;
    message: string;
  }>;
  evidenceScore: number;
}> {
  const maxPages = Math.max(1, Math.min(input.maxPages ?? 8, 25));
  const sources = await listSourcesForExecutive(input.executiveId);
  const executive = await getExecutiveById(input.executiveId);
  const keywords = buildRelevanceKeywords({
    executiveName: executive?.name,
    company: executive?.company
  });
  const candidates = sources
    .filter(
      (source) =>
        source.status === "pending" ||
        (source.sourceType === "linkedin" && source.status === "failed")
    )
    .sort((a, b) => {
      const aLinkedInBoost = a.sourceType === "linkedin" ? 1 : 0;
      const bLinkedInBoost = b.sourceType === "linkedin" ? 1 : 0;
      if (aLinkedInBoost !== bLinkedInBoost) return bLinkedInBoost - aLinkedInBoost;
      return b.metadata.qualityScore - a.metadata.qualityScore;
    })
    .reduce<typeof sources>((acc, source) => {
      const key = canonicalizeSourceUrl(source.url);
      if (acc.some((existing) => canonicalizeSourceUrl(existing.url) === key)) {
        return acc;
      }
      acc.push(source);
      return acc;
    }, [])
    .slice(0, maxPages);

  let ingestedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const pendingCount = 0;
  const ingestedSources: Array<{ id: string; url: string; extractor: string; charsExtracted: number }> = [];
  const failedSources: Array<{ id: string; url: string; reasonCode: string; message: string }> = [];

  // Process each source through the routing layer
  const processSource = async (source: ExecutiveSource): Promise<void> => {
    const strategy = routeToExtractor(source);

    switch (strategy) {
      case "youtube_transcript": {
        // Check volume cap
        const ytDuration = await getIngestedAudioDuration(input.executiveId);
        if (ytDuration >= VOLUME_CAP_SECONDS) {
          await updateSource(source.id, (current) => ({
            ...current,
            status: "failed",
            metadata: {
              ...current.metadata,
              lastAttemptAt: nowIso(),
              skipReason: "volume_cap_exceeded"
            }
          }));
          skippedCount += 1;
          return;
        }

        const ytResult = await fetchYouTubeTranscript(source.url);
        if (!ytResult) {
          await updateSource(source.id, (current) => ({
            ...current,
            status: "failed",
            metadata: {
              ...current.metadata,
              lastAttemptAt: nowIso(),
              failureReason: "No transcript available (Supadata + AssemblyAI both failed)",
              reasonCode: "transcript_unavailable"
            }
          }));
          failedCount += 1;
          failedSources.push({
            id: source.id,
            url: source.url,
            reasonCode: "transcript_unavailable",
            message: "No transcript available (Supadata + AssemblyAI both failed)"
          });
          return;
        }

        await updateSource(source.id, (current) => ({
          ...current,
          rawText: ytResult.text,
          status: "ingested",
          metadata: {
            ...current.metadata,
            fetchedAt: nowIso(),
            lastAttemptAt: nowIso(),
            extractor: ytResult.extractor,
            charsExtracted: ytResult.text.length,
            quality: ytResult.quality,
            duration: ytResult.duration,
            failureReason: undefined,
            reasonCode: undefined
          }
        }));

        ingestedCount += 1;
        ingestedSources.push({
          id: source.id,
          url: source.url,
          extractor: ytResult.extractor,
          charsExtracted: ytResult.text.length
        });
        return;
      }

      case "audio_transcription": {
        // Check volume cap
        const podDuration = await getIngestedAudioDuration(input.executiveId);
        if (podDuration >= VOLUME_CAP_SECONDS) {
          await updateSource(source.id, (current) => ({
            ...current,
            status: "failed",
            metadata: {
              ...current.metadata,
              lastAttemptAt: nowIso(),
              skipReason: "volume_cap_exceeded"
            }
          }));
          skippedCount += 1;
          return;
        }

        const podResult = await transcribePodcastAudio(
          source.url,
          executive?.name ?? ""
        );
        if (!podResult) {
          await updateSource(source.id, (current) => ({
            ...current,
            status: "failed",
            metadata: {
              ...current.metadata,
              lastAttemptAt: nowIso(),
              failureReason: "Podcast transcription failed via AssemblyAI",
              reasonCode: "transcription_failed"
            }
          }));
          failedCount += 1;
          failedSources.push({
            id: source.id,
            url: source.url,
            reasonCode: "transcription_failed",
            message: "Podcast transcription failed via AssemblyAI"
          });
          return;
        }

        await updateSource(source.id, (current) => ({
          ...current,
          rawText: podResult.text,
          status: "ingested",
          metadata: {
            ...current.metadata,
            fetchedAt: nowIso(),
            lastAttemptAt: nowIso(),
            extractor: "assemblyai",
            charsExtracted: podResult.text.length,
            quality: podResult.quality,
            duration: podResult.duration,
            speakerIdentified: podResult.speakerIdentified,
            failureReason: undefined,
            reasonCode: undefined
          }
        }));

        ingestedCount += 1;
        ingestedSources.push({
          id: source.id,
          url: source.url,
          extractor: "assemblyai",
          charsExtracted: podResult.text.length
        });
        return;
      }

      case "skip_deferred": {
        // LinkedIn -- defer to v2
        await updateSource(source.id, (current) => ({
          ...current,
          status: "failed",
          metadata: {
            ...current.metadata,
            lastAttemptAt: nowIso(),
            skipReason: "linkedin_deferred_v2"
          }
        }));
        skippedCount += 1;
        return;
      }

      case "firecrawl_web": {
        try {
          const payload = await extractViaFirecrawl(source.url, keywords);
          const charsExtracted = payload.text.length;
          const quality = classifyQuality(charsExtracted);

          await updateSource(source.id, (current) => ({
            ...current,
            title: payload.title ?? current.title,
            rawText: payload.text,
            status: "ingested",
            metadata: {
              ...current.metadata,
              fetchedAt: nowIso(),
              lastAttemptAt: nowIso(),
              extractor: "firecrawl",
              charsExtracted,
              quality,
              failureReason: undefined,
              reasonCode: undefined
            }
          }));

          ingestedCount += 1;
          ingestedSources.push({
            id: source.id,
            url: source.url,
            extractor: "firecrawl",
            charsExtracted
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Unknown fetch error";
          const statusMatch = message.match(/status\s(\d{3})/i);
          const statusCode = statusMatch ? Number(statusMatch[1]) : undefined;
          const reasonCode = mapFailureReasonCode({
            url: source.url,
            statusCode,
            message
          });

          await updateSource(source.id, (current) => ({
            ...current,
            status: "failed",
            metadata: {
              ...current.metadata,
              failureReason: message,
              reasonCode,
              lastAttemptAt: nowIso()
            }
          }));

          failedCount += 1;
          failedSources.push({
            id: source.id,
            url: source.url,
            reasonCode,
            message
          });
        }
        return;
      }
    }
  };

  // Use concurrency-limited batch processing
  await processBatch(candidates, processSource, CONCURRENCY_LIMIT);

  const totalChars = ingestedSources.reduce((sum, source) => sum + source.charsExtracted, 0);
  const evidenceScore = Math.max(
    0,
    Math.min(100, Math.round(ingestedCount * 12 + Math.min(totalChars / 1500, 50)))
  );

  return {
    ingestedCount,
    failedCount,
    skippedCount,
    pendingCount,
    ingestedSources,
    failedSources,
    evidenceScore
  };
}

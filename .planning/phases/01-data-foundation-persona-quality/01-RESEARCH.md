# Phase 1: Data Foundation & Persona Quality - Research

**Researched:** 2026-03-05
**Domain:** Multi-source data ingestion (web, video/audio, user uploads) and LLM-powered persona synthesis
**Confidence:** HIGH

## Summary

Phase 1 replaces the current brittle ingestion pipeline (DuckDuckGo HTML scraping, direct fetch with Jina Reader fallback, keyword-based persona synthesis) with a robust, API-driven system that reliably discovers, ingests, and synthesizes executive data into high-fidelity personas. The current system has three critical weaknesses: (1) discovery relies on fragile HTML scraping of DuckDuckGo, (2) ingestion fails silently on JS-rendered pages, LinkedIn, and YouTube content, and (3) persona generation falls back to keyword counting that produces generic profiles.

The recommended approach uses Firecrawl for web page extraction (replacing the 3-tier fetch chain), Supadata for YouTube transcript extraction, AssemblyAI for podcast/audio transcription, and a multi-pass LLM pipeline (Gemini Flash for extraction, Claude Opus for synthesis) to produce evidence-grounded personas. The existing `PersonaProfile` type, repository facade, evidence stats computation, and source type system are well-designed and should be extended rather than replaced. User-provided data (paste or file upload) feeds into the same pipeline as auto-discovered sources.

**Primary recommendation:** Replace ingestion extractors with Firecrawl + Supadata + AssemblyAI, upgrade persona synthesis from Gemini-only `requestStructuredJson` to multi-pass extraction (Gemini Flash) + single-pass synthesis (Claude Opus), and extend `PersonaProfile` with vocabulary fingerprint, conversation patterns, and emotional triggers.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Smart prioritization -- discover broadly across search engines, but rank and ingest highest-signal sources first (talks/interviews > articles > company bios > press mentions)
- Target 5-10 solid sources per executive -- quality over quantity
- When insufficient public data exists (2-3 sources only): generate persona with a low-confidence warning AND prompt user to upload their own context to improve fidelity
- YouTube: Start with free transcripts (auto-captions, Supadata); fall back to full audio transcription (Whisper/Deepgram) only when transcript quality is poor
- Podcasts: Auto-discover podcast appearances during the source discovery step -- don't require manual URL entry
- Volume cap: Process up to ~2 hours of content total per executive, prioritizing the most relevant/recent appearances
- All three persona dimensions are equally important: communication style (how they talk), strategic positions (what they care about), and behavioral patterns (how they react)
- Presentation: Summary card as default view (key traits, style, top concerns), expandable to full detailed profile with sections for each dimension and source citations
- Persona editing: Guided corrections -- user can flag things as wrong and add notes, then system re-generates the persona incorporating corrections (no direct field editing)
- Confidence indicator: Simple High/Medium/Low score based on data coverage
- Accepted formats: Free-text notes (paste in) and file uploads (PDF, DOCX, TXT -- meeting transcripts, email threads, pitch decks)
- No URL submission form or structured fields -- keep it simple
- Timing: User adds context before each call (session-specific), not locked to executive profile creation

### Claude's Discretion
- Recency weighting algorithm for source ranking
- Speaker identification approach for multi-speaker audio
- How to weight user-provided data against auto-discovered sources
- Exact source ranking algorithm (within the talks > articles > bios priority framework)
- Handling of sources with paywalls or access restrictions

### Deferred Ideas (OUT OF SCOPE)
- Twitter/X post analysis -- v2 feature, platform API constraints make this unreliable
- LinkedIn deep profile analysis -- v2 feature, aggressive anti-scraping measures
- Executive profile page UI -- Phase 5 (UX-02), this phase focuses on the data pipeline and persona generation logic
- Pre-call briefing generation -- Phase 5 (UX-03)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| INGEST-01 | User can auto-discover 5-15 public sources for any named executive with reliable results | Replace DuckDuckGo HTML scraping with Exa semantic search as primary + Perplexity as secondary. Add podcast discovery queries. Existing source type classification and quality scoring framework is sound -- extend with recency weighting. |
| INGEST-02 | User can ingest web pages with structured text extraction that handles anti-bot measures and JS-rendered pages | Replace the 3-tier extraction chain (direct fetch -> Jina Reader -> Exa fallback) with Firecrawl single API call. Handles JS rendering, anti-bot, returns clean markdown. |
| INGEST-03 | User can ingest YouTube videos and podcast episodes via audio transcription | YouTube: Supadata transcript API for auto-captions (free tier), fall back to AssemblyAI batch transcription when quality is poor. Podcasts: auto-discover via search queries, transcribe with AssemblyAI. Volume cap enforced at ~2 hours total. |
| INGEST-04 | User can manually add sources and upload their own context | New API route for text paste and file upload (PDF via pdf-parse, DOCX via mammoth, TXT direct). Stored as `ExecutiveSource` with `discoveredBy: "manual"`. User data added per-session, not locked to executive profile. |
| PERSONA-01 | System generates a high-fidelity persona profile from all ingested sources | Multi-pass pipeline: Gemini Flash extracts communication style, strategic priorities, behavioral patterns, and vocabulary per source. Claude Opus synthesizes all extractions into unified `PersonaProfile` with extended fields (vocabularyFingerprint, conversationPatterns, emotionalTriggers). |
| PERSONA-02 | Persona includes citation tracking so users can see why the AI thinks the exec cares about specific topics | Existing `citations` array on `PersonaProfile` already supports `sourceId` + `snippet`. Synthesis prompt must enforce citation generation. Source references link back to `ExecutiveSource` records. |
| PERSONA-03 | Persona confidence indicator shows users whether enough data exists | Existing `computePersonaEvidenceStats()` produces `evidenceScore`, `sourceCoverage`, `degradedMode`, `missingEvidenceReasons`. Map to High/Medium/Low bands. Surface in API response and (minimally) in the session creation UI. |
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@mendable/firecrawl-js` | ^4.15 | Web page scraping and structured extraction | Replaces brittle 3-tier extraction chain. Handles JS rendering, anti-bot, CAPTCHAs. Returns clean markdown. Native Zod-compatible schema extraction. HIGH confidence -- verified via Context7 and official docs. |
| `assemblyai` | ^4.x | Audio/video transcription (batch) | Universal-2 model for batch podcast transcription. Speaker diarization built-in. $0.15/hr. Used for podcast episodes and YouTube fallback when auto-captions are poor. HIGH confidence. |
| `@anthropic-ai/sdk` | latest | Claude API for persona synthesis | Persona synthesis requires 1M token context window (Claude Opus) for single-pass synthesis of all evidence. Structured output via SDK. HIGH confidence. |
| `pdf-parse` | ^1.1 | PDF text extraction for user uploads | Standard Node.js PDF text extraction. Lightweight, no native dependencies. HIGH confidence. |
| `mammoth` | ^1.8 | DOCX text extraction for user uploads | Extracts text from .docx files. Well-maintained, pure JS. HIGH confidence. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Supadata API | raw fetch | YouTube transcript extraction | First-try for YouTube videos (free auto-captions). Before falling back to AssemblyAI. MEDIUM confidence -- limited reliability data. |
| Exa Search API | raw fetch (already integrated) | Semantic source discovery | Primary discovery engine. Already integrated. Keep and enhance with podcast-specific queries. HIGH confidence. |
| Perplexity API | raw fetch (already integrated) | AI-powered source discovery | Secondary discovery engine. Already integrated. Useful for finding podcast appearances. HIGH confidence. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Firecrawl | Apify | Apify is more flexible (10K+ actors) but requires per-actor configuration. Firecrawl is simpler for pure web extraction. Use Apify only if LinkedIn deep scraping is added in v2. |
| AssemblyAI (batch) | Deepgram | Deepgram is faster for real-time but AssemblyAI has better batch features (auto-chapters, topic detection) at lower cost. Deepgram is recommended for Phase 2 (real-time coaching). |
| `@anthropic-ai/sdk` | raw fetch to Claude API | SDK provides typed responses, streaming helpers, and structured output support. Worth the dependency for the persona synthesis use case. |
| Supadata | `youtube-transcript` npm | npm package scrapes YouTube directly and may break with YouTube changes. Supadata is an API with better reliability. |
| `pdf-parse` | `pdfjs-dist` | pdfjs-dist is heavier (Mozilla's full PDF renderer). pdf-parse is lighter and sufficient for text extraction. |

**Installation:**
```bash
npm install @mendable/firecrawl-js assemblyai @anthropic-ai/sdk pdf-parse mammoth
npm install -D @types/pdf-parse
```

## Architecture Patterns

### Recommended Project Structure

```
lib/
├── services/
│   ├── discovery.ts        # MODIFY: Replace DuckDuckGo primary with Exa, add podcast queries
│   ├── ingestion.ts        # MODIFY: Replace 3-tier chain with Firecrawl, add YouTube/podcast/upload paths
│   ├── persona.ts          # MODIFY: Keep evidence stats, extend PersonaProfile type
│   ├── llm.ts              # MODIFY: Add Claude Opus synthesis path, multi-pass extraction
│   └── extraction.ts       # NEW: Multi-pass Gemini extraction (comm style, priorities, behavior, vocab)
├── types/
│   └── domain.ts           # MODIFY: Extend PersonaProfile, add new SourceType values
├── store/
│   ├── repository.ts       # MODIFY: Add user upload storage methods
│   ├── supabase-repository.ts  # MODIFY: Implement new methods
│   └── file-repository.ts  # MODIFY: Implement new methods
└── utils/
    └── text.ts             # MODIFY: Add PDF/DOCX text extraction helpers
app/
└── api/
    ├── executives/
    │   ├── discover/route.ts      # MODIFY: Updated discovery flow
    │   ├── [id]/
    │   │   ├── ingest/route.ts    # MODIFY: New extraction pipeline
    │   │   ├── upload/route.ts    # NEW: User file upload + text paste endpoint
    │   │   └── persona/
    │   │       └── generate/route.ts  # MODIFY: Multi-pass synthesis pipeline
    └── sessions/
        └── [id]/
            └── context/route.ts   # NEW: Per-session user context attachment
```

### Pattern 1: Multi-Pass Extraction Pipeline

**What:** Split persona generation into parallel extraction passes (Gemini Flash) followed by single-pass synthesis (Claude Opus).
**When to use:** When processing 5-15 sources of varied types into a unified behavioral profile.
**Why:** Parallel extraction is faster and cheaper than one giant prompt. Synthesis benefits from Claude's deeper reasoning and 1M context window.

```typescript
// Extraction pass (one per dimension, run in parallel via Promise.all)
interface ExtractionPass {
  dimension: "communication_style" | "strategic_priorities" | "behavioral_patterns" | "vocabulary";
  model: "gemini-2.0-flash";  // Fast, cheap
  sources: ExecutiveSource[];  // Subset relevant to this dimension
  schema: ZodSchema;           // Typed output per dimension
}

// Synthesis pass (single, after all extractions complete)
interface SynthesisPass {
  model: "claude-opus-4-6";   // Deep reasoning, 1M context
  extractions: ExtractionResult[];  // All extraction outputs
  rawEvidence: string;              // Concatenated source text
  schema: PersonaProfileSchema;     // Full PersonaProfile output
}
```

### Pattern 2: Source Type Routing

**What:** Route each discovered source to the appropriate extractor based on its type/URL pattern.
**When to use:** During the ingestion step, after discovery has produced a ranked list of source URLs.

```typescript
function routeToExtractor(source: ExecutiveSource): ExtractorType {
  if (/youtube\.com|youtu\.be/.test(source.url)) return "youtube_transcript";
  if (/podcast|anchor\.fm|spotify\.com\/episode/.test(source.url)) return "audio_transcription";
  if (/linkedin\.com/.test(source.url)) return "skip_deferred";  // v2
  return "firecrawl_web";  // Default: web page extraction
}
```

### Pattern 3: Graceful Degradation with Quality Signals

**What:** Every step in the pipeline produces quality metadata. Low-quality signals propagate upward to the confidence indicator.
**When to use:** Always -- this is a cross-cutting concern.

```typescript
// Each source gets quality metadata after extraction
interface ExtractionResult {
  sourceId: string;
  text: string;
  charCount: number;
  extractor: "firecrawl" | "supadata" | "assemblyai" | "user_upload";
  quality: "high" | "medium" | "low";  // Based on char count, extractor success, content relevance
  speakerIdentified: boolean;          // For multi-speaker audio
}

// Persona synthesis uses quality signals
// Low-quality sources get lower weight in synthesis prompt
// Overall confidence = f(source count, diversity, quality distribution)
```

### Anti-Patterns to Avoid

- **Monolithic prompt:** Do NOT send all source text + all extraction instructions in a single LLM call. Split into extraction passes (cheap, parallel) and synthesis (expensive, single).
- **Silent fallback without signals:** The current system falls back to heuristic persona generation without any user-visible signal. Every fallback MUST set `calibration.degradedMode = true` and populate `missingEvidenceReasons`.
- **Sequential source fetching:** Do NOT fetch sources one at a time. Use `Promise.allSettled()` with concurrency limits (3-5 parallel) for both discovery and ingestion.
- **Trusting auto-captions blindly:** YouTube auto-captions can be garbage (especially for technical terms, proper nouns). Check quality indicators before accepting -- if transcript is mostly garbled, fall back to AssemblyAI transcription.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Web page text extraction | Custom HTML parser (current `extractText()` function) | Firecrawl `/scrape` endpoint | Current parser fails on JS-rendered pages, anti-bot protection, complex layouts. Firecrawl handles all of this. |
| YouTube transcript extraction | YouTube page scraping or yt-dlp | Supadata API (primary), AssemblyAI (fallback) | YouTube changes its page structure frequently. API-based extraction is more reliable. |
| PDF text extraction | Custom PDF parser | `pdf-parse` npm package | PDF parsing has edge cases (encrypted PDFs, scanned images, complex layouts). Library handles these. |
| DOCX text extraction | Custom XML parser | `mammoth` npm package | DOCX is a complex XML format. Library handles styles, tables, embedded objects. |
| Speaker diarization | Heuristic speaker detection from transcript text | AssemblyAI speaker diarization | Diarization requires audio signal processing. API returns speaker labels per segment. |
| Source quality scoring | N/A (keep existing) | Existing `computePersonaEvidenceStats()` | The current implementation is well-designed. Extend, don't replace. |

**Key insight:** The ingestion pipeline's reliability depends entirely on using APIs over scraping. Every scraping-based approach in the current codebase has documented failure modes (LinkedIn 999, DuckDuckGo HTML changes, Jina downtime). APIs cost money but they work.

## Common Pitfalls

### Pitfall 1: YouTube Transcript Quality Varies Wildly

**What goes wrong:** Auto-generated captions for YouTube videos can be 30-60% accurate for technical content, accented speakers, or older videos. Using garbage transcripts poisons the persona.
**Why it happens:** YouTube's auto-caption model struggles with domain-specific vocabulary, proper nouns, and non-native English speakers -- exactly the kind of content executives produce.
**How to avoid:** After fetching a Supadata transcript, run a quality check: (a) character count > 500, (b) ratio of recognizable English words > 70%, (c) presence of the executive's name somewhere in the transcript. If any check fails, fall back to AssemblyAI batch transcription of the audio.
**Warning signs:** Transcript contains many "[inaudible]" markers, nonsensical word sequences, or zero mention of expected topics.

### Pitfall 2: Persona Hallucination from Insufficient Data

**What goes wrong:** When only 2-3 low-quality sources exist, the LLM fills gaps with plausible-sounding but fabricated behavioral traits. The persona looks complete but is fiction.
**Why it happens:** LLMs are trained to be helpful and will generate coherent persona profiles even from minimal evidence. The model doesn't distinguish between inference and invention.
**How to avoid:** Enforce minimum evidence thresholds before LLM synthesis: at least 3 ingested sources with > 500 chars each. When below threshold, generate with `degradedMode: true`, constrain the synthesis prompt to ONLY what evidence supports, and flag gaps explicitly. The prompt must include: "If evidence is insufficient for a dimension, say 'Insufficient data' rather than inferring."
**Warning signs:** Persona has detailed behavioral traits but citations array is mostly empty or cites the same source repeatedly.

### Pitfall 3: Firecrawl Rate Limits and Costs

**What goes wrong:** Firecrawl has rate limits (varies by plan) and costs per scrape. Batch ingesting 15 sources simultaneously can hit rate limits or incur unexpected costs.
**Why it happens:** Free tier has low limits. Even paid plans have per-minute rate caps.
**How to avoid:** Use `batch_scrape` endpoint (processes multiple URLs in one request, handles rate limiting internally). Implement a queue with concurrency limit of 3-5. Cache extraction results in `executive_sources.raw_text` to avoid re-scraping. Track API usage.
**Warning signs:** 429 responses from Firecrawl, increasing latency on ingestion requests.

### Pitfall 4: File Upload Security

**What goes wrong:** User uploads malicious files (oversized PDFs, path traversal in filenames, executable content disguised as documents).
**Why it happens:** File upload is a classic attack vector. The current codebase has no upload handling.
**How to avoid:** Validate file type by content (magic bytes), not just extension. Enforce size limits (10MB max). Process uploads in memory (no filesystem writes). Sanitize extracted text before storage. Never expose file paths to the client.
**Warning signs:** Unusually large files, files with mismatched extension/content-type, extraction producing binary garbage.

### Pitfall 5: Multi-Speaker Audio Without Diarization

**What goes wrong:** Podcast/interview transcripts contain multiple speakers but all text is attributed to the target executive. The persona incorporates the interviewer's communication patterns.
**Why it happens:** Basic transcription returns a single stream of text without speaker labels. Without diarization, there is no way to isolate the executive's speech.
**How to avoid:** For multi-speaker content (interviews, podcasts), always use AssemblyAI with `speaker_labels: true`. After diarization, use a heuristic to identify the executive's speaker label: the speaker who is introduced by name, speaks for the longest total duration, or whose speech most closely matches the executive's known company/role context. Allow user confirmation if identification is ambiguous (Claude's discretion area).
**Warning signs:** Persona shows contradictory communication styles (e.g., both "interviewer-style questioning" and "executive directive speech").

## Code Examples

### Firecrawl Web Extraction (replaces current 3-tier chain)

```typescript
// Source: Firecrawl docs (Context7 verified)
import FirecrawlApp from "@mendable/firecrawl-js";

const firecrawl = new FirecrawlApp({ apiKey: process.env.FIRECRAWL_API_KEY! });

// Single page extraction
const result = await firecrawl.scrapeUrl(source.url, {
  formats: ["markdown"],
  timeout: 15000,
});

if (result.success) {
  const text = result.markdown ?? "";
  const title = result.metadata?.title ?? "";
  // Store in executive_sources.raw_text
}

// Batch extraction (for multiple sources at once)
const batchResult = await firecrawl.batchScrapeUrls(
  sources.map(s => s.url),
  { formats: ["markdown"] }
);
```

### YouTube Transcript via Supadata

```typescript
// Source: Supadata API docs (MEDIUM confidence)
async function fetchYouTubeTranscript(videoUrl: string): Promise<string | null> {
  const videoId = extractVideoId(videoUrl);
  if (!videoId) return null;

  const response = await fetch(
    `https://api.supadata.ai/v1/youtube/transcript?videoId=${videoId}&text=true`,
    {
      headers: { "x-api-key": process.env.SUPADATA_API_KEY! },
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!response.ok) return null;
  const data = await response.json();
  return data.content ?? null;
}
```

### AssemblyAI Batch Transcription (podcast fallback)

```typescript
// Source: AssemblyAI docs (HIGH confidence)
import { AssemblyAI } from "assemblyai";

const client = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY! });

const transcript = await client.transcripts.transcribe({
  audio_url: audioUrl,
  speaker_labels: true,     // Speaker diarization
  auto_chapters: true,      // Topic segmentation
  entity_detection: true,   // Company/person/number detection
});

// Filter to target executive's speech only
const executiveSpeech = transcript.utterances
  ?.filter(u => u.speaker === identifiedSpeakerLabel)
  .map(u => u.text)
  .join(" ");
```

### Multi-Pass Persona Synthesis

```typescript
// Extraction passes (parallel, Gemini Flash)
const [styleResult, prioritiesResult, behaviorResult, vocabResult] = await Promise.all([
  extractCommunicationStyle(sources, executive),    // Gemini Flash
  extractStrategicPriorities(sources, executive),   // Gemini Flash
  extractBehavioralPatterns(sources, executive),     // Gemini Flash
  extractVocabularyFingerprint(sources, executive),  // Gemini Flash
]);

// Synthesis pass (single, Claude Opus)
const personaProfile = await synthesizePersona({
  executive,
  extractions: { styleResult, prioritiesResult, behaviorResult, vocabResult },
  rawEvidence: concatenatedSourceText,
  model: "claude-opus-4-6",
});
```

### Extended PersonaProfile Type

```typescript
// Extend existing PersonaProfile (lib/types/domain.ts)
export interface PersonaProfile {
  // Existing fields (keep all)
  riskTolerance: "low" | "medium" | "high";
  strategicPriorities: string[];
  communicationStyle: "direct" | "analytical" | "collaborative";
  typicalObjections: string[];
  evidenceExpectations: string[];
  pressureTraits: string[];
  summary: string;
  citations: Array<{ sourceId: string; snippet: string }>;
  customContext?: string;
  calibration?: { degradedMode: boolean; evidenceScore: number; sourceCoverage: number; missingEvidenceReasons: string[] };

  // NEW fields for Phase 1
  vocabularyFingerprint?: {
    frequentPhrases: string[];     // Actual phrases this person uses
    formalityLevel: number;         // 1-10 scale
    technicalDensity: number;       // 1-10 scale
    sentenceComplexity: "simple" | "moderate" | "complex";
  };
  conversationPatterns?: {
    openingStyle: string;           // How they start conversations
    questioningStyle: string;       // How they probe/challenge
    redirectionTriggers: string[];  // What causes them to change topic
    closingPatterns: string[];      // How they wrap up
  };
  emotionalTriggers?: {
    positiveReactions: string[];    // Topics/approaches that make them engage
    negativeReactions: string[];    // Topics/approaches that cause pushback
    neutralZones: string[];         // Areas they're indifferent to
  };
}
```

## State of the Art

| Old Approach (current codebase) | Current Approach (recommended) | When Changed | Impact |
|--------------------------------|-------------------------------|--------------|--------|
| DuckDuckGo HTML scraping for discovery | Exa semantic search + Perplexity AI | 2025 (Exa matured) | Reliable discovery without fragile HTML parsing |
| Direct fetch + Jina Reader + Exa 3-tier extraction | Firecrawl single API | 2025 (Firecrawl v4+) | Handles JS rendering, anti-bot, returns clean markdown |
| No YouTube/podcast ingestion | Supadata + AssemblyAI | 2025 | Captures communication style from actual speech |
| Gemini-only persona generation via `requestStructuredJson` | Multi-pass Gemini extraction + Claude Opus synthesis | 2025 (Claude 1M context) | Much higher fidelity persona from deeper reasoning |
| Keyword counting heuristic fallback (`synthesizePersonaProfile`) | LLM-primary with evidence threshold gates | Always existed as antipattern | Prevents generic "keyword salad" personas |

**Deprecated/outdated:**
- `fetchViaJinaReader()` in ingestion.ts: Replace with Firecrawl. Jina is unreliable and doesn't handle JS-rendered pages.
- `searchDuckDuckGo()` in discovery.ts: Demote to last-resort fallback. HTML scraping is fragile.
- `fetchLinkedInViaExa()` in ingestion.ts: LinkedIn deep analysis is deferred to v2. Keep basic Exa extraction as best-effort but don't depend on it.

## Open Questions

1. **Supadata reliability at scale**
   - What we know: Supadata provides YouTube transcript extraction via API. Free tier exists.
   - What's unclear: Rate limits, accuracy for auto-captions on older/niche videos, handling of videos without any captions.
   - Recommendation: Use Supadata as first-try with quality checks. Fall back to AssemblyAI for any video where Supadata returns poor results. Monitor success rate during initial rollout.

2. **Claude Opus structured output with extended PersonaProfile schema**
   - What we know: Claude supports `output_config.format` for structured JSON. The PersonaProfile schema is complex (nested objects, arrays, enums).
   - What's unclear: Whether extended thinking + structured output produces consistent results for schemas this complex. The `output_config.format` parameter is recently introduced.
   - Recommendation: Validate with 3-5 test executives during implementation. Have Zod validation as safety net. If structured output is unreliable, fall back to regular JSON mode with prompt-based schema enforcement + Zod parsing.

3. **Podcast discovery accuracy**
   - What we know: Exa and Perplexity can discover podcast appearances when queried specifically.
   - What's unclear: How reliably they find actual podcast episodes (vs. podcast-related articles or directories). How to get audio URLs from podcast landing pages.
   - Recommendation: Add podcast-specific search queries (e.g., "{name} podcast interview episode"). For audio URL extraction, use Firecrawl to scrape the podcast page and look for audio player links or RSS feed references. Accept that some podcast appearances will require manual URL input.

4. **Recency weighting algorithm (Claude's discretion)**
   - What we know: More recent sources are generally more relevant. But older landmark speeches/interviews may be highly informative.
   - Recommendation: Exponential decay with half-life of 2 years. Sources < 1 year get full weight, 1-3 years get 0.7x, 3-5 years get 0.4x, 5+ years get 0.2x. Exception: sources with high engagement signals (YouTube views > 100K, major publication) get a 1.5x boost regardless of age. This is a starting point -- adjust based on results.

5. **User-uploaded file storage approach**
   - What we know: Users upload PDFs, DOCX, TXT. Current system has no file storage (no S3, no blob store).
   - Recommendation: Do NOT store the files themselves. Extract text immediately on upload, store the extracted text in `executive_sources.raw_text` with `discoveredBy: "manual"`, discard the original file. This avoids needing file storage infrastructure. The tradeoff is that users cannot re-download their uploaded files, but the extracted text is preserved.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 3.0.8 |
| Config file | `vitest.config.ts` |
| Quick run command | `npx vitest run tests/persona.test.ts tests/discovery.test.ts` |
| Full suite command | `npm test` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| INGEST-01 | Discovery returns 5-15 ranked sources for a known executive | unit | `npx vitest run tests/discovery.test.ts` | Yes (extend) |
| INGEST-02 | Firecrawl extraction produces clean markdown from JS-rendered pages | integration | `npx vitest run tests/ingestion.test.ts` | No (Wave 0) |
| INGEST-03 | YouTube/podcast transcripts extracted with speaker identification | integration | `npx vitest run tests/ingestion.test.ts` | No (Wave 0) |
| INGEST-04 | User upload (PDF/DOCX/TXT) produces extracted text | unit | `npx vitest run tests/upload.test.ts` | No (Wave 0) |
| PERSONA-01 | Multi-pass extraction + synthesis produces PersonaProfile with all required fields | unit | `npx vitest run tests/persona.test.ts` | Yes (extend) |
| PERSONA-02 | Generated persona includes citations referencing specific sources | unit | `npx vitest run tests/persona.test.ts` | Yes (extend) |
| PERSONA-03 | Confidence indicator correctly maps to High/Medium/Low | unit | `npx vitest run tests/persona.test.ts` | Yes (extend) |

### Sampling Rate
- **Per task commit:** `npx vitest run tests/persona.test.ts tests/discovery.test.ts`
- **Per wave merge:** `npm test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `tests/ingestion.test.ts` -- covers INGEST-02, INGEST-03 (Firecrawl, Supadata, AssemblyAI extraction paths)
- [ ] `tests/upload.test.ts` -- covers INGEST-04 (PDF/DOCX/TXT text extraction)
- [ ] Extend `tests/discovery.test.ts` -- add podcast discovery queries, recency weighting
- [ ] Extend `tests/persona.test.ts` -- multi-pass extraction, extended PersonaProfile fields, citation enforcement

## Sources

### Primary (HIGH confidence)
- Firecrawl docs (Context7) - scrape, batch_scrape, extract endpoints, Zod-compatible schema
- AssemblyAI docs (Context7) - batch transcription, speaker diarization, auto-chapters
- Deep codebase analysis: `lib/services/discovery.ts`, `lib/services/ingestion.ts`, `lib/services/persona.ts`, `lib/services/llm.ts`, `lib/types/domain.ts`, `lib/store/repository.ts`, `supabase/schema.sql`

### Secondary (MEDIUM confidence)
- [Supadata YouTube Transcript API](https://supadata.ai/youtube-transcript-api) - transcript extraction endpoint
- [Claude Opus 4.6](https://www.anthropic.com/claude/opus) - 1M context window, structured output
- [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript) - TypeScript SDK with structured output support

### Tertiary (LOW confidence)
- Supadata rate limits and reliability at scale -- limited production data
- Claude `output_config.format` reliability with complex nested schemas -- recently introduced feature

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Firecrawl, AssemblyAI verified via Context7. Claude Opus verified via official docs. pdf-parse and mammoth are mature packages.
- Architecture: HIGH - Multi-pass extraction + synthesis is a well-documented pattern. Existing codebase architecture (repository facade, service layer, domain types) is preserved.
- Pitfalls: HIGH - Grounded in current codebase analysis (documented failure modes in ingestion.ts, persona.ts) plus API documentation review.

**Research date:** 2026-03-05
**Valid until:** 2026-04-05 (30 days -- stable domain, APIs versioned)

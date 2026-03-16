---
phase: 01-data-foundation-persona-quality
plan: 02
subsystem: api, ingestion
tags: [assemblyai, supadata, pdf-parse, mammoth, youtube, podcast, file-upload, transcription]

# Dependency graph
requires:
  - phase: 01-data-foundation-persona-quality (plan 01)
    provides: Discovery pipeline, ExecutiveSource types, routeToExtractor routing, Firecrawl web extraction
provides:
  - YouTube transcript extraction (Supadata primary, AssemblyAI fallback)
  - Podcast transcription with speaker diarization via AssemblyAI
  - Volume cap enforcement (~2 hours audio/video per executive)
  - File upload endpoint (PDF/DOCX/TXT extraction via magic byte detection)
  - Text paste endpoint for free-text notes
  - Per-session context attachment endpoint
  - File extraction helpers (extractTextFromPdf, extractTextFromDocx, detectFileType)
affects: [01-data-foundation-persona-quality plan 03 (persona synthesis), session flow, executive ingestion]

# Tech tracking
tech-stack:
  added: [assemblyai, pdf-parse, mammoth, @types/pdf-parse]
  patterns: [magic-byte file detection, dual-extractor fallback (supadata -> assemblyai), volume cap tracking, per-session context attachment]

key-files:
  created:
    - app/api/executives/[id]/upload/route.ts
    - app/api/sessions/[id]/context/route.ts
    - tests/upload.test.ts
  modified:
    - lib/services/ingestion.ts
    - lib/utils/text.ts
    - lib/types/domain.ts
    - tests/ingestion.test.ts
    - package.json

key-decisions:
  - "Supadata as primary YouTube transcriber (free, fast) with AssemblyAI as quality fallback"
  - "Magic byte detection for file types instead of extension-based validation"
  - "Volume cap tracked via metadata.duration field on ingested sources"
  - "Per-session context appended to session contextText rather than stored separately"
  - "File uploads processed in-memory only, no disk persistence"

patterns-established:
  - "Dual-extractor fallback: try fast/cheap first, fall back to robust on quality failure"
  - "Quality assessment: token ratio + inaudible detection for transcript validation"
  - "Executive speaker isolation: interviewer detection via question ratio heuristic"

requirements-completed: [INGEST-03, INGEST-04]

# Metrics
duration: 7min
completed: 2026-03-05
---

# Phase 1 Plan 02: YouTube/Podcast Ingestion and File Upload Summary

**YouTube/podcast transcript extraction via Supadata+AssemblyAI with speaker diarization, plus PDF/DOCX/TXT file upload and per-session context attachment endpoints**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-05T15:02:31Z
- **Completed:** 2026-03-05T15:10:07Z
- **Tasks:** 2
- **Files modified:** 9

## Accomplishments
- YouTube transcripts extracted via Supadata with quality validation (token ratio, inaudible detection), falling back to AssemblyAI when quality is poor
- Podcast audio transcribed via AssemblyAI with speaker diarization; executive speech isolated using interviewer question-ratio heuristic
- Volume cap of ~2 hours (7200s) enforced per executive across all audio/video sources
- File upload endpoint supports PDF, DOCX, TXT with magic byte detection and 10MB size limit
- Per-session context attachment stores user notes linked to specific session
- 57 total tests passing across ingestion and upload suites

## Task Commits

Each task was committed atomically:

1. **Task 1: YouTube and podcast ingestion paths** - `c6c687a` (feat)
2. **Task 2: File upload and per-session context endpoints** - `a960676` (feat)

## Files Created/Modified
- `lib/services/ingestion.ts` - YouTube transcript extraction (Supadata+AssemblyAI), podcast transcription with speaker diarization, volume cap enforcement
- `lib/utils/text.ts` - PDF/DOCX/TXT extraction helpers, detectFileType via magic bytes, sanitizeExtractedText
- `lib/types/domain.ts` - Added "other" to SourceType; extended metadata with duration, quality, speaker, file fields
- `app/api/executives/[id]/upload/route.ts` - POST endpoint for file upload and text paste
- `app/api/sessions/[id]/context/route.ts` - POST endpoint for per-session user context
- `tests/ingestion.test.ts` - 37 tests covering YouTube/podcast extraction, video ID parsing, quality checks, volume cap
- `tests/upload.test.ts` - 20 tests covering file detection, extraction, validation, sanitization
- `package.json` - Added assemblyai, pdf-parse, mammoth, @types/pdf-parse

## Decisions Made
- **Supadata primary for YouTube**: Free tier, fast, no SDK needed. AssemblyAI only used when Supadata quality fails quality checks (< 500 chars, < 70% valid tokens, or excessive [inaudible] markers).
- **Magic byte detection**: File type determined by buffer content (0x25504446 = PDF, 0x504B = DOCX/ZIP), not file extension. Prevents extension spoofing.
- **Volume cap via metadata**: Duration stored per-source in metadata.duration. Cumulative check before each new transcription. Estimated from word count when AssemblyAI duration unavailable.
- **Per-session context appended**: Context POST appends to session.contextText with separator, and also stores as separate ExecutiveSource for persona synthesis to use.
- **In-memory processing**: File buffers never written to disk. Extracted text stored in rawText field of ExecutiveSource.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added "other" to SourceType union**
- **Found during:** Task 1
- **Issue:** Plan references `sourceType: "other"` for uploads, but domain.ts SourceType did not include "other"
- **Fix:** Added `| "other"` to the SourceType union in lib/types/domain.ts
- **Files modified:** lib/types/domain.ts
- **Verification:** TypeScript compilation succeeds with "other" source type
- **Committed in:** c6c687a (Task 1 commit)

**2. [Rule 3 - Blocking] Extended metadata interface for new fields**
- **Found during:** Task 1
- **Issue:** ExecutiveSource metadata needed duration, quality, speakerIdentified, skipReason, deferredStrategy, originalFilename, fileType, charCount, sessionId fields
- **Fix:** Added all new optional fields to the metadata interface in domain.ts
- **Files modified:** lib/types/domain.ts
- **Verification:** All metadata usage compiles correctly
- **Committed in:** c6c687a (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (2 blocking)
**Impact on plan:** Both fixes were necessary to compile the new code. No scope creep.

## Issues Encountered
None

## User Setup Required

External services require API keys for YouTube and podcast ingestion:

**Supadata (YouTube transcripts)**:
- Get API key from https://supadata.ai -> Dashboard -> API Keys
- Add to `.env.local`: `SUPADATA_API_KEY=your_key_here`
- Free tier sufficient for development

**AssemblyAI (Podcast + YouTube fallback)**:
- Get API key from https://www.assemblyai.com -> Dashboard -> API Keys
- Add to `.env.local`: `ASSEMBLYAI_API_KEY=your_key_here`
- Free tier includes 100 hours/month

Both services are optional -- ingestion will gracefully skip sources when keys are not configured.

## Next Phase Readiness
- All source types now extractable (web, YouTube, podcast, file uploads)
- ExecutiveSource rawText populated for all ingested sources
- Ready for Plan 03: persona synthesis from enriched source data
- No blockers identified

## Self-Check: PASSED

- All 7 created/modified files verified present on disk
- Commit c6c687a (Task 1) verified in git log
- Commit a960676 (Task 2) verified in git log
- 57/57 tests passing (37 ingestion + 20 upload)

---
*Phase: 01-data-foundation-persona-quality*
*Completed: 2026-03-05*

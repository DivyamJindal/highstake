---
phase: 01-data-foundation-persona-quality
plan: 01
subsystem: ingestion
tags: [exa, firecrawl, discovery, web-scraping, podcast, source-ranking]

# Dependency graph
requires: []
provides:
  - Exa-primary discovery pipeline with podcast queries and recency-weighted ranking
  - Firecrawl-based web page extraction replacing brittle 3-tier chain
  - Source routing layer (YouTube/podcast/LinkedIn/web) for extraction strategy dispatch
  - Extended SourceType with "podcast" value
affects: [01-02-PLAN, 01-03-PLAN, persona-generation]

# Tech tracking
tech-stack:
  added: ["@mendable/firecrawl-js"]
  patterns: ["source routing via URL pattern matching", "recency-weighted ranking with source type priority", "concurrency-limited batch processing"]

key-files:
  created:
    - tests/ingestion.test.ts
  modified:
    - lib/services/discovery.ts
    - lib/services/ingestion.ts
    - lib/types/domain.ts
    - tests/discovery.test.ts
    - package.json

key-decisions:
  - "Exa primary with multi-query strategy (general + podcast + keynote) for broader coverage"
  - "Firecrawl single API call replaces direct fetch + Jina Reader + Exa 3-tier chain"
  - "Deprecated old extraction functions rather than deleting them (Plan 02 may reference patterns)"
  - "Source routing returns strategy enum allowing Plan 02 to implement YouTube/podcast extractors"

patterns-established:
  - "Source routing: URL pattern -> ExtractionStrategy enum -> handler dispatch"
  - "Recency weighting: exponential decay with 2yr half-life applied during ranking"
  - "Source type priority: talks/interviews 1.5x > articles 1.0x > linkedin 0.8x > websites 0.5x"

requirements-completed: [INGEST-01, INGEST-02]

# Metrics
duration: 5min
completed: 2026-03-05
---

# Phase 1 Plan 01: Discovery & Ingestion Pipeline Summary

**Exa-primary discovery with podcast queries and recency ranking, Firecrawl web extraction replacing brittle 3-tier chain**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-05T14:53:32Z
- **Completed:** 2026-03-05T14:58:48Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments
- Exa is now the primary discovery engine with 3 parallel queries (general, podcast, keynote), DuckDuckGo demoted to last-resort fallback
- dedupeAndRankDiscoveredSources applies recency weighting (2yr half-life) combined with source type priority multipliers
- Firecrawl replaces the fragile direct-fetch + Jina Reader + Exa fallback extraction chain with a single API call
- Source routing layer classifies URLs and dispatches to the correct extraction strategy (with YouTube/podcast marked pending for Plan 02)
- 42 tests pass across both test suites with zero regressions on the full 121-test suite

## Task Commits

Each task was committed atomically:

1. **Task 1: Upgrade discovery to Exa-primary with podcast queries and recency weighting** - `acf6477` (feat)
2. **Task 2: Replace 3-tier web extraction with Firecrawl and add source routing** - `de41d33` (feat)

## Files Created/Modified
- `lib/types/domain.ts` - Extended SourceType union to include "podcast"
- `lib/services/discovery.ts` - Exa-primary discovery with multi-query strategy, recency weighting, source priority ranking
- `lib/services/ingestion.ts` - Firecrawl extraction, source routing, deprecated old extraction chain
- `tests/discovery.test.ts` - 23 tests for discovery queries, source type classification, recency, ranking
- `tests/ingestion.test.ts` - 19 tests for source routing, quality classification, URL pattern matching
- `package.json` - Added @mendable/firecrawl-js dependency

## Decisions Made
- Made Exa the primary engine instead of running all three providers in parallel; reduces API calls and latency for the common case where Exa returns sufficient results
- Used multi-query Exa strategy (3 queries per discovery) to cover general, podcast, and conference content
- Kept deprecated functions (fetchViaJinaReader, fetchLinkedInViaExa) as dead code with @deprecated JSDoc to preserve patterns for Plan 02
- LinkedIn sources routed to "skip_deferred" rather than attempting extraction (previous Exa-based LinkedIn extraction was unreliable)
- Concurrency limit set to 3 for Firecrawl batch processing to stay within rate limits

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] SourceType already had "talk" but not in plan's expected format**
- **Found during:** Task 1
- **Issue:** The plan assumed SourceType was `"article" | "bio" | "interview" | "social" | "filing" | "other"` but actual codebase had `"linkedin" | "interview" | "article" | "talk" | "post" | "website"`. The plan's instruction to add "talk" was already satisfied.
- **Fix:** Only added "podcast" to the existing SourceType union. Updated SOURCE_HINTS patterns to include podcast-specific URL patterns alongside existing talk patterns.
- **Files modified:** lib/types/domain.ts
- **Verification:** grep confirms "podcast" in domain.ts, all tests pass

**2. [Rule 1 - Bug] Perplexity JSON parsing did not include "podcast" as valid type**
- **Found during:** Task 1
- **Issue:** parsePerplexityJsonContent only accepted a subset of SourceType values in its type validation
- **Fix:** Added "podcast" to the valid type list in parsePerplexityJsonContent
- **Files modified:** lib/services/discovery.ts
- **Verification:** Type validation now accepts all SourceType values

---

**Total deviations:** 2 auto-fixed (2 bugs)
**Impact on plan:** Both fixes aligned with plan intent. No scope creep.

## Issues Encountered
None

## User Setup Required

External services require manual configuration:
- **FIRECRAWL_API_KEY**: Get from https://firecrawl.dev -> Dashboard -> API Keys
- **EXA_API_KEY**: Get from https://exa.ai -> Dashboard -> API Keys (verify existing key)

## Next Phase Readiness
- Discovery pipeline ready for Plan 02 YouTube transcript extraction and audio transcription
- Source routing layer has "youtube_transcript" and "audio_transcription" strategies ready for implementation
- Persona generation (Plan 03) can consume the higher-quality discovered sources

---
## Self-Check: PASSED

All created/modified files verified present. Both task commits (acf6477, de41d33) confirmed in git log. 121/121 tests passing.

---
*Phase: 01-data-foundation-persona-quality*
*Completed: 2026-03-05*

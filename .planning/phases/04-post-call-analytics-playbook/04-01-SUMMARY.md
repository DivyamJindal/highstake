---
phase: 04-post-call-analytics-playbook
plan: 01
subsystem: api, services
tags: [annotations, playbook, scoring, gemini, heuristic, cross-session]

# Dependency graph
requires:
  - phase: 01-data-foundation
    provides: persona profile with strategicPriorities, typicalObjections, evidenceExpectations
  - phase: 03-real-time-coaching
    provides: coaching.ts Gemini+heuristic pattern, requestGemini helper pattern
provides:
  - TranscriptAnnotation, Playbook, PlaybookRewrite, ScoreRationale domain types
  - annotations.ts hybrid heuristic+Gemini annotation generation service
  - playbook.ts structured playbook generation with 3-section output
  - generateScoreRationales function deriving rationale from explainability factors
  - listCompletedSessionsWithScores cross-session repository query
  - Extended ensureSessionArtifacts orchestrating all new artifact generation
  - Three new API endpoints (annotations, playbook, progress)
affects: [04-02-PLAN, post-call-analytics-ui]

# Tech tracking
tech-stack:
  added: []
  patterns: [hybrid heuristic+Gemini generation with Zod validation, minimum transcript guard]

key-files:
  created:
    - lib/services/annotations.ts
    - lib/services/playbook.ts
    - app/api/sessions/[id]/annotations/route.ts
    - app/api/sessions/[id]/playbook/route.ts
    - app/api/sessions/[id]/progress/route.ts
  modified:
    - lib/types/domain.ts
    - lib/services/scoring.ts
    - lib/services/reporting.ts
    - lib/store/repository.ts
    - lib/store/supabase-repository.ts
    - lib/store/file-repository.ts
    - supabase/schema.sql

key-decisions:
  - "Annotation deduplication by segmentId+type keeps highest confidence per segment"
  - "Playbook weakness scoring ranks segments by vague pattern count + lack of quant signals"
  - "Score rationales derive values from explainability factors array, not hardcoded"
  - "Minimum viable transcript guard: < 3 user turns skips annotations and playbook"
  - "Cross-session progress endpoint computes deltas vs immediately previous session"

patterns-established:
  - "Minimum transcript guard: skip heavy generation when user segments < 3"
  - "Score rationale pattern: derive from explainability factors for transparent scoring"

requirements-completed: [POST-01, POST-02, POST-03, POST-04]

# Metrics
duration: 5min
completed: 2026-03-05
---

# Phase 4 Plan 01: Post-Call Analytics Service Layer Summary

**Hybrid heuristic+Gemini annotation and playbook services with cross-session progress queries and score rationale generation**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-05T21:09:38Z
- **Completed:** 2026-03-05T21:14:46Z
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments
- Complete annotation service producing 5-10 color-coded annotations per session via heuristic detection (vague claims, quant signals, priority coverage, objection gaps) with optional Gemini LLM enrichment
- Structured playbook generation with 3 sections: rewrites (weakest moments with alternatives), talking points (persona-grounded), and strategy (style-adapted)
- Per-dimension score rationales derived from actual explainability factors (Quantified Response Ratio, Interrupt Frequency, etc.)
- Cross-session progress queries in both Supabase and file backends, with delta computation vs previous session
- Extended report orchestration that generates all new artifacts alongside existing ones

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend domain types and add annotation + playbook services** - `3f3ca3f` (feat)
2. **Task 2: Cross-session repository queries, report orchestration, and API endpoints** - `815d01d` (feat)

## Files Created/Modified
- `lib/types/domain.ts` - Added TranscriptAnnotation, Playbook, PlaybookRewrite, ScoreRationale types; extended SessionReport
- `lib/services/annotations.ts` - Hybrid heuristic+Gemini annotation generation (top 10 per session)
- `lib/services/playbook.ts` - 3-section playbook generation with Gemini+heuristic fallback
- `lib/services/scoring.ts` - Added generateScoreRationales deriving from explainability factors
- `lib/services/reporting.ts` - Extended ensureSessionArtifacts with annotation/playbook/rationale generation
- `lib/store/repository.ts` - Added listCompletedSessionsWithScores dual-backend dispatch
- `lib/store/supabase-repository.ts` - Implemented cross-session query, updated saveReport/mapReport for new fields
- `lib/store/file-repository.ts` - Implemented cross-session query for file backend
- `supabase/schema.sql` - Added annotations_json, playbook_json, score_rationales_json columns
- `app/api/sessions/[id]/annotations/route.ts` - GET endpoint returning annotations array
- `app/api/sessions/[id]/playbook/route.ts` - GET endpoint returning playbook object
- `app/api/sessions/[id]/progress/route.ts` - GET endpoint with cross-session scores and deltas

## Decisions Made
- Annotation deduplication by segmentId+type keeps highest confidence per segment, preventing duplicate annotations
- Playbook weakness scoring ranks segments by vague pattern count + lack of quant signals for rewrite candidates
- Score rationales derive numeric values from the explainability factors array, never hardcoded
- Minimum viable transcript guard (< 3 user turns) skips annotations and playbook but still generates rationales
- Cross-session progress endpoint computes deltas vs immediately previous session (not average)

## Deviations from Plan
None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required. Gemini integration uses existing GEMINI_API_KEY.

## Next Phase Readiness
- All service layer and API endpoints ready for Plan 02 UI rendering
- Annotations, playbook, and rationales are stored on SessionReport (no regeneration on page load)
- Progress endpoint provides cross-session data for trend charts

---
*Phase: 04-post-call-analytics-playbook*
*Completed: 2026-03-05*

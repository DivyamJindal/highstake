---
phase: 02-live-call-simulation
plan: 01
subsystem: api
tags: [tavus, simli, persona, system-prompt, difficulty, live-call]

# Dependency graph
requires:
  - phase: 01-data-foundation
    provides: PersonaProfile with vocabularyFingerprint, conversationPatterns, emotionalTriggers
provides:
  - Difficulty type and PitchSession.difficulty field
  - buildEnrichedSystemPrompt function (persona-aware, difficulty-adaptive)
  - DIFFICULTY_MAP constant (turnTakingPatience, replicaInterruptibility, pressureRamp per level)
  - Tavus conversational_flow layers with sparrow-1 turn detection
  - Simli enriched prompt support and createTranscript enablement
  - Simli transcript fetch in call/end route
  - Difficulty-adaptive opening prompt tone
affects: [02-02-PLAN, session-ui, report-generation]

# Tech tracking
tech-stack:
  added: []
  patterns: [enriched-system-prompt-builder, difficulty-mapping, wait-then-redirect-interruption]

key-files:
  created: []
  modified:
    - lib/types/domain.ts
    - lib/types/api.ts
    - supabase/schema.sql
    - lib/store/repository.ts
    - lib/store/supabase-repository.ts
    - lib/store/file-repository.ts
    - app/api/sessions/route.ts
    - lib/services/tavus.ts
    - lib/services/simli.ts
    - lib/services/opening-prompt.ts
    - app/api/sessions/[id]/call/start/route.ts
    - app/api/sessions/[id]/call/end/route.ts

key-decisions:
  - "Enriched prompt uses style signals (formalityLevel, technicalDensity, sentenceComplexity) but NOT frequentPhrases per user decision"
  - "Wait-then-redirect interruption style chosen over mid-sentence interruption per user decision"
  - "Citation markers stripped from all persona fields before system prompt injection"
  - "buildEnrichedSystemPrompt co-located in tavus.ts but exported for cross-provider use by simli.ts"

patterns-established:
  - "DIFFICULTY_MAP pattern: centralized difficulty -> provider-config mapping"
  - "Enriched prompt builder: persona-aware system prompt with difficulty modifiers"
  - "Graceful degradation: enriched prompt when Executive+Persona available, basic prompt as fallback"

requirements-completed: [CALL-01, CALL-02, CALL-03, CALL-04, CALL-05]

# Metrics
duration: 7min
completed: 2026-03-05
---

# Phase 2 Plan 1: Difficulty + Enriched System Prompt Summary

**Difficulty-adaptive enriched system prompt with vocabularyFingerprint, conversationPatterns, emotionalTriggers, and Tavus sparrow-1 layers wired through both Simli and Tavus providers**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-05T16:01:50Z
- **Completed:** 2026-03-05T16:08:25Z
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments
- Difficulty type (easy/medium/hard) flows from session creation through API schemas, database, repositories, to both call providers
- Enriched system prompt builder incorporates all Phase 1 persona fields (vocabularyFingerprint style signals, conversationPatterns, emotionalTriggers) plus difficulty modifiers with wait-then-redirect interruption style
- Tavus ephemeral personas now include conversational_flow layers (sparrow-1 turn detection, difficulty-mapped patience/interruptibility), tts_emotion_control, and pipeline_mode
- Simli sessions use enriched prompt when persona data available and enable createTranscript for post-call retrieval
- Call/end route fetches Simli transcripts via API alongside existing Tavus transcript import

## Task Commits

Each task was committed atomically:

1. **Task 1: Add difficulty field to domain types, API schemas, database, and repository layer** - `ef96643` (feat)
2. **Task 2: Build enriched system prompt with difficulty mapping and wire into Tavus, Simli, and call lifecycle routes** - `162cc41` (feat)

## Files Created/Modified
- `lib/types/domain.ts` - Added Difficulty type and PitchSession.difficulty field
- `lib/types/api.ts` - Added difficulty to createSessionSchema (default: medium) and callStartSchema (optional)
- `supabase/schema.sql` - Added difficulty column to pitch_sessions table
- `lib/store/repository.ts` - Added difficulty to createSession input signature
- `lib/store/supabase-repository.ts` - Persists and reads difficulty in SessionRow, mapSession, createSession
- `lib/store/file-repository.ts` - Persists difficulty in file-based session creation
- `app/api/sessions/route.ts` - Passes difficulty through to repository
- `lib/services/tavus.ts` - DIFFICULTY_MAP, buildEnrichedSystemPrompt, layers config, difficulty-aware persona creation
- `lib/services/simli.ts` - Enriched prompt support, createTranscript flag
- `lib/services/opening-prompt.ts` - Difficulty-adaptive greeting tone
- `app/api/sessions/[id]/call/start/route.ts` - Reads difficulty, passes to both providers
- `app/api/sessions/[id]/call/end/route.ts` - Simli transcript fetch via API

## Decisions Made
- Enriched prompt uses style signals (formalityLevel, technicalDensity, sentenceComplexity) but NOT frequentPhrases per user decision
- Wait-then-redirect interruption style chosen over mid-sentence interruption per user decision
- Citation markers stripped from all persona fields before system prompt injection using regex pattern
- buildEnrichedSystemPrompt co-located in tavus.ts and exported for cross-provider use by simli.ts (avoids circular deps)

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Enriched system prompt and difficulty infrastructure ready for Plan 02 (session UI and real-time call integration)
- All existing tests pass (170/170), no type errors in modified files, no lint errors introduced

## Self-Check: PASSED

All 12 modified files verified present. Both task commits (ef96643, 162cc41) verified in git log.

---
*Phase: 02-live-call-simulation*
*Completed: 2026-03-05*

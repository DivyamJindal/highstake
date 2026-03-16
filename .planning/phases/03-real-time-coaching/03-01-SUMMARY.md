---
phase: 03-real-time-coaching
plan: 01
subsystem: api
tags: [gemini, sse, coaching, real-time, zod, persona]

# Dependency graph
requires:
  - phase: 01-data-foundation
    provides: "PersonaProfile with strategicPriorities, typicalObjections, evidenceExpectations, citations"
  - phase: 02-live-call-simulation
    provides: "Live SSE turn endpoint, avatar generation pipeline, Tavus call integration"
provides:
  - "Coaching engine service (lib/services/coaching.ts) with heuristic trigger detection and Gemini hint generation"
  - "Structured coaching_hint and coaching_status SSE events in manual mode"
  - "Dedicated /api/sessions/[id]/coaching GET endpoint for live avatar mode persona-primed hints"
  - "Exported topicAddressed and extractKeywords from scoring.ts for cross-service reuse"
affects: [03-real-time-coaching]

# Tech tracking
tech-stack:
  added: []
  patterns: [coaching-engine-with-heuristic-fallback, sse-coaching-events, rate-limited-hint-delivery]

key-files:
  created:
    - lib/services/coaching.ts
    - app/api/sessions/[id]/coaching/route.ts
  modified:
    - lib/services/scoring.ts
    - app/api/sessions/[id]/live/route.ts

key-decisions:
  - "Copied requestGemini pattern from llm.ts rather than extracting shared module (private function, not worth refactoring for 2 consumers)"
  - "Rate limiting via x-last-hint-at request header (client-tracked, server-enforced 15-second gate)"
  - "pickHighestUrgency selects single best trigger per cycle to avoid hint overload"
  - "Coaching runs in parallel with avatar generation via Promise.all (not sequential)"

patterns-established:
  - "Coaching hint structure: id, category (gap/opportunity/priority), urgency (tip/alert/critical), text, sourceRef"
  - "SSE event sequence: assistant_done -> coaching_status -> coaching_hint"
  - "Persona-primed batch hints for live avatar mode via single Gemini call with array response"

requirements-completed: [COACH-01, COACH-02, COACH-03]

# Metrics
duration: 3min
completed: 2026-03-05
---

# Phase 03 Plan 01: Coaching Engine + API Wiring Summary

**Coaching engine with heuristic trigger detection, Gemini Flash hint generation, persona-primed batch hints, and rate-limited SSE delivery in both manual and live avatar modes**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-05T17:17:10Z
- **Completed:** 2026-03-05T17:20:48Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- Built coaching engine service with 4 detection trigger types (vague_claim, missing_metrics, evidence_gap, priority_opened) reusing existing text analysis utilities
- Wired structured coaching_hint SSE events into manual mode with backward-compatible coachingHint text in assistant_done payload
- Created dedicated /api/sessions/[id]/coaching endpoint for live avatar mode delivering persona-primed batch hints at call start and notes-based hints during call
- Server-side rate limiting prevents hint overload (15-second cooldown enforced via shouldEmitHint)

## Task Commits

Each task was committed atomically:

1. **Task 1: Create coaching service and export scoring utilities** - `2e7c8e3` (feat)
2. **Task 2: Wire coaching into manual mode SSE and create live mode coaching endpoint** - `25b2fc9` (feat)

**Plan metadata:** pending (docs: complete plan)

## Files Created/Modified
- `lib/services/coaching.ts` - Core coaching engine: detectTriggers, generateHint, generatePersonaPrimedHints, shouldEmitHint
- `lib/services/scoring.ts` - Exported topicAddressed and extractKeywords for cross-service reuse
- `app/api/sessions/[id]/live/route.ts` - Replaced old generateCoachingHint with new coaching service, added SSE events
- `app/api/sessions/[id]/coaching/route.ts` - New SSE endpoint for live avatar mode coaching hints

## Decisions Made
- Copied requestGemini fetch+Zod pattern from llm.ts rather than extracting to shared module (it is private, and only 2 consumers do not justify a refactor)
- Rate limiting implemented via x-last-hint-at request header: client sends last hint timestamp, server checks via shouldEmitHint
- Single highest-urgency trigger selected per cycle (via pickHighestUrgency) to avoid overwhelming the user with multiple hints
- Coaching hint generation runs in parallel with avatar clip generation in Promise.all to avoid adding latency

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Removed unused pickHighestUrgency import from coaching/route.ts**
- **Found during:** Task 2 (build verification)
- **Issue:** pickHighestUrgency was imported but not used in the coaching route (it is used in live/route.ts instead)
- **Fix:** Removed the unused import
- **Files modified:** app/api/sessions/[id]/coaching/route.ts
- **Verification:** Build passes with no lint errors on our files
- **Committed in:** 25b2fc9 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Trivial unused import cleanup. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required. Gemini API key is already configured from Phase 1.

## Next Phase Readiness
- Coaching engine is complete and wired into both API modes
- Plan 02 can build the frontend coaching panel consuming coaching_hint SSE events
- All coaching hints include category, urgency, and optional sourceRef for rich UI rendering

---
*Phase: 03-real-time-coaching*
*Completed: 2026-03-05*

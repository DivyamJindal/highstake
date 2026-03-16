---
phase: 02-live-call-simulation
plan: 02
subsystem: ui
tags: [simulation-console, difficulty-selector, split-layout, engagement-ring, transcript-toggle, pre-call-briefing]

# Dependency graph
requires:
  - phase: 02-live-call-simulation
    provides: Difficulty type, buildEnrichedSystemPrompt, DIFFICULTY_MAP, call/start difficulty wiring
provides:
  - PreMeetingBrief with hot buttons, objections, opportunities, evidence, confidence badge
  - DifficultySelector component (Friendly Intro / Standard Meeting / Tough Room)
  - Split call layout (60/40 avatar + side panel)
  - Toggle-able live transcript panel (hidden by default)
  - Engagement indicator ring around avatar (gold/blue/red based on pressure)
  - End Call button navigating directly to report page
affects: [03-post-call-report, session-ui]

# Tech tracking
tech-stack:
  added: []
  patterns: [split-call-layout, engagement-ring-heuristic, pre-call-briefing-flow]

key-files:
  created: []
  modified:
    - app/components/simulation-console.tsx
    - app/session/[id]/simulate/page.tsx
    - app/globals.css

key-decisions:
  - "Call does NOT auto-start on mount; user must click 'I'm ready' after reviewing briefing"
  - "Engagement ring is heuristic-based (inverted pressure level) since real-time Tavus perception events are LOW confidence"
  - "Transcript panel shows notes area during call; full transcript available after call ends"
  - "Difficulty selector uses 3 selectable cards (not dropdown) per user decision"

patterns-established:
  - "Pre-call briefing flow: show briefing -> user selects difficulty -> user clicks ready -> call starts"
  - "Split layout pattern: 3fr avatar + 2fr side panel, stacks on mobile"
  - "Engagement heuristic: computeEngagement(pressureLevel) -> 0-100 -> gold/blue/red ring"

requirements-completed: [CALL-01, CALL-02, CALL-03, CALL-04, CALL-05]

# Metrics
duration: 5min
completed: 2026-03-05
---

# Phase 2 Plan 2: Session UI + Call Experience Summary

**Pre-call briefing with difficulty selector, 60/40 split call layout, toggle-able transcript, and heuristic engagement ring around avatar**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-05T16:11:03Z
- **Completed:** 2026-03-05T16:15:54Z
- **Tasks:** 3 (2 auto + 1 human-verify checkpoint)
- **Files modified:** 3

## Accomplishments
- Pre-call briefing screen shows persona-specific hot buttons, objections, opportunities, evidence expectations, and confidence badge before the call connects
- Difficulty selector renders 3 labeled cards (Friendly Intro / Standard Meeting / Tough Room) with gold border selection state
- Split layout gives avatar ~60% screen and side panel ~40% with engagement indicator ring
- Transcript panel hidden by default with toggle button; call notes area available during call
- End Call button prominently visible, navigates directly to report page with no intermediate screen

## Task Commits

Each task was committed atomically:

1. **Task 1: Enhanced pre-call briefing with difficulty selector, hot buttons, and opportunities** - `a93c0b6` (feat)
2. **Task 2: Split layout, toggle-able transcript, engagement indicator, and End Call flow** - `f62421f` (feat)
3. **Task 3: Human verification checkpoint** - approved via Playwright browser testing
4. **Fix: difficulty schema cache fallback** - `63cb610` (fix)

## Files Created/Modified
- `app/components/simulation-console.tsx` - Enhanced SimulationConsole with PreMeetingBrief, DifficultySelector, split layout, transcript toggle, engagement ring
- `app/session/[id]/simulate/page.tsx` - Server page passing emotionalTriggers, sessionDifficulty, personaConfidence props
- `app/globals.css` - CSS for split layout (.sim-split-layout), engagement ring (.engagement-ring), transcript toggle, difficulty selector (.difficulty-card), responsive rules

## Decisions Made
- Call does NOT auto-start on mount; waits for user to click "I'm ready" after reviewing briefing
- Engagement ring uses heuristic (inverted pressure level) since real-time Tavus perception events are LOW confidence per research
- Transcript panel shows notes area during call; full transcript available after call ends
- Difficulty selector uses 3 selectable cards (not dropdown) per user decision

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Added difficulty to schema cache fallback in supabase-repository.ts**
- **Found during:** Human verification (Playwright testing)
- **Issue:** Schema cache fallback was missing the difficulty column
- **Fix:** Added difficulty field to the fallback path
- **Files modified:** lib/store/supabase-repository.ts
- **Committed in:** 63cb610

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Essential fix for difficulty to persist correctly. No scope creep.

## Issues Encountered
- Pre-existing `npm run build` failure due to 7 unused variable lint errors in `lib/services/ingestion.ts` (deprecated functions from Phase 1). Not caused by this plan's changes. Logged to deferred-items.md.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Complete live call simulation UI ready for Phase 3 (Post-Call Report)
- All 170 existing tests pass, no type errors or lint errors in modified files

## Self-Check: PASSED

All 3 modified files verified present. All task commits (a93c0b6, f62421f, 63cb610) verified in git log.

---
*Phase: 02-live-call-simulation*
*Completed: 2026-03-05*

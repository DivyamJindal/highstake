---
phase: 03-real-time-coaching
plan: 02
subsystem: ui
tags: [coaching-panel, sse, real-time, react, css]

# Dependency graph
requires:
  - phase: 03-real-time-coaching
    provides: "Coaching engine service with SSE events (coaching_hint, coaching_status) and persona-primed hints endpoint"
provides:
  - "CoachingPanel collapsible sidebar component with hint stack, category badges, urgency styling"
  - "Full coaching SSE integration in simulation-console for both manual and live avatar modes"
  - "Responsive coaching panel with overlay mode below 1024px"
affects: []

# Tech tracking
tech-stack:
  added: []
  patterns: [collapsible-sidebar-panel, sse-coaching-event-consumption, debounced-notes-coaching]

key-files:
  created:
    - app/components/coaching-panel.tsx
  modified:
    - app/components/simulation-console.tsx
    - app/globals.css

key-decisions:
  - "Flex wrapper approach for coaching panel layout (coaching-layout-wrapper, meet-shell-with-coaching) rather than modifying existing grid columns"
  - "CoachingPanel receives hints as props from parent state -- simulation-console owns all coaching state"
  - "Responsive: fixed overlay with z-index on screens below 1024px rather than inline drawer"
  - "Notes-based hints debounced at 20 seconds with 50-character minimum change threshold"

patterns-established:
  - "Coaching panel as flex-shrink:0 fixed-width sidebar alongside flex:1 main content"
  - "SSE coaching events parsed inline during sendMessage loop (manual) and via dedicated parseCoachingSseStream (live)"

requirements-completed: [COACH-01, COACH-02, COACH-03]

# Metrics
duration: 4min
completed: 2026-03-05
---

# Phase 03 Plan 02: Coaching Panel UI + Integration Summary

**Collapsible coaching sidebar with categorized persona-aware hints, urgency styling, and SSE-driven real-time updates in both manual and live avatar call modes**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-05T17:23:17Z
- **Completed:** 2026-03-05T17:29:20Z
- **Tasks:** 2/2
- **Files modified:** 3

## Accomplishments
- Built CoachingPanel component with collapsible sidebar, hint stack sorted by recency, category badges (Gap/Opportunity/Priority), urgency border colors (tip/alert/critical), and source reference display
- Integrated coaching SSE events into simulation-console for manual mode (per-turn coaching_status + coaching_hint events) and live avatar mode (persona-primed hints at call start, debounced notes-based hints during call)
- Added comprehensive coaching panel CSS with responsive overlay mode below 1024px
- Client-side rate limiting via x-last-hint-at header forwarded to server

## Task Commits

Each task was committed atomically:

1. **Task 1: Create CoachingPanel component, add CSS, and integrate into simulation-console** - `04ef270` (feat)
2. **Task 2: Verify coaching panel end-to-end** - checkpoint:human-verify (approved)

**Plan metadata:** `c8d9755` (docs: complete plan)

## Files Created/Modified
- `app/components/coaching-panel.tsx` - New CoachingPanel component: collapsible sidebar, hint cards with category/urgency, listening indicator
- `app/components/simulation-console.tsx` - SSE coaching event handling, coaching state management, persona-primed hint fetch for live mode, debounced notes-based hints
- `app/globals.css` - Coaching panel styles: layout, hint cards, category badges, urgency colors, responsive overlay

## Decisions Made
- Used flex wrapper approach (coaching-layout-wrapper / meet-shell-with-coaching) to add the coaching panel alongside existing layouts without modifying the existing grid column definitions
- CoachingPanel is a pure presentational component -- all coaching state (hints, listening, collapsed) is managed in simulation-console
- Responsive behavior uses fixed positioning with z-index overlay below 1024px rather than inline drawer to avoid disrupting the main content flow
- Notes-based coaching in live mode is debounced at 20 seconds with a 50-character minimum change threshold to avoid excessive API calls

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Removed unused HintUrgency import from coaching-panel.tsx**
- **Found during:** Task 1 (build verification)
- **Issue:** HintUrgency type was imported but not directly used in the component (urgency is applied via string interpolation in class names)
- **Fix:** Removed the unused import
- **Files modified:** app/components/coaching-panel.tsx
- **Verification:** Build compiles, lint passes
- **Committed in:** 04ef270 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 unused import)
**Impact on plan:** Trivial import cleanup. No scope creep.

## Issues Encountered
None

## User Setup Required
None - dev server already running at http://localhost:3000

## Next Phase Readiness
- Full coaching pipeline is complete (backend engine from Plan 01 + frontend panel from Plan 02)
- Human verification approved: coaching panel confirmed working end-to-end with persona-aware hints, categories, urgency styling, collapsible behavior, and responsive layout
- Phase 03 Real-Time Coaching is fully complete -- ready for Phase 04 Post-Call Analytics

## Self-Check: PASSED

- FOUND: app/components/coaching-panel.tsx (created)
- FOUND: app/components/simulation-console.tsx (modified)
- FOUND: app/globals.css (modified)
- FOUND: commit 04ef270

---
*Phase: 03-real-time-coaching*
*Completed: 2026-03-05*

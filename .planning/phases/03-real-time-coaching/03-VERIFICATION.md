---
phase: 03-real-time-coaching
verified: 2026-03-05T23:45:00Z
status: passed
score: 12/12 must-haves verified
re_verification: false
---

# Phase 03: Real-Time Coaching Verification Report

**Phase Goal:** Users receive persona-aware coaching hints from a separate AI during the live call that help them perform better in real-time
**Verified:** 2026-03-05T23:45:00Z
**Status:** passed
**Re-verification:** No -- initial verification

## Goal Achievement

### Observable Truths

#### Plan 01 Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Coaching service detects vague claims, missing metrics, and evidence gaps from user input and persona data | VERIFIED | `lib/services/coaching.ts` lines 254-326: `detectTriggers()` checks VAGUE_PATTERNS (vague_claim), containsQuantSignal (missing_metrics), topicAddressed for strategicPriorities (evidence_gap), and typicalObjections (priority_opened) |
| 2 | Gemini Flash generates persona-aware hint text with category, urgency, and source reference | VERIFIED | `lib/services/coaching.ts` lines 355-411: `generateHint()` builds persona-aware Gemini prompt with executiveName, trigger details, citations, and strategic priorities. Validates via Zod schema. Falls back to heuristic on failure |
| 3 | Manual coach mode SSE stream includes coaching_hint events after assistant_done | VERIFIED | `app/api/sessions/[id]/live/route.ts` lines 260-276: coaching_status and coaching_hint SSE events emitted after assistant_done. Backward-compatible coachingHint text also included in assistant_done payload (line 255) |
| 4 | Live avatar mode has a dedicated SSE endpoint that delivers persona-primed hints | VERIFIED | `app/api/sessions/[id]/coaching/route.ts`: GET handler returns SSE stream with coaching_status + coaching_hint events. Supports both initial persona-primed hints (lines 95-131) and notes-based hints (lines 39-92) |
| 5 | Rate limiting prevents more than 1 hint per 15 seconds server-side | VERIFIED | `lib/services/coaching.ts` line 242-246: `shouldEmitHint()` enforces 15,000ms cooldown. `live/route.ts` lines 152-154: reads `x-last-hint-at` header and checks `shouldEmitHint()` before proceeding |

#### Plan 02 Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 6 | User sees a collapsible coaching sidebar panel during the live call that displays hints without disrupting the conversation | VERIFIED | `coaching-panel.tsx` renders as a 350px sidebar with collapse/expand toggle. Integrated into simulation-console.tsx at lines 924-929 (live mode) and 1191-1196 (manual mode) within coaching-layout-wrapper/meet-shell-with-coaching flex containers |
| 7 | Coaching hints show labeled categories (Gap, Opportunity, Priority) so user can instantly parse the type | VERIFIED | `coaching-panel.tsx` lines 12-16: CATEGORY_LABELS maps gap/opportunity/priority to display labels. Lines 18-24: CategoryBadge renders `coaching-category-badge cat-{category}` with CSS styling in globals.css lines 1691-1704 |
| 8 | Coaching hints include brief source references for credibility | VERIFIED | `coaching-panel.tsx` lines 31-33: renders `coaching-source-ref` when `hint.sourceRef` exists. Backend `generateHint()` includes sourceRef from Gemini response (coaching.ts line 397) |
| 9 | Hints stack with scroll -- new hints appear at top, older ones scroll down | VERIFIED | `coaching-panel.tsx` line 44: sorts hints by `generatedAt` descending. Line 80: renders in `coaching-hint-stack` container. CSS (globals.css line 1655): `overflow-y: auto` enables scrolling |
| 10 | A 'listening...' status indicator shows when the coach is processing | VERIFIED | `coaching-panel.tsx` lines 74-79: renders `coaching-listening-dot` (pulsing animation) + "Listening..." text when `isListening` is true. CSS animation at globals.css lines 1631-1643 |
| 11 | Panel collapses and expands via toggle button; coaching continues running in background | VERIFIED | `coaching-panel.tsx` lines 46-58 (collapsed view) and 61-91 (expanded view). Toggle via `onToggleCollapse` prop. State managed in simulation-console.tsx line 338: `coachingCollapsed`. Coaching SSE processing continues regardless of panel state |
| 12 | Rate limiting on client side ensures max 1 hint per 15 seconds | VERIFIED | `simulation-console.tsx` line 340: `lastHintAt` state. Line 655: sent as `x-last-hint-at` header. Lines 603/765: updated on each hint receipt. Server enforces via `shouldEmitHint()` |

**Score:** 12/12 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `lib/services/coaching.ts` | Coaching engine with heuristic trigger detection, LLM hint generation, and rate limiting | VERIFIED (511 lines) | Exports: CoachingHint, CoachingTrigger, HintCategory, HintUrgency, detectTriggers, generateHint, generatePersonaPrimedHints, shouldEmitHint, pickHighestUrgency. All substantive implementations with Gemini + heuristic fallback |
| `app/api/sessions/[id]/coaching/route.ts` | SSE endpoint for live avatar mode coaching hints | VERIFIED (131 lines) | Exports GET handler. Handles persona-primed batch hints and notes-based trigger hints. Proper SSE headers, ReadableStream, error handling |
| `lib/services/scoring.ts` | Exported topicAddressed and extractKeywords for reuse | VERIFIED | Lines 30-47: both functions exported with `export function`. Used by coaching.ts (import confirmed at line 4) |
| `app/components/coaching-panel.tsx` | Collapsible coaching sidebar component with hint stack, categories, urgency styling | VERIFIED (92 lines, min 80) | Complete component with Props interface, CategoryBadge, HintCard, collapsed/expanded modes, listening indicator, hint stack with sort |
| `app/globals.css` | Coaching panel styles with urgency colors and responsive behavior | VERIFIED | Lines 1546-1763: full coaching panel CSS. Lines 1973-2003: responsive overlay mode below 1024px with fixed positioning and box-shadow |
| `app/components/simulation-console.tsx` | Integration of CoachingPanel into both live and manual call modes | VERIFIED | Imports CoachingPanel (line 5) and CoachingHint (line 6). Coaching state (lines 337-342). SSE event handling in sendMessage (lines 589-604, 751-766). Live mode fetch (lines 484-487, 506-509). Debounced notes (lines 544-568). Renders in both modes (lines 924, 1191) |

### Key Link Verification

#### Plan 01 Key Links

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `lib/services/coaching.ts` | `lib/utils/text.ts` | import VAGUE_PATTERNS, containsQuantSignal | WIRED | Line 3: `import { VAGUE_PATTERNS, containsQuantSignal, truncate } from "@/lib/utils/text"`. Used in detectTriggers (lines 265, 275) |
| `lib/services/coaching.ts` | `lib/services/scoring.ts` | import topicAddressed | WIRED | Line 4: `import { topicAddressed } from "@/lib/services/scoring"`. Used in detectTriggers (lines 287, 311-312) |
| `app/api/sessions/[id]/live/route.ts` | `lib/services/coaching.ts` | import generateHint, detectTriggers | WIRED | Lines 2-8: imports detectTriggers, generateHint, pickHighestUrgency, shouldEmitHint, CoachingHint. All used in POST handler (lines 152-176) |
| `app/api/sessions/[id]/coaching/route.ts` | `lib/services/coaching.ts` | import generatePersonaPrimedHints | WIRED | Lines 1-5: imports detectTriggers, generateHint, generatePersonaPrimedHints. All used in GET handler |

#### Plan 02 Key Links

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `app/components/coaching-panel.tsx` | `lib/services/coaching.ts` | CoachingHint type import | WIRED | Line 3: `import type { CoachingHint, HintCategory } from "@/lib/services/coaching"`. Used throughout component |
| `app/components/simulation-console.tsx` | `app/components/coaching-panel.tsx` | import CoachingPanel component | WIRED | Line 5: `import { CoachingPanel } from "./coaching-panel"`. Rendered at lines 924 and 1191 |
| `app/components/simulation-console.tsx` | `/api/sessions/[id]/coaching` | fetch for live mode persona-primed hints | WIRED | Lines 485, 507: `fetch(\`/api/sessions/${sessionId}/coaching\`)`. Line 558: notes-based fetch with query param |
| `app/components/simulation-console.tsx` | SSE coaching_hint events | parseSseFrame handling for coaching events | WIRED | Lines 589-604: coaching_status and coaching_hint event handlers in manual mode sendMessage. Lines 751-766: same in live mode parseCoachingSseStream |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| COACH-01 | 03-01, 03-02 | A separate AI model generates real-time coaching feedback displayed in a text panel alongside the call | SATISFIED | Gemini Flash generates hints via coaching.ts. CoachingPanel renders as sidebar in simulation-console.tsx. SSE delivery in both manual and live modes |
| COACH-02 | 03-01, 03-02 | Coaching is persona-aware -- references specific executive's priorities and concerns | SATISFIED | detectTriggers uses persona.strategicPriorities, typicalObjections, citations. generateHint builds persona-aware Gemini prompts with executiveName and priorities. Category badges show Gap/Opportunity/Priority. sourceRef displayed for credibility |
| COACH-03 | 03-01, 03-02 | Coaching detects evidence gaps in real-time based on persona's known concerns | SATISFIED | detectTriggers lines 285-306: checks each strategicPriority via topicAddressed, finds matching citations, creates "evidence_gap" trigger with "critical" urgency. generateHint produces specific hint like "They care about {priority} -- address it now" |

No orphaned requirements found. REQUIREMENTS.md maps COACH-01, COACH-02, COACH-03 to Phase 3, and all three are covered by the plans.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| None found | - | - | - | - |

No TODO/FIXME/PLACEHOLDER markers, no stub implementations, no empty handlers, no console.log-only implementations found in any phase artifacts. All `return null` occurrences in coaching.ts are legitimate error handling paths in Gemini request/parse functions.

### Human Verification Required

#### 1. Coaching Panel Visual Appearance

**Test:** Open a session simulation, start a manual coach mode call. Verify the coaching sidebar renders as a ~350px right panel with Coach header, listening indicator, and proper styling.
**Expected:** Dark panel with gold accent header text, pulsing dot animation during listening state, proper spacing and typography.
**Why human:** Visual rendering, CSS variable resolution, and animation quality cannot be verified programmatically.

#### 2. End-to-End Coaching Hint Flow

**Test:** In manual coach mode, send a vague message like "we think it could maybe work soon". Wait for executive response.
**Expected:** A coaching hint appears in the panel with a category badge (likely "Gap"), hint text referencing the specific executive's concerns, and urgency border color. Not generic advice.
**Why human:** Requires live Gemini API call, real-time SSE parsing, and visual confirmation of persona-specific content.

#### 3. Hint Stacking and Scroll

**Test:** Send multiple turns to accumulate 3+ coaching hints.
**Expected:** New hints appear at top, older hints scroll down. Scrollbar appears when stack exceeds panel height.
**Why human:** Scroll behavior and visual stacking order require interactive testing.

#### 4. Collapse/Expand Behavior

**Test:** Click the collapse toggle on the coaching panel.
**Expected:** Panel shrinks to ~40px tab with vertical "Coach" text. Main call area expands to fill space. Click again to re-expand with all hints preserved.
**Why human:** Layout reflow and state persistence require visual confirmation.

#### 5. Responsive Overlay Mode

**Test:** Resize browser below 1024px width.
**Expected:** Coaching panel auto-collapses. When toggled open, it appears as a fixed overlay with shadow, not inline.
**Why human:** Responsive behavior and overlay positioning require browser testing.

#### 6. Live Avatar Mode Persona-Primed Hints

**Test:** If Tavus/Simli credentials configured, start a live call.
**Expected:** 5-8 persona-primed hints appear immediately at call start before any conversation happens.
**Why human:** Requires live avatar service integration and visual confirmation.

### Gaps Summary

No gaps found. All 12 observable truths verified across both plans. All artifacts exist, are substantive (no stubs), and are properly wired. All 3 requirement IDs (COACH-01, COACH-02, COACH-03) are satisfied. No anti-patterns detected. All commits verified (2e7c8e3, 25b2fc9, 04ef270).

---

_Verified: 2026-03-05T23:45:00Z_
_Verifier: Claude (gsd-verifier)_

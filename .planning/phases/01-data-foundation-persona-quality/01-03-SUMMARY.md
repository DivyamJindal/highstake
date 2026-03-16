---
phase: 01-data-foundation-persona-quality
plan: 03
subsystem: persona, api
tags: [anthropic, gemini, persona-synthesis, multi-pass-extraction, confidence-indicator, claude-opus, citation-tracking]

# Dependency graph
requires:
  - phase: 01-data-foundation-persona-quality (plan 01)
    provides: Discovery pipeline, ExecutiveSource types, Firecrawl web extraction
  - phase: 01-data-foundation-persona-quality (plan 02)
    provides: YouTube/podcast transcripts, file uploads, all source rawText populated
provides:
  - Multi-pass Gemini Flash extraction (communication style, strategic priorities, behavioral patterns, vocabulary)
  - Claude Opus persona synthesis with 1M context window
  - Extended PersonaProfile with vocabularyFingerprint, conversationPatterns, emotionalTriggers
  - Citation enforcement validating sourceId references
  - High/Medium/Low confidence indicator with evidence mapping
  - Graceful fallback chain (Claude Opus -> extraction-only -> heuristic)
  - API response includes confidenceLevel and low-confidence upload prompt
affects: [02-live-call-reliability, session-flow, persona-generation, simulation]

# Tech tracking
tech-stack:
  added: ["@anthropic-ai/sdk"]
  patterns: ["multi-pass LLM extraction (4 parallel Gemini passes)", "two-stage synthesis (extraction + Claude synthesis)", "confidence level mapping from evidence stats", "citation enforcement with sourceId validation", "fallback chain pattern (LLM -> extraction-only -> heuristic)"]

key-files:
  created:
    - lib/services/extraction.ts
  modified:
    - lib/types/domain.ts
    - lib/services/persona.ts
    - lib/services/llm.ts
    - app/api/executives/[id]/persona/generate/route.ts
    - tests/persona.test.ts
    - tests/pre-meeting-brief.test.ts
    - package.json

key-decisions:
  - "Four parallel Gemini Flash extraction passes for dimension-specific analysis (communication, strategy, behavior, vocabulary)"
  - "Claude Opus as synthesis engine with full raw evidence in context (leverages 1M token window)"
  - "Three-tier fallback: Claude Opus -> extraction-only merge -> heuristic keyword-based"
  - "Minimum evidence threshold: 3 sources with 500+ chars required for LLM synthesis"
  - "Confidence mapping: HIGH (score>=70 + diversity>=3 + !degraded), MEDIUM (score>=40 or diversity>=2), LOW (everything else)"
  - "Citation enforcement filters out fabricated sourceIds post-synthesis"
  - "Dynamic imports for extraction and LLM modules to avoid circular dependencies"

patterns-established:
  - "Multi-pass extraction: run dimension-specific LLM passes in parallel, merge results"
  - "Confidence indicator: evidence stats map to high/medium/low for UX display"
  - "Citation enforcement: post-synthesis validation against actual source IDs"
  - "Async synthesis pipeline with sync heuristic fallback"

requirements-completed: [PERSONA-01, PERSONA-02, PERSONA-03]

# Metrics
duration: 8min
completed: 2026-03-05
---

# Phase 1 Plan 03: Multi-Pass Persona Synthesis Summary

**Multi-pass Gemini Flash extraction with Claude Opus synthesis, citation enforcement, and High/Medium/Low confidence indicator for persona profiles**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-05T15:12:48Z
- **Completed:** 2026-03-05T15:21:05Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments
- Four parallel Gemini Flash extraction passes analyze communication style, strategic priorities, behavioral patterns, and vocabulary fingerprint independently
- Claude Opus synthesizes a unified PersonaProfile from all extraction outputs plus full raw evidence (leveraging 1M context window)
- PersonaProfile extended with vocabularyFingerprint (phrases, formality, technical density), conversationPatterns (opening/questioning/closing styles), and emotionalTriggers (positive/negative/neutral)
- Citation enforcement validates all citations reference actual sourceIds, filtering out fabricated references
- Confidence indicator maps evidence stats to High/Medium/Low with clear criteria for each level
- Three-tier graceful fallback: Claude Opus -> extraction-only merge -> heuristic keyword-based synthesis
- API response includes confidenceLevel, lowConfidenceMessage for degraded personas, and missingEvidenceReasons
- 170/170 tests pass across all 9 test files with zero regressions

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend PersonaProfile type and create multi-pass extraction service** - `f56c6eb` (feat)
2. **Task 2: Upgrade persona synthesis pipeline with confidence indicator and citation enforcement** - `863cf4a` (feat)

## Files Created/Modified
- `lib/services/extraction.ts` - New multi-pass Gemini Flash extraction service with four parallel passes
- `lib/types/domain.ts` - Extended PersonaProfile with vocabularyFingerprint, conversationPatterns, emotionalTriggers
- `lib/services/persona.ts` - Async multi-pass synthesis pipeline, confidence mapping, citation enforcement, heuristic fallback preserved
- `lib/services/llm.ts` - Added synthesizePersonaWithClaude using Anthropic SDK, import fix for heuristic rename
- `app/api/executives/[id]/persona/generate/route.ts` - Updated to use new pipeline, returns confidenceLevel and low-confidence guidance
- `tests/persona.test.ts` - 28 tests covering heuristic, multi-pass pipeline, confidence mapping, citation enforcement
- `tests/pre-meeting-brief.test.ts` - Updated import to use heuristic function (sync interface preserved)
- `package.json` - Added @anthropic-ai/sdk dependency

## Decisions Made
- Used dynamic imports (`await import(...)`) for extraction.ts and llm.ts inside persona.ts to avoid circular dependency issues between persona<->llm
- Kept loose JSON schema for Gemini extraction (z.record(z.unknown())) with manual type coercion, avoiding Zod `.default()` type inference issues with strict TypeScript
- Minimum evidence threshold set at 3 sources with 500+ chars each -- below this, LLM synthesis adds noise rather than signal
- Confidence level HIGH requires both evidence score >= 70 AND source diversity >= 3 types, ensuring breadth not just volume
- Pre-meeting-brief tests updated to use heuristic function directly since they test keyword-based inference, not the async LLM pipeline

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Pre-meeting-brief tests broken by async signature change**
- **Found during:** Task 2
- **Issue:** `tests/pre-meeting-brief.test.ts` called `synthesizePersonaProfile` synchronously; the function is now async, so `.profile` was undefined on the Promise
- **Fix:** Updated import to use `synthesizePersonaProfileHeuristic` (aliased as `synthesizePersonaProfile` for minimal diff) since these tests verify keyword-based heuristic behavior
- **Files modified:** tests/pre-meeting-brief.test.ts
- **Verification:** All 5 pre-meeting-brief tests pass
- **Committed in:** 863cf4a (Task 2 commit)

**2. [Rule 3 - Blocking] Zod schema type inference incompatible with strict TypeScript**
- **Found during:** Task 1
- **Issue:** Using `.default()` on Zod schemas made output types have optional fields, causing TypeScript errors when assigning to interfaces with required fields
- **Fix:** Replaced typed Zod schemas with loose `z.record(z.unknown())` and added manual type coercion helpers (toStrArr, toStr, toNum, toCitations)
- **Files modified:** lib/services/extraction.ts
- **Verification:** `tsc --noEmit` shows zero errors in extraction.ts
- **Committed in:** f56c6eb (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (1 bug, 1 blocking)
**Impact on plan:** Both fixes aligned with plan intent. No scope creep.

## Issues Encountered
None beyond the auto-fixed deviations above.

## User Setup Required

External services require API keys for multi-pass persona synthesis:

**Anthropic (Claude Opus synthesis)**:
- Get API key from https://console.anthropic.com -> API Keys
- Add to `.env.local`: `ANTHROPIC_API_KEY=your_key_here`
- Optional model override: `ANTHROPIC_MODEL` (default: `claude-opus-4-6`)
- Without this key, synthesis falls back to extraction-only or heuristic path

**Gemini (Flash extraction passes)**:
- Existing `GEMINI_API_KEY` from `.env.local` is reused
- Without this key, extraction passes return default empty results

Both services are optional -- persona synthesis degrades gracefully to heuristic when keys are not configured.

## Next Phase Readiness
- Phase 1 complete: all source types discoverable, ingestible, and synthesizable into high-fidelity personas
- Persona quality now tracks confidence level, enabling UI to surface upload prompts for low-confidence profiles
- Extended PersonaProfile fields (vocabulary, conversation patterns, emotional triggers) ready for Phase 2 simulation enhancements
- No blockers identified for Phase 2 (Live Call Reliability)

---
## Self-Check: PASSED

All created/modified files verified present. Both task commits (f56c6eb, 863cf4a) confirmed in git log. 170/170 tests passing.

---
*Phase: 01-data-foundation-persona-quality*
*Completed: 2026-03-05*

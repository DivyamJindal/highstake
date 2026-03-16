# Phase 3: Real-Time Coaching - Context

**Gathered:** 2026-03-05
**Status:** Ready for planning

<domain>
## Phase Boundary

A separate AI model generates persona-aware coaching hints during the live call, displayed in a text panel alongside the conversation. Coaching references the specific executive's priorities and detects evidence gaps in real-time. The coaching model consumes the live transcript and persona data to produce contextual hints.

</domain>

<decisions>
## Implementation Decisions

### Coaching Panel Placement
- Right sidebar, ~350px width alongside the call area
- Collapsible via toggle button — user can hide/show the panel
- Minimal header: just "Coach" label + collapse button, no summary info
- Call area gets ~60-65% of screen width when panel is open

### Hint Delivery & Pacing
- Event-driven triggers — hints fire when something meaningful happens (vague claim, evidence gap, new topic opens), not on a timer
- Hints stack with scroll — new hints appear at top, older ones scroll down, user can scroll back
- 2-3 urgency levels affecting visual treatment (e.g. tip, alert, critical)
- Rate-limited to ~1 hint per 15 seconds maximum, even if multiple events fire simultaneously

### Hint Content & Tone
- Suggestive, not directive — "They care about unit economics, this is a good moment to bring up your CAC:LTV ratio" rather than scripted phrases
- One sentence per hint — quick and scannable mid-conversation
- Labeled categories on each hint (e.g. "Gap", "Opportunity", "Priority") so user can instantly parse the type
- Brief source references included — "Per their TechCrunch interview, they push hard on scalability" adds credibility

### User Interaction
- Read-only during the call — no dismiss, pin, or action buttons. User stays focused on the conversation
- Hints are ephemeral — not saved to the post-call report. Real-time only
- Subtle "listening..." status indicator (pulsing dot or text) when coach is processing, so user knows it's active
- Collapse = hide — no separate pause/stop toggle. Coaching runs in background regardless of panel visibility

### Claude's Discretion
- Which LLM model to use for the coaching agent
- Exact event detection logic (what constitutes a "vague claim" vs normal speech)
- Visual styling of urgency levels (colors, icons, animations)
- How much transcript context to send per coaching inference call
- Debouncing and throttle implementation details

</decisions>

<specifics>
## Specific Ideas

- Hints should feel like having a smart co-pilot whispering in your ear during a meeting — brief, contextual, never distracting
- Source references add credibility: the user should feel the coach actually knows this executive, not just giving generic advice
- Categories help triage at a glance: "Gap" means something's missing, "Opportunity" means something's opening up, "Priority" means the exec cares deeply about this

</specifics>

<deferred>
## Deferred Ideas

- Objection prediction during call ("they're about to push back on margins") — v2 requirement COACH-04
- Coaching frequency tuning that adapts to not distract during critical moments — v2 requirement COACH-05
- Saving coaching hints to post-call report for review — explicitly decided against for v1, could revisit

</deferred>

---

*Phase: 03-real-time-coaching*
*Context gathered: 2026-03-05*

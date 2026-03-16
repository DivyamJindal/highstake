# Phase 2: Live Call Simulation - Context

**Gathered:** 2026-03-05
**Status:** Ready for planning

<domain>
## Phase Boundary

Real-time voice conversation with a stylized AI avatar that behaves like the target executive. Users can start a call, hear persona responses with sub-2-second latency, experience adaptive pressure, and get a full transcript captured. This phase delivers the core call experience — coaching (Phase 3), analytics (Phase 4), and UI polish (Phase 5) are separate.

</domain>

<decisions>
## Implementation Decisions

### Call Experience & Avatar
- Video avatar (stylized character via Tavus CVI or equivalent) — user talks to a face
- Split layout: avatar takes ~60% of screen, side panel for transcript and (later) coaching
- Live transcript is toggle-able — hidden by default, user can show/hide during the call
- Engagement feedback: both avatar facial cues (nodding, frowning, leaning in) AND a small engagement indicator ring/meter around the avatar

### Persona Voice & Character
- Voice tone and pacing adapt to the executive's communication style from the persona profile (direct sounds crisper, analytical sounds measured, collaborative sounds warmer)
- Known positions woven in organically — persona naturally brings up priorities and concerns without citing where it learned them
- On low-data topics: persona acknowledges the topic and turns it into a probing question for the user ("Tell me more about how you're thinking about that")
- Match the executive's general communication style, NOT their exact vocabulary/phrases — avoid parody risk

### Pressure & Interruption Dynamics
- User-selectable difficulty before the call: Easy / Medium / Hard
  - Easy: slower ramp, eases off when user struggles, more positive signals
  - Medium: moderate ramp, slight easing on struggle
  - Hard: fast ramp, maintains pressure when user struggles, stays skeptical
- Interruption style: wait-then-redirect — persona lets user finish their point, then firmly redirects ("You're dancing around it. What's the actual margin?")
- Positive signals: persona occasionally shows engagement when a point lands ("Okay, that's interesting") — not constant, just enough for the user to know what's working

### Call Lifecycle & Flow
- Pre-call briefing screen before the call connects — shows executive's hot buttons, suggested talking points, likely objections (30-second prep view)
- No time limit on calls — user talks as long as they want
- User ends the call manually (clicks "End Call") — persona stays in character until the end
- After call ends: navigate directly to the full report/scorecard page (no intermediate screen)

### Claude's Discretion
- Avatar animation quality and expression range (depends on Tavus CVI capabilities)
- Exact split layout proportions and responsive behavior
- Pre-call briefing content structure and design
- Voice synthesis provider and configuration details
- Turn-taking latency optimization approach

</decisions>

<specifics>
## Specific Ideas

- The difficulty selector should feel like choosing a meeting type, not a game difficulty — labels could be "Friendly intro", "Standard meeting", "Tough room" instead of Easy/Medium/Hard
- The pre-call briefing should make the user feel prepared, not anxious — highlight opportunities alongside risks
- The engagement indicator should be subtle enough not to distract from the conversation but visible enough to be useful

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 02-live-call-simulation*
*Context gathered: 2026-03-05*

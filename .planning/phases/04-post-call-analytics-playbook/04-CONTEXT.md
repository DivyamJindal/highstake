# Phase 4: Post-Call Analytics & Playbook - Context

**Gathered:** 2026-03-06
**Status:** Ready for planning

<domain>
## Phase Boundary

After each call, users get a detailed performance breakdown and actionable preparation materials for the real conversation. Four components: multi-dimension scorecard, annotated transcript replay, tailored playbook, and cross-session progress tracking. All grounded in transcript data (Phase 2) and persona data (Phase 1).

</domain>

<decisions>
## Implementation Decisions

### Scorecard Presentation
- 0-100 numeric scale for all 5 dimensions (clarity, persuasion, evidence depth, objection handling, executive readiness)
- Radar/spider chart (pentagon) showing all 5 dimensions at once for visual strengths vs weaknesses
- Prominent composite "Executive Readiness" score as the headline number (weighted average of 5 dimensions), individual dimensions below
- Each dimension includes a 1-2 sentence rationale explaining why the user got that score, grounded in specific moments from the call

### Transcript Annotations
- Inline color-coded highlights directly on transcript segments; click/hover to see annotation text
- 3 annotation types: Strength (green), Weakness (red), Opportunity (amber) -- for "this landed well", "here you lost them", "missed opportunity to cite data"
- Key moments only -- approximately 5-10 annotations per session, not every turn. Focus on significant moments
- Brief label on hover/click (e.g. "Vague claim -- no data"), click to expand full explanation ("You said 'we think it could work' without quantifying. They're looking for CAC:LTV data here.")

### Playbook Content & Format
- 3-section structure: (1) Rewrites -- specific rewrites of weak moments, (2) Talking Points -- key points to hit in the real meeting, (3) Strategy -- overall approach and sequencing
- Top 3-5 weakest moments get rewrites: original quote, why it was weak, suggested alternative
- Persona-grounded with source references: "Based on their Fortune interview, lead with unit economics before discussing growth"
- Copy-to-clipboard export: one-click copy as formatted text for pasting into personal notes

### Cross-Session Tracking
- Line chart visualization: X-axis = session number/date, Y-axis = scores, lines for composite + each dimension
- Per-executive scope: track improvement for each executive separately, not global across all executives
- Lives on the report page: below the current session's scorecard, a "Progress" section shows past session trends with this executive
- Delta callouts alongside the chart: "Improved: Evidence Depth +18", "Declined: Objection Handling -5" to make trends actionable

### Claude's Discretion
- Radar chart rendering library/approach (Chart.js, SVG, canvas)
- Line chart rendering approach for cross-session tracking
- Exact composite score weighting formula
- Annotation generation strategy (LLM vs heuristic vs hybrid)
- Report page layout and section ordering
- How to handle sessions with very few turns (minimum viable transcript for analysis)

</decisions>

<specifics>
## Specific Ideas

- The scorecard should feel like a performance review that's actually helpful -- not a grade you dread, but a breakdown that shows you exactly where to improve
- Rewrites are the most actionable part of the playbook: "Instead of 'we think it could work', try 'Our pilot showed 40% improvement in CAC:LTV over 6 months'"
- Cross-session delta callouts make progress feel tangible -- users should feel a sense of improvement over repeated practice
- Source references in the playbook add the same credibility they did in coaching hints: the user feels like the system really knows this executive

</specifics>

<deferred>
## Deferred Ideas

- PDF/link export for sharing reports with team members -- v2 requirement COLLAB-01
- Scenario templates comparing performance across different pitch types -- v2 requirement COLLAB-02
- Global cross-executive progress tracking (how am I improving overall, not just with one exec)

</deferred>

---

*Phase: 04-post-call-analytics-playbook*
*Context gathered: 2026-03-06*

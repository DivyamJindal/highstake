# Phase 4: Post-Call Analytics & Playbook - Research

**Researched:** 2026-03-06
**Domain:** Post-call analytics, transcript annotation, charting, cross-session progress tracking
**Confidence:** HIGH

## Summary

Phase 4 builds the post-call experience: a detailed scorecard, annotated transcript replay, tailored playbook, and cross-session progress tracking. The codebase already has strong foundations -- `scoring.ts` generates all 5 dimension scores, `reporting.ts` orchestrates artifact generation, `analytics.ts` computes series data including a radar shape, and `report-dashboard.tsx` renders a full report page with sparklines, radar chart, findings tabs, transcript timeline, and AI suggestions. The existing report page covers roughly 40% of what Phase 4 requires, but lacks: (1) per-dimension rationale text, (2) a prominent composite headline score, (3) inline transcript annotations, (4) a structured 3-section playbook with rewrites, and (5) cross-session progress charts.

The project uses zero charting libraries -- all charts are hand-drawn SVG (sparklines, radar, donut). This pattern should continue for the spider/pentagon chart and line chart required by this phase. No external charting dependency (Chart.js, Recharts, etc.) is needed or desirable given the dark design system and existing SVG patterns.

**Primary recommendation:** Extend the existing scoring/analytics/report infrastructure rather than rebuilding. Add annotation generation (hybrid heuristic+LLM), enhance the report type with rationale fields, add repository functions for cross-executive session queries, and build new UI sections on top of the existing `ReportDashboard` component.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- 0-100 numeric scale for all 5 dimensions (clarity, persuasion, evidence depth, objection handling, executive readiness)
- Radar/spider chart (pentagon) showing all 5 dimensions at once for visual strengths vs weaknesses
- Prominent composite "Executive Readiness" score as the headline number (weighted average of 5 dimensions), individual dimensions below
- Each dimension includes a 1-2 sentence rationale explaining why the user got that score, grounded in specific moments from the call
- Inline color-coded highlights directly on transcript segments; click/hover to see annotation text
- 3 annotation types: Strength (green), Weakness (red), Opportunity (amber) -- for "this landed well", "here you lost them", "missed opportunity to cite data"
- Key moments only -- approximately 5-10 annotations per session, not every turn. Focus on significant moments
- Brief label on hover/click (e.g. "Vague claim -- no data"), click to expand full explanation
- 3-section playbook structure: (1) Rewrites -- specific rewrites of weak moments, (2) Talking Points -- key points to hit in the real meeting, (3) Strategy -- overall approach and sequencing
- Top 3-5 weakest moments get rewrites: original quote, why it was weak, suggested alternative
- Persona-grounded with source references
- Copy-to-clipboard export: one-click copy as formatted text
- Line chart visualization for cross-session tracking: X-axis = session number/date, Y-axis = scores, lines for composite + each dimension
- Per-executive scope: track improvement for each executive separately
- Lives on the report page: below current session's scorecard
- Delta callouts alongside chart: "Improved: Evidence Depth +18", "Declined: Objection Handling -5"

### Claude's Discretion
- Radar chart rendering library/approach (Chart.js, SVG, canvas)
- Line chart rendering approach for cross-session tracking
- Exact composite score weighting formula
- Annotation generation strategy (LLM vs heuristic vs hybrid)
- Report page layout and section ordering
- How to handle sessions with very few turns (minimum viable transcript for analysis)

### Deferred Ideas (OUT OF SCOPE)
- PDF/link export for sharing reports with team members -- v2 requirement COLLAB-01
- Scenario templates comparing performance across different pitch types -- v2 requirement COLLAB-02
- Global cross-executive progress tracking (how am I improving overall, not just with one exec)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| POST-01 | Multi-dimension scorecard after each call (clarity, persuasion, evidence depth, objection handling, executive readiness) | Scores already computed by `scoring.ts` with `generateReport()`. Need to add: (a) per-dimension rationale text generation, (b) pentagon radar chart SVG, (c) prominent composite headline score UI. Existing `evidenceCoverageRadar` in analytics already has radar data shape. |
| POST-02 | Annotated transcript replay with moment-by-moment annotations | Transcript segments already stored and displayed in `ReportDashboard`. Need to add: (a) annotation generation service (hybrid heuristic+LLM), (b) annotation storage in domain types, (c) inline color-coded highlight UI on transcript segments with hover/click expansion. |
| POST-03 | Actionable playbook for real conversation -- rewrites, talking points, strategy | Existing `suggestions.ts` generates openingRewrite, objectionPlaybook, missingEvidenceActions. Needs restructuring into 3-section format: (1) Rewrites with original quote + why it was weak + alternative, (2) Talking Points grounded in persona, (3) Strategy section. Copy-to-clipboard for export. |
| POST-04 | Cross-session progress tracking per executive -- score trends and evolution | No existing infrastructure. Need: (a) repository function to list completed sessions by executiveId, (b) repository function to get reports for those sessions, (c) line chart SVG component, (d) delta calculation logic, (e) progress section on report page. |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 15.2.1 | App Router, SSR report page | Already in use |
| React | 19.0.0 | UI components | Already in use |
| TypeScript | 5.8.2 | Type safety | Already in use |
| Zod | 3.24.2 | LLM response validation | Already in use for coaching/suggestions |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| Gemini 2.0 Flash | - | Annotation generation, playbook generation | LLM-powered analysis with heuristic fallback |
| Supabase | 2.98.0 | Data persistence (dual-backend pattern) | Cross-session queries |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-drawn SVG charts | Chart.js / Recharts | External dependency adds 40-80KB bundle; existing codebase already has working SVG sparklines, radar, and donut. Hand-drawn SVG matches the dark design system perfectly |
| Gemini for annotations | GPT-4.1-mini / heuristic-only | Gemini already used for coaching + suggestions with established patterns. Heuristic fallback exists. GPT would add latency and cost |

**Installation:**
No new packages needed. All functionality builds on existing dependencies.

## Architecture Patterns

### Recommended Project Structure
```
lib/services/
  scoring.ts          # Add: per-dimension rationale generation
  annotations.ts      # NEW: transcript annotation service
  playbook.ts         # NEW: structured playbook generation
  analytics.ts        # Existing, may extend for cross-session
  reporting.ts        # Update: orchestrate new artifacts
  suggestions.ts      # Existing, may simplify once playbook.ts exists

lib/store/
  repository.ts       # Add: listSessionsByExecutive, getReportsForExecutive
  supabase-repository.ts  # Implement new queries
  file-repository.ts      # Implement new queries

lib/types/
  domain.ts           # Add: TranscriptAnnotation, PlaybookSection types, extend SessionReport

app/components/
  report-dashboard.tsx    # Major update: scorecard redesign, annotations, playbook, progress
  pentagon-chart.tsx      # NEW: 5-axis radar/spider chart SVG component
  progress-chart.tsx      # NEW: cross-session line chart SVG component

app/session/[id]/report/
  page.tsx            # Update: pass cross-session data

app/api/sessions/[id]/
  annotations/route.ts   # NEW: annotation generation endpoint
  playbook/route.ts      # NEW: playbook generation endpoint
  progress/route.ts      # NEW: cross-session progress endpoint
```

### Pattern 1: Hybrid Heuristic+LLM Annotation Generation
**What:** Generate transcript annotations using heuristic detection first (vague language, quantified claims, missed topics) then enrich with LLM for natural-language explanations.
**When to use:** For POST-02 annotated transcript.
**Example:**
```typescript
// Phase 1: Heuristic detection (synchronous, <5ms)
function detectAnnotationCandidates(input: {
  segments: TranscriptSegment[];
  persona: PersonaProfile;
  scores: SessionReport['scores'];
}): AnnotationCandidate[] {
  const candidates: AnnotationCandidate[] = [];

  for (const segment of input.segments) {
    if (segment.speaker !== 'user') continue;

    // Strength: quantified evidence present
    if (containsQuantSignal(segment.text)) {
      candidates.push({
        segmentId: segment.id,
        type: 'strength',
        label: 'Data-backed claim',
        heuristicConfidence: 0.8
      });
    }

    // Weakness: vague language
    if (VAGUE_PATTERNS.some(p => p.test(segment.text))) {
      candidates.push({
        segmentId: segment.id,
        type: 'weakness',
        label: 'Vague claim -- no data',
        heuristicConfidence: 0.85
      });
    }

    // Opportunity: missed strategic priority
    for (const priority of input.persona.strategicPriorities) {
      if (topicAddressed(segment.text, priority)) {
        candidates.push({
          segmentId: segment.id,
          type: 'strength',
          label: `Addressed: "${priority}"`,
          heuristicConfidence: 0.7
        });
      }
    }
  }

  // Score and rank, keep top 5-10
  return rankAndLimit(candidates, 10);
}

// Phase 2: LLM enrichment (async, with timeout + fallback)
async function enrichAnnotations(
  candidates: AnnotationCandidate[],
  context: { persona: PersonaProfile; executiveName: string }
): Promise<TranscriptAnnotation[]> {
  // Try Gemini batch enrichment, fall back to heuristic labels
}
```

### Pattern 2: Cross-Session Progress Data Loading
**What:** Server-side loading of all completed sessions for an executive, with their reports, to build progress data.
**When to use:** For POST-04 cross-session tracking.
**Example:**
```typescript
// In report page.tsx (server component)
const progressData = await getExecutiveProgress(context.session.executiveId);
// progressData = { sessions: [{ date, scores, sessionId }], deltas: { ... } }
```

### Pattern 3: SVG Pentagon Chart (Pure Component)
**What:** 5-axis radar chart using SVG polygon, matching existing `RadarChart` pattern but with 5 fixed axes for the scorecard dimensions.
**When to use:** For POST-01 scorecard visualization.
**Example:**
```typescript
function PentagonChart(props: {
  scores: { clarity: number; persuasion: number; evidenceDepth: number;
            objectionHandling: number; executiveReadiness: number };
}): React.ReactNode {
  const axes = [
    { label: 'Clarity', value: props.scores.clarity },
    { label: 'Persuasion', value: props.scores.persuasion },
    { label: 'Evidence', value: props.scores.evidenceDepth },
    { label: 'Objections', value: props.scores.objectionHandling },
    { label: 'Readiness', value: props.scores.executiveReadiness }
  ];
  const centerX = 100, centerY = 100, radius = 72;

  const points = axes.map((axis, i) => {
    const angle = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
    const magnitude = Math.max(0, Math.min(100, axis.value)) / 100;
    return {
      x: centerX + Math.cos(angle) * radius * magnitude,
      y: centerY + Math.sin(angle) * radius * magnitude
    };
  });

  // SVG with concentric pentagon grid lines, filled shape, axis labels
}
```

### Pattern 4: Playbook Copy-to-Clipboard
**What:** Format playbook sections as structured text, use `navigator.clipboard.writeText()` for one-click copy.
**When to use:** For POST-03 clipboard export.
**Example:**
```typescript
function formatPlaybookForClipboard(playbook: Playbook): string {
  let text = `PLAYBOOK: ${executiveName}\n\n`;
  text += `== REWRITES ==\n`;
  for (const rewrite of playbook.rewrites) {
    text += `\nOriginal: "${rewrite.originalQuote}"\n`;
    text += `Issue: ${rewrite.weakness}\n`;
    text += `Try instead: "${rewrite.alternative}"\n`;
  }
  text += `\n== TALKING POINTS ==\n`;
  for (const point of playbook.talkingPoints) {
    text += `- ${point}\n`;
  }
  text += `\n== STRATEGY ==\n`;
  text += playbook.strategy;
  return text;
}

// onClick handler
async function copyPlaybook() {
  await navigator.clipboard.writeText(formatPlaybookForClipboard(playbook));
  setCopied(true);
  setTimeout(() => setCopied(false), 2000);
}
```

### Anti-Patterns to Avoid
- **Adding Chart.js/Recharts:** The codebase draws all charts as inline SVG. Adding a charting library breaks this pattern, adds bundle size, and creates styling mismatches with the dark design system.
- **Annotating every transcript segment:** User decision explicitly says "5-10 annotations per session, not every turn." Over-annotating makes the feature noisy and unhelpful.
- **Generating playbook in a separate page:** User decision says playbook is part of the report page. Don't create a new route for it.
- **Global progress tracking:** Explicitly deferred. Only per-executive progress.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Clipboard API | Custom clipboard polyfill | `navigator.clipboard.writeText()` | Modern API, works in all target browsers, no polyfill needed for Next.js 15 targets |
| Score rationale text | Hardcoded string templates | Heuristic generation from scoring factors | Scoring already tracks quantifiedRatio, vagueness, topic coverage -- derive rationales from these |
| LLM JSON parsing | Ad-hoc regex extraction | Existing `parseJsonObject()` pattern from coaching.ts | Battle-tested in 3 services already |
| Annotation urgency ranking | Custom priority queue | Simple array sort + slice | Max 10 annotations, no performance concern |

**Key insight:** This phase extends existing patterns rather than introducing new paradigms. Every new service should follow the existing Gemini+heuristic-fallback pattern established in coaching.ts and suggestions.ts.

## Common Pitfalls

### Pitfall 1: Over-Engineering Annotations
**What goes wrong:** Treating annotation generation as a full NLP pipeline with complex scoring.
**Why it happens:** The concept of "moment-by-moment annotations" sounds like continuous analysis.
**How to avoid:** User explicitly limited to 5-10 key moments. Use heuristic detection (already exists in scoring.ts: vague ratio, quant signals, topic coverage) to identify candidates, then LLM-enrich only those candidates.
**Warning signs:** More than 15 lines of annotation-detection logic per annotation type.

### Pitfall 2: N+1 Query Problem in Cross-Session Progress
**What goes wrong:** Loading session list, then querying each session's report individually, causing slow page loads.
**Why it happens:** The existing `listSessions()` returns all sessions, not filtered. `getReportBySessionId()` is per-session.
**How to avoid:** Add a single repository function `getCompletedSessionsWithScores(executiveId)` that joins sessions and reports in one query (Supabase) or filters in memory (file backend).
**Warning signs:** Multiple sequential `getReportBySessionId()` calls in a loop.

### Pitfall 3: Stale Report Data When Scoring Changes
**What goes wrong:** Cross-session progress shows inconsistent scores because older reports used different scoring formulas.
**Why it happens:** Report is generated once and cached. If scoring logic changes, old reports keep old scores.
**How to avoid:** Accept this as a known limitation. The scoring model version is tracked in `generatedBy.scoringModel`. For v1, show historical scores as-is. Don't regenerate old reports.
**Warning signs:** Adding report regeneration logic on page load.

### Pitfall 4: Playbook Conflation with Existing Suggestions
**What goes wrong:** Building playbook as a separate system when `suggestions.ts` already generates similar content (openingRewrite, objectionPlaybook, missingEvidenceActions).
**Why it happens:** The new 3-section playbook structure (Rewrites, Talking Points, Strategy) looks different from the existing suggestion format.
**How to avoid:** Evolve the existing `SessionAiSuggestion` type and `suggestions.ts` to output the new playbook format. Or create `playbook.ts` that consumes scoring + transcript data directly and replaces the suggestion flow on the report page.
**Warning signs:** Two parallel systems generating similar coaching content.

### Pitfall 5: Missing Minimum-Turn Guard
**What goes wrong:** Report page crashes or shows garbage data for sessions with 0-2 turns.
**Why it happens:** User can end a session early. With fewer than 3 user turns, scoring formulas produce degenerate results and annotations have nothing to work with.
**How to avoid:** Add a minimum viable transcript check (e.g., >= 3 user turns). Show a "Not enough data for analysis" state instead of broken charts.
**Warning signs:** Division by zero in ratio calculations, empty chart renders.

### Pitfall 6: Annotation Data Not Persisted
**What goes wrong:** Annotations regenerated on every page load, causing inconsistent results and slow performance.
**Why it happens:** Treating annotations as view-level computation rather than stored data.
**How to avoid:** Store annotations alongside the report (extend `SessionReport` or create a new `session_annotations` table). Generate once when report is first created, like reports and analytics.
**Warning signs:** LLM calls on every report page visit.

## Code Examples

### Existing Score Generation (scoring.ts)
```typescript
// Source: lib/services/scoring.ts - already generates all 5 scores
const executiveReadiness = clampScore(
  clarity * 0.25 + persuasion * 0.3 + evidenceDepth * 0.2 + objectionHandling * 0.25
);
// Weights: persuasion 30%, clarity 25%, objection handling 25%, evidence 20%
```

### Existing Radar Data Shape (analytics.ts)
```typescript
// Source: lib/services/analytics.ts - already outputs radar-compatible data
const evidenceCoverageRadar: Array<{ axis: string; value: number }> = [
  { axis: "Clarity", value: input.report.scores.clarity },
  { axis: "Persuasion", value: input.report.scores.persuasion },
  { axis: "Evidence Depth", value: input.report.scores.evidenceDepth },
  { axis: "Objection Handling", value: input.report.scores.objectionHandling },
  { axis: "Quantified Evidence", value: quantifiedCoverage }
];
```

### Existing SVG Radar Component (report-dashboard.tsx)
```typescript
// Source: app/components/report-dashboard.tsx - reusable pattern for pentagon chart
function RadarChart(props: { data: Array<{ axis: string; value: number }> }) {
  const points = useMemo(() => {
    const centerX = 100, centerY = 100, radius = 72;
    return props.data.map((item, index) => {
      const angle = (Math.PI * 2 * index) / props.data.length - Math.PI / 2;
      const magnitude = Math.max(0, Math.min(100, item.value)) / 100;
      const x = centerX + Math.cos(angle) * radius * magnitude;
      const y = centerY + Math.sin(angle) * radius * magnitude;
      return `${x},${y}`;
    }).join(" ");
  }, [props.data]);
  // ... SVG rendering
}
```

### Existing Gemini+Fallback Pattern (coaching.ts)
```typescript
// Source: lib/services/coaching.ts - established pattern to follow
async function requestGemini<T>(input: {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}): Promise<T | null> {
  if (!hasGeminiConfigured()) return null;
  // ... fetch, parse, validate, return null on any failure
}

// Caller always provides heuristic fallback:
const result = await requestGemini({ ... });
if (result) return result;
return heuristicFallback(input);
```

### Existing Report Artifact Flow (reporting.ts)
```typescript
// Source: lib/services/reporting.ts - orchestrates all artifacts
export async function ensureSessionArtifacts(input) {
  // 1. Load or derive transcript segments
  // 2. Generate or load report (scoring.ts)
  // 3. Generate or load analytics (analytics.ts)
  // 4. Link artifacts via chartRefs
  // Returns: { events, transcriptSegments, report, analytics }
}
// Phase 4 extends this to also generate annotations and playbook
```

### Existing Repository Dual-Backend Pattern
```typescript
// Source: lib/store/repository.ts - all new queries follow this pattern
export async function newFunction(param: string): Promise<ReturnType> {
  if (isSupabaseEnabled()) return supabaseRepository.newFunction(param);
  return fileRepository.newFunction(param);
}
```

## Architecture Decisions

### Radar Chart: Use SVG (Not Chart.js)
**Decision:** Continue the existing inline SVG pattern for the pentagon radar chart.
**Rationale:** The codebase already has a working `RadarChart` SVG component in `report-dashboard.tsx` that draws a polygon with concentric rings. The pentagon chart is the same pattern with 5 fixed axes instead of dynamic axes. Adding Chart.js would introduce a 200KB+ dependency, require custom theming to match the dark design system (--bg-2, --accent, --line-strong), and create an inconsistency with all other charts.

### Line Chart: Use SVG Polyline (Matching Sparkline Pattern)
**Decision:** Build the cross-session progress line chart using the existing `Sparkline` SVG pattern.
**Rationale:** The existing `Sparkline` component draws SVG polylines with axis grid lines. The progress chart is a multi-series sparkline with labeled axes. The same `viewBox="0 0 W H"` + polyline approach works, extended with multiple colored lines and optional axis labels.

### Composite Score Weighting
**Decision:** Use the existing formula from `scoring.ts`.
**Current weights:** `clarity * 0.25 + persuasion * 0.3 + evidenceDepth * 0.2 + objectionHandling * 0.25`
**Rationale:** This formula is already in production and tested. The user decision says "weighted average of 5 dimensions" -- the existing formula already is exactly that (executiveReadiness IS the weighted composite). No change needed; just make it visually prominent.

### Annotation Strategy: Hybrid Heuristic + LLM
**Decision:** Use heuristic detection to identify annotation candidates (reuse scoring.ts helpers: `VAGUE_PATTERNS`, `containsQuantSignal`, `topicAddressed`), then batch-enrich top candidates via Gemini for natural-language explanations.
**Rationale:** Heuristic detection is fast, deterministic, and already proven in the codebase. LLM adds natural language quality for the "click to expand full explanation" UX. The fallback path (heuristic-only) produces acceptable annotations using the existing label patterns.

### Minimum Viable Transcript
**Decision:** Require >= 3 user turns for full analysis. For sessions with fewer turns, show a simplified report with available scores but no annotations and no playbook.
**Rationale:** Scoring formulas degrade with < 3 turns (vague ratio becomes 0/0 or 100%, topic coverage is meaningless). The user should see a clear message rather than misleading low scores.

### Annotation Storage
**Decision:** Store annotations as a JSON array field on `SessionReport` (extend the `findings` or add a new `annotations` field). Do NOT create a separate table.
**Rationale:** Annotations are generated alongside the report and always consumed with it. A separate table adds query complexity without benefit. The 5-10 annotations per session fit easily in a JSONB field.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Glass-card radar chart | Existing SVG RadarChart | Phase 3 | Already built, just needs 5 fixed axes |
| Hardcoded score rationales | Dynamic rationale from scoring factors | Phase 1 audit | explainability.factors already exists in scoring.ts |
| Separate suggestions page | Inline suggestions on report | Current | Playbook replaces/evolves this section |

**Existing infrastructure to build on:**
- `scoring.ts` already computes all 5 dimension scores with the correct composite formula
- `analytics.ts` already outputs radar data, sparkline data, talk-time splits
- `report-dashboard.tsx` already renders scores, charts, findings tabs, transcript timeline, and suggestions
- `coaching.ts` trigger detection identifies the same patterns needed for annotations (vague claims, missing metrics, evidence gaps, priority coverage)
- `transcript.ts` already has `toMinuteBuckets()` and `formatClockFromMs()` for timeline rendering

## Open Questions

1. **Should playbook replace or coexist with existing AI Suggestions section?**
   - What we know: Existing suggestions generate openingRewrite, objectionPlaybook, missingEvidenceActions, nextRehearsalDrills. The new playbook has Rewrites, Talking Points, Strategy.
   - What's unclear: Whether the playbook subsumes the suggestion section or appears alongside it.
   - Recommendation: Replace the "AI Suggestions" section with the structured playbook. The playbook covers the same ground in a better-organized format. Keep the existing generation infrastructure in suggestions.ts as internal machinery if useful.

2. **Annotation persistence: extend SessionReport or new domain type?**
   - What we know: Annotations are 5-10 objects per session. SessionReport already stores JSONB in session_reports.
   - What's unclear: Whether adding annotations to SessionReport makes the type too bloated.
   - Recommendation: Add `annotations` field to SessionReport type and JSONB column to session_reports table. Simple, follows existing pattern.

3. **Cross-session query performance at scale**
   - What we know: Currently no per-executive session filtering exists. Dashboard loads ALL sessions.
   - What's unclear: Performance if an executive has 50+ sessions.
   - Recommendation: Add indexed queries. For Supabase: `SELECT s.*, r.scores_json FROM pitch_sessions s JOIN session_reports r ON r.session_id = s.id WHERE s.executive_id = $1 AND s.status = 'completed' ORDER BY s.created_at`. For file backend: simple in-memory filter. Limit to last 20 sessions for chart display.

## Sources

### Primary (HIGH confidence)
- Codebase analysis: `lib/services/scoring.ts`, `lib/services/analytics.ts`, `lib/services/reporting.ts`, `lib/services/coaching.ts`, `lib/services/suggestions.ts`
- Codebase analysis: `app/components/report-dashboard.tsx`, `app/session/[id]/report/page.tsx`
- Codebase analysis: `lib/types/domain.ts` -- all domain types
- Codebase analysis: `lib/store/repository.ts`, `supabase/schema.sql` -- data layer patterns
- Codebase analysis: `app/globals.css` -- design system variables and chart CSS

### Secondary (MEDIUM confidence)
- SVG polygon and polyline rendering -- standard browser APIs, well-documented
- `navigator.clipboard.writeText()` -- standard Web API, supported in all modern browsers

### Tertiary (LOW confidence)
- None -- all findings are based on direct codebase analysis

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - zero new dependencies, all existing patterns
- Architecture: HIGH - extending well-understood existing services
- Pitfalls: HIGH - identified from direct codebase analysis of edge cases
- Annotations: MEDIUM - hybrid approach is sound but LLM prompt tuning may need iteration
- Cross-session progress: HIGH - straightforward query + SVG pattern extension

**Research date:** 2026-03-06
**Valid until:** 2026-04-06 (stable -- no external dependencies to change)

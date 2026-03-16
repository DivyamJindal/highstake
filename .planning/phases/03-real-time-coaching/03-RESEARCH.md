# Phase 3: Real-Time Coaching - Research

**Researched:** 2026-03-05
**Domain:** Real-time AI coaching during live call simulation
**Confidence:** HIGH

## Summary

Phase 3 adds a coaching sidebar that generates persona-aware hints during the live simulation call. The codebase already has a `generateCoachingHint()` function in `lib/services/llm.ts` that calls Gemini Flash with a 1200ms timeout and returns a single JSON hint per turn. It is invoked in the `/api/sessions/[id]/live` route (manual coach mode) and the hint is returned as part of the SSE `assistant_done` event. The current hint is displayed inline on the assistant message as a `.coaching-hint` paragraph. This existing plumbing is the foundation -- Phase 3 elevates it from a single inline hint per turn to a dedicated coaching panel with event-driven, multi-category, rate-limited hints.

The live call has two modes: (1) **Tavus/Simli live avatar** (real-time voice, transcript arrives via webhook after the call ends) and (2) **Manual coach mode** (text-based turns via `/api/sessions/[id]/live` SSE route). For the live avatar mode, real-time transcript is NOT available during the call -- it arrives post-call via the Tavus webhook. This is a critical constraint: coaching during live avatar calls requires either polling an intermediate transcript source, hooking into Tavus/Simli's real-time transcript events, or generating hints based on pre-call persona data only (no real-time transcript). For manual coach mode, every turn is available immediately since the user types and the assistant response streams back via SSE.

**Primary recommendation:** Use Gemini 2.0 Flash (already configured) as the coaching LLM, with a new `lib/services/coaching.ts` service that encapsulates hint generation, event detection, rate-limiting, and persona context assembly. Build the coaching panel as a separate React component that consumes hints via the existing SSE stream (manual mode) or a new polling/SSE endpoint for live avatar mode.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Right sidebar, ~350px width alongside the call area
- Collapsible via toggle button -- user can hide/show the panel
- Minimal header: just "Coach" label + collapse button, no summary info
- Call area gets ~60-65% of screen width when panel is open
- Event-driven triggers -- hints fire when something meaningful happens (vague claim, evidence gap, new topic opens), not on a timer
- Hints stack with scroll -- new hints appear at top, older ones scroll down, user can scroll back
- 2-3 urgency levels affecting visual treatment (e.g. tip, alert, critical)
- Rate-limited to ~1 hint per 15 seconds maximum, even if multiple events fire simultaneously
- Suggestive, not directive -- "They care about unit economics, this is a good moment to bring up your CAC:LTV ratio" rather than scripted phrases
- One sentence per hint -- quick and scannable mid-conversation
- Labeled categories on each hint (e.g. "Gap", "Opportunity", "Priority") so user can instantly parse the type
- Brief source references included -- "Per their TechCrunch interview, they push hard on scalability" adds credibility
- Read-only during the call -- no dismiss, pin, or action buttons
- Hints are ephemeral -- not saved to the post-call report
- Subtle "listening..." status indicator (pulsing dot or text) when coach is processing
- Collapse = hide -- no separate pause/stop toggle. Coaching runs in background regardless

### Claude's Discretion
- Which LLM model to use for the coaching agent
- Exact event detection logic (what constitutes a "vague claim" vs normal speech)
- Visual styling of urgency levels (colors, icons, animations)
- How much transcript context to send per coaching inference call
- Debouncing and throttle implementation details

### Deferred Ideas (OUT OF SCOPE)
- Objection prediction during call ("they're about to push back on margins") -- v2 requirement COACH-04
- Coaching frequency tuning that adapts to not distract during critical moments -- v2 requirement COACH-05
- Saving coaching hints to post-call report for review -- explicitly decided against for v1, could revisit
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| COACH-01 | A separate AI model generates real-time coaching feedback displayed in a text panel alongside the call | Gemini 2.0 Flash (0.3s TTFT) as coaching model; new `coaching.ts` service; dedicated `CoachingPanel` component; existing SSE infrastructure for delivery |
| COACH-02 | Coaching is persona-aware -- references specific executive priorities and concerns | PersonaProfile provides `strategicPriorities`, `typicalObjections`, `evidenceExpectations`, `citations`, `emotionalTriggers`; coaching prompt includes these with citation snippets for source references |
| COACH-03 | Coaching detects evidence gaps in real-time based on persona's known concerns | Reuse `topicAddressed()` from `scoring.ts` and `VAGUE_PATTERNS` / `containsQuantSignal()` from `text.ts` for heuristic gap detection; LLM enriches with persona-specific gap analysis |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Gemini 2.0 Flash | Current | Coaching hint LLM | Already configured in project (`GEMINI_API_KEY`), 0.3s TTFT via AI Studio, cheapest option, JSON response mode supported |
| React (hooks) | 19.0.0 | CoachingPanel state management | Already in project, no additional deps needed |
| Next.js App Router | 15.2.1 | API route for coaching endpoint | Already in project |
| zod | 3.24.2 | Schema validation for coaching responses | Already in project |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| GPT-4.1 mini | Current | Fallback coaching LLM if Gemini unavailable | When `GEMINI_API_KEY` not set but `OPENAI_API_KEY` is |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Gemini 2.0 Flash | GPT-4.1 mini | GPT-4.1 mini is ~0.47s TTFT (slower), more expensive, but better reasoning; use as fallback only |
| Gemini 2.0 Flash | Gemini 2.5 Flash | Newer but not yet configured in project; overkill for single-sentence hints |
| Custom SSE | WebSocket | WebSocket adds complexity; SSE sufficient since coaching is server-push only |

**Installation:**
```bash
# No new dependencies needed -- all libraries already in package.json
```

## Architecture Patterns

### Recommended Project Structure
```
lib/services/
  coaching.ts              # NEW: Coaching engine (event detection, hint generation, rate limiting)
app/api/sessions/[id]/
  coaching/route.ts        # NEW: SSE endpoint for streaming coaching hints during live calls
app/components/
  coaching-panel.tsx       # NEW: Right sidebar coaching panel component
app/globals.css            # MODIFY: Add coaching panel styles
app/components/
  simulation-console.tsx   # MODIFY: Integrate CoachingPanel into both live and manual modes
```

### Pattern 1: Dual-Mode Coaching Architecture
**What:** The coaching system operates differently depending on whether the user is in manual coach mode (text turns) or live avatar mode (Tavus/Simli).
**When to use:** Always -- this is the core architectural decision.

**Manual Coach Mode (text turns):**
- Coaching hints are generated as part of the existing `/api/sessions/[id]/live` SSE response
- After each turn, the coaching service analyzes the user's message + executive's response + accumulated transcript
- Hints are embedded as additional SSE events (`coaching_hint`) in the response stream
- No new endpoint needed -- extend existing SSE stream

**Live Avatar Mode (Tavus/Simli):**
- Real-time transcript is NOT available during the call (Tavus sends transcript via webhook only after call ends)
- Use a **persona-primed coaching approach**: generate hints from persona data + pitch context at call start
- Deliver a batch of pre-computed coaching tips relevant to this specific executive
- As the call progresses, hints rotate/surface based on elapsed time (not transcript analysis)
- When manual notes are entered in the transcript toggle textarea, use that text to generate contextual hints via polling

```typescript
// lib/services/coaching.ts
export interface CoachingHint {
  id: string;
  category: "gap" | "opportunity" | "priority";
  urgency: "tip" | "alert" | "critical";
  text: string;
  sourceRef?: string;  // "Per their TechCrunch interview..."
  generatedAt: number; // ms timestamp
}

export interface CoachingContext {
  executiveName: string;
  persona: PersonaProfile;
  sessionContext: string;
  transcriptSoFar: string[];  // user turns accumulated
  coveredTopics: Set<string>;
  lastHintAt: number;          // for rate limiting
}
```

### Pattern 2: Heuristic Event Detection + LLM Enrichment
**What:** Use fast local heuristics to detect coaching trigger events, then use Gemini to generate the persona-aware hint text.
**When to use:** For every coaching hint generation cycle.

The heuristic layer runs synchronously and detects:
1. **Vague claims** -- reuse `VAGUE_PATTERNS` from `lib/utils/text.ts` (20 patterns)
2. **Missing metrics** -- reuse `containsQuantSignal()` from `lib/utils/text.ts`
3. **Evidence gaps** -- reuse `topicAddressed()` logic from `scoring.ts` against persona's `evidenceExpectations` and `strategicPriorities`
4. **New topic opened** -- executive asks about a new area not yet addressed

The LLM layer takes the detected event type + persona context and generates the actual hint sentence with source reference.

```typescript
// Heuristic trigger detection (< 1ms, no API call)
function detectCoachingTriggers(input: {
  userMessage: string;
  executiveMessage: string;
  persona: PersonaProfile;
  coveredTopics: Set<string>;
}): CoachingTrigger[] {
  const triggers: CoachingTrigger[] = [];

  // Vague language detection
  const vagueHits = VAGUE_PATTERNS.filter(p => p.test(input.userMessage));
  if (vagueHits.length > 0) {
    triggers.push({ type: "vague_claim", urgency: "alert" });
  }

  // Missing metrics
  if (!containsQuantSignal(input.userMessage)) {
    triggers.push({ type: "missing_metrics", urgency: "tip" });
  }

  // Uncovered strategic priorities
  const uncovered = input.persona.strategicPriorities.filter(
    p => !input.coveredTopics.has(p) && !topicAddressed(input.userMessage, p)
  );
  if (uncovered.length > 0) {
    triggers.push({ type: "evidence_gap", detail: uncovered[0], urgency: "critical" });
  }

  return triggers;
}
```

### Pattern 3: Rate-Limited Hint Delivery
**What:** Client-side rate limiter ensures max 1 hint per 15 seconds regardless of how many triggers fire.
**When to use:** Always -- prevents hint overload.

```typescript
// Client-side rate gate
const HINT_INTERVAL_MS = 15_000;
let lastHintTimestamp = 0;

function shouldDeliverHint(): boolean {
  const now = Date.now();
  if (now - lastHintTimestamp < HINT_INTERVAL_MS) return false;
  lastHintTimestamp = now;
  return true;
}
```

### Pattern 4: SSE Extension for Coaching Events
**What:** Add new SSE event types to the existing live route SSE stream.
**When to use:** Manual coach mode coaching delivery.

```typescript
// New SSE events added to existing stream
toSseFrame("coaching_hint", {
  id: "hint-1234",
  category: "gap",
  urgency: "critical",
  text: "You haven't addressed scalability yet -- they always ask about it",
  sourceRef: "Per their Forbes interview, scaling is their #1 concern"
});

toSseFrame("coaching_status", { status: "listening" }); // Coach is processing
```

### Anti-Patterns to Avoid
- **Polling for transcript during live avatar calls:** Tavus does NOT provide a real-time transcript API. Do not poll their conversation endpoint for transcript during the call -- it only becomes available after the call ends via webhook.
- **Heavy LLM calls blocking turn response:** The coaching hint generation must NOT add latency to the executive turn response. It should run in parallel (already done in the existing code with `Promise.all`).
- **Sending full transcript history to coaching LLM:** The coaching model should receive only the last 3-5 turns plus persona summary, not the entire conversation. Gemini Flash has sub-second TTFT only with small prompts.
- **Stateful coaching on the server:** Keep coaching state (covered topics, last hint time) on the client. The server generates hints statelessly per request.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Vague language detection | Custom NLP/regex from scratch | Existing `VAGUE_PATTERNS` from `lib/utils/text.ts` | 20 battle-tested patterns already in use by scoring and simulation |
| Quantified evidence check | Custom metric parser | Existing `containsQuantSignal()` from `lib/utils/text.ts` | Already handles $, %, and time-unit patterns |
| Topic coverage analysis | Custom NLP similarity | Existing `topicAddressed()` from `scoring.ts` | Keyword extraction + threshold matching already validated |
| LLM JSON parsing | Custom parser | Existing `parseJsonObject()` from `llm.ts` | Handles markdown fences, partial JSON, etc. |
| SSE frame formatting | Custom encoder | Existing `toSseFrame()` from `live/route.ts` | Already tested in production |
| Persona context assembly | New data fetching | Existing `getSessionWithContext()` from repository | Returns session + executive + persona + image in one call |

**Key insight:** The entire heuristic event detection pipeline (vague detection, metric detection, topic coverage) already exists in the codebase across `text.ts` and `scoring.ts`. The coaching service should import and reuse these functions rather than reimplementing them. The existing `generateCoachingHint()` in `llm.ts` is a minimal prototype -- it should be replaced with the richer coaching service.

## Common Pitfalls

### Pitfall 1: Live Avatar Mode Has No Real-Time Transcript
**What goes wrong:** Attempting to generate transcript-based coaching hints during a Tavus/Simli live call, but no transcript is available until the call ends.
**Why it happens:** Tavus delivers transcript via webhook (`application.transcription_ready` event) only after the conversation closes. There is no streaming transcript API.
**How to avoid:** For live avatar mode, use persona-primed hints (pre-computed from persona data) that surface strategically over time. Use the notes textarea (`callNotes` state) as a lightweight real-time signal if the user types notes during the call.
**Warning signs:** `transcriptLines` array is empty during live calls; webhook only fires after `endAndGenerateReport()`.

### Pitfall 2: Coaching Latency Blocking Executive Turn
**What goes wrong:** Coaching hint generation adds 1-2s to the executive turn response, making the simulation feel sluggish.
**Why it happens:** Coaching LLM call is awaited before sending SSE response.
**How to avoid:** Use `Promise.all` to run coaching generation in parallel with executive turn generation (already done in existing code). Send `coaching_hint` as a separate SSE event after `assistant_done` so it can arrive slightly later without blocking.
**Warning signs:** Turn response time > 3 seconds measured from user input to first SSE frame.

### Pitfall 3: Rate Limiting Only on Server
**What goes wrong:** Server generates hints for every turn, but the 15-second rate limit is only checked client-side, wasting API calls.
**Why it happens:** Server doesn't track when the last hint was delivered.
**How to avoid:** Apply rate limiting on BOTH sides: server skips LLM call if `lastHintAt` header indicates a hint was delivered < 15s ago. Client discards any hints that arrive within the rate window.
**Warning signs:** Gemini API bills show coaching calls == total turn count, when it should be roughly total_turns / 2 or less.

### Pitfall 4: Coaching Panel Covering Call UI on Mobile
**What goes wrong:** The 350px coaching sidebar pushes the call iframe off-screen or makes it too small on narrower viewports.
**Why it happens:** Fixed sidebar width without responsive breakpoints.
**How to avoid:** At screens below ~1024px, collapse the coaching panel by default and overlay it as a slide-in drawer. The existing CSS already has a responsive breakpoint for `.sim-split-layout` at `@media (max-width: 800px)`.
**Warning signs:** Call iframe becomes narrower than 400px, rendering Tavus/Simli video unusable.

### Pitfall 5: Hint Quality Degradation Without Persona Context
**What goes wrong:** Generic coaching hints ("use data", "be specific") instead of persona-aware hints ("they care about unit economics").
**Why it happens:** Coaching prompt doesn't include enough persona data, or persona is in degraded mode with no strategic priorities.
**How to avoid:** Always include `strategicPriorities`, `typicalObjections`, `evidenceExpectations`, and at least 2 `citations` with snippets in the coaching prompt. When persona confidence is low (< 0.4), fall back to session-context-based coaching rather than persona-based.
**Warning signs:** Coaching hints read as generic advice rather than executive-specific guidance.

## Code Examples

### Coaching Service (new file pattern)
```typescript
// lib/services/coaching.ts
// Source: Project codebase patterns from llm.ts, scoring.ts, text.ts

import { z } from "zod";
import { PersonaProfile } from "@/lib/types/domain";
import { containsQuantSignal, VAGUE_PATTERNS, truncate } from "@/lib/utils/text";

export type HintCategory = "gap" | "opportunity" | "priority";
export type HintUrgency = "tip" | "alert" | "critical";

export interface CoachingHint {
  id: string;
  category: HintCategory;
  urgency: HintUrgency;
  text: string;
  sourceRef?: string;
  generatedAt: number;
}

interface CoachingTrigger {
  type: "vague_claim" | "missing_metrics" | "evidence_gap" | "priority_opened";
  category: HintCategory;
  urgency: HintUrgency;
  detail?: string;
  citation?: { sourceId: string; snippet: string };
}

const coachingHintSchema = z.object({
  text: z.string().max(200),
  sourceRef: z.string().max(120).optional()
});

// Heuristic trigger detection -- reuses existing utils
export function detectTriggers(input: {
  userMessage: string;
  executiveMessage: string;
  persona: PersonaProfile;
  coveredTopics: string[];
}): CoachingTrigger[] {
  const triggers: CoachingTrigger[] = [];
  const allText = input.coveredTopics.join(" ").toLowerCase();

  // Vague language (reuse VAGUE_PATTERNS from text.ts)
  if (VAGUE_PATTERNS.some(p => p.test(input.userMessage))) {
    triggers.push({
      type: "vague_claim",
      category: "gap",
      urgency: "alert"
    });
  }

  // Missing quantified evidence (reuse containsQuantSignal)
  if (!containsQuantSignal(input.userMessage) && input.coveredTopics.length > 1) {
    triggers.push({
      type: "missing_metrics",
      category: "gap",
      urgency: "tip"
    });
  }

  // Uncovered strategic priorities
  for (const priority of input.persona.strategicPriorities) {
    const keywords = priority.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    const threshold = Math.max(1, Math.ceil(keywords.length * 0.3));
    const hits = keywords.filter(kw => allText.includes(kw)).length;
    if (hits < threshold) {
      const citation = input.persona.citations.find(
        c => c.snippet.toLowerCase().includes(keywords[0] ?? "")
      );
      triggers.push({
        type: "evidence_gap",
        category: "priority",
        urgency: "critical",
        detail: priority,
        citation
      });
      break; // One priority gap per cycle
    }
  }

  return triggers;
}
```

### Coaching Panel Component (structure)
```typescript
// app/components/coaching-panel.tsx
"use client";

interface CoachingPanelProps {
  hints: CoachingHint[];
  isListening: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

// Hint rendered with category badge + urgency color
// "gap" = amber border-left
// "opportunity" = blue border-left
// "priority" = gold border-left
// urgency "critical" = stronger color saturation
```

### SSE Coaching Event (extending existing pattern)
```typescript
// In /api/sessions/[id]/live/route.ts
// After assistant_done event, emit coaching events

if (coachingHints.length > 0) {
  for (const hint of coachingHints) {
    controller.enqueue(
      encoder.encode(
        toSseFrame("coaching_hint", {
          id: hint.id,
          category: hint.category,
          urgency: hint.urgency,
          text: hint.text,
          sourceRef: hint.sourceRef
        })
      )
    );
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Single `generateCoachingHint()` returning max 20 words | Multi-hint coaching service with categories, urgency, and source refs | Phase 3 | Richer coaching experience with persona awareness |
| Hint inline on assistant message `.coaching-hint` | Dedicated coaching sidebar panel | Phase 3 | Dedicated UI space, scrollable history, collapsible |
| No live-mode coaching (Tavus transcript arrives post-call) | Persona-primed hints during live call + notes-based hints | Phase 3 | Coaching available in both manual and live modes |

**Deprecated/outdated:**
- The existing `generateCoachingHint()` in `llm.ts` should be replaced by the new `coaching.ts` service. The old function returns a single unstructured string with no category, urgency, or source reference. Keep it temporarily for backward compatibility but route all new coaching through the new service.

## Open Questions

1. **Live avatar mode coaching depth**
   - What we know: Tavus and Simli do not provide real-time streaming transcript during the call. Transcript arrives via webhook after call ends.
   - What's unclear: Whether Simli's WebSocket API exposes intermediate transcript events that could be consumed in real-time. The current Simli integration uses an iframe (`sessionToken` URL) which doesn't expose transcript.
   - Recommendation: For v1, use persona-primed hints for live mode (pre-computed at call start, surfaced over time). This satisfies COACH-02 and COACH-03 from persona data. If user enters notes in the transcript textarea during the call, use those as a real-time signal for additional hints. Investigate Simli's real-time transcript as a v2 enhancement.

2. **Coaching prompt token budget**
   - What we know: Gemini Flash has 0.3s TTFT with small prompts. The existing `generateCoachingHint()` uses a 1200ms timeout.
   - What's unclear: Exact prompt size that keeps total coaching inference under 1.5 seconds.
   - Recommendation: Keep coaching prompt under 800 tokens input. Include: last 3 user turns (truncated to 150 chars each), last executive turn, 4 strategic priorities, 3 evidence expectations, 2 citation snippets. This should fit in ~600 tokens and generate a single sentence response in < 1 second.

3. **Citation availability for source references**
   - What we know: `PersonaProfile.citations` contains `{ sourceId, snippet }` pairs linked to `ExecutiveSource` records which have URLs and titles.
   - What's unclear: Whether the coaching hint can reliably attribute "Per their TechCrunch interview" from the citation data, since `snippet` may not contain the source name.
   - Recommendation: When generating hints, pass the source title (from `ExecutiveSource.title`) alongside the citation snippet so the LLM can generate natural source references. Fetch source titles at coaching service initialization via `getSessionWithContext()` + a sources lookup.

## Sources

### Primary (HIGH confidence)
- Project codebase: `lib/services/llm.ts` -- existing `generateCoachingHint()` function and Gemini/OpenAI request patterns
- Project codebase: `lib/services/scoring.ts` -- `topicAddressed()`, `vagueRatio()`, heuristic analysis patterns
- Project codebase: `lib/utils/text.ts` -- `VAGUE_PATTERNS`, `containsQuantSignal()`
- Project codebase: `app/api/sessions/[id]/live/route.ts` -- SSE streaming pattern and coaching hint delivery
- Project codebase: `app/components/simulation-console.tsx` -- current UI layout, coaching hint rendering, state management
- Project codebase: `app/api/webhooks/tavus/route.ts` -- transcript webhook (only fires post-call)
- Project codebase: `lib/services/tavus.ts` -- Tavus conversation lifecycle, no streaming transcript API

### Secondary (MEDIUM confidence)
- [Artificial Analysis - Gemini 2.0 Flash](https://artificialanalysis.ai/models/gemini-2-0-flash/providers) -- TTFT 0.30s via Vertex
- [Artificial Analysis - GPT-4.1 mini](https://artificialanalysis.ai/models/gpt-4-1-mini/providers) -- TTFT 0.47s via OpenAI

### Tertiary (LOW confidence)
- None

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - All libraries already in the project, no new dependencies
- Architecture: HIGH - Patterns derived directly from existing codebase (SSE, LLM calls, heuristic detection)
- Pitfalls: HIGH - Tavus transcript limitation verified directly from webhook code; latency data from benchmarks

**Research date:** 2026-03-05
**Valid until:** 2026-04-05 (stable -- no external dependency changes expected)

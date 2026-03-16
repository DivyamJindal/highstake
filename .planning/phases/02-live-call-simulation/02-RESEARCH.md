# Phase 2: Live Call Simulation - Research

**Researched:** 2026-03-05
**Domain:** Real-time voice conversation with AI avatar, persona fidelity, adaptive pressure, transcript capture
**Confidence:** HIGH

## Summary

Phase 2 builds on a codebase that already has substantial infrastructure for live calls: Tavus CVI integration (`lib/services/tavus.ts`), Simli E2E sessions (`lib/services/simli.ts`), a call start/end API lifecycle (`app/api/sessions/[id]/call/`), a text-based manual simulation fallback with SSE streaming (`app/api/sessions/[id]/live/route.ts`), webhook-based transcript import, and a `SimulationConsole` component with iframe embedding for both providers. The existing heuristic simulation engine (`lib/services/simulation.ts`) handles pressure escalation, vagueness detection, and interruption generation, while `lib/services/llm.ts` wraps this with LLM-powered executive turns.

The core challenge is NOT building from scratch -- it is upgrading the existing system to meet five specific quality bars: (1) sub-2s perceived latency in voice mode, (2) persona character consistency via enriched system prompts, (3) difficulty-selectable adaptive pressure, (4) natural interruption behavior, and (5) real-time transcript capture with speaker labels and timestamps. The primary providers (Tavus CVI and Simli) already handle voice/avatar rendering, turn-taking, and basic transcript; the work is in wiring the persona profile into their system prompts effectively, adding difficulty selection to the session creation flow, enhancing the system prompt to enforce character fidelity, building the pre-call briefing screen, and ensuring transcript flows are reliable.

**Primary recommendation:** Use Tavus CVI as the primary provider (richer persona control via layers, sub-1s latency, built-in turn-taking/interruptibility configuration), Simli as secondary, and enhance the existing manual/text mode as a guaranteed fallback. Wire the persona's `conversationPatterns`, `emotionalTriggers`, and `vocabularyFingerprint` (added in Phase 1) into the Tavus persona `system_prompt` for deep character consistency.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Video avatar (stylized character via Tavus CVI or equivalent) -- user talks to a face
- Split layout: avatar takes ~60% of screen, side panel for transcript and (later) coaching
- Live transcript is toggle-able -- hidden by default, user can show/hide during the call
- Engagement feedback: both avatar facial cues (nodding, frowning, leaning in) AND a small engagement indicator ring/meter around the avatar
- Voice tone and pacing adapt to the executive's communication style from the persona profile (direct sounds crisper, analytical sounds measured, collaborative sounds warmer)
- Known positions woven in organically -- persona naturally brings up priorities and concerns without citing where it learned them
- On low-data topics: persona acknowledges the topic and turns it into a probing question for the user ("Tell me more about how you're thinking about that")
- Match the executive's general communication style, NOT their exact vocabulary/phrases -- avoid parody risk
- User-selectable difficulty before the call: Easy / Medium / Hard
  - Easy: slower ramp, eases off when user struggles, more positive signals
  - Medium: moderate ramp, slight easing on struggle
  - Hard: fast ramp, maintains pressure when user struggles, stays skeptical
- Interruption style: wait-then-redirect -- persona lets user finish their point, then firmly redirects
- Positive signals: persona occasionally shows engagement when a point lands
- Pre-call briefing screen before the call connects -- shows executive's hot buttons, suggested talking points, likely objections (30-second prep view)
- No time limit on calls -- user talks as long as they want
- User ends the call manually (clicks "End Call") -- persona stays in character until the end
- After call ends: navigate directly to the full report/scorecard page (no intermediate screen)

### Claude's Discretion
- Avatar animation quality and expression range (depends on Tavus CVI capabilities)
- Exact split layout proportions and responsive behavior
- Pre-call briefing content structure and design
- Voice synthesis provider and configuration details
- Turn-taking latency optimization approach

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CALL-01 | User can start a real-time voice conversation with a stylized AI avatar that responds with sub-2-second latency | Tavus CVI has <1s utterance-to-utterance latency SLA. Simli provides real-time E2E sessions. Existing `call/start` route already handles both providers. Enhancement: enriched persona system prompt + difficulty param. |
| CALL-02 | AI persona stays in character -- references known positions, asks relevant follow-ups, responds as that specific person would | Tavus persona `system_prompt` + `conversational_context` fields accept rich behavioral instructions. Phase 1 added `vocabularyFingerprint`, `conversationPatterns`, `emotionalTriggers` to PersonaProfile. Wire these into the system prompt for deep character consistency. |
| CALL-03 | Simulation adapts pressure based on user performance -- harder when doing well, backs off when struggling | Existing `simulation.ts` has pressure escalation (1-5 scale). User decision: add difficulty selector (Easy/Medium/Hard) that sets initial pressure and ramp rate. Encode difficulty into Tavus system prompt behavioral instructions. |
| CALL-04 | AI persona interrupts naturally when user is vague, missing evidence, or avoiding topics | Tavus CVI has `replica_interruptibility` (low/medium/high) and `turn_taking_patience` (low/medium/high) in conversational flow layer. Map difficulty to these. System prompt instructs interrupt-then-redirect behavior. |
| CALL-05 | Full transcript captured in real-time with speaker labels and timestamps | Tavus provides `application.transcription_ready` webhook with role/content pairs. Simli provides `GET /auto/transcript/{sessionId}`. Existing webhook route and call/end transcript import already work. Enhancement: enable Simli `createTranscript: true`, improve timestamp fidelity. |
</phase_requirements>

## Standard Stack

### Core (Already in Project)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 15.2.1 | App Router framework | Already the project framework |
| React | 19.0.0 | UI rendering | Already installed |
| Zod | 3.24.2 | Schema validation | Already used for all API schemas |
| Tavus API | v2 | CVI avatar + voice | Already integrated in `lib/services/tavus.ts` |
| Simli API | E2E | Secondary avatar provider | Already integrated in `lib/services/simli.ts` |

### Supporting (May Need)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@tavus/cvi-ui` | latest | React component library for Tavus | Consider for replacing iframe with deeper UI control (avatar expression events, connection state). Claude's discretion area -- iframe works fine for MVP. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Tavus CVI iframe | `@tavus/cvi-ui` React components | Deeper control over avatar UI, expression events, connection lifecycle. More integration work. Recommend iframe first, migrate if needed. |
| Tavus built-in LLM | Custom LLM via `base_url` | Full control over persona responses, but adds latency (extra hop). Tavus-optimized LLMs have better latency. Recommend Tavus built-in LLM with rich system prompt. |

## Architecture Patterns

### Existing Call Lifecycle (Already Built)
```
User clicks "Launch Simulation"
  --> POST /api/sessions (creates session)
  --> Navigate to /session/[id]/simulate
  --> SimulationConsole mounts
     --> POST /api/sessions/[id]/start (marks running)
     --> POST /api/sessions/[id]/call/start (Simli or Tavus)
        --> Returns mode + session token / conversation URL
     --> Render iframe with avatar
     --> User ends call --> POST /api/sessions/[id]/call/end
        --> Import transcript (Tavus webhook or API)
     --> Navigate to /session/[id]/report
```

### Enhanced Architecture for Phase 2

```
app/
  session/
    [id]/
      simulate/
        page.tsx           # Server component - loads context, persona
      briefing/
        page.tsx           # NEW: Pre-call briefing screen (or inline in simulate)
  api/
    sessions/
      route.ts             # MODIFY: Accept difficulty field
      [id]/
        call/
          start/route.ts   # MODIFY: Pass difficulty to Tavus persona config
          end/route.ts     # EXISTING: Works as-is
        live/route.ts      # EXISTING: Manual fallback works as-is
  components/
    simulation-console.tsx # MODIFY: Split layout, transcript toggle, briefing, difficulty
    pre-meeting-brief.tsx  # EXTRACT: Already exists inline, enhance

lib/
  services/
    tavus.ts               # MODIFY: Enriched system prompt, difficulty-mapped layers
    simli.ts               # MODIFY: Enriched system prompt, createTranscript: true
    opening-prompt.ts      # MODIFY: Difficulty-aware greeting and system prompt
    simulation.ts          # MODIFY: Difficulty parameter affects pressure ramp
  types/
    domain.ts              # MODIFY: Add difficulty to PitchSession
    api.ts                 # MODIFY: Add difficulty to createSessionSchema, callStartSchema
```

### Pattern 1: Difficulty-Mapped Persona Configuration
**What:** Map user-selected difficulty to both the system prompt behavioral instructions and the Tavus conversational flow layer settings.
**When to use:** When creating Tavus persona or Simli session.
**Example:**
```typescript
// Source: Tavus docs (conversational flow layer)
const DIFFICULTY_MAP = {
  easy: {
    turn_taking_patience: "high",      // Patient, waits for user
    replica_interruptibility: "high",   // Easy to interrupt
    pressureRamp: 0.5,                  // Slow escalation
    systemPromptModifier: "Be supportive. Give positive signals frequently. When the user struggles, ease off and ask a simpler follow-up. Ramp pressure slowly."
  },
  medium: {
    turn_taking_patience: "medium",
    replica_interruptibility: "medium",
    pressureRamp: 1.0,
    systemPromptModifier: "Be balanced. Acknowledge good points briefly, then push to the next unresolved risk. Moderate pressure escalation."
  },
  hard: {
    turn_taking_patience: "low",        // Quick to respond
    replica_interruptibility: "low",    // Hard to interrupt
    pressureRamp: 1.5,                  // Fast escalation
    systemPromptModifier: "Be skeptical and demanding. Maintain pressure even when the user struggles. Rarely give positive signals. Fast escalation."
  }
};
```

### Pattern 2: Enriched Persona System Prompt
**What:** Build a comprehensive system prompt from PersonaProfile fields including the new Phase 1 additions.
**When to use:** When creating Tavus persona or building Simli session system prompt.
**Example:**
```typescript
function buildEnrichedSystemPrompt(input: {
  executive: Executive;
  persona: ExecutivePersona;
  difficulty: "easy" | "medium" | "hard";
  contextText: string;
  scenarioType?: ScenarioType;
}): string {
  const { profile } = input.persona;
  const diffConfig = DIFFICULTY_MAP[input.difficulty];

  return [
    `You are ${input.executive.name}, an executive at ${input.executive.company}.`,
    `Behavioral simulation only. Do not claim to be the real person.`,
    `Communication style: ${profile.communicationStyle}.`,
    profile.vocabularyFingerprint
      ? `Speech pattern: formality ${profile.vocabularyFingerprint.formalityLevel}/10, technical density ${profile.vocabularyFingerprint.technicalDensity}/10, ${profile.vocabularyFingerprint.sentenceComplexity} sentences.`
      : "",
    profile.conversationPatterns
      ? `Conversation behavior: Open with "${profile.conversationPatterns.openingStyle}". Question style: ${profile.conversationPatterns.questioningStyle}. Redirect when: ${profile.conversationPatterns.redirectionTriggers.join(", ")}.`
      : "",
    profile.emotionalTriggers
      ? `React positively to: ${profile.emotionalTriggers.positiveReactions.join(", ")}. React negatively to: ${profile.emotionalTriggers.negativeReactions.join(", ")}.`
      : "",
    `Risk tolerance: ${profile.riskTolerance}.`,
    `Strategic priorities: ${profile.strategicPriorities.slice(0, 4).join("; ")}.`,
    `Typical objections: ${profile.typicalObjections.slice(0, 4).join("; ")}.`,
    `Evidence bar: ${profile.evidenceExpectations.slice(0, 3).join("; ")}.`,
    diffConfig.systemPromptModifier,
    `Pitch context: ${truncate(input.contextText, 500)}.`,
    `When the user makes vague claims, wait for them to finish then redirect: "You're dancing around it. What's the actual number?"`,
    `When a point lands well, briefly acknowledge: "Okay, that's interesting" or "That addresses my concern."`,
    `Keep responses under 2 sentences. End each turn with one concrete question.`,
    `Never repeat the same objection wording back-to-back. Escalate with a new angle.`
  ].filter(Boolean).join("\n");
}
```

### Pattern 3: Pre-Call Briefing as Interstitial
**What:** Show a briefing screen before connecting the call. User reviews hot buttons, talking points, objections, then clicks "I'm ready".
**When to use:** Between session creation and call connection.
**Note:** A `PreMeetingBrief` component already exists inside `SimulationConsole`. Enhance it with difficulty selection and more detailed content.

### Anti-Patterns to Avoid
- **Custom LLM endpoint for Tavus:** Adding an extra network hop between Tavus and your own LLM server destroys the <1s latency guarantee. Use Tavus's built-in LLM with a rich system prompt instead.
- **Polling for transcript during call:** Tavus delivers transcript via webhook (`application.transcription_ready`) after call ends. Don't poll during the call -- it adds load and the transcript isn't available until the call ends anyway.
- **Overloading system prompt with citations:** The persona should weave in knowledge organically. Including `[S1] [S2]` citation markers in the system prompt breaks immersion. Strip all citations before injecting into the prompt.
- **Parody-level mimicry:** The user decision explicitly states "match communication style, NOT exact vocabulary." Don't include `frequentPhrases` verbatim in the system prompt -- use them as style calibration signals, not script lines.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Voice-to-text | Custom STT pipeline | Tavus Sparrow STT layer / Simli built-in STT | Sub-second latency, automatic turn detection |
| Text-to-speech | Custom TTS synthesis | Tavus TTS layer (Cartesia/ElevenLabs) / Simli TTS | Voice quality, emotion control, latency-optimized |
| Turn-taking detection | Custom VAD | Tavus Sparrow-1 turn detection model | Handles pauses, interruptions, false starts |
| Avatar rendering | Custom lip-sync / face animation | Tavus Phoenix-3 / Simli Trinity | Real-time facial expressions, micro-expressions |
| WebRTC infrastructure | Custom WebRTC server | Tavus/Simli managed infrastructure | Handles NAT traversal, TURN servers, media routing |

**Key insight:** Both Tavus and Simli are full-stack conversational video platforms. The value is in the persona prompt engineering, difficulty configuration, and UX flow -- not in building real-time media infrastructure.

## Common Pitfalls

### Pitfall 1: System Prompt Too Long
**What goes wrong:** Tavus recommends limiting prompts to ~5,000 tokens (roughly 20,000 characters). Dumping the entire persona profile exceeds this, causing truncation or degraded behavior.
**Why it happens:** The persona profile has many fields and the temptation is to include everything.
**How to avoid:** Curate a focused system prompt. Include: communication style, risk tolerance, top 3-4 priorities, top 3-4 objections, evidence bar, difficulty instructions. Exclude: full citation arrays, raw source text, all pressure traits verbatim.
**Warning signs:** Avatar starts giving generic responses or ignores persona-specific instructions.

### Pitfall 2: Tavus Persona ID Invalidation
**What goes wrong:** Ephemeral Tavus personas can become invalid between session creation and call start.
**Why it happens:** Tavus may clean up unused personas. The existing code already handles this with retry logic.
**How to avoid:** The existing fallback pattern in `startTavusConversation` (retry with new ephemeral persona on invalid ID) is correct. Keep it.
**Warning signs:** `isInvalidPersonaError` catching errors on conversation creation.

### Pitfall 3: Transcript Import Timing
**What goes wrong:** Transcript is empty or incomplete when the report is generated.
**Why it happens:** Tavus `application.transcription_ready` webhook fires AFTER the call ends, not during. If the user clicks "End Call" and immediately navigates to the report, the webhook may not have arrived yet.
**How to avoid:** The existing `call/end` route already fetches transcript via `getTavusConversationVerbose()` as a synchronous backup. This is the right pattern. Additionally, add a small delay or retry in report generation if transcript is empty.
**Warning signs:** Empty transcript segments after call end.

### Pitfall 4: Iframe CSP / Permission Issues
**What goes wrong:** Tavus/Simli iframes fail to access camera/microphone.
**Why it happens:** Missing `allow="camera; microphone"` attributes or Content Security Policy restrictions.
**How to avoid:** The existing iframe already has `allow="camera; microphone; fullscreen; autoplay"`. Ensure `next.config.ts` headers don't restrict `frame-src`.
**Warning signs:** "Permission denied" errors in browser console.

### Pitfall 5: Difficulty Selector Not Wired to Both Providers
**What goes wrong:** Difficulty affects Tavus behavior but not Simli, or vice versa.
**Why it happens:** Tavus uses layer configuration (conversational_flow) while Simli uses system prompt only.
**How to avoid:** Map difficulty to system prompt text for BOTH providers. Additionally, use Tavus's `conversational_flow` layer for Tavus-specific settings. Test both paths.
**Warning signs:** Easy/Hard feel the same on one provider but different on the other.

## Code Examples

### Existing System Prompt Builder (Source: `lib/services/tavus.ts`)
```typescript
function buildSystemPrompt(input: {
  executiveName: string;
  company: string;
  contextText: string;
  persona?: ExecutivePersona;
}): string {
  // Current: ~10 lines of basic instructions
  // Phase 2: Enhance with vocabularyFingerprint, conversationPatterns,
  // emotionalTriggers, difficulty modifiers
}
```

### Existing Tavus Persona Creation (Source: `lib/services/tavus.ts`)
```typescript
async function createEphemeralPersona(input): Promise<string> {
  const created = await tavusRequest({
    config: input.config,
    path: "personas",
    method: "POST",
    body: {
      persona_name: `Highstakes ${input.executiveName} ${Date.now()}`,
      system_prompt: buildSystemPrompt(input),
      context: truncate(input.contextText, 700)
      // Phase 2: Add layers configuration here
    }
  });
}
```

### Tavus Persona with Layers (Source: Tavus docs)
```typescript
// Phase 2: Enhanced persona creation with conversational flow layers
const body = {
  persona_name: `Highstakes ${executiveName} ${Date.now()}`,
  system_prompt: buildEnrichedSystemPrompt({ executive, persona, difficulty, contextText }),
  context: truncate(contextText, 700),
  pipeline_mode: "full",
  layers: {
    conversational_flow: {
      turn_detection_model: "sparrow-1",
      turn_taking_patience: DIFFICULTY_MAP[difficulty].turn_taking_patience,
      replica_interruptibility: DIFFICULTY_MAP[difficulty].replica_interruptibility
    },
    tts: {
      tts_emotion_control: true
      // Voice settings mapped from communicationStyle
    }
  }
};
```

### Simli Session with Enriched Prompt (Source: `lib/services/simli.ts`)
```typescript
// Phase 2: Pass enriched system prompt to Simli
const response = await fetch(SIMLI_API_URL, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    apiKey: config.apiKey,
    faceId: face.id,
    systemPrompt: buildEnrichedSystemPrompt({ executive, persona, difficulty, contextText }),
    firstMessage: truncate(greeting, 300),
    createTranscript: true,  // Enable transcript retrieval
    metadata: { sessionId }
  })
});
```

### Difficulty Selection UI Pattern
```typescript
// Phase 2: Difficulty selector in session setup or pre-call briefing
const DIFFICULTY_OPTIONS = [
  { value: "easy", label: "Friendly Intro", description: "Slow pressure ramp, supportive signals" },
  { value: "medium", label: "Standard Meeting", description: "Balanced push, moderate pressure" },
  { value: "hard", label: "Tough Room", description: "Fast ramp, maintains skepticism" }
] as const;
```

### Pre-Call Briefing Content Structure
```typescript
// Phase 2: Enhanced briefing from persona data
interface BriefingContent {
  executiveName: string;
  company: string;
  hotButtons: string[];          // from strategicPriorities
  likelyObjections: string[];    // from typicalObjections
  suggestedTalkingPoints: string[]; // derived from evidenceExpectations
  opportunities: string[];       // from emotionalTriggers.positiveReactions
  difficulty: "easy" | "medium" | "hard";
  personaConfidence: number;
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Tavus `sparrow-0` turn detection | `sparrow-1` (transformer-based) | 2025 | Better turn-taking accuracy, fewer false interrupts |
| Manual iframe embedding | `@tavus/cvi-ui` React components | 2025 | Deeper control over avatar UI, but iframe still works |
| Basic system prompt | System prompt + guardrails + objectives | 2025 | Structured persona behavior with explicit boundaries |
| No emotion control | `tts_emotion_control: true` | 2025 | Avatar voice adapts emotional tone automatically |

**Deprecated/outdated:**
- `sparrow-0` turn detection: Replaced by `sparrow-1`. Use `sparrow-1` for all new personas.
- `timebased` turn detection: Primitive fallback. Only use if Sparrow models fail.

## Open Questions

1. **Tavus Persona Layer Support in Ephemeral Creation**
   - What we know: The Create Persona API accepts `layers` configuration. The existing code creates ephemeral personas but does not pass `layers`.
   - What's unclear: Whether `layers` (especially `conversational_flow`) can be set on ephemeral personas created via `POST /v2/personas` or only on pre-configured ones.
   - Recommendation: Test during implementation. If layers don't work on ephemeral personas, set them via PATCH after creation, or use the conversation-level overrides.

2. **Simli Transcript Retrieval Reliability**
   - What we know: Simli supports `GET /auto/transcript/{sessionId}` when `createTranscript: true` is set. The existing code does NOT set this flag and does NOT retrieve Simli transcripts.
   - What's unclear: The exact response format and timestamp fidelity of Simli transcripts.
   - Recommendation: Enable `createTranscript: true`, fetch transcript in call/end for Simli sessions, normalize to the existing `TranscriptLine` format.

3. **Engagement Indicator Data Source**
   - What we know: User wants an engagement indicator ring/meter around the avatar. Tavus provides perception analysis post-call and real-time utterance events.
   - What's unclear: Whether real-time engagement signals (beyond utterance events) are available during the call via Tavus broadcasting events.
   - Recommendation: Start with a heuristic engagement indicator based on conversation flow (pressure level, positive signal frequency). Upgrade to Tavus perception events if available.

## Sources

### Primary (HIGH confidence)
- [Tavus CVI Overview](https://docs.tavus.io/sections/conversational-video-interface/overview-cvi) - Architecture, latency specs (<1s utterance-to-utterance)
- [Tavus Create Persona API](https://docs.tavus.io/api-reference/personas/create-persona) - Full schema: system_prompt, layers, pipeline_mode
- [Tavus Conversational Flow](https://docs.tavus.io/sections/conversational-video-interface/persona/conversational-flow) - turn_taking_patience, replica_interruptibility, sparrow-1
- [Tavus Webhooks](https://docs.tavus.io/sections/webhooks-and-callbacks) - application.transcription_ready payload structure
- [Tavus LLMs.txt](https://docs.tavus.io/llms.txt) - Full API reference summary
- [Simli Auto API](https://docs.simli.com/api-reference/simli-auto) - startE2ESession params, transcript retrieval
- Existing codebase: `lib/services/tavus.ts`, `lib/services/simli.ts`, `lib/services/simulation.ts`, `lib/services/llm.ts`, `lib/services/opening-prompt.ts`, `app/components/simulation-console.tsx`

### Secondary (MEDIUM confidence)
- [Tavus Custom Personality Guide](https://www.tavus.io/post/build-a-custom-personality-for-real-time-video-ai) - System prompt best practices, context vs system_prompt
- [Tavus LLM Prompt Guide](https://www.tavus.io/post/llm-prompt) - Prompt creation patterns
- [@tavus/cvi-ui npm](https://www.npmjs.com/package/@tavus/cvi-ui) - React component library for deeper integration
- [OpenAI Realtime API WebRTC](https://developers.openai.com/api/docs/guides/realtime-webrtc/) - Alternative approach (not recommended for this phase)

### Tertiary (LOW confidence)
- Simli transcript format details - Could not verify exact response schema; needs testing during implementation

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - All libraries already in the project, Tavus/Simli APIs well-documented
- Architecture: HIGH - Building on existing infrastructure, clear enhancement path
- Pitfalls: HIGH - Based on direct codebase analysis and official documentation
- Persona prompt engineering: MEDIUM - Tavus prompt best practices are documented but optimal prompt structure for this use case needs iteration
- Engagement indicator: LOW - Real-time perception event availability during calls is unclear

**Research date:** 2026-03-05
**Valid until:** 2026-04-05 (stable -- Tavus CVI and Simli APIs are mature)

# Architecture Research

**Domain:** Real-time AI conversation simulator with multi-modal persona building
**Researched:** 2026-03-05
**Confidence:** HIGH (based on deep codebase analysis + domain knowledge)

## Standard Architecture

### System Overview

```
                              USER BROWSER
  ┌──────────────────────────────────────────────────────────────────┐
  │  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
  │  │  Session UI   │  │ Avatar       │  │  Coaching Pane         │ │
  │  │  (React)      │  │ (WebRTC/     │  │  (SSE subscription)    │ │
  │  │               │  │  iframe)     │  │                        │ │
  │  └──────┬───────┘  └──────┬───────┘  └────────┬───────────────┘ │
  └─────────┼─────────────────┼───────────────────┼─────────────────┘
            │ REST/SSE        │ WebRTC            │ SSE
  ┌─────────┴─────────────────┴───────────────────┴─────────────────┐
  │                    NEXT.JS API LAYER                             │
  │  ┌──────────┐  ┌──────────────┐  ┌──────────────┐              │
  │  │ Session   │  │ Call         │  │ Coaching     │              │
  │  │ Routes    │  │ Orchestrator │  │ Stream Route │              │
  │  └─────┬────┘  └──────┬───────┘  └──────┬───────┘              │
  ├────────┴──────────────┴──────────────────┴──────────────────────┤
  │                    SERVICE LAYER                                 │
  │  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
  │  │ Ingestion│  │ Persona  │  │ Call      │  │ Coach        │   │
  │  │ Pipeline │  │ Builder  │  │ Bridge    │  │ Engine       │   │
  │  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────┬───────┘   │
  ├───────┴──────────────┴─────────────┴───────────────┴────────────┤
  │                    DATA LAYER                                    │
  │  ┌──────────────────────────────────────────────────────────┐   │
  │  │  Repository Facade (Supabase / local JSON)               │   │
  │  └──────────────────────────────────────────────────────────┘   │
  └─────────────────────────────────────────────────────────────────┘
                              │
  ┌───────────────────────────┴─────────────────────────────────────┐
  │                    EXTERNAL SERVICES                             │
  │  ┌────────┐  ┌────────┐  ┌────────┐  ┌──────┐  ┌──────────┐   │
  │  │ Avatar │  │ OpenAI │  │ Gemini │  │ Exa  │  │ Whisper/ │   │
  │  │Provider│  │        │  │        │  │      │  │ Deepgram │   │
  │  └────────┘  └────────┘  └────────┘  └──────┘  └──────────┘   │
  └─────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| **Session UI** | User-facing session page: pitch context input, conversation display, controls | API routes (REST), Coaching Pane (shared state) |
| **Avatar (WebRTC/iframe)** | Renders the live AI avatar; handles audio in/out with the avatar provider | Avatar Provider (WebRTC), Call Orchestrator (lifecycle) |
| **Coaching Pane** | Displays real-time coaching tips from the Coach Engine as the conversation progresses | Coaching Stream Route (SSE) |
| **Session Routes** | CRUD for sessions, executives, personas; report generation and analytics | Repository, Service Layer |
| **Call Orchestrator** | Starts/stops live calls; bridges persona system prompt to avatar provider; handles transcript ingestion | Avatar Provider API, Repository, Persona Builder |
| **Coaching Stream Route** | SSE endpoint that the Coach Engine pushes live tips through | Coach Engine, Transcript Store (reads live transcript) |
| **Ingestion Pipeline** | Discovers, fetches, and extracts text from web pages, video/audio, and user uploads | External APIs (DuckDuckGo, Perplexity, Exa, Jina, Whisper/Deepgram), Repository |
| **Persona Builder** | Synthesizes a PersonaProfile from all ingested sources using LLM + heuristic fallback | LLM APIs (Gemini, OpenAI), Repository |
| **Call Bridge** | Translates persona + session context into avatar provider system prompts; relays transcript back | Avatar Provider, Persona Builder, Repository |
| **Coach Engine** | Watches live transcript, runs separate LLM to generate coaching advice in real time | LLM API (separate from persona LLM), Transcript Store |
| **Repository Facade** | Unified data access; dispatches to Supabase or local JSON at runtime | Supabase, filesystem |

## Current Architecture (What Exists)

The existing codebase is a layered Next.js 15 monolith with these established patterns that should be preserved:

**Keep:**
- Repository facade pattern (`lib/store/repository.ts`) dispatching to Supabase or file backend
- Service layer as stateless pure-function modules
- API routes as thin orchestration layers
- Domain types in `lib/types/domain.ts`
- Graceful degradation pattern (LLM -> heuristic fallback)
- SSE streaming for real-time data delivery to the client

**Replace or significantly rework:**
- Ingestion pipeline: currently web-only (HTML scraping, Jina Reader, Exa). Needs video/audio extraction (YouTube transcripts, podcast audio) and user upload handling.
- Persona building: currently keyword-frequency heuristics with a single Gemini pass. Needs multi-modal data fusion and richer behavioral modeling.
- Live call integration: currently Simli-first with Tavus fallback, using provider-specific APIs. Needs a unified call bridge abstraction.
- Coaching: currently a single `generateCoachingHint()` call that produces one hint per turn. Needs continuous real-time coaching via SSE stream.
- Transcript handling: currently batch-imported via Tavus webhook or derived from events. Needs real-time streaming ingestion during the call.

## Recommended Architecture

### 1. Data Ingestion Pipeline

**What it does:** Takes an executive name + company (and optional user uploads) and produces a corpus of extracted text, structured metadata, and behavioral signals.

```
Executive Name + Company
        │
        ├─── Discovery Service ──────── Web Search (DuckDuckGo, Perplexity, Exa)
        │                                       │
        │                                       ▼
        │                              Source URLs (ranked, deduped)
        │
        ├─── Web Ingestion ──────────── Direct Fetch / Jina Reader / Exa
        │                                       │
        │                                       ▼
        │                              Extracted Text (cleaned, focused)
        │
        ├─── Video/Audio Ingestion ──── YouTube Transcript API
        │    (NEW)                      Audio Extraction (yt-dlp)
        │                              Speech-to-Text (Whisper API / Deepgram)
        │                                       │
        │                                       ▼
        │                              Timestamped Transcript + Tone Metadata
        │
        ├─── User Upload Ingestion ──── PDF Parser (pdf-parse)
        │    (NEW)                      Document Text Extraction
        │                              Audio File Transcription
        │                                       │
        │                                       ▼
        │                              Extracted Text + User Context
        │
        └─── All sources stored via Repository with source_type, status, raw_text
```

**Key design decisions:**

- **YouTube transcript extraction** should use the YouTube transcript API first (fast, free), with Whisper API as fallback for videos without captions. This is a new source type: `"video"` and `"audio"`.
- **User uploads** are stored as a new source type: `"upload"`. Accept PDFs, plain text, and audio files. Process audio through Whisper API.
- **Ingestion is sequential per source, parallel across sources.** The existing `ingestExecutiveSources()` pattern of sequential-per-source with failure isolation is correct. Extend it with new extractors.
- **Source types expand:** Current `SourceType` is `"linkedin" | "interview" | "article" | "talk" | "post" | "website"`. Add `"video" | "audio" | "upload" | "podcast"`.

**Build order dependency:** Ingestion pipeline must be complete before persona builder can use multi-modal data. Video/audio ingestion is the most complex new extractor.

### 2. Multi-Modal Persona Builder

**What it does:** Takes all ingested sources and produces a `PersonaProfile` with communication style, behavioral patterns, strategic priorities, and evidence-grounded objections.

```
Ingested Sources (text, transcripts, tone data)
        │
        ├─── Source Ranker ──────────── Score by relevance, recency, authority
        │                                       │
        │                                       ▼
        │                              Top 8-12 sources (diverse, high-quality)
        │
        ├─── Evidence Digester ──────── Extract persona-relevant excerpts
        │    (existing, enhanced)       Weight by source type (talks > articles)
        │                                       │
        │                                       ▼
        │                              Structured digest (citations, excerpts)
        │
        ├─── LLM Persona Synthesis ──── Gemini (structured JSON output)
        │    (existing, enhanced)              │
        │                                      ▼
        │                              Raw persona fields
        │
        ├─── Behavioral Signal ──────── Communication cadence from transcripts
        │    Extraction (NEW)           Vocabulary complexity analysis
        │                              Question-to-statement ratio
        │                              Interruption patterns from video
        │                                       │
        │                                       ▼
        │                              Behavioral metadata (merged into persona)
        │
        └─── Normalization + ──────── Validate, merge, assign confidence
             Calibration (existing)           │
                                              ▼
                                     PersonaProfile (stored via Repository)
```

**Key design decisions:**

- **Video/audio transcripts are weighted higher** than web articles for persona building because they capture how someone actually talks, not how editors present them.
- **Behavioral signal extraction** is a new module that analyzes transcript data for communication patterns: average sentence length, question frequency, interruption tolerance, vocabulary tier. These feed directly into the persona's `communicationStyle` and `pressureTraits`.
- **The existing heuristic fallback (`synthesizePersonaProfile`)** remains as the degraded-mode baseline. The LLM pass gets richer inputs but the architecture stays the same.
- **PersonaProfile needs new fields:** Add `vocabularyTier`, `averageSentenceLength`, `questionFrequency`, `typicalGreeting`, `samplePhrases[]` to enable the avatar provider to speak more authentically.

**Build order dependency:** Depends on ingestion pipeline being extended with video/audio. Behavioral signal extraction can be built incrementally.

### 3. Real-Time Call Architecture

**What it does:** Runs a live conversation between the user and an AI avatar embodying the persona, while simultaneously feeding a coaching AI.

```
┌────────────────────────────────────────────────────────────────┐
│                          USER BROWSER                          │
│                                                                │
│  ┌───────────────────────┐     ┌────────────────────────────┐ │
│  │  Avatar Component     │     │  Coaching Pane             │ │
│  │  ┌─────────────────┐  │     │  ┌──────────────────────┐  │ │
│  │  │ WebRTC/iframe   │  │     │  │ SSE EventSource      │  │ │
│  │  │ ◄──── audio ──► │  │     │  │ ◄── coaching tips    │  │ │
│  │  │ ◄──── video ──► │  │     │  │ ◄── warnings         │  │ │
│  │  └─────────────────┘  │     │  │ ◄── score updates     │  │ │
│  └───────────┬───────────┘     │  └──────────────────────┘  │ │
│              │                 └──────────────┬──────────────┘ │
└──────────────┼────────────────────────────────┼────────────────┘
               │ lifecycle events               │ SSE connection
               ▼                                ▼
┌──────────────────────────┐   ┌─────────────────────────────────┐
│  Call Orchestrator Route  │   │  Coaching Stream Route           │
│  POST /api/sessions/[id] │   │  GET /api/sessions/[id]/coach    │
│  /call/start|end          │   │  (SSE — long-lived connection)   │
│                           │   │                                  │
│  1. Build system prompt   │   │  1. Subscribe to transcript      │
│     from persona          │   │     updates (polling or pub/sub) │
│  2. Start avatar session  │   │  2. On each new segment:         │
│  3. Return WebRTC token   │   │     - Run Coach LLM              │
│     or embed URL          │   │     - Compute live scores         │
│  4. Handle webhooks for   │   │     - Push SSE event to client   │
│     transcript ingestion  │   │  3. Keep-alive until call ends   │
└─────────────┬─────────────┘   └──────────────┬──────────────────┘
              │                                 │
              ▼                                 ▼
┌──────────────────────────────────────────────────────────────────┐
│                    TRANSCRIPT STORE                               │
│  (Repository — transcript_segments table)                        │
│                                                                   │
│  Written by:                    Read by:                          │
│  - Avatar provider webhook      - Coaching Stream Route           │
│  - Call Orchestrator (polling)   - Report generation              │
│  - Manual turn submission        - Analytics                      │
└──────────────────────────────────────────────────────────────────┘
```

**The two-AI architecture:**

The system runs two independent LLM streams during a live call:

| AI | Model | Purpose | Latency Budget | Data Access |
|----|-------|---------|----------------|-------------|
| **Persona AI** | Managed by avatar provider (e.g., Simli's built-in LLM, or custom OpenAI via provider config) | Be the executive — ask questions, push back, interrupt | <500ms turn latency (provider-managed) | Persona system prompt, session context |
| **Coach AI** | Gemini Flash or GPT-4.1-mini (runs on our server) | Watch the conversation and advise the user | 1-3s (acceptable for coaching tips) | Live transcript, persona profile, scoring state |

**Critical: these two AIs never communicate directly.** The Persona AI talks to the user through the avatar. The Coach AI reads the transcript and talks to the user through the coaching pane. They share only the transcript as a data substrate.

**How transcript flows in real time:**

1. Avatar provider handles the conversation (audio in, LLM processing, audio out, video rendering)
2. Avatar provider emits transcript events via webhook or WebSocket
3. Our webhook handler (`/api/webhooks/[provider]`) saves segments to the transcript store
4. Coaching Stream Route polls the transcript store (or subscribes to Supabase realtime) for new segments
5. On each new segment, Coach AI generates a tip and pushes it via SSE to the coaching pane

**Avatar provider abstraction:**

The current code has Simli and Tavus as separate code paths. Replace with a unified `CallProvider` interface:

```typescript
interface CallProvider {
  name: string;
  isConfigured(): boolean;
  startSession(input: {
    sessionId: string;
    systemPrompt: string;
    firstMessage: string;
    persona: PersonaProfile;
  }): Promise<CallSession>;
  endSession(sessionId: string): Promise<void>;
  getTranscript(sessionId: string): Promise<TranscriptLine[]>;
}

interface CallSession {
  provider: string;
  sessionToken: string;        // WebRTC token or embed URL
  embedType: "webrtc" | "iframe" | "custom";
  sessionId: string;
}
```

Implement `SimliCallProvider` and `TavusCallProvider` behind this interface. The Call Orchestrator picks the first configured provider.

**Build order dependency:** The call bridge abstraction and coaching stream are the core of the product. The avatar component depends on the provider chosen. The coaching pane depends on transcript streaming being reliable.

### 4. Coaching Pane Architecture

**What it does:** A real-time sidebar that shows coaching advice as the conversation happens.

```
Coaching Stream Route (SSE)
        │
        ├─── On new transcript segment:
        │
        │    ┌─── Context Assembly ────── Last 6 segments
        │    │                             Persona profile (objections, style)
        │    │                             Current scores (running tally)
        │    │                             Session context
        │    │
        │    └─── Coach LLM Call ─────── Prompt:
        │                                 "User just said X. Executive said Y.
        │                                  Known objections: [...].
        │                                  Weakest area: evidence depth.
        │                                  Give a 1-sentence coaching tip."
        │                                        │
        │                                        ▼
        │                                 Coaching Tip (SSE push)
        │
        ├─── On pressure change:
        │    └─── Push warning event ──── "Pressure increased to 4/5.
        │                                  You're being vague. Use numbers."
        │
        ├─── On 30s silence:
        │    └─── Push nudge event ────── "Don't let them control the pace.
        │                                  Bring up your ROI numbers."
        │
        └─── On call end:
             └─── Push summary event ──── "Session ended. 3 objections handled,
                                           2 missed. Generating full report."
```

**SSE event types for the coaching pane:**

| Event | Payload | When |
|-------|---------|------|
| `coaching_tip` | `{ text: string, category: "vague" \| "evidence" \| "objection" \| "style" \| "timing" }` | After each new transcript segment |
| `score_update` | `{ clarity: number, persuasion: number, ... }` | After every 2-3 segments |
| `pressure_warning` | `{ level: number, reason: string }` | When pressure changes |
| `nudge` | `{ text: string }` | After 30s of user silence |
| `session_summary` | `{ handled: number, missed: number }` | When call ends |
| `heartbeat` | `{}` | Every 15s to keep SSE alive |

**Key design decision:** The Coach AI runs on our server, not the avatar provider's infrastructure. This means we control the model, prompt, and latency. Use Gemini Flash for speed (1-2s response time) with a tight prompt that returns a single sentence.

**Build order dependency:** Depends on transcript streaming working reliably. Can be built incrementally: start with post-turn coaching (existing `generateCoachingHint`), then upgrade to continuous SSE stream.

### 5. Post-Call Reporting Pipeline

The existing reporting pipeline (scoring, analytics, suggestions) is well-architected. No structural changes needed, only data quality improvements:

```
Call Ends
    │
    ├─── Transcript Finalization ──── Fetch full transcript from provider
    │                                  Merge with any webhook-ingested segments
    │                                  Deduplicate and order by timestamp
    │
    ├─── Report Generation ────────── Scoring (deterministic_scoring_v3) — keep
    │    (existing)                    Analytics time-series — keep
    │                                  Findings from transcript analysis — keep
    │
    ├─── Suggestions Generation ───── Gemini coaching suggestions — keep
    │    (existing)                    Heuristic fallback — keep
    │
    └─── Annotated Transcript ─────── (NEW) Per-segment annotations:
         (NEW)                         "Here you lost them" / "This landed well"
                                       Based on: next AI response sentiment,
                                       pressure changes, interrupt triggers
```

**Build order dependency:** Report generation works today. Annotated transcript is an enhancement that depends on richer transcript data (tone, timing).

## Data Flow

### End-to-End Session Flow

```
1. CREATE EXECUTIVE
   User → POST /api/executives/discover → Discovery Service → Repository
   User → POST /api/executives/[id]/ingest → Ingestion Pipeline → Repository
   User → POST /api/executives/[id]/persona/generate → Persona Builder → Repository

2. CREATE + START SESSION
   User → POST /api/sessions (executive ID, context, scenario)
   User → POST /api/sessions/[id]/call/start
         → Call Orchestrator → Provider.startSession()
         → Returns WebRTC token to client

3. LIVE CALL (two parallel streams)
   Stream A: Avatar Provider ←→ User (WebRTC audio/video, provider-managed LLM)
   Stream B: Provider webhook → Transcript Store → Coach Engine → SSE → Coaching Pane

4. END CALL
   User → POST /api/sessions/[id]/call/end
         → Provider.endSession()
         → Provider.getTranscript() → merge into Transcript Store

5. POST-CALL
   → Report Generation (scoring + analytics)
   → Suggestions Generation (Gemini + heuristic)
   → Annotated Transcript (per-segment annotations)
   → Dashboard listing
```

### Data Flow: Transcript as Central Substrate

```
WRITES:                              READS:
┌──────────────────┐                 ┌──────────────────────┐
│ Avatar Provider   │──webhook──┐    │ Coach Engine          │
│ (Simli/Tavus)     │           │    │ (real-time coaching)  │
└──────────────────┘           │    └──────────┬───────────┘
┌──────────────────┐           │               │ reads last N segments
│ Manual Turn       │──API────►│    ┌──────────┴───────────┐
│ (text simulation) │           │    │ Scoring Engine        │
└──────────────────┘           │    │ (report generation)   │
┌──────────────────┐           │    └──────────┬───────────┘
│ Call End          │──final──►│               │
│ Transcript Fetch  │  fetch   │    ┌──────────┴───────────┐
└──────────────────┘           │    │ Analytics Engine      │
                               │    │ (time-series data)    │
                    ┌──────────▼──┐ └──────────┬───────────┘
                    │ TRANSCRIPT  │            │
                    │ STORE       │ ◄──────────┘
                    │ (segments   │
                    │  table)     │ ┌──────────────────────┐
                    │             │ │ Suggestions Engine    │
                    │             │ │ (coaching playbook)   │
                    └─────────────┘ └──────────────────────┘
```

The transcript store is the single source of truth for what happened in the conversation. Every downstream consumer reads from it. This is the correct architecture — do not create alternative data paths.

## Architectural Patterns

### Pattern 1: Provider Abstraction for Avatar Calls

**What:** A `CallProvider` interface that abstracts Simli, Tavus, and future providers behind a common contract.
**When to use:** Whenever the system interacts with a live avatar call provider.
**Trade-offs:** Slight indirection cost; but the current two-separate-code-paths approach (Simli-then-Tavus-fallback in the route handler) is fragile and hard to extend.

### Pattern 2: SSE Fan-Out for Real-Time Coaching

**What:** A long-lived SSE connection from the client to a server-side route that pushes coaching events as the conversation progresses. The server polls (or subscribes to) the transcript store for new segments.
**When to use:** During live calls for the coaching pane.
**Trade-offs:** SSE is simpler than WebSocket for server-to-client unidirectional streaming. The client doesn't need to send data through this channel. However, SSE connections can be dropped by proxies — implement reconnection with `Last-Event-ID`.

### Pattern 3: Transcript-as-Event-Log

**What:** Every utterance (user or assistant) is stored as a timestamped transcript segment with a minute bucket. All downstream systems (coaching, scoring, analytics, suggestions) read from this single store.
**When to use:** For all conversation data access.
**Trade-offs:** Requires all writers (webhooks, manual turns, call-end fetch) to write in the same format. But this is already the case in the existing codebase.

### Pattern 4: LLM with Heuristic Fallback

**What:** Every LLM-dependent function has a deterministic heuristic fallback. The LLM response is validated with Zod; on any failure, the heuristic produces a reasonable output.
**When to use:** For persona generation, turn generation, coaching hints, suggestions.
**Trade-offs:** Heuristic output is less nuanced, but the system never breaks. This pattern is already well-established in the codebase and should be preserved.

## Anti-Patterns

### Anti-Pattern 1: Coupling Persona AI and Coach AI

**What people do:** Route the coaching AI through the same LLM call that generates the persona's response.
**Why it's wrong:** Different latency requirements (persona needs <500ms for natural conversation; coaching can tolerate 1-3s). Different objectives (persona tries to challenge; coach tries to help). Coupling them creates a single point of failure and prevents independent optimization.
**Do this instead:** Run them as completely independent systems that share only the transcript store.

### Anti-Pattern 2: Client-Side Transcript Assembly

**What people do:** Have the frontend collect audio, run speech-to-text, and assemble the transcript.
**Why it's wrong:** Unreliable (browser tab closes, microphone permissions change, mobile Safari quirks). Duplicates work the avatar provider already does.
**Do this instead:** Use the avatar provider's transcript output (via webhook or API) as the authoritative source. The client should never be the canonical source of conversation data.

### Anti-Pattern 3: Polling from the Coaching Pane

**What people do:** Have the coaching pane poll the API every N seconds for new coaching tips.
**Why it's wrong:** Introduces unnecessary latency (up to N seconds) and wastes requests during silence.
**Do this instead:** Use SSE from the server. The server pushes coaching events as soon as new transcript segments arrive. No polling from the client.

### Anti-Pattern 4: Building the Full Pipeline Before Testing the Call

**What people do:** Build ingestion, persona, scoring, coaching all before testing whether the live call actually works end-to-end.
**Why it's wrong:** The live call is the riskiest integration point (WebRTC, third-party provider, latency). If it doesn't work, nothing else matters.
**Do this instead:** Get a minimal live call working first (hardcoded persona, no coaching), then layer in quality.

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 0-1k users | Current monolith is fine. Single Next.js process handles SSE, API routes, and avatar provider webhooks. Local JSON backend for development. |
| 1k-100k users | Move to Supabase Realtime for transcript pub/sub instead of polling. Consider edge functions for webhook handlers (lower latency). Cache persona profiles in-memory (they don't change during a session). |
| 100k+ users | Extract the coaching engine into a separate service (it's the most compute-intensive component during live calls). Use a message queue (e.g., Supabase Realtime or Redis pub/sub) between transcript writes and coaching reads. Consider a dedicated WebSocket server for coaching if SSE reconnection becomes problematic. |

### Scaling Priorities

1. **First bottleneck:** LLM API rate limits. The Coach AI makes one LLM call per transcript segment (roughly every 10-15 seconds per active session). At 100 concurrent sessions, that's ~7-10 calls/second. Use Gemini Flash (high rate limits) and implement request queuing.
2. **Second bottleneck:** SSE connection limits. Node.js can handle thousands of concurrent SSE connections, but serverless deployments (Vercel) have execution time limits. If deploying on Vercel, the coaching SSE endpoint needs to be a streaming function with appropriate timeout configuration.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| **Simli** | REST API to start session; WebRTC for audio/video; webhook for transcript | Preferred avatar provider. E2E session API creates a WebRTC room. |
| **Tavus** | REST API to create persona + start conversation; iframe embed; webhook for transcript | Fallback. Manages its own personas. Creates ephemeral personas per session. |
| **OpenAI** | REST API for persona turn generation (text sim) and structured JSON | Used for `generateExecutiveTurn()`. Not used during live avatar calls (provider handles LLM). |
| **Gemini** | REST API for persona synthesis, coaching hints, and suggestions | Primary LLM for persona building and coaching. Flash model for speed. |
| **Whisper API** | REST API for audio-to-text transcription | New integration for video/audio source ingestion. |
| **YouTube Transcript** | YouTube Data API or `youtube-transcript` npm package | New integration for extracting talk transcripts without audio processing. |
| **Supabase Realtime** | WebSocket subscription to table changes | Future optimization: subscribe to `transcript_segments` inserts for real-time coaching push instead of polling. |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| **Ingestion Pipeline → Repository** | Direct function calls | Ingestion writes sources to repository. No API route needed (server-side only). |
| **Persona Builder → Repository** | Direct function calls | Reads ingested sources, writes persona. |
| **Call Orchestrator → Avatar Provider** | HTTP REST + WebRTC token exchange | One-time setup call per session. Provider manages the ongoing conversation. |
| **Avatar Provider → Transcript Store** | HTTP webhook → API route → Repository | Provider pushes transcript events. Our webhook handler normalizes and stores. |
| **Transcript Store → Coach Engine** | Database read (poll or subscribe) | Coach reads new segments. Polling every 3-5s is acceptable; Supabase Realtime is better. |
| **Coach Engine → Coaching Pane** | SSE push | Server pushes coaching events. Client displays them. |

## Suggested Build Order

Based on dependency analysis, the recommended build order is:

```
Phase 1: Call Foundation (highest risk, most unknowns)
├── Call provider abstraction (CallProvider interface)
├── Simli integration hardening (current code, cleaned up)
├── Minimal coaching SSE endpoint (heartbeat + post-turn tip)
├── Avatar component for the session page
└── End-to-end smoke test: start call → talk → see coaching tip → end call

Phase 2: Ingestion Pipeline Extension
├── Video/audio source types (domain.ts extension)
├── YouTube transcript extraction (new extractor)
├── Audio transcription via Whisper API (new extractor)
├── User file upload handling (new source type)
└── Ingestion service extended with new extractors

Phase 3: Persona Quality
├── Behavioral signal extraction from transcripts
├── PersonaProfile field extensions (vocabulary, sample phrases)
├── Enhanced LLM persona synthesis with richer inputs
├── Persona confidence scoring improvements
└── Persona preview/edit UI

Phase 4: Real-Time Coaching
├── Continuous coaching stream (not just post-turn)
├── Live score computation during call
├── Pressure warnings and nudges
├── Coaching pane UI component
└── Coach AI prompt tuning

Phase 5: Post-Call Quality
├── Annotated transcript (per-segment annotations)
├── Report generation improvements (richer findings from better data)
├── Session replay with annotations
└── Actionable playbook generation

Phase 6: UI Revamp
├── Clean/minimal design system
├── Session flow redesign
├── Dashboard redesign
└── Report page redesign
```

**Rationale for this order:**
1. **Phase 1 first** because the live call is the product. If the call doesn't work, nothing else matters. This is also the highest-risk integration point (third-party WebRTC provider).
2. **Phase 2 before Phase 3** because better ingestion data directly improves persona quality. You can't build a good persona without good input data.
3. **Phase 3 before Phase 4** because the coaching AI needs the persona profile to give relevant advice. Better personas mean better coaching.
4. **Phase 4 can partially overlap with Phase 3** since the coaching SSE infrastructure is independent of persona quality.
5. **Phase 5 after Phase 4** because post-call reporting benefits from the richer transcript data that continuous coaching generates.
6. **Phase 6 last** because UI polish should happen after the core experience is solid. Building beautiful UI on broken foundations wastes effort.

## Sources

- Deep codebase analysis of all 14 service modules, 23+ API routes, and domain type definitions
- Existing Simli and Tavus integration code as reference for provider capabilities
- Current SSE streaming implementation in `/api/sessions/[id]/live/route.ts`
- Existing coaching hint implementation in `lib/services/llm.ts` (`generateCoachingHint`)
- Repository pattern analysis from `lib/store/repository.ts`, `supabase-repository.ts`, `file-repository.ts`

---
*Architecture research for: Real-time AI conversation simulator with multi-modal persona building*
*Researched: 2026-03-05*

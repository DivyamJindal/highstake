# Architecture

**Analysis Date:** 2026-03-05

## Pattern Overview

**Overall:** Layered monolith with Next.js 15 App Router (server-side rendering + API routes), a dual-backend repository pattern, and a service layer that separates domain logic from data access and HTTP transport.

**Key Characteristics:**
- All data access flows through a single repository facade (`lib/store/repository.ts`) that dispatches to Supabase or local JSON file at runtime
- Domain services are stateless pure-function modules (scoring, simulation, persona synthesis) with LLM-backed variants that gracefully degrade to heuristic fallbacks
- API routes are thin orchestration layers: validate input, call repository + services, return response
- No authentication layer; single-user mode with hardcoded user IDs (`local_user` / `single_user`)
- Server-Sent Events (SSE) used for real-time simulation turn streaming

## Layers

**Transport Layer (API Routes):**
- Purpose: HTTP entry points; request validation, orchestration, response formatting
- Location: `app/api/`
- Contains: Next.js App Router `route.ts` files exporting `GET`/`POST` handlers
- Depends on: Repository layer, Service layer, Zod schemas from `lib/types/api.ts`
- Used by: Frontend pages and external webhook callers (Tavus)

**Service Layer:**
- Purpose: Domain logic -- persona synthesis, simulation turns, scoring, reporting, discovery, ingestion, suggestions, analytics, transcript processing
- Location: `lib/services/`
- Contains: Pure functions and async service functions; no direct database access except `ingestion.ts` and `reporting.ts` which call repository functions for convenience
- Depends on: Domain types (`lib/types/domain.ts`), utility functions (`lib/utils/`), external APIs (OpenAI, Gemini, Tavus, Simli, DuckDuckGo, Perplexity, Exa, Jina)
- Used by: API routes, some frontend server components (e.g., `app/session/[id]/simulate/page.tsx` calls `buildExecutiveGreeting`)

**Repository Layer:**
- Purpose: Data persistence abstraction; single entry point for all CRUD operations
- Location: `lib/store/`
- Contains: `repository.ts` (facade), `supabase-repository.ts` (Postgres via Supabase), `file-repository.ts` (local JSON), `supabase-client.ts` (client singleton), `db.ts` (file-based read/write with write-lock)
- Depends on: `@supabase/supabase-js`, `lib/types/domain.ts`, `lib/utils/id.ts`, `lib/utils/time.ts`
- Used by: API routes, Service layer (reporting, ingestion)

**Domain Types:**
- Purpose: Shared type definitions and API validation schemas
- Location: `lib/types/`
- Contains: `domain.ts` (all entity interfaces, enums), `api.ts` (Zod request validation schemas)
- Depends on: `zod`
- Used by: All other layers

**Utilities:**
- Purpose: Shared helper functions (ID generation, text processing, time, HTTP response builders)
- Location: `lib/utils/`
- Contains: `id.ts`, `text.ts`, `time.ts`, `http.ts`
- Depends on: `crypto` (Node built-in), `next/server`
- Used by: All other layers

**Frontend (Pages + Components):**
- Purpose: UI rendering; server components for data loading, client components for interactivity
- Location: `app/` (pages), `app/components/` (shared components)
- Contains: Server pages (`page.tsx`), client components (`"use client"` directive), CSS (`globals.css`)
- Depends on: Repository layer (server components only), Service layer (server components), API routes (client components via `fetch`)
- Used by: End users

## Data Flow

**Executive Discovery + Persona Generation:**

1. User submits executive name + company via `POST /api/executives/discover` (validated by `discoverExecutiveSchema`)
2. Route upserts executive in repository, calls `discoverExecutiveSourcesWithDiagnostics()` from `lib/services/discovery.ts`
3. Discovery service queries DuckDuckGo HTML scraping, Perplexity API, and Exa API in parallel, dedupes and ranks results
4. Discovered sources are persisted via `addDiscoveredSources()` in repository
5. User triggers ingestion via `POST /api/executives/[id]/ingest`
6. `ingestExecutiveSources()` from `lib/services/ingestion.ts` fetches each source URL (direct fetch, Jina Reader, or Exa profile fallbacks), stores extracted text
7. User triggers persona generation via `POST /api/executives/[id]/persona/generate`
8. `buildPersonaWithLlm()` from `lib/services/llm.ts` formats source digest, calls Gemini API for structured JSON persona, normalizes/validates output, falls back to `synthesizePersonaProfile()` heuristic from `lib/services/persona.ts`
9. Persona saved via `savePersona()` in repository

**Session Lifecycle (Text Simulation):**

1. User creates session via `POST /api/sessions` with executive ID, context text, scenario type
2. User starts session via `POST /api/sessions/[id]/start` (sets status to "running")
3. User submits turns via `POST /api/sessions/[id]/live` -- the SSE-streaming endpoint
4. Live route calls `generateExecutiveTurn()` from `lib/services/llm.ts`, which first runs heuristic `simulateTurn()` from `lib/services/simulation.ts` as baseline, then attempts OpenAI or Gemini API for LLM-enhanced response
5. Events (`user_turn`, `ai_turn`, `interrupt`, `pressure_level_changed`) are persisted via `createEvent()`
6. Transcript segments are saved via `saveTranscriptSegments()`
7. SSE response streams interrupt, assistant_chunk, and assistant_done events to client

**Session Lifecycle (Live Avatar Call):**

1. User starts call via `POST /api/sessions/[id]/call/start`
2. Route tries Simli first (`createSimliSession()`), then Tavus (`startTavusConversation()`) as fallback
3. Tavus creates ephemeral persona with system prompt, starts conversation, returns conversation URL
4. Tavus sends `application.transcription_ready` webhook to `POST /api/webhooks/tavus`
5. Webhook extracts transcript lines via `extractTranscriptLines()`, saves segments and events
6. User ends call via `POST /api/sessions/[id]/call/end`, optionally fetching final transcript from Tavus API

**Report Generation:**

1. User navigates to report page (`app/session/[id]/report/page.tsx`) or triggers via `POST /api/sessions/[id]/report/generate`
2. `ensureSessionArtifacts()` from `lib/services/reporting.ts` orchestrates: derive transcript from events if needed, generate report via `generateReport()` from `lib/services/scoring.ts`, generate analytics via `generateSessionAnalytics()` from `lib/services/analytics.ts`
3. Report scores are deterministic formulas based on transcript analysis (vague ratio, quantified ratio, topic coverage, interrupt count)
4. Analytics generates time-series data (pressure over time, score trends, objection categories, talk time split, interruption heatmap)
5. Suggestions generated on-demand via `POST /api/sessions/[id]/suggestions/generate` using `generateAiSuggestions()` from `lib/services/suggestions.ts` (Gemini with heuristic fallback)

**State Management:**
- No client-side state management library; components use React `useState`/`useEffect`/`useTransition` hooks
- Server components fetch data directly from repository (database access at render time)
- Client components communicate with API routes via `fetch()` calls
- Session state (`pressureLevel`, `status`) is persisted server-side and updated via repository `updateSession()`

## Key Abstractions

**Repository Facade (`lib/store/repository.ts`):**
- Purpose: Single entry point for all data operations; runtime dispatch to Supabase or file backend
- Pattern: Each exported function checks `isSupabaseEnabled()` and delegates to the appropriate implementation
- Critical: New data operations MUST be added to all three files: `repository.ts`, `supabase-repository.ts`, `file-repository.ts`

**Domain Entities (`lib/types/domain.ts`):**
- Purpose: Central type definitions for all domain objects
- Key entities: `Executive`, `ExecutiveSource`, `ExecutivePersona` (with `PersonaProfile`), `PitchSession`, `SessionEvent`, `SessionReport`, `TranscriptSegment`, `SessionAnalytics`, `SessionAiSuggestion`
- Pattern: Entities use string IDs with prefixes (e.g., `exec_`, `src_`, `sess_`, `evt_`, `rpt_`)

**LLM Service (`lib/services/llm.ts`):**
- Purpose: Unified LLM access layer with graceful degradation
- Pattern: Try LLM (OpenAI preferred, then Gemini) -> fall back to heuristic baseline from `simulation.ts`
- All LLM calls use Zod schema validation on responses; malformed responses trigger heuristic fallback

**Simulation Engine (`lib/services/simulation.ts`):**
- Purpose: Deterministic (non-LLM) turn generation based on vagueness scoring, quantification detection, and pressure mechanics
- Pattern: Template-based response generation with style variants (direct/analytical/collaborative), rotation to avoid repetition

**Scoring Engine (`lib/services/scoring.ts`):**
- Purpose: Deterministic session scoring from transcript analysis
- Pattern: Five dimension scores (clarity, persuasion, evidenceDepth, objectionHandling, executiveReadiness) computed from measurable transcript features
- Version: `deterministic_scoring_v3`

## Entry Points

**Next.js App (`app/layout.tsx`):**
- Location: `app/layout.tsx`
- Triggers: All page requests
- Responsibilities: Root HTML layout with Google Fonts (Inter + DM Serif Display), global CSS

**API Routes (`app/api/**/route.ts`):**
- Location: `app/api/` directory tree
- Triggers: HTTP requests from frontend or external systems
- Responsibilities: All 23 route handlers listed below:
  - `GET /api/sessions` -- list sessions
  - `POST /api/sessions` -- create session
  - `GET /api/sessions/[id]` -- get session details
  - `POST /api/sessions/[id]/start` -- start session
  - `POST /api/sessions/[id]/live` -- submit turn (SSE streaming)
  - `POST /api/sessions/[id]/call/start` -- start live avatar call
  - `POST /api/sessions/[id]/call/end` -- end live avatar call
  - `GET /api/sessions/[id]/report` -- get report
  - `POST /api/sessions/[id]/report/generate` -- generate report
  - `GET /api/sessions/[id]/analytics` -- get analytics
  - `GET /api/sessions/[id]/transcript` -- get transcript
  - `GET /api/sessions/[id]/suggestions` -- get suggestions
  - `POST /api/sessions/[id]/suggestions/generate` -- generate suggestions
  - `POST /api/sessions/[id]/pin` -- toggle pin
  - `POST /api/sessions/[id]/avatar/select` -- select avatar image
  - `POST /api/executives/discover` -- discover executive sources
  - `POST /api/executives/[id]/ingest` -- ingest sources
  - `GET /api/executives/[id]/sources` -- list sources
  - `POST /api/executives/[id]/persona/generate` -- generate persona
  - `GET /api/executives/[id]/persona` -- get persona
  - `PATCH /api/executives/[id]/persona` -- patch persona
  - `GET /api/executives/[id]/images` -- get images
  - `GET /api/dashboard` -- dashboard aggregation
  - `POST /api/maintenance/cleanup` -- session expiry cleanup
  - `POST /api/webhooks/tavus` -- Tavus webhook receiver

**Webhook Entry (`app/api/webhooks/tavus/route.ts`):**
- Location: `app/api/webhooks/tavus/route.ts`
- Triggers: Tavus sends `application.transcription_ready` events
- Responsibilities: Token validation, transcript extraction and persistence, event logging, idempotency check

## Error Handling

**Strategy:** Graceful degradation at every layer; no unhandled promise rejections in production paths.

**Patterns:**
- LLM calls: Try API -> validate with Zod -> on any failure, fall back to heuristic output (never surfaces API errors to user)
- API routes: Zod validation with `safeParse()` -> `badRequest()` helper for 400s, `notFound()` helper for 404s
- External fetches: `AbortController` with configurable timeouts (typically 1.2s-20s); `catch` blocks return `null` to trigger fallback paths
- Repository: Supabase errors propagate up; file repository uses `withWriteLock` to prevent concurrent write corruption
- Live call start: `mapLiveStartFailure()` categorizes errors (credits exhausted, persona invalid, auth failed) and returns structured `reasonCode` + `reason` to client
- Ingestion: Per-source try/catch with failure reason codes (e.g., `linkedin_blocked_999`, `fetch_timeout`, `forbidden`); one source failure does not abort the batch

## Cross-Cutting Concerns

**Logging:** `console.warn()` and `console.error()` for development; debug functions like `debugLlm()` and `debugGeminiFallback()` skip logging in production (`NODE_ENV === "production"`)

**Validation:** Zod schemas in `lib/types/api.ts` validate all incoming API payloads; LLM responses validated with Zod schemas in `lib/services/llm.ts` and `lib/services/suggestions.ts`

**Authentication:** Not implemented. Single-user mode with hardcoded user IDs. No auth middleware on any route. Tavus webhook uses optional token validation via query parameter.

**ID Generation:** `createId(prefix)` in `lib/utils/id.ts` generates `{prefix}_{uuid}` format IDs (e.g., `exec_abc123`, `sess_def456`)

**Session Expiry:** 30-day retention for unpinned sessions. `cleanupExpiredSessions()` called on dashboard and session list loads. Supabase implements cleanup via `cleanup_expired_sessions()` PL/pgSQL function.

---

*Architecture analysis: 2026-03-05*

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start dev server (wraps next dev with a chunk-sync script, uses .next-dev dir)
npm run build      # Production build
npm run start      # Start production server
npm test           # Run all tests (vitest run)
npm run lint       # ESLint via next lint
```

Run a single test file:
```bash
npx vitest run tests/persona.test.ts
```

## Environment

Copy `.env.example` to `.env.local`. Required:
- `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `OPENAI_API_KEY`

Server Supabase key priority: `SUPABASE_SERVICE_ROLE_KEY` > `SUPABASE_SECRET_KEY` > `NEXT_PUBLIC_SUPABASE_ANON_KEY`

LLM model overrides: `OPENAI_MODEL` (default: `gpt-4.1-mini`), `ANTHROPIC_MODEL` (default: `claude-opus-4-6`), `GEMINI_MODEL` (default: `gemini-2.0-flash`)

Optional integrations: Tavus live avatar (`TAVUS_API_KEY`, `TAVUS_REPLICA_ID`, `TAVUS_PERSONA_ID`, `TAVUS_CALLBACK_URL`, `TAVUS_WEBHOOK_TOKEN`), Gemini suggestions (`GEMINI_API_KEY`), Modal clip generation (`MODAL_AVATAR_ENDPOINT`, `MODAL_AVATAR_TOKEN`)

## Architecture

**Highstakes** is a Next.js 15 App Router app for rehearsing executive pitches against AI-generated personas.

### Graceful degradation pattern

The entire stack is designed to work without any external API keys. Each layer checks config at runtime and falls back:
- **Data**: `lib/store/repository.ts` dispatches to Supabase (`supabase-repository.ts`) or local JSON (`file-repository.ts` via `db.ts` writing to `.data/highstakes.json`) based on `hasSupabaseConfigured()`
- **LLM**: `lib/services/llm.ts` tries OpenAI/Gemini, falls back to heuristic functions from `simulation.ts` and `persona.ts`
- **Suggestions**: `lib/services/suggestions.ts` tries Gemini, falls back to heuristic playbook generation
- **Avatar**: Tavus live call > Modal clip generation > text + browser voice

### Services (`lib/services/`)

The service layer is split between LLM-backed and heuristic-only modules:

**LLM-backed** (with heuristic fallback): `llm.ts` (orchestrates OpenAI/Gemini calls with Zod schema validation), `suggestions.ts` (Gemini coaching), `extraction.ts` (multi-pass Gemini Flash extraction across 4 persona dimensions in parallel)

**Heuristic-only**: `simulation.ts` (turn engine with pressure scoring, objection detection, interrupt triggers), `scoring.ts` (session scores from transcript analysis using `VAGUE_PATTERNS` and quantitative signal detection), `persona.ts` (persona synthesis), `reporting.ts` (report generation from transcript + scores)

**External integrations**: `tavus.ts` (CVI live-call), `avatar.ts`/`avatar-worker.ts` (Modal clip fallback), `discovery.ts` (public source discovery via Firecrawl), `ingestion.ts` (text extraction from URLs)

### Shared utilities (`lib/utils/text.ts`)

`VAGUE_PATTERNS` (20 regexes) is the shared constant used by both `scoring.ts` and `simulation.ts` for detecting vague language. `containsQuantSignal()` detects specific metrics in user turns.

### Domain types (`lib/types/domain.ts`)

Key entities: `Executive`, `ExecutivePersona`, `PitchSession`, `SessionReport`, `TranscriptSegment`, `SessionAnalytics`, `SessionAiSuggestion`. API request/response shapes are in `lib/types/api.ts`.

### API routes (`app/api/`)

All routes use Next.js App Router conventions (`route.ts`). Response helpers in `lib/utils/http.ts` (`badRequest`, `notFound`).

Major groupings:
- `executives/` — discover, ingest, upload, persona/generate, images, sources
- `sessions/[id]/` — start, live (turn), call start/end, report/generate, analytics, transcript, suggestions/generate, coaching, annotations, progress, pin, avatar/select
- `webhooks/tavus` — webhook-first transcript ingestion
- `dashboard` — aggregated data
- `maintenance/cleanup` — 30-day session expiry

### Frontend (`app/`)

Dark navy theme (#0A1628) with gold accents (#C9A84C). Fonts: Inter (body, `--font-inter`), DM Serif Display (headings, `--font-serif`) loaded via `next/font`.

Pages: landing (`page.tsx`), session creation (`session/new/`), live simulation (`session/[id]/simulate/`), post-call report (`session/[id]/report/`), dashboard (`dashboard/`), executive detail (`executive/[id]/`).

### Tests (`tests/`)

Vitest with Node environment. Path alias `@` maps to project root. All test files in `tests/*.test.ts`.

### Database

Apply `supabase/schema.sql` for Postgres tables. The `NEXT_DIST_DIR` env var overrides Next.js build output directory (dev script uses `.next-dev`). On serverless (Vercel/Lambda), the file-based fallback writes to `/tmp/.data/`.

### Modal avatar worker

Python worker at `modal/avatar_worker.py`. Deploy with `modal deploy modal/avatar_worker.py`.

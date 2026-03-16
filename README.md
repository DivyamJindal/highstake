# Highstakes

Highstakes lets you rehearse a high-stakes pitch against an AI executive persona built from public signals, then get structured readiness feedback.

## Phase 2 status

Implemented:

- Supabase-first repository adapter (with local JSON fallback when Supabase env vars are absent)
- Real LLM-backed persona synthesis and executive turn generation (OpenAI), with heuristic fallback
- Tavus live-call integration for executive simulation + automatic manual coach fallback
- Webhook-first Tavus transcript ingestion + persisted minute-bucket transcript segments
- 5-second per-turn latency budget with graceful degradation
- 30-day artifact/session retention with pin/unpin support
- Low-confidence persona warning banner (simulation continues)
- LinkedIn handling changed to optional user-provided URL only
- Glassmorphic BCG-style report dashboard with graphs, transcript timeline, and AI suggestions

## Stack

- Next.js 15 (App Router, TypeScript)
- Supabase (Postgres + persistence)
- OpenAI API (persona + simulation generation)
- Tavus CVI (live avatar call)
- Modal (legacy optional clip fallback)
- Local fallback persistence: `.data/highstakes.json`

## Environment

Copy `.env.example` to `.env.local` and set:

```bash
SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
OPENAI_API_KEY=
```

Server-side key priority:

- `SUPABASE_SERVICE_ROLE_KEY` (recommended when available)
- `SUPABASE_SECRET_KEY`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (single-user demo fallback)

Optional for avatar + AI suggestions:

```bash
TAVUS_API_KEY=
TAVUS_REPLICA_ID=
TAVUS_PERSONA_ID=
TAVUS_BASE_URL=https://tavusapi.com
TAVUS_CALLBACK_URL=
TAVUS_WEBHOOK_TOKEN=
TURN_LATENCY_BUDGET_MS=5000
PUBLIC_BASE_URL=http://localhost:3000
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.0-flash
```

Optional chunked-clip endpoint (if you want generated per-turn clips in manual mode):

```bash
AVATAR_CLIP_ENDPOINT=
AVATAR_CLIP_TOKEN=
MODAL_AVATAR_ENDPOINT=
MODAL_AVATAR_TOKEN=
```

## Database setup

Apply SQL from `supabase/schema.sql` in your Supabase project.

## Modal avatar worker

Worker source: `modal/avatar_worker.py`

Deploy:

```bash
modal deploy modal/avatar_worker.py
```

Details: `modal/README.md`

## Run locally

```bash
npm install
npm run dev
```

## Test and build

```bash
npm test
npm run build
```

## API surface

- `POST /api/executives/discover`
- `POST /api/executives/:id/ingest`
- `POST /api/executives/:id/persona/generate`
- `GET /api/executives/:id/images`
- `POST /api/sessions`
- `GET /api/sessions`
- `POST /api/sessions/:id/start`
- `POST /api/sessions/:id/live`
- `POST /api/sessions/:id/call/start`
- `POST /api/sessions/:id/call/end`
- `POST /api/webhooks/tavus`
- `POST /api/sessions/:id/avatar/select`
- `POST /api/sessions/:id/pin`
- `POST /api/sessions/:id/report/generate`
- `GET /api/sessions/:id/report`
- `GET /api/sessions/:id/analytics`
- `GET /api/sessions/:id/transcript`
- `GET /api/sessions/:id/suggestions`
- `POST /api/sessions/:id/suggestions/generate`
- `GET /api/dashboard`
- `POST /api/maintenance/cleanup`

## Notes

- Product stance in UI and prompts: behavioral simulation only, not voice/identity impersonation.
- Tavus live mode is primary; the UI auto-falls back to manual coach mode when live call startup fails.
- For webhook transcript ingestion, expose your app publicly and set `TAVUS_CALLBACK_URL` (for example via tunnel URL in development).
- If clip generation misses latency budget in manual mode, the UI auto-falls back to text + browser voice.

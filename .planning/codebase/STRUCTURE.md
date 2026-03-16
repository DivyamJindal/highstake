# Codebase Structure

**Analysis Date:** 2026-03-05

## Directory Layout

```
highstake/
├── app/                        # Next.js App Router: pages, components, API routes, CSS
│   ├── (marketing)/            # Route group (currently empty)
│   ├── api/                    # Server-side API route handlers
│   │   ├── dashboard/          # GET aggregated dashboard data
│   │   ├── executives/         # Executive discovery, ingestion, persona, images, sources
│   │   │   ├── discover/       # POST discover executive sources
│   │   │   └── [id]/           # Per-executive operations
│   │   │       ├── images/     # GET executive images
│   │   │       ├── ingest/     # POST ingest discovered sources
│   │   │       ├── persona/    # GET/PATCH persona, POST generate persona
│   │   │       │   └── generate/
│   │   │       └── sources/    # GET list sources
│   │   ├── maintenance/
│   │   │   └── cleanup/        # POST session expiry cleanup
│   │   ├── sessions/           # GET list / POST create sessions
│   │   │   └── [id]/           # Per-session operations
│   │   │       ├── analytics/  # GET session analytics
│   │   │       ├── avatar/
│   │   │       │   └── select/ # POST select avatar image
│   │   │       ├── call/
│   │   │       │   ├── start/  # POST start live avatar call
│   │   │       │   └── end/    # POST end live avatar call
│   │   │       ├── live/       # POST submit turn (SSE streaming)
│   │   │       ├── pin/        # POST toggle pin
│   │   │       ├── report/     # GET report
│   │   │       │   └── generate/ # POST generate report
│   │   │       ├── suggestions/ # GET suggestions
│   │   │       │   └── generate/ # POST generate suggestions
│   │   │       ├── start/      # POST start session
│   │   │       └── transcript/ # GET transcript segments
│   │   └── webhooks/
│   │       └── tavus/          # POST Tavus webhook receiver
│   ├── components/             # Shared React components (client-side)
│   ├── dashboard/              # Dashboard page (server component)
│   ├── session/
│   │   ├── new/                # New session wizard page
│   │   └── [id]/
│   │       ├── report/         # Report dashboard page
│   │       └── simulate/       # Live simulation console page
│   ├── globals.css             # All CSS (1697 lines, dark theme)
│   ├── layout.tsx              # Root layout (fonts, metadata)
│   └── page.tsx                # Marketing landing page
├── lib/                        # Shared business logic (server-side only)
│   ├── services/               # Domain service modules
│   ├── store/                  # Data access layer (repository pattern)
│   ├── types/                  # Domain types and API schemas
│   └── utils/                  # Shared utility functions
├── modal/                      # Modal.com avatar worker (Python)
├── public/                     # Static assets
├── scripts/                    # Dev tooling scripts
├── supabase/                   # Database schema
├── tests/                      # Vitest test files
├── .data/                      # Local JSON database (gitignored)
├── CLAUDE.md                   # Claude Code instructions
├── next.config.ts              # Next.js configuration
├── package.json                # Dependencies and scripts
├── tsconfig.json               # TypeScript configuration
└── vitest.config.ts            # Vitest configuration
```

## Directory Purposes

**`app/`:**
- Purpose: Next.js App Router root; contains all pages, components, API routes, and styles
- Contains: Server components (pages), client components (components/), API route handlers (api/), global CSS
- Key files: `layout.tsx`, `page.tsx`, `globals.css`

**`app/api/`:**
- Purpose: All server-side API endpoints
- Contains: `route.ts` files organized by resource and action
- Key pattern: Each route exports `GET`, `POST`, or `PATCH` async functions; all set `export const runtime = "nodejs"`

**`app/components/`:**
- Purpose: Shared React client components used across multiple pages
- Contains: Four component files, all marked `"use client"`
- Key files:
  - `session-setup-wizard.tsx` (1097 lines) -- Multi-step wizard: executive form, discovery, ingestion, persona review, session creation
  - `simulation-console.tsx` (900 lines) -- Live simulation UI with message history, pressure gauge, SSE streaming, meeting phase display
  - `report-dashboard.tsx` (494 lines) -- Report visualization with scores, findings tabs, sparklines, transcript timeline, suggestions
  - `pin-session-button.tsx` (57 lines) -- Pin/unpin toggle button

**`lib/services/`:**
- Purpose: All domain business logic as stateless service modules
- Contains: 13 TypeScript service files
- Key files:
  - `llm.ts` -- OpenAI + Gemini wrappers with Zod validation and heuristic fallback
  - `simulation.ts` -- Deterministic turn engine (pressure scoring, objection selection, template rotation)
  - `scoring.ts` -- Session scoring and report generation from transcript analysis
  - `persona.ts` -- Heuristic persona synthesis from source text corpus
  - `discovery.ts` -- Multi-provider source discovery (DuckDuckGo, Perplexity, Exa)
  - `ingestion.ts` -- Source URL fetching and text extraction (direct, Jina Reader, Exa)
  - `suggestions.ts` -- AI coaching suggestions (Gemini with heuristic fallback)
  - `reporting.ts` -- Orchestrates report, analytics, and transcript artifact generation
  - `analytics.ts` -- Session analytics time-series computation
  - `transcript.ts` -- Transcript segment derivation and minute bucketing
  - `tavus.ts` -- Tavus CVI API integration (persona creation, conversation start, transcript extraction)
  - `simli.ts` -- Simli avatar API integration
  - `opening-prompt.ts` -- Builds executive greeting and system prompt for live calls
  - `avatar.ts` -- Executive image extraction from source URLs
  - `avatar-worker.ts` -- Modal avatar clip generation fallback

**`lib/store/`:**
- Purpose: Data access layer implementing the dual-backend repository pattern
- Contains: 5 TypeScript files
- Key files:
  - `repository.ts` -- Facade that dispatches to Supabase or file backend
  - `supabase-repository.ts` -- Supabase/Postgres implementation with row-type mappings
  - `file-repository.ts` -- Local `.data/highstakes.json` implementation with write lock
  - `supabase-client.ts` -- Supabase client singleton with env var resolution
  - `db.ts` -- File-based JSON database read/write with write-lock queue

**`lib/types/`:**
- Purpose: All shared TypeScript type definitions
- Contains: 2 files
- Key files:
  - `domain.ts` -- All entity interfaces (`Executive`, `PitchSession`, `SessionReport`, etc.) plus the `DatabaseModel` interface for file storage
  - `api.ts` -- Zod validation schemas for API request payloads

**`lib/utils/`:**
- Purpose: Shared utility functions used across services and routes
- Contains: 4 files
- Key files:
  - `text.ts` -- Text utilities: `cleanText()`, `truncate()`, `VAGUE_PATTERNS`, `containsQuantSignal()`, `countKeywordHits()`, `safeAverage()`
  - `id.ts` -- `createId(prefix)` generating `{prefix}_{uuid}` format
  - `time.ts` -- `nowIso()` returning ISO timestamp string
  - `http.ts` -- `badRequest()` and `notFound()` NextResponse helpers

**`modal/`:**
- Purpose: Python-based avatar clip generation worker for Modal.com deployment
- Contains: `avatar_worker.py` (Python), `README.md`
- Note: Standalone service, not part of the Next.js build

**`supabase/`:**
- Purpose: Database schema definition
- Contains: `schema.sql` -- All table definitions, indexes, and cleanup function
- Key: Apply to Postgres before using Supabase backend

**`tests/`:**
- Purpose: Vitest test suite
- Contains: `*.test.ts` files covering services (discovery, persona, scoring, simulation)
- Location: All tests under `tests/` directory (not co-located)

**`scripts/`:**
- Purpose: Development tooling
- Contains: `dev-with-chunk-sync.mjs` -- Custom dev server launcher wrapping `next dev`

**`.data/`:**
- Purpose: Local JSON file database for demo/offline mode
- Contains: `highstakes.json` -- single JSON file with all entity collections
- Generated: Yes (created on first run)
- Committed: No (gitignored)

## Key File Locations

**Entry Points:**
- `app/layout.tsx`: Root layout, font loading, metadata
- `app/page.tsx`: Marketing landing page
- `app/dashboard/page.tsx`: Main dashboard (server component, `force-dynamic`)
- `app/session/new/page.tsx`: New session wizard entry
- `app/session/[id]/simulate/page.tsx`: Live simulation page (server component loading context)
- `app/session/[id]/report/page.tsx`: Report dashboard page

**Configuration:**
- `next.config.ts`: Next.js config (distDir override, remote image patterns)
- `tsconfig.json`: TypeScript config (ES2022 target, `@/*` path alias, strict mode)
- `vitest.config.ts`: Test runner config
- `.eslintrc.json`: ESLint config (extends `next/core-web-vitals`)
- `.env.example`: Environment variable template
- `package.json`: Dependencies and npm scripts

**Core Logic:**
- `lib/services/llm.ts`: LLM integration layer (OpenAI + Gemini + heuristic fallback)
- `lib/services/simulation.ts`: Deterministic simulation engine
- `lib/services/scoring.ts`: Session scoring formulas
- `lib/services/discovery.ts`: Multi-provider source discovery
- `lib/store/repository.ts`: Data access facade

**Database Schema:**
- `supabase/schema.sql`: All table definitions, indexes, cleanup function

**Styles:**
- `app/globals.css`: All CSS (1697 lines, single file, dark navy theme with gold accents)

## Naming Conventions

**Files:**
- Services: `kebab-case.ts` (e.g., `avatar-worker.ts`, `opening-prompt.ts`)
- Types: `kebab-case.ts` (e.g., `domain.ts`, `api.ts`)
- Components: `kebab-case.tsx` (e.g., `session-setup-wizard.tsx`, `report-dashboard.tsx`)
- API routes: Always `route.ts` inside action-named directories
- Pages: Always `page.tsx` inside route directories

**Directories:**
- API resources: `kebab-case` or bare nouns (e.g., `executives`, `sessions`, `dashboard`)
- API actions: `kebab-case` verbs/nouns (e.g., `discover`, `generate`, `start`, `end`)
- Dynamic segments: `[param]` (e.g., `[id]`)
- Route groups: `(name)` (e.g., `(marketing)`)

**Entity ID Prefixes:**
- Executives: `exec_`
- Sources: `src_`
- Personas: `persona_`
- Images: `img_`
- Sessions: `sess_`
- Events: `evt_`
- Reports: `rpt_`
- Transcript segments: `tseg_`
- Analytics: `analyt_`
- Suggestions: `sug_`

## Where to Add New Code

**New API Endpoint:**
- Create directory under `app/api/` following resource/action pattern
- Create `route.ts` exporting `GET`/`POST`/`PATCH` handlers
- Add `export const runtime = "nodejs"` at top
- Use Zod schemas from `lib/types/api.ts` for validation
- Use `badRequest()` / `notFound()` from `lib/utils/http.ts` for error responses
- Call repository functions from `lib/store/repository.ts` for data access

**New Service Module:**
- Create `lib/services/{service-name}.ts`
- Export pure functions; accept typed inputs, return typed outputs
- For LLM-backed services: implement heuristic fallback, use Zod schema validation on LLM responses
- Import domain types from `lib/types/domain.ts`

**New Domain Entity:**
- Add interface to `lib/types/domain.ts`
- Add to `DatabaseModel` interface in `lib/types/domain.ts`
- Add CRUD functions to ALL THREE repository files:
  1. `lib/store/repository.ts` (facade with dispatch)
  2. `lib/store/supabase-repository.ts` (Supabase implementation with row-type mapping)
  3. `lib/store/file-repository.ts` (JSON file implementation)
- Add table definition to `supabase/schema.sql`
- Add Zod validation schema to `lib/types/api.ts` if needed for API input

**New React Component:**
- Create `app/components/{component-name}.tsx`
- Add `"use client"` directive if component uses hooks, event handlers, or browser APIs
- Use `fetch()` to communicate with API routes from client components
- For server components, import directly from repository or services

**New Page:**
- Create `app/{route}/page.tsx`
- Server components by default (can access repository directly)
- For dynamic data, use `export const dynamic = "force-dynamic"` or server-side `getSessionWithContext()` etc.
- Use `notFound()` from `next/navigation` for missing resources

**New Test:**
- Create `tests/{service-name}.test.ts`
- Import from `@/{path}` (path alias configured for project root)
- Follow existing patterns: describe blocks, direct function calls, assertion on return values

**New Utility:**
- Add to existing files in `lib/utils/` if related
- Create new `lib/utils/{name}.ts` for new categories
- Export pure functions only

## Special Directories

**`.data/`:**
- Purpose: Local JSON database for file-repository backend
- Generated: Yes, auto-created on first data access
- Committed: No (in `.gitignore`)

**`.next/` and `.next-dev/`:**
- Purpose: Next.js build output (production and dev respectively)
- Generated: Yes
- Committed: No

**`modal/`:**
- Purpose: Standalone Python worker for Modal.com avatar clip generation
- Generated: No
- Committed: Yes
- Note: Independent from Next.js build; deployed separately to Modal.com

**`public/`:**
- Purpose: Static assets served at root URL
- Contains: `default-avatar.svg`
- Committed: Yes

**`.planning/`:**
- Purpose: GSD planning and codebase analysis documents
- Generated: Yes (by tooling)
- Committed: Yes

---

*Structure analysis: 2026-03-05*

# Technology Stack

**Analysis Date:** 2026-03-05

## Languages

**Primary:**
- TypeScript 5.8.2 - All application code (frontend, API routes, services, utilities, tests)
- Target: ES2022, module resolution: bundler, strict mode enabled

**Secondary:**
- Python 3.11 - Modal avatar worker only (`modal/avatar_worker.py`)
- CSS - Global styles (`app/globals.css`)

## Runtime

**Environment:**
- Node.js (no `.nvmrc` or `.node-version` pinned; inferred from Next.js 15 requirements: Node >= 18.17)
- Server-side: Next.js API routes run in Node.js runtime (`export const runtime = "nodejs"` in route files)

**Package Manager:**
- npm (lockfile: `package-lock.json` present)
- No yarn.lock or pnpm-lock.yaml

## Frameworks

**Core:**
- Next.js 15.2.1 - Full-stack framework (App Router, API routes, server components)
- React 19.0.0 - UI rendering
- React DOM 19.0.0 - DOM bindings

**Testing:**
- Vitest 3.0.8 - Test runner (Node environment, no jsdom)
- Config: `vitest.config.ts` - tests in `tests/**/*.test.ts`

**Build/Dev:**
- TypeScript 5.8.2 - Type checking
- ESLint 9.21.0 + `eslint-config-next` 15.2.1 - Linting (`extends: ["next/core-web-vitals", "next/typescript"]`)
- Custom dev script: `scripts/dev-with-chunk-sync.mjs` wraps `next dev` with a chunk file sync loop (copies numbered chunks between `.next-dev/server/chunks/` and parent directory every 300ms to work around a Next.js dev server quirk)

**Modal (Python, optional):**
- Modal - Serverless Python workers for avatar clip generation
- FastAPI 0.116.1 - HTTP endpoint inside Modal container
- Pydantic 2.11.7 - Request validation in Modal worker

## Key Dependencies

**Critical (production):**
- `@supabase/supabase-js` ^2.98.0 - Supabase client for Postgres data access
- `zod` 3.24.2 - Schema validation for LLM responses, API payloads, and structured JSON parsing
- `next` 15.2.1 - Application framework

**Infrastructure (dev):**
- `@types/node` 22.13.9
- `@types/react` 19.0.10
- `@types/react-dom` 19.0.4

**Notable absences (no SDK packages installed):**
- No `openai` npm package - OpenAI API called via raw `fetch` to `https://api.openai.com/v1/chat/completions`
- No `@google/generative-ai` - Gemini API called via raw `fetch` to `https://generativelanguage.googleapis.com/v1beta/`
- No Tavus SDK - Tavus API called via raw `fetch` to `https://tavusapi.com/v2/`
- No Simli SDK - Simli API called via raw `fetch` to `https://api.simli.ai/`
- No Exa SDK - Exa API called via raw `fetch` to `https://api.exa.ai/`
- No Perplexity SDK - Perplexity API called via raw `fetch`

The codebase deliberately avoids third-party SDK packages for AI/API providers, using native `fetch` with manual JSON parsing and Zod validation throughout.

## Configuration

**TypeScript:**
- Config: `tsconfig.json`
- Path alias: `@/*` maps to project root (`"./*"`)
- Strict mode: enabled
- JSX: preserve (Next.js handles compilation)
- Incremental: enabled (build info in `tsconfig.tsbuildinfo`)

**Next.js:**
- Config: `next.config.ts`
- `distDir`: Overridable via `NEXT_DIST_DIR` env var (dev uses `.next-dev`, production uses `.next`)
- `images.remotePatterns`: Allows all HTTPS hostnames (`hostname: "**"`)

**ESLint:**
- Config: `.eslintrc.json`
- Extends: `next/core-web-vitals`, `next/typescript`

**Vitest:**
- Config: `vitest.config.ts`
- Environment: `node`
- Path alias: `@` resolves to project root
- Test include: `tests/**/*.test.ts`

**Environment Variables:**
- `.env.example` present (37 lines, lists all env vars)
- `.env.local` present (runtime secrets, gitignored)
- Key priority for Supabase server key: `SUPABASE_SERVICE_ROLE_KEY` > `SUPABASE_SECRET_KEY` > `NEXT_PUBLIC_SUPABASE_ANON_KEY` (see `lib/store/supabase-client.ts`)
- All external service integrations are optional and gracefully degrade to heuristic fallbacks when keys are missing

**Required env vars for basic operation:**
- `SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL` (or use file-based backend)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

**Optional env vars (AI features):**
- `OPENAI_API_KEY` + `OPENAI_MODEL` (default: `gpt-4.1-mini`)
- `GEMINI_API_KEY` + `GEMINI_MODEL` (default: `gemini-2.0-flash`)
- `TAVUS_API_KEY`, `TAVUS_REPLICA_ID`, `TAVUS_PERSONA_ID`, `TAVUS_BASE_URL`, `TAVUS_CALLBACK_URL`, `TAVUS_WEBHOOK_TOKEN`
- `SIMLI_API_KEY`
- `PERPLEXITY_API_KEY` or `PPLX_API_KEY` + `PERPLEXITY_MODEL` (default: `sonar`)
- `EXA_API_KEY`
- `AVATAR_CLIP_ENDPOINT` + `AVATAR_CLIP_TOKEN` (or legacy `MODAL_AVATAR_ENDPOINT` + `MODAL_AVATAR_TOKEN`)
- `HEYGEN_API_KEY` (listed in `.env.example` but no usage found in code)
- `TURN_LATENCY_BUDGET_MS` (default: 5000)
- `PUBLIC_BASE_URL` (default: derived from request origin)

## Build & Run

**Commands:**
```bash
npm run dev        # Custom dev script with chunk sync (.next-dev output)
npm run build      # next build (production, .next output)
npm run start      # next start
npm run lint       # next lint (ESLint)
npm test           # vitest run (all tests)
npx vitest run tests/persona.test.ts  # Single test file
```

**Build output:**
- Development: `.next-dev/` (set via `NEXT_DIST_DIR` in dev script)
- Production: `.next/`

## Platform Requirements

**Development:**
- Node.js >= 18.17 (Next.js 15 requirement)
- npm (for dependency installation)
- No Docker required for local development
- File-based storage backend works without any database

**Production:**
- Supabase project (Postgres) for persistent data
- Apply `supabase/schema.sql` to set up database tables and indexes
- At minimum one LLM API key (OpenAI or Gemini) for full AI features; app degrades to heuristic mode without

**Optional infrastructure:**
- Modal account for Python avatar worker deployment
- Tavus account for live video avatar conversations
- Simli account for photo-based live avatar sessions

## Fonts

- Inter (body text) - loaded via `next/font/google`, CSS variable `--font-inter`
- DM Serif Display (headings) - loaded via `next/font/google`, CSS variable `--font-serif`
- Configured in `app/layout.tsx`

---

*Stack analysis: 2026-03-05*

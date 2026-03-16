# External Integrations

**Analysis Date:** 2026-03-05

## APIs & External Services

### LLM Providers

**OpenAI:**
- Purpose: Executive turn generation during live pitch simulation (primary LLM for conversation turns)
- Endpoint: `https://api.openai.com/v1/chat/completions` (raw fetch, no SDK)
- Auth: `OPENAI_API_KEY` env var (Bearer token)
- Model: `OPENAI_MODEL` env var, default `gpt-4.1-mini`
- Settings: temperature 0.35, max_tokens 400, JSON response format
- Timeout: 5000ms default (configurable per call)
- Implementation: `lib/services/llm.ts` (`requestOpenAI()`)
- Fallback: Falls back to heuristic `simulateTurn()` in `lib/services/simulation.ts` when unconfigured or on error

**Google Gemini:**
- Purpose: Persona generation from executive sources AND coaching suggestions post-session
- Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={apiKey}` (raw fetch)
- Auth: `GEMINI_API_KEY` env var (query parameter)
- Model: `GEMINI_MODEL` env var, default `gemini-2.0-flash`
- Settings: temperature 0.2 (persona) / 0.35 (suggestions), JSON response MIME type
- Timeout: 6500ms default for persona, 7000ms for suggestions, 1200ms for coaching hints
- Implementation: `lib/services/llm.ts` (`requestGemini()`, `requestStructuredJson()`), `lib/services/suggestions.ts` (`requestGeminiSuggestions()`)
- Fallback: Heuristic persona synthesis via `lib/services/persona.ts`, heuristic suggestions via `heuristicSuggestion()` in `lib/services/suggestions.ts`
- Note: `requestStructuredJson()` currently routes exclusively to Gemini (not OpenAI)

**LLM Priority for turn generation:** OpenAI is preferred over Gemini. If `OPENAI_API_KEY` is set, OpenAI is used. If only `GEMINI_API_KEY` is set, Gemini is used. If neither, heuristic fallback. See `lib/services/llm.ts` lines 790-798.

### Search & Discovery

**DuckDuckGo (HTML scraping):**
- Purpose: Discover public sources about an executive (interviews, articles, talks)
- Endpoint: `https://duckduckgo.com/html/?q={query}` (HTML scraping, no API key)
- Auth: None (public HTML endpoint)
- Implementation: `lib/services/discovery.ts` (`searchDuckDuckGo()`)
- Runs 3 parallel queries per executive (interview, strategy talk, leadership post)

**Perplexity AI (optional):**
- Purpose: AI-powered source discovery for executives
- Endpoint: `https://api.perplexity.ai/chat/completions`
- Auth: `PERPLEXITY_API_KEY` or `PPLX_API_KEY` (Bearer token)
- Model: `PERPLEXITY_MODEL` env var, default `sonar`
- Implementation: `lib/services/discovery.ts` (`searchPerplexity()`)
- Returns structured JSON with source URLs, titles, and types

**Exa Search (optional):**
- Purpose: Semantic search for executive sources AND LinkedIn content extraction for ingestion
- Endpoint: `https://api.exa.ai/search`
- Auth: `EXA_API_KEY` (x-api-key header)
- Implementation: `lib/services/discovery.ts` (`searchExa()`), `lib/services/ingestion.ts` (`fetchLinkedInViaExa()`)
- Also used as a LinkedIn content extraction fallback when direct fetch fails

### Content Extraction

**Jina Reader (free):**
- Purpose: Fallback content extraction when direct fetch yields insufficient text
- Endpoint: `https://r.jina.ai/http://{url}` (no API key)
- Auth: None
- Implementation: `lib/services/ingestion.ts` (`fetchViaJinaReader()`)
- Preferred for YouTube and Instagram URLs (JINA_FIRST_DOMAIN_HINTS)

**Direct Fetch:**
- Purpose: Primary method for extracting text from discovered source URLs
- Implementation: `lib/services/ingestion.ts` (`fetchPage()`)
- Custom HTML parsing (strips scripts, styles, entities)
- Falls back to Jina Reader if extracted text < 450 chars
- LinkedIn URLs fall back to Exa, then Jina Reader

### Avatar & Live Call Providers

**Tavus CVI (optional):**
- Purpose: Live video avatar conversations with AI-generated executive personas
- Base URL: `TAVUS_BASE_URL` env var, default `https://tavusapi.com`
- API: REST v2 endpoints (`/v2/conversations`, `/v2/personas`, `/v2/replicas`)
- Auth: `TAVUS_API_KEY` (x-api-key header)
- Config vars: `TAVUS_API_KEY`, `TAVUS_REPLICA_ID`, `TAVUS_PERSONA_ID`, `TAVUS_BASE_URL`, `TAVUS_CALLBACK_URL`, `TAVUS_WEBHOOK_TOKEN`
- Implementation: `lib/services/tavus.ts`
- Features: Ephemeral persona creation, replica resolution, conversation lifecycle
- Supports BYOK (Bring Your Own Key) via runtime overrides

**Simli (optional):**
- Purpose: Photo-based live avatar sessions using preset face IDs
- Endpoint: `https://api.simli.ai/startE2ESession`
- Auth: `SIMLI_API_KEY` (passed in request body, not header)
- Implementation: `lib/services/simli.ts`
- Features: 6 preset face options, deterministic face selection per session ID

**Avatar Clip Endpoint (optional, self-hosted):**
- Purpose: Per-turn avatar video clip generation (static image + TTS)
- Endpoint: `AVATAR_CLIP_ENDPOINT` env var (or legacy `MODAL_AVATAR_ENDPOINT`)
- Auth: `AVATAR_CLIP_TOKEN` or `MODAL_AVATAR_TOKEN` (Bearer token)
- Implementation: `lib/services/avatar-worker.ts` (`generateAvatarClip()`)
- Python worker: `modal/avatar_worker.py` (Modal serverless, uses ffmpeg + espeak-ng)
- Returns `clip_data_url` (base64 data URL) or `clip_url`

**HeyGen (listed but unused):**
- `HEYGEN_API_KEY` listed in `.env.example` but no implementation found in codebase

## Data Storage

### Databases

**Supabase/Postgres (production):**
- Connection: `SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL`
- Client: `@supabase/supabase-js` v2.98.0
- Auth key priority: `SUPABASE_SERVICE_ROLE_KEY` > `SUPABASE_SECRET_KEY` > `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- Client configuration: `lib/store/supabase-client.ts` (singleton, no session persistence, no auto-refresh)
- Schema: `supabase/schema.sql` (10 tables, 11 indexes, 1 stored function)
- Repository: `lib/store/supabase-repository.ts`

**Tables:**
| Table | Purpose |
|-------|---------|
| `executives` | Target executive profiles |
| `executive_sources` | Discovered and ingested web sources |
| `executive_personas` | AI-generated behavioral personas (versioned) |
| `executive_images` | Executive portrait image candidates |
| `pitch_sessions` | Practice session records (30-day expiry, pin to retain) |
| `session_events` | Turn-by-turn event log |
| `session_reports` | Post-session scoring and findings |
| `session_transcript_segments` | Timestamped transcript lines |
| `session_analytics` | Derived analytics time series |
| `session_suggestions` | AI coaching suggestions |

**File-based JSON (demo/offline):**
- File: `.data/highstakes.json`
- Implementation: `lib/store/db.ts` (read/write with write lock queue), `lib/store/file-repository.ts`
- Automatic fallback when Supabase is not configured
- Same data model as Postgres (uses `DatabaseModel` type from `lib/types/domain.ts`)

**Dual-backend pattern:**
- Entry point: `lib/store/repository.ts`
- Runtime check: `hasSupabaseConfigured()` from `lib/store/supabase-client.ts`
- Every repository function dispatches to either `supabase-repository.ts` or `file-repository.ts`
- Transparent to callers; same interface regardless of backend

### File Storage

- Local filesystem only (`.data/` directory for JSON backend)
- No cloud file/blob storage (S3, GCS, etc.)
- Executive images are stored as URLs (external) not uploaded files

### Caching

- None (no Redis, no in-memory cache library)
- Supabase client is singleton-cached in memory (`lib/store/supabase-client.ts`)

## Authentication & Identity

**Auth Provider:**
- None (no user authentication system)
- All sessions use `"local_user"` or `"anon"` as user ID
- No login, registration, or session management
- Supabase is used purely as a data store (not using Supabase Auth)
- Tavus webhook uses a simple shared token (`TAVUS_WEBHOOK_TOKEN`) for verification

## Monitoring & Observability

**Error Tracking:**
- None (no Sentry, Datadog, etc.)

**Logs:**
- `console.log`, `console.warn`, `console.error` throughout
- Debug logging gated on `process.env.NODE_ENV !== "production"` in LLM services
- Prefixed log patterns: `[llm]`, `[tavus]`, `[simli]`, `[suggestions]`

## CI/CD & Deployment

**Hosting:**
- Not explicitly configured in the repo
- Compatible with Vercel, any Node.js hosting, or self-hosted
- `.playwright-mcp` directory present (suggests Playwright MCP testing was used)

**CI Pipeline:**
- None detected (no `.github/workflows/`, no `Jenkinsfile`, no CI config files)

**Modal Deployment (avatar worker):**
- `modal/avatar_worker.py` deploys to Modal serverless platform
- Container config: Debian slim, Python 3.11, ffmpeg, espeak-ng
- Scaling: min 1, max 3 containers, max 6 concurrent inputs

## Environment Configuration

**Required env vars (minimum viable):**
- None strictly required (app runs with file-based storage and heuristic AI)

**Required for full features:**
- `SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Persistent database
- `OPENAI_API_KEY` - LLM-powered executive turns
- `GEMINI_API_KEY` - Persona generation and coaching suggestions

**Optional service keys:**
- `TAVUS_API_KEY` - Live video avatar calls
- `SIMLI_API_KEY` - Photo-based avatar sessions
- `PERPLEXITY_API_KEY` / `PPLX_API_KEY` - Enhanced source discovery
- `EXA_API_KEY` - Semantic search and LinkedIn extraction
- `AVATAR_CLIP_ENDPOINT` + `AVATAR_CLIP_TOKEN` - Per-turn clip generation
- `HEYGEN_API_KEY` - Listed but unused

**Secrets location:**
- `.env.local` (gitignored)
- `.env.example` provides template with all variable names

## Webhooks & Callbacks

**Incoming:**
- `POST /api/webhooks/tavus` - Tavus sends `application.transcription_ready` events after a conversation ends
  - Route: `app/api/webhooks/tavus/route.ts`
  - Auth: Query parameter `?token={TAVUS_WEBHOOK_TOKEN}`
  - Identifies session via `?session_id=` query param or by looking up `conversation_id` in the database
  - Extracts transcript lines and creates events + transcript segments
  - Deduplication: checks for existing `call_transcript_imported` events

**Outgoing:**
- Tavus callback URL: Configured via `TAVUS_CALLBACK_URL` or `PUBLIC_BASE_URL`
  - Set when creating a Tavus conversation: `callback_url` parameter
  - Points to `/api/webhooks/tavus?session_id={id}&token={token}`

**Maintenance:**
- `POST /api/maintenance/cleanup` - Deletes expired sessions (30-day retention, pinned sessions exempt)
  - Route: `app/api/maintenance/cleanup/route.ts`
  - No auth protection; intended to be called by cron job or manual trigger

## Integration Resilience Pattern

All external service integrations follow a consistent graceful degradation pattern:

1. **Feature detection**: `has{Service}Configured()` checks env vars at runtime
2. **Timeout protection**: AbortController with configurable timeout (1200ms - 20000ms)
3. **Heuristic fallback**: Every AI-powered feature has a deterministic fallback path
4. **JSON validation**: Zod schemas validate all LLM responses before use
5. **Error swallowing**: API failures return `null`, callers fall through to heuristic

This means the app can run with zero API keys configured (demo mode with file storage + heuristic AI).

---

*Integration audit: 2026-03-05*

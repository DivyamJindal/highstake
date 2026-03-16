# Codebase Concerns

**Analysis Date:** 2026-03-05

## Tech Debt

**Duplicated Repository Dispatch Layer:**
- Issue: Every function in `lib/store/repository.ts` is a mechanical `if (isSupabaseEnabled()) return supabase...; return file...;` wrapper (23 functions, ~214 lines of pure dispatch). Adding a new data operation requires touching three files: `repository.ts`, `supabase-repository.ts`, and `file-repository.ts`.
- Files: `lib/store/repository.ts`, `lib/store/supabase-repository.ts`, `lib/store/file-repository.ts`
- Impact: Tripling the surface area for every data access change. High risk of repository implementations drifting out of sync (e.g., the file repository uses `DEFAULT_USER_ID = "local_user"` while Supabase uses `"single_user"`).
- Fix approach: Define a `Repository` interface and use a factory function that returns one concrete implementation. Eliminate the per-function dispatch.

**Non-Transactional Delete-Then-Insert in Supabase:**
- Issue: `replaceExecutiveImages`, `saveReport`, `saveSessionAnalytics` in `lib/store/supabase-repository.ts` perform a `.delete()` followed by `.insert()` as two separate operations. If the insert fails after the delete succeeds, data is lost.
- Files: `lib/store/supabase-repository.ts` (lines ~527-567, ~765-796, ~906-934)
- Impact: Silent data loss on transient Supabase errors during the insert phase.
- Fix approach: Use Supabase RPC or a Postgres function wrapping both operations in a single transaction. Alternatively, use upsert where schema allows it.

**File-Based DB Write Lock is Process-Local:**
- Issue: `lib/store/db.ts` implements write locking via a single in-memory promise chain (`let queue: Promise<void> = Promise.resolve()`). This only serializes writes within a single Node.js process. In serverless or multi-worker deployments, concurrent writes to `.data/highstakes.json` will corrupt data.
- Files: `lib/store/db.ts` (lines 21, 51-69)
- Impact: Data corruption in any multi-process deployment of the file backend.
- Fix approach: Use file-level advisory locking (e.g., `proper-lockfile`) or accept that the file backend is strictly single-process/development only and document this constraint.

**Duplicated `parseJsonObject` Function:**
- Issue: Both `lib/services/llm.ts` and `lib/services/suggestions.ts` contain identical `parseJsonObject` implementations for stripping markdown fences and extracting JSON from LLM responses.
- Files: `lib/services/llm.ts` (lines 57-74), `lib/services/suggestions.ts` (lines 127-144)
- Impact: Bug fixes in JSON parsing must be applied in two places.
- Fix approach: Extract to `lib/utils/json.ts` and import from both services.

**Duplicated URL Canonicalization:**
- Issue: `canonicalizeUrl` in `lib/services/discovery.ts` and `canonicalizeSourceUrl` in `lib/services/ingestion.ts` perform nearly identical URL normalization but maintain separate blocked-param lists. The discovery version blocks `source` param; the ingestion version blocks `trk`, `rcm`, `originalSubdomain` instead.
- Files: `lib/services/discovery.ts` (lines 140-187), `lib/services/ingestion.ts` (lines 157-188)
- Impact: Inconsistent URL normalization between discovery and ingestion can cause duplicate sources or failed deduplication.
- Fix approach: Consolidate into a single `canonicalizeUrl` in `lib/utils/url.ts` with a merged superset of blocked params.

**`requestStructuredJson` Only Routes to Gemini:**
- Issue: The abstraction `requestStructuredJson` in `lib/services/llm.ts` (line 228-235) was seemingly intended to be provider-agnostic but hardcodes `return requestGemini(input)`. Persona generation always goes through Gemini even when OpenAI is configured.
- Files: `lib/services/llm.ts` (lines 228-235)
- Impact: Persona LLM generation cannot leverage OpenAI even if configured. The "turn generation" path correctly uses OpenAI as primary, but persona does not.
- Fix approach: Either rename to `requestGeminiJson` for clarity, or implement actual provider selection logic mirroring the turn generation path.

**Schema Drift Workaround in Session Creation:**
- Issue: `createSession` in `lib/store/supabase-repository.ts` (lines 629-641) catches "schema cache" errors and retries without `scenario_type` and `user_role` columns. This is a brittle workaround for schema migration timing.
- Files: `lib/store/supabase-repository.ts` (lines 629-641)
- Impact: If schema cache issues persist, sessions are silently created without scenario metadata. No alerting or logging of this fallback.
- Fix approach: Run `ALTER TABLE` migrations before deploying code that depends on new columns. Remove the retry fallback once column presence is guaranteed.

## Known Bugs

**File Repository `withWriteLock` Fails on `undefined` Return:**
- Symptoms: If a write operation legitimately returns `undefined` (e.g., `updateSession` when session not found), `withWriteLock` throws `"Write operation produced no result"` instead of returning `undefined`.
- Files: `lib/store/db.ts` (lines 64-66)
- Trigger: Call `updateSession` or `updateSource` with a non-existent ID when using file backend.
- Workaround: The file-repository `updateSession` and `updateSource` both early-return `undefined` inside the lock callback, triggering the throw. Currently masked because callers check session existence first.

**`findSessionIdByConversationId` Scans All Events (Supabase):**
- Symptoms: The Supabase implementation fetches the last 250 `call_started` events and filters in application code rather than using a database query filter on `payload_json->>'conversationId'`.
- Files: `lib/store/supabase-repository.ts` (lines 1033-1056)
- Trigger: Any Tavus webhook callback when there are many sessions.
- Workaround: Current limit of 250 rows prevents runaway, but as usage grows this will miss older sessions and return incorrect results.

**DuckDuckGo HTML Scraping is Fragile:**
- Symptoms: `parseSearchHtml` in `lib/services/discovery.ts` uses a regex to extract `<a class="result__a">` anchors. DuckDuckGo HTML format changes break discovery silently (returns empty results, no error).
- Files: `lib/services/discovery.ts` (lines 256-274)
- Trigger: DuckDuckGo changes their HTML class names or structure.
- Workaround: Perplexity and Exa providers serve as fallbacks when configured.

## Security Considerations

**No Authentication on Any API Route:**
- Risk: All API endpoints (`/api/sessions/*`, `/api/executives/*`, `/api/dashboard`, `/api/maintenance/cleanup`) are completely unauthenticated. Any network-reachable client can create sessions, generate personas, read reports, and delete expired data.
- Files: All files in `app/api/` -- no middleware or auth check exists anywhere.
- Current mitigation: The app uses a hardcoded `DEFAULT_USER_ID` ("single_user" / "local_user") and appears designed as a single-user tool.
- Recommendations: Before multi-user deployment, add authentication middleware (Supabase Auth, NextAuth, or custom JWT). At minimum, add a shared secret/API key for server-to-server routes like `/api/maintenance/cleanup` and `/api/webhooks/tavus`.

**No Supabase Row-Level Security (RLS):**
- Risk: The database schema in `supabase/schema.sql` has no RLS policies. The Supabase client is initialized with the service role key (bypasses RLS). If the anon key is used as fallback (line 14 in `lib/store/supabase-client.ts`), all data is readable/writable by any client.
- Files: `supabase/schema.sql`, `lib/store/supabase-client.ts`
- Current mitigation: Server-side only access via Next.js API routes. The anon key fallback is a risk if ever exposed client-side.
- Recommendations: Enable RLS on all tables. Use the service role key only for server-side operations. Never expose the service role key to the browser.

**Webhook Token Passed via Query Parameter:**
- Risk: The Tavus webhook authentication token is passed as `?token=...` in the URL query string (`app/api/webhooks/tavus/route.ts` line 31). Query parameters are logged in most web server access logs, CDN logs, and browser history.
- Files: `app/api/webhooks/tavus/route.ts` (lines 27-33), `lib/services/tavus.ts` (lines 461-463)
- Current mitigation: The token check is present when `TAVUS_WEBHOOK_TOKEN` is set. If the env var is empty, the webhook is completely open (no auth at all, line 29-30).
- Recommendations: Move token validation to an `Authorization` header or `X-Webhook-Token` header. Make the webhook token required (not optional).

**BYOK Tavus API Key Sent in Request Body:**
- Risk: Users can send their own Tavus API key via the `/api/sessions/[id]/call/start` endpoint. The key is used server-side but a masked hint is stored in events. The key itself transits over HTTPS but is handled in server memory.
- Files: `app/api/sessions/[id]/call/start/route.ts` (lines 157-163, 208-215)
- Current mitigation: Key is not persisted (only a masked 4-char hint is stored). HTTPS protects in transit.
- Recommendations: Consider whether BYOK is needed. If so, validate key format before use and ensure it is not logged anywhere.

**Wildcard Remote Image Pattern:**
- Risk: `next.config.ts` allows remote images from `hostname: "**"` (any hostname). This allows Next.js Image optimization to proxy any external image, which can be abused for SSRF or to proxy malicious content.
- Files: `next.config.ts` (lines 8-13)
- Current mitigation: None.
- Recommendations: Restrict `remotePatterns` to known image sources (executive image providers, Supabase storage, etc.).

**Gemini API Key Exposed in URL:**
- Risk: The Gemini API key is passed as a query parameter in the URL (`?key=${process.env.GEMINI_API_KEY}`) in both `lib/services/llm.ts` (line 84) and `lib/services/suggestions.ts` (line 210). This means the key appears in server-side fetch URLs, which may be logged.
- Files: `lib/services/llm.ts` (line 84), `lib/services/suggestions.ts` (line 210)
- Current mitigation: These are server-side fetches only, not browser-visible.
- Recommendations: This is the standard Gemini REST API pattern, but be aware of server-side URL logging. Consider using the Gemini SDK which handles auth via headers.

**Maintenance Cleanup Route is Unauthenticated:**
- Risk: `POST /api/maintenance/cleanup` deletes expired sessions with no authentication. Anyone can trigger mass deletion.
- Files: `app/api/maintenance/cleanup/route.ts`
- Current mitigation: Only deletes already-expired unpinned sessions (intended behavior), but unauthorized triggering is still undesirable.
- Recommendations: Protect with a cron secret or admin token.

## Performance Bottlenecks

**Dashboard N+1 Query Pattern:**
- Problem: `app/api/dashboard/route.ts` fetches all sessions, then for each session makes 3 parallel queries (`getExecutiveById`, `getReportBySessionId`, `getSessionAnalytics`). With 50 sessions, this is 150+ individual database round-trips.
- Files: `app/api/dashboard/route.ts` (lines 16-39)
- Cause: No batch/join query exists in the repository layer.
- Improvement path: Add a dedicated `getDashboardData()` repository method that uses SQL JOINs (Supabase) or in-memory joining (file backend) to fetch all dashboard data in 1-2 queries.

**Cleanup Runs on Every Session List Request:**
- Problem: Both `GET /api/sessions` and `GET /api/dashboard` call `cleanupExpiredSessions()` synchronously before returning data. This means every page load or poll triggers a full scan and potential deletion.
- Files: `app/api/sessions/route.ts` (line 14), `app/api/dashboard/route.ts` (line 13)
- Cause: No background job or cron; cleanup is piggy-backed on reads.
- Improvement path: Move cleanup to a scheduled cron job (Vercel Cron, Supabase pg_cron, or the dedicated `/api/maintenance/cleanup` endpoint on a timer). Remove from read paths.

**File Backend Reads Entire DB on Every Operation:**
- Problem: Every `readDb()` call in `lib/store/db.ts` reads and parses the entire `.data/highstakes.json` file. As sessions accumulate (with transcript segments, events, analytics), this file grows unbounded.
- Files: `lib/store/db.ts` (lines 32-44)
- Cause: Flat JSON file with no indexing or partitioning.
- Improvement path: Acceptable for dev/demo with small data. For any scale, use Supabase. Consider adding a file size warning if the JSON exceeds 5MB.

**Sequential Source Ingestion:**
- Problem: `ingestExecutiveSources` in `lib/services/ingestion.ts` (line 454) fetches pages sequentially with a `for...of` loop. Each page fetch has a 15-second timeout. Ingesting 8 sources takes up to 2 minutes in the worst case.
- Files: `lib/services/ingestion.ts` (lines 454-558)
- Cause: Sequential loop with no parallelism.
- Improvement path: Use `Promise.allSettled` with a concurrency limiter (e.g., 3-4 parallel fetches) to reduce wall-clock time.

**SSE Artificial Delays:**
- Problem: The live simulation SSE route (`app/api/sessions/[id]/live/route.ts`) introduces 55ms artificial delays between assistant text chunks (line 200-201). Combined with LLM latency, this adds perceptible lag.
- Files: `app/api/sessions/[id]/live/route.ts` (lines 200-201)
- Cause: Intentional animation effect, but 55ms per chunk on multi-sentence responses adds up.
- Improvement path: Reduce to 20-30ms or remove entirely, letting the frontend handle progressive rendering.

## Fragile Areas

**Supabase Row Mapping Layer:**
- Files: `lib/store/supabase-repository.ts` (lines 161-290, all `mapXxx` functions)
- Why fragile: Every database column rename or addition requires updating both the TypeScript row interface and the corresponding map function. There is no code generation or ORM; all mapping is manual. A column name mismatch silently produces `undefined` values.
- Safe modification: When changing schema, update the interface (`XxxRow`), the `mapXxx` function, and any insert/update payloads in the same commit. Run existing tests to verify.
- Test coverage: No tests exist for the Supabase repository layer. All tests use the heuristic services only.

**LLM JSON Parsing Chain:**
- Files: `lib/services/llm.ts` (lines 57-74, 76-150, 156-226), `lib/services/suggestions.ts` (lines 127-144, 195-310)
- Why fragile: LLM responses must be valid JSON matching a Zod schema. Any model behavior change (extra whitespace, different key names, wrapping in arrays) silently falls back to heuristic mode. The fallback chain (parse JSON -> strip markdown fences -> extract first `{...}` block -> validate schema) is defensive but completely opaque when it fails.
- Safe modification: Add structured logging for every fallback step in production (not just dev). Monitor the ratio of LLM vs heuristic responses.
- Test coverage: No integration tests for LLM response parsing. Tests only cover the heuristic paths.

**Webhook Transcript Extraction:**
- Files: `lib/services/tavus.ts` (lines 229-313, `normalizeTranscriptEntries` and `extractTranscriptLines`)
- Why fragile: Tavus webhook payloads have no documented schema guarantee. The extraction code probes multiple possible key names (`transcript`, `messages`, `turns`, `events`), nested structures (`properties.transcript`, `events[].payload.messages`), and role aliases (`user`, `participant`, `human`, `customer`). Any Tavus API change could silently produce empty transcripts.
- Safe modification: Log the raw webhook payload structure (key names, array lengths) alongside extraction results. Add a test with a real Tavus webhook sample payload.
- Test coverage: No tests for `extractTranscriptLines`.

**Session Setup Wizard Component:**
- Files: `app/components/session-setup-wizard.tsx` (1097 lines)
- Why fragile: Largest component file. Manages a multi-step pipeline (discover -> ingest -> persona -> session creation) with complex state transitions. All pipeline state is local React state with no state machine or reducer pattern. Race conditions between pipeline steps are possible if the user clicks rapidly.
- Safe modification: Extract each pipeline step into a separate component or custom hook. Consider using `useReducer` for pipeline state transitions.
- Test coverage: No component tests.

**Simulation Console Component:**
- Files: `app/components/simulation-console.tsx` (900 lines)
- Why fragile: Manages SSE streaming, live call state (Tavus/Simli), media readiness checks, BYOK flow, message list, and report generation in a single component with 20+ `useState` calls. State interdependencies are implicit.
- Safe modification: Extract live call management, media readiness, and SSE streaming into custom hooks. Consider a state machine for the live/manual mode transitions.
- Test coverage: No component tests.

## Scaling Limits

**File Backend:**
- Current capacity: Adequate for 1-5 concurrent users with <100 sessions.
- Limit: JSON file grows linearly with all data (executives, sources, raw text, transcripts, events, reports). At ~500 sessions with transcripts, the file exceeds 50MB and every read/write becomes slow. Process-local write lock breaks with multiple workers.
- Scaling path: Switch to Supabase (production path already implemented).

**Supabase Cleanup Without Cascade:**
- Current capacity: The app-level cleanup in `supabase-repository.ts` only deletes from `pitch_sessions`. Related tables (events, reports, analytics, suggestions, transcript_segments) rely on `ON DELETE CASCADE` in the schema.
- Limit: If cascade is not properly set up (e.g., schema applied partially), orphaned rows accumulate.
- Scaling path: Verify cascade constraints are active. The `cleanup_expired_sessions()` Postgres function handles this correctly if used.

**DuckDuckGo Rate Limiting:**
- Current capacity: Discovery fires 3 parallel DuckDuckGo searches per executive.
- Limit: DuckDuckGo aggressively rate-limits automated requests. At scale, discovery silently returns empty results.
- Scaling path: Prioritize Perplexity and Exa providers. Add retry with exponential backoff for DuckDuckGo.

## Dependencies at Risk

**DuckDuckGo HTML Scraping:**
- Risk: Not an official API. Relies on HTML structure of DuckDuckGo search results page. Can break without notice.
- Impact: Executive discovery produces fewer or zero results when DuckDuckGo changes HTML.
- Migration plan: Already has Perplexity and Exa as alternate providers. Make Exa or Perplexity the primary provider and DuckDuckGo the fallback.

**Jina Reader (`r.jina.ai`):**
- Risk: Free third-party URL-to-text extraction service. No SLA, rate limits unclear, service may shut down.
- Impact: Source ingestion fails for YouTube, Instagram, and as a fallback for failed direct fetches.
- Migration plan: Use Exa's content extraction (`contents: { text: true }`) which is already partially implemented. Add a self-hosted extraction fallback (e.g., Mozilla Readability).

## Missing Critical Features

**No User Authentication:**
- Problem: The entire app operates as a single implicit user. There is no login, registration, or user identification.
- Blocks: Multi-user deployment, data isolation, user-specific sessions, access control.

**No Rate Limiting:**
- Problem: No rate limiting on any API endpoint. LLM-backed endpoints (`/api/sessions/[id]/live`, `/api/executives/[id]/persona/generate`, `/api/sessions/[id]/suggestions/generate`) can be called repeatedly, consuming API credits (OpenAI, Gemini, Tavus, Simli) without bounds.
- Blocks: Safe public deployment, cost control.

**No Error Monitoring:**
- Problem: No error tracking service (Sentry, Datadog, etc.). LLM failures silently fall back to heuristic mode. Webhook failures produce 200 responses with `"ignored"` status. Failed ingestions are only tracked in source metadata.
- Blocks: Operational visibility into production failures.

## Test Coverage Gaps

**No Tests for API Routes:**
- What's not tested: All 17+ API route handlers in `app/api/`.
- Files: `app/api/sessions/route.ts`, `app/api/sessions/[id]/live/route.ts`, `app/api/webhooks/tavus/route.ts`, and all others.
- Risk: Route-level bugs (incorrect status codes, missing validation, error handling) go undetected.
- Priority: High

**No Tests for Repository Layer:**
- What's not tested: Both `lib/store/supabase-repository.ts` and `lib/store/file-repository.ts` have zero test coverage. The Supabase row mapping functions are untested.
- Files: `lib/store/supabase-repository.ts`, `lib/store/file-repository.ts`, `lib/store/db.ts`
- Risk: Column mapping errors, data corruption in write operations, and edge cases in cleanup/expiry logic go undetected.
- Priority: High

**No Tests for LLM Integration:**
- What's not tested: `lib/services/llm.ts` (persona generation, turn generation, coaching hints), `lib/services/suggestions.ts` (Gemini suggestions). The JSON parsing/normalization pipeline that converts raw LLM output to typed domain objects has no tests.
- Files: `lib/services/llm.ts`, `lib/services/suggestions.ts`
- Risk: LLM response format changes silently fall back to heuristic mode with no test to catch the regression.
- Priority: Medium

**No Tests for Ingestion:**
- What's not tested: `lib/services/ingestion.ts` -- page fetching, Jina Reader fallback, LinkedIn via Exa, text extraction, retry logic.
- Files: `lib/services/ingestion.ts`
- Risk: External service changes (Jina, Exa) break ingestion silently.
- Priority: Medium

**No Tests for Tavus Integration:**
- What's not tested: `lib/services/tavus.ts` -- conversation creation, ephemeral persona creation, transcript extraction from webhook payloads.
- Files: `lib/services/tavus.ts`
- Risk: Tavus API changes break live call and transcript import with no test coverage.
- Priority: Medium

**No Frontend Component Tests:**
- What's not tested: `app/components/simulation-console.tsx` (900 lines), `app/components/session-setup-wizard.tsx` (1097 lines), `app/components/report-dashboard.tsx` (494 lines).
- Files: All files in `app/components/`
- Risk: UI regressions, broken state transitions, and SSE parsing errors go undetected.
- Priority: Low (given the app is primarily a backend/service-heavy application)

**Existing Test Coverage is Shallow:**
- What's not tested: The existing scoring test (`tests/scoring.test.ts`, 43 lines) only verifies scores are within 0-100 bounds with a single 2-event scenario. No edge cases (empty events, many interrupts, persona with full profile, etc.).
- Files: `tests/scoring.test.ts`
- Risk: Scoring regressions with realistic session data go undetected.
- Priority: Medium

---

*Concerns audit: 2026-03-05*

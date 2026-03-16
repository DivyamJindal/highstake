# Coding Conventions

**Analysis Date:** 2026-03-05

## Naming Patterns

**Files:**
- Use `kebab-case.ts` for all files: `avatar-worker.ts`, `file-repository.ts`, `supabase-client.ts`
- React components use `kebab-case.tsx`: `pin-session-button.tsx`, `session-setup-wizard.tsx`, `simulation-console.tsx`
- Type definition files: `domain.ts`, `api.ts` in `lib/types/`
- Test files: `{module-name}.test.ts` in `tests/`

**Functions:**
- Use `camelCase` for all functions: `simulateTurn`, `generateReport`, `buildDynamicFindings`
- Prefix boolean checkers with `has` or `is`: `hasSupabaseConfigured()`, `hasGeminiConfigured()`, `hasOpenAIConfigured()`, `isSupabaseEnabled()`, `isPersonaSourceExcluded()`
- Prefix builder/factory functions with `build`, `create`, `generate`, or `synthesize`: `buildExecutiveResponse()`, `createId()`, `generateReport()`, `synthesizePersonaProfile()`
- Internal helpers are private (not exported) and use `camelCase`: `clampScore()`, `vaguenessScore()`, `normalizePressure()`

**Variables:**
- Use `camelCase` for variables: `pressureLevel`, `quantifiedRatio`, `vagueCount`
- Use `UPPER_SNAKE_CASE` for module-level constants: `VAGUE_PATTERNS`, `STOP_WORDS`, `RISK_LOW`, `OPENINGS_BY_STYLE`, `RESPONSE_TEMPLATES`
- Environment variable reads use uppercase: `process.env.GEMINI_API_KEY`, `process.env.OPENAI_MODEL`

**Types/Interfaces:**
- Use `PascalCase` for all types and interfaces: `ExecutivePersona`, `SessionEvent`, `SimulationOutput`
- Union types use `PascalCase`: `SourceType`, `SessionStatus`, `EventType`, `ScenarioType`
- Zod schemas use `camelCase` with `Schema` suffix: `createSessionSchema`, `simulateTurnSchema`, `discoverExecutiveSchema`

**ID Conventions:**
- Entity IDs are prefixed strings: `exec_`, `src_`, `sess_`, `evt_`, `p_` via `createId(prefix)` in `lib/utils/id.ts`

## Code Style

**Formatting:**
- No Prettier config detected; formatting is enforced via ESLint only
- 2-space indentation (inferred from all source files)
- Double quotes for strings (consistent across all `.ts` and `.tsx` files)
- Trailing commas in multiline constructs
- Semicolons at end of statements

**Linting:**
- ESLint via `eslint-config-next` (v15.2.1)
- No custom ESLint config file detected; uses Next.js defaults
- Run: `npm run lint`

**TypeScript:**
- Strict mode enabled in `tsconfig.json`
- `allowJs: false` -- all source must be TypeScript
- Target: ES2022
- Module resolution: bundler
- No `any` types observed in source; `unknown` is used for untyped external data with runtime validation

## Import Organization

**Order:**
1. Node built-ins (e.g., `import { randomUUID } from "crypto"`)
2. Third-party packages (`next`, `next/server`, `zod`, `@supabase/supabase-js`, `vitest`)
3. Internal `@/lib/types/` (domain types, API schemas)
4. Internal `@/lib/services/` (service modules)
5. Internal `@/lib/store/` (repository layer)
6. Internal `@/lib/utils/` (utility functions)

**Path Aliases:**
- Single alias: `@/*` maps to project root (`./`) -- defined in `tsconfig.json` and `vitest.config.ts`
- Use `@/lib/services/scoring` not `../../lib/services/scoring`

**Import Style:**
- Named imports only; no default imports from internal modules
- Example: `import { generateReport } from "@/lib/services/scoring"`
- Destructured multi-imports on a single line when <= 3 items, multiline when > 3:
```typescript
import {
  createEvent,
  getSessionWithContext,
  listEventsForSession,
  saveTranscriptSegments,
  updateSession
} from "@/lib/store/repository";
```

## Error Handling

**API Routes Pattern:**
- Parse request body with `.catch(() => null)` for JSON parse safety
- Validate with Zod `.safeParse()`, return `badRequest()` on failure
- Check entity existence, return `notFound()` on missing
- Use `@/lib/utils/http.ts` helpers: `badRequest(message, details?)` and `notFound(message)`
- Return `NextResponse.json()` for success

Example (canonical pattern from `app/api/sessions/route.ts`):
```typescript
const payload = await request.json().catch(() => null);
const parsed = createSessionSchema.safeParse(payload);
if (!parsed.success) {
  return badRequest("Invalid request payload", parsed.error.flatten());
}
const executive = await getExecutiveById(parsed.data.executiveId);
if (!executive) {
  return notFound("Executive not found");
}
```

**Service Layer Pattern:**
- Functions return `null` on external API failures (LLM, Simli) rather than throwing
- Heuristic fallbacks are always provided when LLM calls fail
- Debug logging via `console.warn` with bracketed prefix: `[llm]`, `[suggestions]`
- Debug logs suppressed in production: `if (process.env.NODE_ENV === "production") return;`
- AbortController + setTimeout for all external HTTP calls with configurable `timeoutMs`

**Error Propagation:**
- Services that wrap external APIs return `null` on failure; callers fall back to heuristic
- Repository layer throws on critical failures (database unavailable)
- `reporting.ts` throws with descriptive message: `throw new Error("Failed to generate session report artifacts")`

## Logging

**Framework:** `console.warn` for debug/diagnostics, no logging framework

**Patterns:**
- Use bracketed module prefix: `[llm]`, `[suggestions]`
- Guard production logs: `if (process.env.NODE_ENV === "production") return;`
- Include context: `debugLlm("gemini_http_error", \`${response.status} ${raw.slice(0, 240)}\`)`
- No `console.log` in production code; use `console.warn` for debug traces

## Comments

**When to Comment:**
- Section dividers using `// --- Section Name ---` for multi-section files (see `lib/services/scoring.ts`)
- Test file section dividers using `// --- description ---` with box-drawing chars in some files
- Inline comments for non-obvious logic: `// Name not on persona type; templates degrade gracefully`
- No JSDoc/TSDoc usage; types serve as documentation

**Section Divider Style:**
```typescript
// --- Text analysis helpers ---
// --- Dynamic findings ---
// --- Main report generation ---
```

## Function Design

**Size:**
- Service functions are typically 20-80 lines
- Complex orchestration functions (e.g., `generateExecutiveTurn` in `lib/services/llm.ts`) can reach 100+ lines
- Helper functions are kept short (< 20 lines)

**Parameters:**
- Use a single object parameter for functions with 3+ arguments:
```typescript
export function generateReport(input: {
  session: PitchSession;
  events: SessionEvent[];
  persona?: ExecutivePersona;
}): Omit<SessionReport, "id" | "generatedAt">
```
- Optional fields use `?` in the parameter type, not separate overloads
- Destructure at call site, not in parameter list

**Return Values:**
- Use explicit return types on all exported functions
- Use `Omit<T, "id" | "generatedAt">` pattern for returns that exclude auto-generated fields
- Async functions return `Promise<T>` with explicit type
- Functions that may fail to find data return `T | undefined` (repository) or `T | null` (LLM services)

## Module Design

**Exports:**
- Export only the public API; keep helpers private (no `export` keyword)
- One primary function per service file plus supporting exported utilities
- Example: `lib/services/persona.ts` exports `synthesizePersonaProfile` and `computePersonaEvidenceStats`

**Barrel Files:**
- No barrel files (`index.ts`) are used
- Import directly from the specific file: `@/lib/services/scoring`

**Repository Pattern:**
- `lib/store/repository.ts` is the single entry point for all data access
- Each function dispatches to `supabase-repository.ts` or `file-repository.ts` based on `isSupabaseEnabled()`
- Both backend implementations have identical function signatures

## API Route Conventions

**File Location:**
- `app/api/{resource}/route.ts` for collection endpoints
- `app/api/{resource}/[id]/route.ts` for single resource
- `app/api/{resource}/[id]/{action}/route.ts` for actions

**Runtime:**
- Every route exports `export const runtime = "nodejs"` at the top

**Route Context Type:**
- Define locally in each route file: `type RouteContext = { params: Promise<{ id: string }> }`
- Await params: `const { id } = await context.params`

**Response Format:**
- Wrap responses in descriptive objects: `{ sessions }`, `{ executiveId, discoveredSources, diagnostics }`
- Never return raw arrays

## Component Conventions

**Client Components:**
- Mark with `"use client"` directive at top of file
- Define `Props` interface locally (not exported)
- Return type: `React.ReactNode`
- Use `useState`, `useTransition`, `useRouter` from React/Next.js
- Inline styles for one-off styling, CSS classes for reusable patterns

**Server Components:**
- Default (no directive needed)
- Pages are async functions that fetch data server-side

## Zod Validation

**Schema Location:**
- All API request schemas in `lib/types/api.ts`
- Internal schemas (e.g., LLM response parsing) colocated with service files

**Naming:**
- `{action}{Entity}Schema`: `createSessionSchema`, `simulateTurnSchema`, `discoverExecutiveSchema`
- Relaxed/fallback schemas prefixed: `relaxedGeminiSuggestionSchema`

**Validation Pattern:**
- `.safeParse()` for request validation (never `.parse()` in API routes)
- `.min()`, `.max()` constraints on all string/number/array fields
- Optional fields use `.optional().or(z.literal(""))` for empty string tolerance

## Shared Constants

**Location:** `lib/utils/text.ts` for text analysis constants shared across services

**Pattern:**
- Export constants that multiple services consume: `VAGUE_PATTERNS`, `containsQuantSignal`
- Import from shared location, never duplicate:
```typescript
import { containsQuantSignal, VAGUE_PATTERNS } from "@/lib/utils/text";
```

---

*Convention analysis: 2026-03-05*

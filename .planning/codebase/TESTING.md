# Testing Patterns

**Analysis Date:** 2026-03-05

## Test Framework

**Runner:**
- Vitest 3.0.8
- Config: `vitest.config.ts`
- Environment: `node`

**Assertion Library:**
- Vitest built-in `expect` (chai-compatible)

**Run Commands:**
```bash
npm test                              # Run all tests (vitest run)
npx vitest run tests/persona.test.ts  # Run a single test file
npx vitest                            # Watch mode (interactive)
npx vitest run --coverage             # Coverage (if configured)
```

## Test File Organization

**Location:**
- All test files in top-level `tests/` directory (not colocated with source)

**Naming:**
- `{service-name}.test.ts` -- matches the service file name in `lib/services/`

**Current test files:**
```
tests/
  discovery.test.ts          # Tests dedupeAndRankDiscoveredSources
  opening-prompt.test.ts     # Tests buildExecutiveGreeting, buildExecutiveOpeningPrompt
  persona.test.ts            # Tests synthesizePersonaProfile, computePersonaEvidenceStats
  pre-meeting-brief.test.ts  # Integration-level persona pipeline tests
  scoring.test.ts            # Tests generateReport
  simli.test.ts              # Tests Simli session/token resolution, config detection
  simulation.test.ts         # Tests simulateTurn pressure/objection mechanics
```

## Test Structure

**Suite Organization:**
- Use `describe` blocks per exported function
- Use `it` blocks per behavior (not `test`)
- Import `describe`, `expect`, `it` from `"vitest"` explicitly (not globals)
- Section dividers between `describe` blocks in multi-function files

```typescript
import { describe, expect, it } from "vitest";
import { generateReport } from "@/lib/services/scoring";
import { PitchSession, SessionEvent } from "@/lib/types/domain";

describe("generateReport", () => {
  it("returns scores in expected bounds", () => {
    // arrange
    const events: SessionEvent[] = [/* ... */];
    // act
    const report = generateReport({ session, events });
    // assert
    expect(report.scores.executiveReadiness).toBeGreaterThanOrEqual(0);
    expect(report.scores.executiveReadiness).toBeLessThanOrEqual(100);
  });
});
```

**Multi-function file pattern** (from `tests/persona.test.ts`):
```typescript
describe("synthesizePersonaProfile", () => {
  it("builds profile with priorities and citations", () => { /* ... */ });
  it("infers low risk tolerance from risk-averse corpus", () => { /* ... */ });
  // ...
});

// --- section divider ---

describe("computePersonaEvidenceStats", () => {
  it("enters degraded mode with <3 sources", () => { /* ... */ });
  // ...
});
```

**Patterns:**
- No `beforeEach`/`afterEach` in most test files (tests are self-contained)
- Exception: `simli.test.ts` uses `beforeEach`/`afterEach` for env var stubbing and mock cleanup
- No shared test utilities file; fixture data is defined inline per test file
- Factory helper functions are defined at the top of files that need them (e.g., `makeExec()`, `makeSources()` in `pre-meeting-brief.test.ts`)

## Mocking

**Framework:** Vitest built-in (`vi`)

**Patterns:**

Environment variable mocking (from `tests/simli.test.ts`):
```typescript
import { afterEach, beforeEach, vi } from "vitest";

beforeEach(() => {
  vi.stubEnv("SIMLI_API_KEY", "sk_test_123");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
```

Global fetch mocking (from `tests/simli.test.ts`):
```typescript
vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
  new Response(
    JSON.stringify({ session_token: "tok_snake", session_id: "sid_1" }),
    { status: 200 }
  )
);

const result = await createSimliSession(baseInput);
expect(result.sessionToken).toBe("tok_snake");
```

Verifying request body sent by fetch:
```typescript
const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
  new Response(JSON.stringify({ session_token: "tok", session_id: "sid" }), { status: 200 })
);

await createSimliSession(baseInput);

const call = fetchSpy.mock.calls[0];
const body = JSON.parse(call[1]!.body as string);
expect(body.apiKey).toBe("sk_test_key");
```

**What to Mock:**
- External HTTP calls (`fetch`) when testing services that call third-party APIs
- Environment variables (`vi.stubEnv`) when testing config-dependent behavior

**What NOT to Mock:**
- Internal service functions -- test them directly with real inputs
- Domain types -- construct real objects inline
- Pure computation functions (scoring, simulation, persona synthesis) -- these are tested with real logic, no mocks

## Fixtures and Factories

**Test Data:**
- Inline fixture objects defined at the top of each test file
- Full domain objects constructed manually (no shared fixture library)

Inline fixture pattern (from `tests/scoring.test.ts`):
```typescript
const session: PitchSession = {
  id: "sess_1",
  userId: "u_1",
  executiveId: "exec_1",
  contextText: "Pitching enterprise AI rollout",
  status: "running",
  pressureLevel: 2,
  isPinned: false,
  expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};
```

Factory helper pattern (from `tests/pre-meeting-brief.test.ts`):
```typescript
function makeExec(name: string, company: string): Executive {
  return {
    id: `exec_${name.replace(/\s/g, "_").toLowerCase()}`,
    name,
    company,
    createdAt: new Date().toISOString(),
    createdBy: "local"
  };
}

function makeSources(
  execId: string,
  texts: string[],
  sourceType: "article" | "interview" | "talk" = "article"
): ExecutiveSource[] {
  return texts.map((text, i) => ({
    id: `src_${execId}_${i}`,
    executiveId: execId,
    url: `https://example.com/${execId}/${i}`,
    sourceType,
    status: "ingested" as const,
    rawText: text,
    metadata: { discoveredBy: "auto" as const, qualityScore: 0.8 }
  }));
}
```

**Location:**
- No dedicated fixtures directory
- All test data defined inline in test files or via local factory functions

## Coverage

**Requirements:** None enforced (no coverage config in `vitest.config.ts`)

**View Coverage:**
```bash
npx vitest run --coverage
```

Note: `@vitest/coverage-v8` or `@vitest/coverage-istanbul` is not installed as a dependency. Coverage will require installing a provider first.

## Test Types

**Unit Tests:**
- All existing tests are unit tests targeting service-layer functions
- Test pure logic: scoring formulas, persona inference, simulation pressure mechanics, token resolution
- No database or network calls in unit tests (services under test are pure functions or mocked)

**Integration Tests:**
- `tests/pre-meeting-brief.test.ts` acts as a lightweight integration test
- Tests the full persona synthesis pipeline end-to-end with multiple executives and corpus inputs
- Validates that different inputs produce meaningfully different outputs

**E2E Tests:**
- Not present
- No Playwright, Cypress, or similar framework configured

**API Route Tests:**
- Not present
- API routes are not tested directly; their logic delegates to tested services

## Common Patterns

**Async Testing:**
```typescript
it("succeeds with snake_case response", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(
      JSON.stringify({ session_token: "tok_snake", session_id: "sid_1" }),
      { status: 200 }
    )
  );

  const result = await createSimliSession(baseInput);
  expect(result.sessionToken).toBe("tok_snake");
});
```

**Error Testing:**
```typescript
it("throws when SIMLI_API_KEY is missing", async () => {
  vi.stubEnv("SIMLI_API_KEY", "");
  await expect(createSimliSession(baseInput)).rejects.toThrow(
    "Simli is not configured"
  );
});

it("throws descriptive error when no token in response", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(JSON.stringify({ id: "abc", status: "ok" }), { status: 200 })
  );
  await expect(createSimliSession(baseInput)).rejects.toThrow(
    /keys present.*id.*status/
  );
});
```

**Boundary Testing:**
```typescript
it("caps pressure at 5", () => {
  const result = simulateTurn({
    userMessage: "Maybe soon probably etc later kind of we think.",
    priorEvents: [],
    currentPressureLevel: 5
  });
  expect(result.pressureLevel).toBeLessThanOrEqual(5);
});

it("score is bounded 0-100", () => {
  const stats = computePersonaEvidenceStats(hugeSources);
  expect(stats.evidenceScore).toBeLessThanOrEqual(100);
  expect(stats.evidenceScore).toBeGreaterThanOrEqual(0);
});
```

**Behavioral Comparison Testing:**
- Many tests verify that different inputs produce different outputs (not just correctness)
```typescript
it("different personas produce different messages", () => {
  const resultA = simulateTurn({ /* persona A */ });
  const resultB = simulateTurn({ /* persona B */ });
  expect(resultA.assistantMessage).not.toBe(resultB.assistantMessage);
});
```

**Rotation/Non-Repeat Testing:**
```typescript
it("rotates objections to avoid recent repeats", () => {
  const priorEvents = [{ /* event with objection already used */ }];
  const result = simulateTurn({ priorEvents, /* ... */ });
  expect(result.assistantMessage).not.toContain("Show me the ROI payback period.");
});
```

## Adding New Tests

**When adding a new service:**
1. Create `tests/{service-name}.test.ts`
2. Import from `"vitest"` and the service via `@/` alias
3. Define inline fixtures at top of file; use factory helpers if fixtures are repeated
4. Use `describe` per exported function, `it` per behavior
5. Test boundary conditions (0, max, empty input) and behavioral differentiation

**When adding a new API route:**
- Test the underlying service functions, not the route handler directly
- The route layer is thin (validation + delegation); services carry the logic

---

*Testing analysis: 2026-03-05*

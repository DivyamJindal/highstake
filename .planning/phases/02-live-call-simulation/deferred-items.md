# Deferred Items - Phase 02

## Pre-existing build failure in lib/services/ingestion.ts

**Discovered during:** 02-02 Task 2 verification
**Severity:** Medium (blocks `npm run build` but not dev mode)
**Description:** `lib/services/ingestion.ts` has 7 lint errors (unused variables/functions from deprecated extraction functions). These were noted as "deprecated (not deleted)" in Plan 01-01 decisions. The build (`next build`) fails because of these lint violations during the "checking validity of types" step.
**Impact:** Production build cannot complete. Dev server works fine.
**Suggested fix:** Prefix unused exports with `_` or add eslint-disable comments for the deprecated functions.

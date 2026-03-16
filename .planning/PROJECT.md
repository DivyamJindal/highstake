# Highstakes

## What This Is

A high-stakes conversation simulator that builds AI personas of specific executives from their public footprint, video/audio communication patterns, and user-provided context, then runs live avatar calls where the persona challenges and interrogates the user while a separate AI coaches them in real-time. After the call, users get a deep breakdown: scorecard, annotated transcript replay, and an actionable playbook for the real conversation.

## Core Value

The live avatar call must work reliably end-to-end — from persona greeting to post-call playbook — without depending on fallbacks. The call experience IS the product.

## Requirements

### Validated

<!-- Shipped and confirmed valuable. Inferred from existing codebase. -->

- Executive discovery via multi-source search (DuckDuckGo, Perplexity, Exa) — existing
- Source ingestion with URL fetching and text extraction (Jina Reader, direct fetch) — existing
- LLM-based persona generation (Gemini) with structured output and heuristic fallback — existing
- Dual-backend repository pattern (Supabase/Postgres + local JSON file) — existing
- Session lifecycle (create, start, live turns, end) with event persistence — existing
- Deterministic scoring engine (clarity, persuasion, evidence depth, objection handling, executive readiness) — existing
- Session report generation from transcript + scores — existing
- Analytics time-series data (pressure, score trends, objection categories, talk time) — existing
- AI-powered coaching suggestions (Gemini with heuristic fallback) — existing
- Dashboard with session listing and aggregated data — existing
- Tavus webhook-based transcript ingestion — existing
- Text-based simulation with SSE streaming and pressure mechanics — existing

### Active

<!-- Current scope. Building toward these. -->

- [ ] Comprehensive data ingestion — pull public content (blogs, tweets, LinkedIn, articles), video/audio (YouTube talks, podcasts), and user-provided context (notes, past meeting transcripts)
- [ ] High-quality AI persona construction — synthesize communication style, thinking patterns, known positions, and behavioral tendencies from all ingested data points
- [ ] Live avatar call simulation — research and implement best-in-class 2025 real-time AI conversation + stylized avatar provider
- [ ] Intelligent persona behavior — smart questions, natural interruptions, responds as that specific person would based on persona data
- [ ] Real-time coaching pane — separate AI model watches the conversation and generates live feedback (e.g., "you're being vague", "bring up metrics now")
- [ ] Post-call scorecard — detailed performance breakdown across multiple dimensions
- [ ] Post-call annotated transcript — moment-by-moment replay with annotations ("here you lost them", "this landed well")
- [ ] Post-call actionable playbook — specific rewrites, talking points, and strategy for the real conversation
- [ ] UI revamp — clean, minimal aesthetic (Linear/Notion feel), first-principles rebuild of all user-facing pages
- [ ] Reliable end-to-end flow — the app should not depend on heuristic fallbacks; primary paths must work

### Out of Scope

<!-- Explicit boundaries. Includes reasoning to prevent re-adding. -->

- Manual/text-based simulation mode — not the core product, can be added later as a feature
- Investment/deal data for persona building — personas are built from communication patterns and thinking style, not portfolio data
- Photorealistic deepfake avatars — stylized but polished AI avatar, not trying to impersonate
- Authentication/multi-user — single-user mode is fine for v1; ship and validate first
- Mobile app — web-first

## Context

**Existing codebase (brownfield):** Next.js 15 App Router + Supabase + TypeScript. Layered monolith with repository pattern, service layer, and 23 API routes. All external APIs called via raw fetch (no SDKs). Discovery, ingestion, persona generation, text simulation, and live call (Tavus/Simli) flows exist but user considers current quality insufficient.

**User perspective:** Current app has the right pieces but nothing works well enough. Wants first-principles rebuild focused on quality — data ingestion accuracy, persona fidelity, call experience, and post-call value. Priority order: data pulling, persona quality, call simulation, post-call analytics.

**Target users:** Anyone preparing for a high-stakes conversation with a specific person — founders pitching VCs, sales execs pitching clients, anyone who needs to convince a decision-maker.

**Persona scope:** Any executive or decision-maker, not limited to VCs.

## Constraints

- **Stack**: Open to change if research shows better options for real-time AI calls; salvage working code where possible
- **Quality bar**: Reliable end-to-end — no "it usually works"; primary paths must be solid
- **Avatar**: Stylized but immersive — clearly AI but polished, not uncanny valley
- **Architecture**: Real-time coaching pane runs on a separate AI model from the persona conversation AI

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Live avatar call is the core product | Manual mode is a feature, not the app. Everything serves the call experience. | -- Pending |
| Separate AI for coaching vs persona | Persona AI focuses on being that person; coaching AI focuses on helping the user improve. Separation of concerns. | -- Pending |
| Research best call provider (not locked to Tavus) | 2025 landscape may have better options for real-time conversation + avatar | -- Pending |
| Salvage working code, rewrite what's broken | Not a full greenfield rewrite — keep patterns that work (repository, service layer) | -- Pending |
| Clean + minimal UI aesthetic | Moving away from dark glassmorphic BCG-style to Linear/Notion-inspired clean design | -- Pending |
| Skip manual mode in v1 | Focus all effort on making the live call experience excellent | -- Pending |
| Any executive, not just VCs | Broader market — anyone preparing for a high-stakes conversation | -- Pending |

---
*Last updated: 2026-03-05 after initialization*

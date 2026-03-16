# Project Research Summary

**Project:** Highstake
**Domain:** Real-time AI conversation simulation with persona building, live avatar calls, and post-call analytics
**Researched:** 2026-03-05
**Confidence:** MEDIUM-HIGH

## Executive Summary

Highstake is a real-time AI conversation simulator that lets users rehearse high-stakes pitches against AI personas of specific named executives. No competitor builds personas of specific individuals from their public footprint -- every rival uses generic archetypes or role-based templates. This is the core moat. The product requires five interlocking systems: (1) multi-source data ingestion, (2) LLM-powered persona synthesis, (3) a live voice+avatar call with sub-2s latency, (4) a real-time coaching side-channel, and (5) post-call analytics with annotated transcript replay. The recommended stack preserves the existing Next.js 15 / Supabase / TypeScript foundation and layers on LiveKit Agents for call orchestration, Tavus CVI or Hedra for avatar rendering, Firecrawl for web ingestion, AssemblyAI/Deepgram for transcription, and a multi-model LLM strategy (Claude Opus for persona synthesis, Gemini Flash for coaching, OpenAI Realtime for live turns).

The recommended approach is dependency-driven: fix the data foundation first (ingestion and persona quality are currently brittle -- heuristic fallbacks fire silently, LinkedIn scraping fails, YouTube content is not extracted), then harden the live call (the highest-risk integration point involving WebRTC, third-party avatar providers, and strict latency budgets), then layer on coaching and analytics. The existing service architecture (repository facade, LLM-with-heuristic-fallback, SSE streaming, domain types) is well-designed and should be preserved. The two-AI architecture -- persona AI managed by the avatar provider, coach AI running on our server -- is the correct separation of concerns.

The key risks are: (1) silent quality degradation where the entire app runs on heuristic fallbacks without anyone knowing (currently no monitoring, no user-facing quality indicator), (2) latency death spirals in the voice pipeline that destroy conversation flow (current code has artificial delays and non-streaming LLM calls), and (3) persona hallucination where the AI invents facts about the target executive (LLMs hallucinate 33-48% on person-specific facts without grounding constraints). All three are addressable with the mitigations detailed in PITFALLS.md, but they must be treated as first-class requirements, not afterthoughts.

## Key Findings

### Recommended Stack

The stack is a multi-model, multi-provider architecture optimized for different latency and quality profiles at each stage of the pipeline. Total estimated cost per 10-minute session is ~$2.68, dominated by avatar rendering and live LLM turns.

**Core technologies:**
- **LiveKit Agents** (`@livekit/agents`): Call orchestration framework -- open-source WebRTC with semantic turn detection, multi-agent rooms, and swappable avatar plugins. Decouples voice AI logic from avatar rendering.
- **Tavus CVI / Hedra**: Avatar rendering layer -- Tavus for photorealistic (Phoenix-3), Hedra for stylized avatars via LiveKit plugin. Stylized is recommended per project direction.
- **Firecrawl** (`@mendable/firecrawl-js`): Web ingestion -- replaces the brittle 3-tier extraction chain (direct fetch, Jina Reader, Exa fallback) with a single API that handles JS rendering, anti-bot, and structured extraction.
- **AssemblyAI / Deepgram**: Transcription -- AssemblyAI for batch (post-call, ingestion) at $0.15/hr, Deepgram Nova-3 for real-time streaming at 300ms P50 latency during live coaching.
- **Claude Opus 4.6**: Persona synthesis -- 1M token context allows all source material in a single pass without chunking. Deep reasoning for behavioral inference.
- **Gemini 2.5 Flash**: Real-time coaching hints and extraction passes -- sub-second response, low cost, good structured output.
- **OpenAI Realtime API**: Live conversation turns -- native WebRTC, 150-250ms first-text latency, handles the full voice-to-voice pipeline.
- **Anthropic Claude Sonnet 4.5**: Post-call annotation and playbook generation -- good reasoning quality at moderate cost.

**Critical version requirements:** Node >= 18.17, Next.js 15.2.1, TypeScript >= 5.0. All new dependencies are compatible.

### Expected Features

**Must have (table stakes):**
- Reliable auto-discovery + ingestion of 5-15 public sources per executive
- High-fidelity persona generation (communication style, priorities, objection patterns, evidence expectations)
- Voice-based live call with sub-2s latency and natural turn-taking
- Persona-consistent AI behavior during the call (stays in character, references known positions)
- Visual avatar (stylized, not photorealistic deepfake)
- Post-call scorecard with dimension scores, strengths/weaknesses, recommendations
- Full transcript capture with speaker labels
- Session management (create, list, view report)
- Clean, minimal UI

**Should have (differentiators -- no competitor does these):**
- YouTube/podcast ingestion for communication style fidelity
- Persona-specific coaching during calls ("This exec cares about unit economics -- mention your CAC:LTV now")
- Annotated transcript replay with moment-by-moment analysis
- Actionable playbook for the real meeting, anchored to persona data
- Cross-session progress tracking per executive
- Pre-call briefing (executive's hot buttons, recommended talking points)

**Defer (v2+):**
- Twitter/X and LinkedIn deep ingestion (platform constraints make these unreliable)
- Persona-aware live coaching (requires both call and coaching working well independently first)
- Share/export reports, scenario templates, team/org features
- Multi-person group simulation, real-time video analysis of user, CRM integration, mobile native app, gamification

### Architecture Approach

The system is a layered Next.js monolith running two independent AI streams during a live call: the Persona AI (managed by the avatar provider via WebRTC) and the Coach AI (running on our server, pushing hints via SSE). The transcript store is the central data substrate -- all writers (webhooks, manual turns, call-end fetch) write to it, all readers (coaching, scoring, analytics) read from it. The existing repository facade pattern, service layer, and graceful degradation architecture are preserved.

**Major components:**
1. **Ingestion Pipeline** -- discovers, fetches, and extracts text from web pages, YouTube/podcasts, and user uploads. Produces a corpus of extracted text with structured metadata per source.
2. **Persona Builder** -- multi-pass extraction (Gemini, parallelized) + single-pass synthesis (Claude Opus) producing a PersonaProfile with communication style, behavioral patterns, vocabulary fingerprint, and evidence-grounded objections.
3. **Call Bridge** -- `CallProvider` interface abstracting Simli/Tavus/future providers. Translates persona + context into system prompt, manages session lifecycle, ingests transcripts via webhook.
4. **Coach Engine** -- separate LiveKit agent (or server-side SSE route) that watches the live transcript and generates coaching hints via Gemini Flash. Pushes hints, score updates, and pressure warnings to the coaching pane.
5. **Reporting Pipeline** -- existing scoring engine (deterministic_scoring_v3) enhanced with AssemblyAI audio intelligence + Claude Sonnet annotation for per-segment analysis and playbook generation.

### Critical Pitfalls

1. **Silent Fallback Cascade** -- the app currently degrades to heuristic outputs without any user-facing signal. Every LLM call has a fallback, but there is zero monitoring of the LLM-vs-heuristic ratio. Prevention: track fidelity mode on every output, block live calls when persona generation fell back to heuristics, add structured logging for all fallback events.

2. **Latency Death Spiral** -- the voice pipeline (VAD -> ASR -> LLM -> TTS -> avatar lip sync -> render) can exceed 3-5 seconds if treated as serial. Prevention: use a hosted provider that handles the full pipeline (Tavus CVI or LiveKit Agents), budget latency per stage (p95 < 1500ms total), remove artificial delays (current 55ms SSE chunk delay), stream at every stage.

3. **Empty/Poisoned Persona Data** -- scraping fails silently (LinkedIn 999, DuckDuckGo HTML changes, Jina downtime), YouTube content not extracted, name disambiguation absent. Prevention: use APIs over scraping (Firecrawl, Exa, Supadata), implement name disambiguation, parallelize ingestion, enforce minimum evidence threshold before allowing persona generation.

4. **Persona Hallucination** -- LLMs invent facts about executives when grounding is insufficient. Prevention: constrain persona knowledge to ingested sources in system prompt, include citations, lower temperature (0.3-0.5), post-process responses for unsupported claims, display disclaimer to user.

5. **Distracting Real-Time Coaching** -- hints that fire too often, arrive too late, or demand attention degrade performance by up to 40%. Prevention: show hints between turns (not during speech), limit to one hint per 2-3 exchanges, pre-compute candidates from persona before call starts, make coaching toggleable.

## Implications for Roadmap

Based on research, suggested phase structure:

### Phase 1: Data Foundation & Persona Quality
**Rationale:** Everything downstream depends on persona fidelity. A beautiful live call built on a generic persona is still a bad product. The current ingestion pipeline is brittle (sequential, scraping-dependent, no video/audio) and persona generation falls back to keyword matching. Fix the foundation first.
**Delivers:** Reliable multi-source ingestion (web + YouTube + user uploads), high-fidelity persona generation via multi-pass LLM synthesis, evidence quality gates, fallback telemetry.
**Addresses:** P1 features (reliable source discovery, high-fidelity persona generation, persona confidence indicator). Differentiators (YouTube/podcast ingestion, multi-source synthesis with citations).
**Avoids:** Pitfall 1 (silent fallback cascade), Pitfall 3 (empty/poisoned personas), Pitfall 6 (persona hallucination).
**Stack:** Firecrawl, Exa, Supadata, AssemblyAI (batch), Claude Opus (synthesis), Gemini 2.5 Pro (extraction passes).

### Phase 2: Live Call Integration
**Rationale:** The live call IS the product. It is also the highest-risk integration point (third-party WebRTC provider, strict latency budget, real-time transcript ingestion). Must be proven working before investing in coaching or analytics improvements.
**Delivers:** Call provider abstraction (`CallProvider` interface), LiveKit-based call orchestration, avatar integration (Hedra or HeyGen for stylized), sub-2s latency voice conversation, WebRTC connection from browser, real-time transcript capture via webhooks.
**Addresses:** P1 features (voice-based live call, natural turn-taking, visual avatar, session recording/transcript, persona-consistent AI behavior).
**Avoids:** Pitfall 2 (latency death spiral), Pitfall 4 (turn-taking failures), Pitfall 5 (uncanny valley avatar).
**Stack:** LiveKit Agents, Hedra/HeyGen plugin, OpenAI Realtime API, Deepgram (real-time STT).

### Phase 3: Real-Time Coaching
**Rationale:** Coaching is the second dimension of value and a key differentiator (no competitor does person-specific live coaching). Depends on both reliable transcript streaming (Phase 2) and high-quality persona data (Phase 1). Build after the call works well without coaching.
**Delivers:** Coaching SSE stream, between-turn coaching hints anchored to persona priorities, live score computation, pressure warnings and nudges, coaching pane UI component.
**Addresses:** P1 table stakes (separate coaching AI, real-time feedback display, basic cues). Differentiators (coaching tied to specific executive's concerns, evidence gap detection, objection prediction).
**Avoids:** Pitfall 7 (distracting coaching). Must be tested via A/B: users with coaching should perform >= users without.
**Stack:** Gemini 2.5 Flash (coaching LLM), SSE via Next.js streaming, Deepgram (real-time transcript for coach).

### Phase 4: Post-Call Analytics & Annotated Replay
**Rationale:** Analytics benefit from the richer transcript data that Phases 1-3 produce. Annotated replay and actionable playbooks are differentiators that bridge simulation to the real conversation. Build after call quality is solid so analytics reflect genuine conversation dynamics, not text-mode simulation artifacts.
**Delivers:** Per-segment transcript annotations ("here you lost them"), persona-anchored score explainability, actionable playbook for the real meeting, cross-session progress tracking, session replay UI.
**Addresses:** Differentiators (annotated transcript replay, actionable playbook, score explainability, cross-session progress, comparative scoring against persona expectations).
**Avoids:** Pitfall 8 (vanity metrics). Every metric must pass the test: "If this number changes, does the user know what to do differently?"
**Stack:** AssemblyAI Audio Intelligence (batch), Claude Sonnet 4.5 (annotation + playbook), existing scoring engine enhanced.

### Phase 5: UI & Experience Polish
**Rationale:** UI polish should happen after the core experience is solid. Building beautiful UI on broken foundations wastes effort. This phase focuses on the full user journey: executive profile page, pre-call briefing, session flow redesign, report presentation.
**Delivers:** Clean minimal design system, executive profile page ("know your opponent"), pre-call briefing, one-click re-run, progressive setup experience (show sources as discovered), report redesign (one-sentence verdict, top 3 fixes, expandable detail).
**Addresses:** P1 (clean UI redesign), differentiators (executive profile page, pre-call briefing, one-click re-run).
**Avoids:** UX pitfalls (long setup time, wall-of-text reports, avatar dominating screen, scores without context).

### Phase 6: Platform Hardening
**Rationale:** Security and performance issues that are acceptable for a private prototype but must be resolved before any public deployment.
**Delivers:** Authentication on all API routes, rate limiting on LLM-backed endpoints, webhook security (Authorization header, required token), restricted remote image patterns, Supabase connection pooling, request queuing for LLM API rate limits.
**Addresses:** Security pitfalls (all 17+ endpoints currently open, wildcard remote image, optional webhook auth, no rate limiting). Performance traps (N+1 dashboard queries, cleanup on every read, no connection pooling).

### Phase Ordering Rationale

- **Phase 1 before Phase 2:** Better ingestion data directly improves persona quality. You cannot evaluate whether the live call "works" if the persona driving it is generic.
- **Phase 2 before Phase 3:** Coaching depends on reliable real-time transcript streaming. The coaching AI needs the persona profile to give relevant advice. Both prerequisites come from earlier phases.
- **Phase 3 before Phase 4:** Post-call analytics benefit from richer data (audio intelligence, sentiment) captured during the coaching-enhanced call. Also, users who experience coaching during the call are more likely to engage with the post-call report.
- **Phase 4 before Phase 5:** UI redesign should wrap around finalized features, not the other way around. Redesigning the report page before the reporting pipeline is finalized creates rework.
- **Phase 6 can partially overlap with Phase 2:** Auth and rate limiting should be in place before the live call endpoint goes public, since it consumes expensive external APIs.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1:** YouTube transcript extraction approaches (Supadata vs youtube-transcript npm vs yt-dlp). LinkedIn ingestion strategy (Apify reliability at $49+/mo vs accepting it as partial data). Claude structured output reliability with complex PersonaProfile schema and extended thinking.
- **Phase 2:** LiveKit + OpenAI Realtime API composition (how Realtime API's bundled WebRTC integrates with LiveKit rooms -- needs hands-on prototyping). Hedra vs HeyGen LiveAvatar for stylized avatars (quality comparison needed). LiveKit TypeScript Tavus adapter may need to be built.
- **Phase 3:** Coaching timing and frequency calibration requires real user testing, not just technical implementation.

Phases with standard patterns (skip research-phase):
- **Phase 4:** Post-call analytics uses well-documented AssemblyAI + Claude APIs with established patterns. The existing scoring engine is solid.
- **Phase 5:** UI/UX is standard Next.js frontend work with clear design direction.
- **Phase 6:** Auth, rate limiting, and connection pooling are solved problems with established libraries.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM-HIGH | LiveKit, Firecrawl, AssemblyAI verified via Context7 and official docs. OpenAI Realtime + LiveKit composition is the main uncertainty (needs prototyping). Cost estimates are rough. |
| Features | MEDIUM-HIGH | Verified across 10+ competitors. Feature prioritization is grounded in competitive analysis. The "no one builds personas of specific named individuals" moat is validated. |
| Architecture | HIGH | Based on deep codebase analysis of 14 service modules and 23+ API routes. The two-AI architecture, transcript-as-central-substrate, and provider abstraction patterns are well-reasoned. |
| Pitfalls | HIGH | Grounded in current codebase analysis plus 2025-2026 industry research. Pitfall-to-phase mapping is actionable. Recovery strategies included for each. |

**Overall confidence:** MEDIUM-HIGH

### Gaps to Address

- **LiveKit + OpenAI Realtime API integration:** How exactly these compose needs a spike/prototype in Phase 2. The Realtime API bundles ASR+LLM+TTS while LiveKit expects to orchestrate those separately. May need to use LiveKit purely for room management + avatar, with Realtime API handling the voice pipeline independently.
- **Stylized avatar quality comparison:** Hedra vs HeyGen LiveAvatar needs side-by-side evaluation. Both support stylized looks but quality for the "clearly AI but polished" aesthetic is unverified.
- **Claude structured output reliability:** The `output_config.format` parameter is recently introduced. Must validate it produces consistent PersonaProfile output, especially with extended thinking enabled.
- **Apify LinkedIn Actor reliability:** LinkedIn scraping is inherently fragile. Need to determine if the cost ($49+/mo) is justified vs accepting LinkedIn as partial/user-provided data only.
- **Coaching impact validation:** No data on whether real-time coaching actually improves user performance in this specific domain. Must A/B test early in Phase 3.
- **Cost model accuracy:** The $2.68/session estimate is based on advertised pricing and rough token counts. Actual costs depend on conversation length, persona complexity, and retry rates.

## Sources

### Primary (HIGH confidence)
- LiveKit Agents docs (Context7): avatar plugins, TypeScript code examples for Anam, Hedra, Beyond Presence, LemonSlice
- Firecrawl docs (Context7): scrape, batch_scrape, extract endpoints with Zod-compatible schema
- Deepgram docs (Context7): real-time WebSocket streaming transcription
- Deep codebase analysis: 14 service modules, 23+ API routes, domain types, repository pattern

### Secondary (MEDIUM-HIGH confidence)
- [OpenAI Realtime API docs](https://platform.openai.com/docs/guides/realtime) -- WebRTC, VAD
- [Tavus CVI docs](https://docs.tavus.io/sections/conversational-video-interface/cvi-overview) -- Phoenix-3, Raven-0, Sparrow-0
- [AssemblyAI Universal-Streaming](https://www.assemblyai.com/universal-streaming) -- 300ms P50 latency
- [Claude Opus 4.6](https://www.anthropic.com/claude/opus) -- 1M context, pricing
- [HeyGen Streaming Avatar SDK](https://docs.heygen.com/docs/streaming-avatar-sdk) -- npm package, WebRTC
- [Firecrawl changelog](https://www.firecrawl.dev/changelog) -- v4.15.0 features
- Competitor analysis: Yoodli, SecondNature, Hyperbound, PitchMonster, Exec, Retorio, Brevity, Skillsoft CAISY, Crystal Knows, Pitchyouridea.ai

### Tertiary (MEDIUM confidence, needs validation)
- [Supadata YouTube Transcript API](https://supadata.ai/youtube-transcript-api) -- limited reliability data
- [Apify LinkedIn Actor](https://blog.apify.com/firecrawl-vs-apify/) -- LinkedIn scraping fragility
- [AI Hallucination Statistics 2026](https://suprmind.ai/hub/insights/ai-hallucination-statistics-research-report-2026/) -- 33-48% hallucination rates
- Cost estimates per session (~$2.68) -- rough, based on advertised pricing

---
*Research completed: 2026-03-05*
*Ready for roadmap: yes*

# Stack Research

**Domain:** Real-time AI conversation simulation with persona building and live coaching
**Researched:** 2026-03-05
**Confidence:** MEDIUM-HIGH (verified against Context7, official docs, and multiple web sources)

---

## Context: What Exists Today

The current stack is Next.js 15 + React 19 + Supabase + TypeScript. All external APIs (OpenAI, Gemini, Tavus, Simli, Exa, Perplexity, Jina Reader, DuckDuckGo) are called via raw `fetch` with Zod validation. No SDKs installed. The codebase has a solid repository pattern and service layer worth preserving.

This research focuses on the five upgrade dimensions: (1) real-time AI conversation with avatar, (2) comprehensive data ingestion, (3) AI persona building, (4) real-time coaching during calls, and (5) post-call analytics. The existing Next.js/Supabase foundation is NOT in scope for replacement.

---

## 1. Real-Time AI Conversation + Avatar

### Recommendation: LiveKit Agents + Tavus CVI (avatar rendering layer)

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| LiveKit Agents (Node.js) | `@livekit/agents` latest | Orchestration framework for real-time voice AI agents | Open-source WebRTC framework with built-in turn detection, interruption handling, and avatar plugin architecture. Supports multiple avatar providers via plugins. Over 1M downloads/month. Full programmatic control over agent orchestration. | HIGH |
| Tavus CVI | v2 API | Avatar video rendering | Phoenix-3 full-face rendering, Raven-0 perception, Sparrow-0 turn-taking (~600ms latency). Already partially integrated. Supports BYO LLM, so we can control conversation logic while Tavus handles face rendering only. | HIGH |
| OpenAI Realtime API | `gpt-realtime-*` | Voice-to-voice conversation backbone | 150-250ms first-text latency, native WebRTC support, VAD built-in. The persona LLM runs through this for natural speech-to-speech. | MEDIUM-HIGH |

**Architecture:** LiveKit Agents acts as the orchestration layer. The persona AI runs as the LLM inside a LiveKit agent session. Tavus CVI provides the avatar face rendering as a visual layer connected via LiveKit's avatar plugin system. The user connects to a LiveKit room via WebRTC from the browser.

```
Browser (WebRTC) <-> LiveKit Room <-> Agent (persona LLM + TTS/STT)
                                  <-> Tavus CVI (avatar face rendering)
```

### Why LiveKit over going direct to Tavus/HeyGen/D-ID

1. **Decoupled layers**: LiveKit separates voice AI logic (STT, LLM, TTS) from avatar rendering. If Tavus quality drops or pricing changes, swap to Hedra, HeyGen LiveAvatar, Beyond Presence, or LemonSlice via a single plugin change. Context7 confirms TypeScript avatar plugins exist for Anam, Hedra, Beyond Presence, and LemonSlice. Tavus plugin exists in Python; a TypeScript adapter may need to be built.

2. **Open-source control**: Full source on GitHub. No black-box latency. You control turn detection, interruption logic, and conversation state.

3. **Semantic turn detection**: Uses a transformer model (not just silence detection) to determine when the user is done speaking. This prevents the awkward "did they finish?" pauses that plague other solutions.

4. **Production-grade**: Built-in test framework, observability, and deployment tooling. Serverless agents for easy scaling.

### Avatar Provider Comparison

| Provider | Latency | Stylized Support | BYO LLM | Price | Best For |
|----------|---------|------------------|---------|-------|----------|
| **Tavus CVI** | ~600ms utterance-to-utterance | Limited (photorealistic focus) | Yes | 25 free min, then usage-based | Highest quality face rendering |
| **HeyGen LiveAvatar** | Low (WebRTC) | Yes (stylized + realistic) | Yes | Pay-as-you-go credits | Stylized avatars with natural conversation |
| **D-ID Agents 2.0** | <2s response | Yes (V2-V4, including stylized) | Yes | API usage-based | Broadest avatar style range |
| **Hedra** | Low | Yes (stylized focus) | Via LiveKit | Plugin-based | Best for non-photorealistic stylized avatars |

**For stylized (not photorealistic) avatars**: HeyGen LiveAvatar or Hedra via LiveKit plugin are the strongest options. Tavus excels at photorealistic but the project explicitly wants stylized. Hedra's LiveKit plugin already works in TypeScript.

### What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Simli | Limited preset faces (6), no BYO LLM, minimal customization | HeyGen LiveAvatar or Hedra via LiveKit |
| Direct Tavus iframe embed | Locks you into Tavus for everything (LLM, TTS, STT, avatar). No control over conversation logic, coaching side-channel, or provider swaps. | LiveKit + Tavus as rendering-only layer |
| Building custom avatar from scratch (e.g., Modal + ffmpeg) | Months of work, uncanny valley results, no real-time support | Use an avatar provider via LiveKit plugin |
| WebSocket-only architectures | WebRTC handles NAT traversal, echo cancellation, jitter buffers natively. WebSocket requires building all of this manually. | LiveKit (WebRTC-based) |

---

## 2. Comprehensive Data Ingestion

### Recommendation: Firecrawl (web) + Exa (semantic search) + Supadata (YouTube/social) + AssemblyAI (audio/video transcription)

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Firecrawl | `@mendable/firecrawl-js` ^4.15.0 | Web page scraping + structured extraction | Turns any URL into LLM-ready markdown or structured JSON. Handles JS-rendered pages, anti-bot protection. Native Zod-compatible schema extraction. Replaces custom `fetchPage()` + `extractText()` + Jina Reader fallback chain. | HIGH |
| Exa Search | API (keep raw fetch) | Semantic source discovery | Already integrated. Best-in-class semantic search trained on 1B+ profiles. Keep for discovery, but use Firecrawl for actual content extraction instead of Exa's limited `contents.text`. | HIGH |
| Supadata | API (raw fetch) | YouTube/TikTok/social media transcript extraction | Specialized API for getting transcripts from YouTube, TikTok, Instagram, Twitter. Returns structured JSON. Solves the YouTube ingestion problem (current Jina Reader approach is unreliable for video content). | MEDIUM |
| AssemblyAI | `assemblyai` ^4.x | Audio/video transcription from files | Universal-3 Pro Streaming for real-time; Universal-2 for batch. 300ms P50 latency on streaming. Speaker diarization, sentiment analysis, topic detection all in one API. $0.15/hr streaming is cost-effective. | HIGH |
| Apify | API (raw fetch) | LinkedIn scraping, social media at scale | 10,000+ pre-built "Actors" for platform-specific scraping. LinkedIn Actor solves the auth-wall problem that currently causes `linkedin_blocked_999` failures. Use only for LinkedIn and protected platforms. | MEDIUM |

### Ingestion Pipeline Architecture

```
Discovery Phase:
  Exa (semantic search) + DuckDuckGo (web search) + Perplexity (optional)
  -> Discovered URLs with quality scores

Extraction Phase (by source type):
  Web articles/blogs  -> Firecrawl /scrape (markdown + structured JSON)
  YouTube videos      -> Supadata transcript API -> plain text
  Podcasts/audio      -> AssemblyAI batch transcription -> timestamped text
  LinkedIn profiles   -> Apify LinkedIn Actor -> structured profile data
  Twitter/X threads   -> Supadata or Apify -> structured posts
  User-uploaded files  -> AssemblyAI (audio) or direct text extraction

Storage:
  executive_sources table (rawText, sourceType, metadata)
```

### Why Firecrawl over the current custom approach

The current `ingestion.ts` implements a three-tier extraction chain: direct fetch -> Jina Reader fallback -> Exa fallback. This is ~100 lines of brittle code that fails on JS-rendered pages, paywalled content, and anti-bot protected sites. Firecrawl replaces all of this with a single API call that handles JavaScript rendering, extracts clean markdown, and can return structured JSON via schema.

**Critical**: Firecrawl does NOT support social media platforms (LinkedIn, Twitter, YouTube). That is why Supadata and Apify are needed as complementary tools for those specific platforms.

### What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Jina Reader as primary extractor | Free but unreliable, no JS rendering, limited rate | Firecrawl (handles JS, anti-bot, structured output) |
| DuckDuckGo HTML scraping as primary discovery | Fragile regex parsing of HTML, no semantic understanding | Exa for primary discovery, DuckDuckGo as fallback only |
| OpenAI Whisper API for transcription | $0.006/min is 24x more expensive than AssemblyAI ($0.00025/min streaming). No real-time streaming. No speaker diarization in the API. | AssemblyAI Universal-2/3 |
| ScrapeCreators | Small company, limited reliability data | Supadata for social media transcripts |

---

## 3. AI Persona Building from Multi-Modal Data

### Recommendation: Claude Opus 4.6 (primary) + Gemini 2.5 Pro (backup) with structured output

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Claude API (Anthropic) | claude-opus-4-6 / claude-sonnet-4.5 | Primary persona synthesis LLM | Best-in-class reasoning for complex persona construction. 1M token context window allows ingesting ALL source material at once (no chunking). Structured output support. Anthropic's own research on the "persona selection model" shows deep understanding of how LLMs simulate characters. | HIGH |
| Gemini 2.5 Pro | gemini-2.5-pro | Backup persona synthesis + structured extraction | Excellent structured output (JSON schema with anyOf, $ref support). Good for parallel extraction tasks. Already integrated. Lower cost for bulk processing. | HIGH |
| Zod | ^3.24 (keep current) | Schema validation for persona output | Already in use. Works with both Claude and Gemini structured outputs. | HIGH |

### Persona Building Pipeline

```
Phase 1: Evidence Collection
  - All ingested source texts concatenated (Firecrawl markdown, transcripts, social posts)
  - Structured metadata per source (type, trust level, date, platform)
  - User-provided context (notes, meeting transcripts, known preferences)

Phase 2: Multi-Pass Extraction (Gemini 2.5 Pro, parallelized)
  - Pass 1: Communication style analysis (sentence structure, vocabulary, formality)
  - Pass 2: Strategic priorities extraction (topics discussed, positions taken)
  - Pass 3: Behavioral patterns (how they ask questions, react to pushback)
  - Pass 4: Direct quotes and catchphrases (actual language they use)

Phase 3: Persona Synthesis (Claude Opus 4.6, single pass)
  - Receives ALL extraction outputs + raw evidence
  - Produces unified PersonaProfile with:
    - riskTolerance, communicationStyle, strategicPriorities
    - typicalObjections (grounded in actual quotes)
    - evidenceExpectations, pressureTraits
    - conversationPatterns (NEW: how they open/close, interrupt, redirect)
    - vocabularyFingerprint (NEW: words/phrases they actually use)
    - emotionalTriggers (NEW: what makes them push back vs. lean in)
  - Structured output via Zod schema validation

Phase 4: Confidence Calibration
  - Score based on: source count, source diversity, text volume, extraction coverage
  - Flag low-confidence areas explicitly
```

### Why Claude for persona synthesis over GPT-4.1 or Gemini

1. **Context window**: Claude Opus 4.6 has 1M token context. For persona building, you want ALL evidence in a single pass, not chunked summaries that lose nuance. A typical executive might have 200K tokens of ingested content.

2. **Reasoning depth**: Persona synthesis requires inferring behavioral patterns from indirect evidence. Claude's extended thinking mode lets it reason through contradictions and nuances in the evidence.

3. **Structured output**: Claude supports `output_config.format` for structured JSON output with schema enforcement.

4. **Cost**: At $5/$25 per million tokens, a single persona synthesis pass (200K input + 2K output) costs ~$1.05. This runs once per persona, not per turn.

### Why keep Gemini for extraction passes

Gemini 2.5 Pro is faster and cheaper ($1.25/$10 per million tokens) for the parallelized extraction passes. Each pass processes a subset of sources with a focused extraction schema. The structured output improvements (JSON Schema with anyOf, $ref, property ordering) are verified via Google's November 2025 announcement.

### Keep OpenAI for live conversation turns

GPT-4.1-mini remains the best choice for real-time turn generation due to:
- Lowest latency for JSON-mode responses
- Already integrated and tuned
- Cost-effective at ~$0.40/M input tokens
- Structured output via `response_format: { type: "json_object" }`

**OR** use OpenAI Realtime API for speech-to-speech directly (bypasses the JSON generation step entirely for voice calls).

### What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Heuristic-only persona building | Current `synthesizePersonaProfile()` in persona.ts uses keyword counting. Results in generic personas that don't capture actual communication patterns. | LLM-based multi-pass extraction + synthesis |
| Single-model approach for everything | Using one model for discovery, extraction, synthesis, and conversation creates a bottleneck and prevents optimizing each step. | Different models for different tasks (Gemini for extraction, Claude for synthesis, OpenAI for turns) |
| Fine-tuned models for persona | Training data for a specific executive would be tiny (~50 documents). Fine-tuning on such small data overfits. | In-context learning with large context windows |
| GPT-4.1 for persona synthesis | 128K context limit (vs Claude's 1M). Structured output support for gpt-4.1 has had reported issues. Higher cost for equivalent quality on complex reasoning tasks. | Claude Opus 4.6 or Sonnet 4.5 |

---

## 4. Real-Time Coaching During Live Call

### Recommendation: Separate LiveKit agent (coach) watching the same room + Gemini 2.5 Flash for speed

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| LiveKit "coach" agent | `@livekit/agents` | Second agent in the same LiveKit room | LiveKit allows multiple agents in one room. The coach agent subscribes to audio/text transcripts but does NOT publish audio to the user. Receives the full conversation stream in real time. | HIGH |
| Gemini 2.5 Flash | gemini-2.5-flash | Fast coaching hint generation | Sub-second response times. Optimized for short, focused outputs. The current `generateCoachingHint()` already uses Gemini with 1200ms timeout. Flash model is even faster. | HIGH |
| Deepgram Nova-3 | Streaming API | Real-time transcription of the call for coaching analysis | 300ms transcription latency. Speaker diarization identifies who said what. The coach agent can process the transcript stream without adding latency to the main conversation. | HIGH |

### Coaching Architecture

```
LiveKit Room:
  Participant 1: User (browser, WebRTC)
  Participant 2: Persona Agent (LLM + TTS + Avatar)
  Participant 3: Coach Agent (listen-only, no audio output)

Coach Agent Pipeline:
  1. Subscribe to room audio stream
  2. Deepgram real-time transcription (speaker diarization)
  3. Rolling transcript buffer (last 60 seconds)
  4. Every user turn completion -> Gemini 2.5 Flash hint generation
  5. Send coaching hints via LiveKit data channel (text overlay in UI)
  6. Track: vague language ratio, objection coverage, metrics mentioned
```

### Delivery Mechanism

Coaching hints are delivered as **text overlays** in the UI, not audio whispers. This is simpler and non-distracting during a video call. The coach agent sends hints via LiveKit's data channel API, which the frontend renders as a discrete sidebar or bottom-bar notification.

Types of coaching signals:
- **Nudges**: "Mention the Q3 revenue numbers" (proactive, based on persona priorities)
- **Warnings**: "You're being vague -- add specifics" (reactive, based on language analysis)
- **Scores**: Live running score (clarity, evidence depth) updated after each turn
- **Objection alerts**: "They're about to push back on timeline -- prepare your milestones"

### What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Audio whisper coaching | Adds audio routing complexity, user might confuse coach voice with persona voice. Text overlays are simpler and clearer. | Text-based coaching via data channel |
| Same LLM for persona + coaching | Creates resource contention. Coaching needs fast response; persona needs nuanced reasoning. Different optimization profiles. | Separate agents: OpenAI/Realtime for persona, Gemini Flash for coaching |
| Post-turn-only coaching | By the time the user finishes speaking and gets a coaching hint, the moment has passed. | Stream coaching hints during user's speaking turn based on partial transcript |
| Third-party coaching platforms (Gong, Chorus, etc.) | Built for sales team analytics, not real-time simulation coaching. Wrong abstraction level. | Custom coach agent with domain-specific prompts |

---

## 5. Post-Call Analytics and Transcript Annotation

### Recommendation: AssemblyAI (audio intelligence) + Claude Sonnet 4.5 (annotation) + custom scoring engine (keep)

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| AssemblyAI Audio Intelligence | API | Post-call transcript processing | Sentiment analysis, topic detection, entity recognition, speaker diarization, auto-chapters -- all from one API call on the call recording. Produces structured data ready for annotation. | HIGH |
| Claude Sonnet 4.5 | claude-sonnet-4.5 | Transcript annotation + playbook generation | Good balance of reasoning quality and cost ($3/$15 per M tokens). Generates moment-by-moment annotations, identifies key inflection points, writes actionable playbook. | HIGH |
| Existing scoring engine | scoring.ts (keep) | Deterministic scoring | The `deterministic_scoring_v3` engine in scoring.ts is well-designed with explainability. Keep it. Enhance with additional signals from AssemblyAI (sentiment per segment, talk-time ratio). | HIGH |

### Post-Call Pipeline

```
Step 1: Full Transcript (already available from call)
  - LiveKit call recording -> AssemblyAI batch transcription
  - Speaker-diarized, timestamped, sentiment-tagged
  - OR: Use real-time transcript captured during call

Step 2: Audio Intelligence (AssemblyAI)
  - Sentiment per segment (positive/negative/neutral)
  - Topic detection (what subjects were discussed)
  - Auto-chapters (natural conversation segments)
  - Entity detection (companies, people, numbers mentioned)

Step 3: Deterministic Scoring (existing scoring.ts)
  - clarity, persuasion, evidenceDepth, objectionHandling
  - Enhanced with: sentiment trajectory, talk-time ratio, topic coverage from AssemblyAI

Step 4: AI Annotation (Claude Sonnet 4.5, single pass)
  Input: Full transcript + scores + persona profile + AssemblyAI analysis
  Output (structured JSON):
    - Moment-by-moment annotations:
      [{ timestamp, type: "strength"|"weakness"|"missed_opportunity"|"turning_point",
         text: "annotation text", severity: 1-5 }]
    - Annotated transcript:
      [{ segment, speaker, text, annotations: [...] }]
    - Playbook:
      { openingRewrite, keyTalkingPoints, objectionResponses, closingStrategy }

Step 5: Storage
  - session_reports table (scores, findings, explainability)
  - session_transcript_segments table (with annotation column)
  - session_suggestions table (playbook)
```

### Annotation Types

| Type | Trigger | Example |
|------|---------|---------|
| `strength` | User provides quantified evidence | "Strong: specific 23% metric with timeline" |
| `weakness` | Vague language or missed question | "Vague claim here -- should have cited the pilot results" |
| `missed_opportunity` | Executive gave opening, user didn't capitalize | "They asked about ROI -- you should have presented the unit economics" |
| `turning_point` | Sentiment shift or pressure change | "Conversation turned adversarial here after timeline question" |
| `persona_note` | Persona-specific observation | "This executive values data -- your narrative approach didn't land" |

### What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Gong / Chorus / Fireflies | Enterprise SaaS products for sales teams. Wrong abstraction -- they analyze real calls, not simulations. No API for custom annotation schemas. | Custom pipeline with AssemblyAI + Claude |
| GPT-4.1-mini for annotation | Annotations require nuanced reasoning about conversational dynamics. Mini models produce shallow annotations. | Claude Sonnet 4.5 (better reasoning for the cost) |
| Real-time annotation during call | Annotations need full-call context to identify patterns. Real-time produces worse quality. | Batch annotation after call ends (with coaching during call) |

---

## Combined Stack Summary

### New Dependencies to Add

```bash
# Core real-time infrastructure
npm install @livekit/agents @livekit/rtc-node livekit-server-sdk

# Avatar integration (pick based on provider choice)
npm install @livekit/agents-plugin-hedra    # For stylized avatars
# OR use Tavus via raw API (no npm package, already integrated)

# Data ingestion
npm install @mendable/firecrawl-js          # Web scraping + extraction
npm install assemblyai                       # Audio/video transcription

# LLM SDKs (replace raw fetch for better DX)
npm install @anthropic-ai/sdk               # Claude API
# Keep raw fetch for: Gemini, OpenAI (already working), Exa, Supadata, Apify

# Real-time transcription
npm install @deepgram/sdk                   # Real-time STT for coaching
```

### Model Allocation Matrix

| Task | Model | Why This Model | Latency Req |
|------|-------|---------------|-------------|
| Source discovery | Perplexity Sonar + Exa | Specialized search | <5s |
| Content extraction schema | Gemini 2.5 Flash | Fast structured output | <3s |
| Persona synthesis | Claude Opus 4.6 | Deep reasoning, 1M context | <30s (one-time) |
| Live conversation turns | OpenAI Realtime API (voice) or GPT-4.1-mini (text) | Lowest latency | <500ms |
| Real-time coaching hints | Gemini 2.5 Flash | Fast, cheap | <1.2s |
| Post-call annotation | Claude Sonnet 4.5 | Good reasoning, moderate cost | <15s |
| Post-call playbook | Claude Sonnet 4.5 | Same pass as annotation | <15s |

### Cost Estimate Per Session

| Component | Unit Cost | Per Session Est. |
|-----------|-----------|-----------------|
| Persona synthesis (one-time) | Claude Opus: ~$1.05 (200K in + 2K out) | $1.05 (amortized) |
| Live call (10 min) | OpenAI Realtime: ~$0.06/min | $0.60 |
| Avatar rendering (10 min) | Tavus/HeyGen: ~$0.50-1.00/10 min | $0.75 |
| Real-time coaching (10 min) | Gemini Flash: ~$0.02 + Deepgram: ~$0.08 | $0.10 |
| Post-call analytics | Claude Sonnet: ~$0.15 + AssemblyAI: ~$0.025 | $0.18 |
| **Total per session** | | **~$2.68** |

---

## Version Compatibility Matrix

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| Next.js 15.2.1 | Node >= 18.17, React 19 | Keep current |
| @livekit/agents latest | Node >= 18, TypeScript >= 5.0 | Compatible with existing stack |
| @mendable/firecrawl-js ^4.15 | Node >= 18 | ESM and CommonJS support |
| @anthropic-ai/sdk latest | Node >= 18, TypeScript >= 4.7 | Structured output via `output_config.format` |
| assemblyai ^4.x | Node >= 18 | WebSocket streaming + REST batch |
| @deepgram/sdk latest | Node >= 18 | WebSocket-based streaming |

---

## Open Questions (Needs Phase-Specific Research)

1. **LiveKit TypeScript avatar plugin coverage**: Context7 confirms Anam, Hedra, Beyond Presence, and LemonSlice have TS plugins. Tavus plugin exists in Python but TS status is unclear. May need to build a thin adapter.

2. **OpenAI Realtime API + LiveKit integration**: How exactly does the Realtime API's WebRTC connection compose with LiveKit's room model? LiveKit has documented STT/LLM/TTS pipelines, but the Realtime API bundles all three. Needs hands-on prototyping.

3. **Hedra vs HeyGen LiveAvatar for stylized avatars**: Both support stylized looks. HeyGen has a more mature streaming SDK (`@heygen/streaming-avatar` on npm). Hedra has a LiveKit plugin. Need to compare actual avatar quality for the "clearly AI but polished" aesthetic.

4. **Apify LinkedIn Actor reliability**: LinkedIn scraping is inherently fragile. Need to test current success rates and determine if the cost ($49+/mo for Apify plan) is justified vs. just accepting LinkedIn as a partial data source.

5. **Claude structured output reliability**: The `output_config.format` parameter was recently introduced. Need to validate it produces consistent results for the complex PersonaProfile schema, especially with extended thinking enabled.

---

## Sources

### Verified via Context7 (HIGH confidence)
- LiveKit Agents docs: avatar plugins (Anam, Hedra, Beyond Presence, LemonSlice, LiveAvatar) with TypeScript code examples
- Firecrawl docs: scrape, batch_scrape, extract endpoints with Zod-compatible schema extraction
- Deepgram docs: real-time WebSocket streaming transcription setup in JavaScript

### Verified via Official Docs (MEDIUM-HIGH confidence)
- [OpenAI Realtime API](https://platform.openai.com/docs/guides/realtime) -- WebRTC support, VAD, voice conversation
- [Tavus CVI Overview](https://docs.tavus.io/sections/conversational-video-interface/cvi-overview) -- Phoenix-3, Raven-0, Sparrow-0 models
- [ElevenLabs Conversational AI 2.0](https://elevenlabs.io/blog/conversational-ai-2-0) -- sub-100ms latency voice agents
- [HeyGen LiveAvatar](https://www.heygen.com/interactive-avatar) -- Streaming Avatar SDK with WebRTC
- [D-ID Agents 2.0](https://www.d-id.com/ai-agents/) -- V2-V4 avatar generations
- [AssemblyAI Universal-Streaming](https://www.assemblyai.com/universal-streaming) -- 300ms P50 latency
- [Deepgram Nova-3 Pricing](https://deepgram.com/pricing) -- $0.0077/min streaming
- [Gemini 2.5 Structured Output](https://blog.google/technology/developers/gemini-api-structured-outputs/) -- JSON Schema improvements Nov 2025
- [Claude Opus 4.6](https://www.anthropic.com/claude/opus) -- 1M context, $5/$25 per M tokens
- [Firecrawl changelog](https://www.firecrawl.dev/changelog) -- v2.8.0 features, @mendable/firecrawl-js v4.15.0

### Web Search (MEDIUM confidence, cross-referenced)
- [LiveKit Series C announcement](https://blog.livekit.io/livekit-series-c/) -- 1M+ monthly agent downloads
- [Supadata YouTube Transcript API](https://supadata.ai/youtube-transcript-api) -- social media transcript extraction
- [Firecrawl vs Apify comparison](https://blog.apify.com/firecrawl-vs-apify/) -- Firecrawl for web, Apify for social
- [Exa pricing update](https://exa.ai/docs/changelog/pricing-update) -- $0.003/search + $0.001/contents
- [HeyGen Streaming Avatar SDK](https://docs.heygen.com/docs/streaming-avatar-sdk) -- npm @heygen/streaming-avatar

---
*Stack research for: Highstake real-time AI conversation simulation*
*Researched: 2026-03-05*

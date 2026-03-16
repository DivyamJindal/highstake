# Pitfalls Research

**Domain:** Real-time AI conversation simulation with persona building, live avatar calls, and post-call analytics
**Researched:** 2026-03-05
**Confidence:** HIGH (grounded in current codebase analysis + 2025-2026 industry research)

## Critical Pitfalls

### Pitfall 1: Silent Fallback Cascade — The Entire App Runs on Heuristics Without Anyone Knowing

**What goes wrong:**
The system silently degrades from LLM-powered responses to hardcoded heuristic fallbacks at every layer: persona generation, turn simulation, coaching suggestions. The user sees a functioning app but gets generic, template-driven output that has no relationship to the actual executive they're rehearsing with. The persona doesn't behave like the target person. The coaching is boilerplate. The scores are formulaic. The product's core promise — rehearsing against *this specific person* — is unmet, but nothing visibly breaks.

**Why it happens:**
Defensive coding treats every LLM failure as recoverable: JSON parse failure falls back to regex extraction, which falls back to heuristic synthesis. The fallback chain in `lib/services/llm.ts` (lines 57-74, 76-150) silently swallows parse errors. `requestStructuredJson` hardcodes to Gemini only (line 228-235). Suggestions generation in `lib/services/suggestions.ts` falls back to `heuristicSuggestion` with no user-facing signal. Persona generation falls back to `synthesizePersonaProfile` (keyword matching) when LLM fails. There is zero monitoring of the LLM-vs-heuristic ratio.

**How to avoid:**
- Track and surface the "fidelity mode" of every output: `llm`, `heuristic`, or `degraded`. The user must see a quality indicator.
- Set a quality gate: if persona generation falls back to heuristic, block the session from starting a live call (offer text-mode only with a warning).
- Add structured logging for every fallback event with the failure reason. Monitor the ratio in production. If heuristic rate exceeds 20%, alert.
- Make LLM calls reliable by using provider SDKs (not raw fetch with manual JSON parsing), retrying with exponential backoff, and supporting multiple providers (OpenAI + Gemini, not just Gemini for persona).

**Warning signs:**
- All personas feel generic regardless of which executive is selected.
- Coaching suggestions use the same phrasing across different sessions.
- No production logs showing LLM call success/failure rates.
- Test suite only covers heuristic paths (currently true — no LLM integration tests exist).

**Phase to address:**
Phase 1 (Data & Persona Quality). This must be solved before live call integration, because a high-quality call experience built on a generic persona is still a bad product.

---

### Pitfall 2: Latency Death Spiral in Real-Time Conversation

**What goes wrong:**
The round-trip time from user speech to avatar response exceeds 2 seconds, destroying the illusion of conversation. The pipeline is: user audio -> VAD -> ASR -> LLM inference -> TTS -> avatar lip sync -> render. Each step adds 200-500ms. Without careful optimization, total latency reaches 3-5 seconds, making the call feel like a bad video conference rather than a conversation. Users stop mid-sentence because they think the AI froze.

**Why it happens:**
Developers treat the pipeline as a serial chain: wait for full user utterance, transcribe it, send to LLM, wait for full response, synthesize speech, render avatar. Natural conversation requires streaming at every stage. The current app adds artificial delays (55ms per SSE chunk in `app/api/sessions/[id]/live/route.ts` lines 200-201) and uses non-streaming LLM calls for turn generation. Provider-hosted solutions (Tavus CVI, Simli) handle some of this internally, but the persona prompt and context injection still run through the app's server, adding a hop.

**How to avoid:**
- Use a provider that handles the full ASR -> LLM -> TTS -> avatar pipeline in a single hosted service (Tavus CVI, ElevenLabs Conversational AI, or a LiveKit-based stack). Do not build the pipeline yourself.
- Measure and budget latency: total round-trip must be under 1500ms. Break it down: ASR < 300ms, LLM TTFT < 400ms, TTS TTFB < 200ms, avatar render < 200ms, network < 200ms.
- Use streaming everywhere: stream ASR results to LLM, stream LLM tokens to TTS, stream TTS audio to avatar.
- Remove artificial delays. The 55ms chunk delay must go.
- Pre-warm connections: keep WebRTC sessions open, pre-authenticate with LLM providers, keep TTS sessions warm.

**Warning signs:**
- Users report "awkward pauses" or "the AI seems slow."
- Average response time exceeds 1.5 seconds in telemetry.
- Users talk over the AI because they think it stopped.
- The conversation feels like texting, not talking.

**Phase to address:**
Phase 3 (Live Call Integration). This is the core experience. Latency budget must be defined before selecting a call provider.

---

### Pitfall 3: Data Ingestion Produces Empty or Poisoned Personas

**What goes wrong:**
The persona is built from web-scraped content that is either (a) empty because scraping failed silently, (b) wrong because it's about a different person with the same name, (c) stale because the data is years old, or (d) boilerplate because LinkedIn/corporate bios are marketing copy, not communication style signals. The resulting persona is a generic executive archetype, not the specific person.

**Why it happens:**
- LinkedIn blocks automated scraping aggressively (status 999, captcha, auth walls). The current code in `lib/services/ingestion.ts` (lines 46-54) detects these but has no reliable workaround.
- DuckDuckGo HTML scraping (`lib/services/discovery.ts` line 256-274) uses fragile regex on HTML class names. When DuckDuckGo changes their markup, discovery returns zero results silently.
- Jina Reader (`r.jina.ai`) is a free service with no SLA. It can go down or rate-limit without notice.
- YouTube video content — the richest source for communication style — requires transcription. The current code routes YouTube URLs through Jina Reader but does not extract actual speech patterns, cadence, or verbal tics.
- Source ingestion is sequential (for-loop in `lib/services/ingestion.ts` line 454), making it slow (up to 2 minutes for 8 sources) and fragile (one timeout blocks the chain).
- Name disambiguation is absent. Searching "John Smith CEO" returns content about dozens of different people.

**How to avoid:**
- Use APIs instead of scraping: Exa for web content (already partially implemented), Proxycurl or similar for LinkedIn profiles, YouTube Data API + Whisper/AssemblyAI for video transcription.
- Implement name disambiguation: cross-reference company name, role title, and other identifying details across sources. Reject sources that don't mention the target person's company or role.
- Parallelize ingestion with `Promise.allSettled` and a concurrency limiter (3-4 parallel fetches).
- Require a minimum evidence threshold before allowing persona generation. The current `PersonaEvidenceStats.degradedMode` check (evidence score < 55 or < 3 ingested sources) is the right idea but is not enforced as a gate.
- Allow user-provided context (meeting notes, emails, prior interactions) to supplement public data. This is mentioned in PROJECT.md but not yet implemented.
- Separate "biographical facts" from "communication style signals." A Forbes article about someone's deal is biographical; a podcast interview reveals how they actually communicate.

**Warning signs:**
- Multiple ingested sources have `status: "failed"` or empty `rawText`.
- The persona's `communicationStyle`, `typicalObjections`, and `pressureTraits` are identical to the heuristic defaults.
- Users say "this doesn't sound like them at all."
- Discovery returns fewer than 3 sources for well-known executives.

**Phase to address:**
Phase 1 (Data & Persona Quality). This is the foundation. Everything downstream — call quality, coaching relevance, analytics accuracy — depends on persona fidelity.

---

### Pitfall 4: Turn-Taking and Interruption Handling That Breaks Conversation Flow

**What goes wrong:**
The AI doesn't know when the user has finished speaking, leading to one of two failure modes: (1) the AI responds too early, cutting the user off mid-sentence, or (2) the AI waits too long, creating dead silence. Interruptions — a critical feature for simulating a challenging executive — either don't work (the AI politely waits for the user to finish) or fire randomly (interrupting the user during a strong answer).

**Why it happens:**
Simple Voice Activity Detection (VAD) uses silence duration as a proxy for "user is done speaking." But users pause to think, breathe, or look at notes. A 600ms silence threshold triggers false positives constantly. The current simulation engine (`lib/services/simulation.ts`) has hardcoded interrupt strings per trigger type, but these are template-driven and not responsive to the actual audio/semantic content of what the user is saying. Interruptions in the text-based simulation are a separate concept from audio-level interruptions in a live call.

**How to avoid:**
- Use semantic turn detection, not just silence-based VAD. Modern providers (LiveKit, Tavus CVI) offer transformer-based end-of-turn detection that considers sentence structure, prosody, and context.
- Define interruption triggers at the prompt level: tell the persona LLM "interrupt when the user is being vague for more than 15 seconds" or "interrupt when they make an unsupported claim." Let the LLM decide the content of interruptions; don't hardcode interrupt strings.
- Implement barge-in: when the user starts speaking during the AI's response, the AI should stop immediately (within 300ms), not finish its sentence.
- Test with real users early. Turn-taking bugs are almost impossible to catch in automated tests.

**Warning signs:**
- Users complain about being "talked over" or about "awkward silences."
- The AI never interrupts even when the user rambles for 30+ seconds.
- Interruptions feel random rather than contextually motivated.
- The AI responds to incomplete sentences.

**Phase to address:**
Phase 3 (Live Call Integration). Turn-taking is primarily handled by the call provider's pipeline, but the prompt engineering and interruption strategy must be designed alongside it.

---

### Pitfall 5: Avatar That Triggers Uncanny Valley Rather Than Engagement

**What goes wrong:**
The avatar looks close-to-real but not quite right — frozen eyes, mechanical blinking, jaw movements that don't match speech, head that doesn't move naturally. Users focus on what's wrong with the avatar instead of engaging with the conversation content. The simulation feels creepy instead of challenging.

**Why it happens:**
Developers chase photorealism when stylization would be more effective. The uncanny valley is deepest at 90% realism — either go fully stylized (clearly AI) or invest in the highest tier of a proven provider. The current codebase supports both Tavus (photorealistic replicas) and Simli (stylized). PROJECT.md correctly states "stylized but polished AI avatar, not trying to impersonate" but the implementation hasn't committed to this direction.

**How to avoid:**
- Choose stylized over photorealistic. A clean, clearly-AI avatar that moves naturally is better than a near-photorealistic one that occasionally glitches. This aligns with PROJECT.md's stated direction.
- Use a provider whose avatar pipeline is optimized for real-time conversation (not pre-rendered video generation). Tavus CVI, Simli, and HeyGen Interactive Avatar are the current leaders.
- Test the avatar experience with real users before building the rest of the call UI. If the avatar is distracting, no amount of good persona engineering will save the product.
- Focus on the details that matter most for conversation: eye contact simulation, natural head movement, and lip sync timing. Static body is acceptable; frozen eyes are not.
- Have a graceful degradation path: if avatar quality is insufficient, offer an audio-only mode with a static stylized image rather than a glitchy video.

**Warning signs:**
- Users say the avatar is "creepy" or "distracting."
- Session abandonment rate is high in the first 30 seconds.
- Users close the video and keep talking to audio only.
- A/B tests show no engagement improvement from avatar vs. audio-only.

**Phase to address:**
Phase 3 (Live Call Integration). Avatar selection is part of provider evaluation.

---

### Pitfall 6: Persona Hallucination — The AI Invents Facts About the Executive

**What goes wrong:**
The AI persona states positions, opinions, or facts about the executive that are fabricated. It might say "As I discussed in my keynote at Davos..." when the executive never spoke at Davos, or attribute investment theses the person never held. The user rehearses against false information and is worse prepared for the real conversation.

**Why it happens:**
LLMs fill knowledge gaps with plausible-sounding guesses. OpenAI's o3 model hallucinates 33% of the time on the PersonQA benchmark; o4-mini is even worse at 48%. When the persona prompt says "You are [Executive Name], CEO of [Company]," the LLM draws on its training data about that person — which may be wrong, outdated, or confused with someone else. The persona profile from ingested sources provides grounding, but if ingestion failed (Pitfall 3), the LLM has nothing to ground against.

**How to avoid:**
- Constrain the persona's knowledge to what's in the ingested sources. The system prompt must say: "Only reference positions, opinions, and facts explicitly stated in the following source material. If you don't have information about a topic, say 'I'd need to think about that' rather than inventing an answer."
- Include source citations in the persona profile and instruct the LLM to reference them. The current `PersonaProfile` has a `citations` field — use it in the system prompt.
- Post-process LLM responses to flag statements that don't match any ingested source content. This can be a lightweight keyword/entity check, not a full fact-verification system.
- Set the LLM temperature low (0.3-0.5) for persona responses to reduce creative confabulation.
- Display a disclaimer to the user: "This persona is based on public information and may not perfectly represent [Name]'s actual views."

**Warning signs:**
- The persona references specific events, quotes, or positions that aren't in any ingested source.
- Users who know the target executive say "they would never say that."
- The persona gives the same response regardless of which executive is selected.
- The persona's communication style doesn't match what's visible in their public talks/interviews.

**Phase to address:**
Phase 1 (Data & Persona Quality) for grounding, Phase 3 (Live Call) for prompt engineering and response constraints.

---

### Pitfall 7: Real-Time Coaching That Distracts Rather Than Helps

**What goes wrong:**
The coaching pane fires too frequently, shows obvious advice ("be more specific"), arrives too late to be actionable, or forces the user into split attention between the conversation and the coaching UI. Research shows micro-distractions during live calls increase cognitive strain and degrade performance by up to 40%. From the simulated executive's perspective, the user appears distracted — they pause, break eye contact, and hesitate while reading coaching text.

**Why it happens:**
The coaching AI operates on the same latency-bound pipeline as the conversation: it receives the transcript, calls an LLM, and renders the result. By the time a coaching hint appears, the conversation has moved on. Developers solve this by showing more hints more often, which compounds the distraction problem. The current implementation (`lib/services/llm.ts` `generateCoachingHint`) generates a single hint per exchange with a max of 20 words, which is the right constraint — but the timing and relevance are not optimized.

**How to avoid:**
- Show coaching hints *between* turns, not during the user's speech. Display a hint after the executive finishes speaking and before the user responds.
- Limit frequency: maximum one hint every 2-3 exchanges, not every exchange.
- Make hints actionable and specific: "Mention your Q3 pipeline numbers" not "Be more specific." The hint must reference specific content from the persona's known priorities.
- Use a visual design that doesn't demand attention: subtle peripheral notification, not a modal or prominent card. Think "heads-up display," not "pop-up."
- Let the user toggle coaching on/off mid-call.
- Pre-compute likely coaching points from the persona profile before the call starts, so hints can be served instantly without waiting for LLM inference.

**Warning signs:**
- Users ignore coaching hints entirely (low click/read rate on hint UI).
- Users perform worse with coaching enabled vs. disabled.
- Hints arrive 3+ seconds after the relevant exchange.
- Hints repeat the same advice across different conversation contexts.

**Phase to address:**
Phase 4 (Real-Time Coaching). This should be built after the live call works well without coaching. Adding coaching to a broken call makes both worse.

---

### Pitfall 8: Post-Call Analytics That Look Impressive But Don't Improve Performance

**What goes wrong:**
The scorecard shows numbers (clarity: 72, persuasion: 68, evidence depth: 54) that the user can't act on. The annotated transcript highlights "you lost them here" without explaining why or what to say instead. The playbook gives generic advice ("use more data points") that isn't specific to the target executive's priorities. Users look at the report once, feel vaguely bad or good, and never reference it before the actual conversation.

**Why it happens:**
Analytics are designed around what's easy to measure (word count, vague phrase ratio, talk time) rather than what's useful to know (did you address their top concern? did you anticipate their likely objection?). The current scoring engine (`lib/services/scoring.ts`) computes scores from text analysis (keyword matching, vague ratio, topic coverage) which produces consistent numbers but not meaningful feedback. The scores don't correlate with actual conversation outcomes because they measure surface-level text features.

**How to avoid:**
- Anchor every score to the persona's specific priorities. Instead of "clarity: 72," show "Addressed 2 of 4 of [Name]'s known strategic priorities." The current `topicAddressed` function does this partially — make it the primary display.
- Make the annotated transcript comparative: show what the user said next to what a strong response would look like. The `openingRewrite` in suggestions is the right pattern — apply it to every weak moment.
- Structure the playbook around the actual conversation's executive: "Before meeting [Name], prepare answers for: [their top 3 objections based on persona data]."
- Track improvement across sessions: "Your objection handling improved from 45 to 72 over 3 rehearsals." The analytics time-series infrastructure exists (`lib/services/analytics.ts`) — use it for cross-session trends.
- The litmus test for every metric: "If this number changes, does the user know what to do differently?" If no, cut it.

**Warning signs:**
- Users don't return for a second session (the report didn't motivate them to rehearse again).
- Users screenshot the score card but not the playbook (scores feel like a grade, not a tool).
- The playbook reads the same regardless of which executive the session was with.
- Users report they don't feel more prepared after reviewing the report.

**Phase to address:**
Phase 5 (Post-Call Analytics). Build after call quality is solid so analytics are based on real conversation data, not text-mode simulation artifacts.

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Heuristic fallback for every LLM call | App never crashes on LLM failure | Users unknowingly get template output; quality regression is invisible | Never for persona/turn generation. Acceptable for non-critical features (suggestions, coaching hints) with user-visible quality indicator. |
| Raw `fetch` instead of provider SDKs for OpenAI/Gemini | No dependencies, full control | Manual JSON parsing with fragile regex, no automatic retries, no streaming support, manual auth handling | Only during prototyping. Replace with SDKs before production. |
| DuckDuckGo HTML scraping for discovery | Free, no API key needed | Breaks silently when HTML changes, rate-limited aggressively, returns low-quality results | Never as primary. Acceptable as last-resort fallback behind Exa/Perplexity. |
| Sequential source ingestion | Simpler code, easier error handling | 2+ minute wall-clock time for 8 sources, user waits through entire pipeline | Only in MVP. Must parallelize before launch. |
| File-based JSON database | Zero setup for development | Process-local write lock breaks with multiple workers, entire DB read on every operation, unbounded file growth | Only for local development. Never deploy. |
| Hardcoded interrupt/response templates | Predictable behavior, no LLM dependency | Persona sounds the same regardless of executive, users recognize repeated phrases after 2 sessions | Only for text-mode simulation. Live call must use LLM-driven responses. |

## Integration Gotchas

Common mistakes when connecting to external services.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Tavus CVI | Treating it as a video generation tool rather than a real-time conversation platform. Sending full persona context on every turn instead of configuring it at session creation. | Configure persona system prompt and knowledge at conversation creation. Let Tavus handle the ASR/LLM/TTS pipeline internally. Only inject context updates through their API. |
| LinkedIn data | Scraping directly, getting 999 blocks and captchas. Storing raw HTML that contains no useful communication style data. | Use a LinkedIn data API (Proxycurl, Exa with LinkedIn content type). Extract only structured profile data. LinkedIn profiles are biographical — they don't reveal communication style. Deprioritize them vs. video/podcast content. |
| OpenAI/Gemini structured output | Prompting for JSON and parsing the response string. Retrying on parse failure with the same prompt. | Use the `response_format` / `structured_output` parameter. Define the schema in the API call, not just in the prompt. Models return validated JSON directly. |
| YouTube/podcast transcription | Using generic URL-to-text services that return video descriptions, not transcriptions. Treating transcript text the same as article text. | Use dedicated transcription APIs (AssemblyAI, Deepgram, Whisper). Tag transcript text as "spoken content" — it's the highest-signal source for communication style. |
| WebRTC for live calls | Building your own WebRTC signaling server and media pipeline. | Use a managed platform (LiveKit, Daily, Tavus). WebRTC infrastructure is extremely complex (STUN/TURN servers, codec negotiation, adaptive bitrate). |
| Webhook transcript ingestion | Assuming a stable webhook payload schema. The current code probes 4+ possible key names and 6+ role aliases in `lib/services/tavus.ts` (lines 229-313). | Log raw webhook payloads in production. Pin to a specific API version. Write tests against real sample payloads. Fail loudly (not silently) when payload structure changes. |

## Performance Traps

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Dashboard N+1 queries: 3 parallel DB calls per session | Dashboard load time grows linearly with session count | Add a `getDashboardData()` repository method using SQL JOINs | >50 sessions (150+ round trips) |
| Cleanup on every read request | Every page load triggers full session scan + potential deletion | Move to scheduled cron job, remove from read paths | >100 sessions, or multiple concurrent users |
| Entire JSON file read/parsed on every operation | File backend becomes unusable as data accumulates | Use Supabase in production; add file size warning in dev | >500 sessions (~50MB JSON file) |
| Sequential source ingestion with 15s timeout per source | 2+ minute wait during executive setup | Parallelize with `Promise.allSettled` and concurrency limiter (3-4) | Always — this is user-facing wait time |
| LLM calls without streaming for turn generation | Response latency = full generation time (2-5 seconds) | Stream tokens and render progressively | Always — directly impacts conversation feel |
| No connection pooling for Supabase | New connection per API route invocation in serverless | Use Supabase connection pooler (PgBouncer mode) or a persistent client | >10 concurrent users on Vercel |

## Security Mistakes

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| No auth on any API route — all 17+ endpoints completely open | Anyone can create sessions, consume LLM credits, read all data. A single tweet with the URL could burn through API budgets in hours. | Add auth middleware before public deployment. At minimum, a shared API key for all routes. |
| Wildcard remote image pattern (`hostname: "**"`) in next.config.ts | SSRF via Next.js image optimization proxy — attacker can probe internal network endpoints through your server | Restrict to known image source domains |
| Webhook token as query parameter, optional (empty = no auth) | Webhook endpoint is open if env var is unset. Token in URL appears in server logs. | Move to `Authorization` header. Make token required. |
| Gemini API key in URL query parameter | Key appears in server-side fetch URLs, which may be logged by proxies, CDNs, or monitoring tools | Use Gemini SDK or pass key via header |
| No rate limiting on LLM-backed endpoints | Unbounded API credit consumption. `/api/sessions/[id]/live` can be called in a loop. | Add rate limiting per IP or session. Set per-session turn limits. |
| BYOK API keys handled in server memory | User-provided Tavus API keys transit through your server. Masked hint is stored, but the full key is in process memory. | If BYOK is needed, validate key format, ensure no logging of the key value, document the trust model. |

## UX Pitfalls

Common user experience mistakes in this domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Long setup time before call starts (discover + ingest + generate persona = 2-5 minutes) | Users abandon before experiencing the core product | Show progressive results: display sources as they're discovered, show persona building in real-time, let user start call as soon as minimum viable persona is ready |
| Coaching hints that demand attention during conversation | Users lose their train of thought, perform worse with coaching than without | Subtle peripheral hints between turns, not during speech. Let users opt out. Pre-compute hint candidates. |
| Scores without context ("Persuasion: 68") | Users don't know if 68 is good or bad, or what to do about it | Anchor to persona: "Addressed 2/4 of their priorities." Show what changed: "Up from 52 last session." Show what to do: "Next time, lead with the Q3 results." |
| Post-call report that's a wall of text | Users skim the score, ignore the playbook | Structure as: (1) one-sentence verdict, (2) top 3 things to fix, (3) suggested talking points for the real meeting. Everything else is expandable detail. |
| Avatar video that takes over the entire screen | User can't reference notes, see coaching hints, or manage the call | Picture-in-picture or side-by-side layout. The avatar is a conversation partner, not a movie. |
| No way to retry a specific part of the conversation | Users must restart the entire session to practice a weak answer | Allow "rewind to moment" — replay the executive's question and let the user try a different response |

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **Persona generation:** Often missing *communication style* differentiation. Verify: run 3 different executives through persona generation and confirm their `communicationStyle`, `typicalObjections`, and `pressureTraits` are meaningfully different, not just slightly shuffled keywords.
- [ ] **Live call integration:** Often missing *barge-in / interruption* handling. Verify: during a call, start speaking while the AI is talking. The AI should stop within 300ms, not finish its sentence.
- [ ] **Scoring engine:** Often missing correlation with *actual conversational quality*. Verify: score a clearly terrible pitch (vague, no data, off-topic) and a clearly excellent pitch. The scores should be dramatically different, not 45 vs 55.
- [ ] **Transcript ingestion:** Often missing segments or misordering them. Verify: after a 5-minute call, the transcript should have 15-25 segments in chronological order with correct speaker attribution.
- [ ] **Coaching hints:** Often missing *timing context*. Verify: the hint should reference what was just discussed, not give generic advice that could apply to any conversation.
- [ ] **Data ingestion:** Often missing *video/podcast content* — the richest signal for communication style. Verify: for an executive with YouTube talks, the ingested sources include transcript text from those videos, not just the video page metadata.
- [ ] **Post-call playbook:** Often missing *executive-specific* recommendations. Verify: the playbook for Executive A should reference their specific priorities and objections, not give generic pitch advice.
- [ ] **Session analytics:** Often missing *cross-session trends*. Verify: after 3 sessions with the same executive, the dashboard shows improvement trends, not just the latest session's numbers.

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Silent fallback cascade | MEDIUM | Add fallback telemetry retroactively. Audit existing sessions to determine what percentage ran on heuristics. Set up alerting. Does not require rewriting the fallback logic — just making it visible. |
| Latency death spiral | HIGH | Requires re-evaluating the call provider and potentially switching. If using a self-assembled pipeline, switch to a hosted solution (Tavus CVI, ElevenLabs). Budget 2-3 weeks for provider migration + testing. |
| Empty/poisoned persona data | LOW | Re-run ingestion with improved sources. Personas can be regenerated without affecting session history. Add manual source upload as an escape valve. |
| Turn-taking failures | MEDIUM | Tune VAD settings and end-of-turn thresholds on the provider side. May require prompt engineering changes. Test with 5-10 real users to calibrate. |
| Uncanny valley avatar | MEDIUM | Switch from photorealistic to stylized avatar. Most providers offer both. Does not require re-architecting — it's a configuration/provider choice. |
| Persona hallucination | LOW | Add grounding constraints to system prompt. Lower temperature. Add post-processing check. These are prompt/config changes, not code rewrites. |
| Distracting coaching | LOW | Reduce frequency, change timing to between-turns only, make it opt-in. These are UX/timing changes, not architectural. |
| Vanity metrics | MEDIUM | Redesign the report template around persona-anchored insights. Requires rethinking the scoring model, not just the UI. Budget 1-2 weeks. |

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Silent fallback cascade | Phase 1 (Data & Persona) | Every LLM call has telemetry. Heuristic rate < 20% in production. Quality mode visible in UI. |
| Latency death spiral | Phase 3 (Live Call) | Measure p50 and p95 response latency. p95 < 1500ms. No artificial delays in pipeline. |
| Empty/poisoned persona data | Phase 1 (Data & Persona) | Minimum 3 ingested sources with non-empty text. Evidence score > 55. Persona differs meaningfully across executives. |
| Turn-taking failures | Phase 3 (Live Call) | 5 real user tests. Users report natural conversation flow. Barge-in works within 300ms. |
| Uncanny valley avatar | Phase 3 (Live Call) | User survey: "Did the avatar distract you from the conversation?" < 20% yes. |
| Persona hallucination | Phase 1 (Persona) + Phase 3 (Live Call) | Spot-check 10 persona responses per session against source material. Hallucination rate < 10%. |
| Distracting coaching | Phase 4 (Coaching) | A/B test: users with coaching perform >= users without coaching on post-call quiz. |
| Vanity metrics | Phase 5 (Analytics) | User survey: "Did the report help you prepare for the real conversation?" > 70% yes. |

## Sources

- [Engineering for Real-Time Voice Agent Latency — Cresta](https://cresta.com/blog/engineering-for-real-time-voice-agent-latency)
- [The Complete Guide to AI Turn-Taking — Tavus](https://www.tavus.io/post/ai-turn-taking)
- [Core Latency in AI Voice Agents — Twilio](https://www.twilio.com/en-us/blog/developers/best-practices/guide-core-latency-ai-voice-agents)
- [The Voice AI Stack for Building Agents in 2026 — AssemblyAI](https://www.assemblyai.com/blog/the-voice-ai-stack-for-building-agents)
- [AI Avatars Escape the Uncanny Valley — a16z](https://a16z.com/ai-avatars/)
- [AI Hallucination Statistics: Research Report 2026 — Suprmind](https://suprmind.ai/hub/insights/ai-hallucination-statistics-research-report-2026/)
- [AI Persona Simulation: Transforming Market Research — Jenova AI](https://www.jenova.ai/en/resources/ai-persona-simulation)
- [The "Miracle" of Real Time AI Coaching — Partners in EXCELLENCE](https://partnersinexcellenceblog.com/the-miracle-of-real-time-ai-coaching/)
- [Honest Look at Tavus Reviews — eesel.ai](https://www.eesel.ai/blog/tavus-reviews)
- [Is LinkedIn Scraping Dead in 2026? — Generect](https://generect.com/blog/linkedin-scraping/)
- [Best Practices for Building Voice Agents — AssemblyAI Docs](https://www.assemblyai.com/docs/voice-agent-best-practices)
- [Real-Time vs Turn-Based Voice Agent Architecture — Softcery](https://softcery.com/lab/ai-voice-agents-real-time-vs-turn-based-tts-stt-architecture)
- Current codebase analysis: `lib/services/llm.ts`, `lib/services/simulation.ts`, `lib/services/persona.ts`, `lib/services/ingestion.ts`, `lib/services/discovery.ts`, `lib/services/scoring.ts`, `lib/services/suggestions.ts`, `lib/services/tavus.ts`
- Known issues: `.planning/codebase/CONCERNS.md`

---
*Pitfalls research for: Real-time AI conversation simulation*
*Researched: 2026-03-05*

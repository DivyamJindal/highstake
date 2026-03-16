# Feature Research

**Domain:** AI-powered high-stakes conversation simulation (pitch practice / executive coaching)
**Researched:** 2026-03-05
**Confidence:** MEDIUM-HIGH (verified across 10+ competitor products, cross-referenced multiple review sources)

## Competitor Landscape (for context)

| Competitor | Focus | Persona Approach | Highstake Differentiation |
|---|---|---|---|
| Yoodli | Speech coaching (pacing, fillers, delivery) | Generic AI interviewer | We build personas of *specific real people* |
| SecondNature | Sales training roleplay | Generic buyer personas from uploaded scripts | We discover and ingest public data automatically |
| Hyperbound | Enterprise sales roleplay | ICP-based AI buyers, pre-built archetypes | We target any executive, not just sales buyers |
| PitchMonster | Gamified sales practice | Simple scenario-based | We go deep on persona fidelity, not breadth |
| Exec | Voice-based conversation practice | Role-based (manager, customer) | We simulate a named individual |
| Retorio | Behavioral analysis + video coaching | 93 photorealistic avatars, generic personas | We focus on conversation substance, not body language |
| Brevity | Financial advisor training | Industry-specific scenarios | We are person-specific, not industry-specific |
| Skillsoft CAISY | Enterprise L&D conversation simulator | Scenario-based (management, sales) | We are for external high-stakes, not internal HR |
| Crystal Knows | Personality profiling from LinkedIn | DISC profiles from public data | We go beyond personality typing to full persona |
| Pitchyouridea.ai | Investor pitch practice | 4 fixed avatars (angel, VC, banker, family) | We build custom personas from the actual target |

**Key insight:** No competitor builds AI personas of *specific named individuals* from their public footprint. Every competitor uses either generic archetypes, role-based personas, or fixed avatar types. This is Highstake's core moat.

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete.

#### 1. Data Ingestion & Persona Creation

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Auto-discover public sources for a named executive | Core promise of the product; users won't manually find every article | HIGH | Existing: DuckDuckGo, Perplexity, Exa. Needs: reliability, coverage |
| Ingest web pages (articles, blog posts, company bios) | Minimum viable data for persona building | MEDIUM | Existing via Jina Reader + direct fetch |
| Structured persona output (communication style, priorities, objection patterns) | Users need to understand what the AI "knows" about the person | MEDIUM | Existing. PersonaProfile type covers this |
| Persona confidence indicator | Users must know whether to trust the simulation | LOW | Existing: calibration.evidenceScore, sourceCoverage |
| User-provided context (notes, pitch deck text, meeting context) | Users always have private context the AI can't discover | LOW | Existing: contextText on PitchSession |
| Manual source addition | Auto-discovery misses things; users need to fill gaps | LOW | Existing: manual source support |

#### 2. Live Call Simulation

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Voice-based conversation (not text chat) | Every competitor offers voice; text feels like a chatbot, not a rehearsal | HIGH | Existing via Tavus/Simli but quality insufficient per user |
| Sub-2-second response latency | Conversations feel broken above 2s; competitors target <1s | HIGH | Requires WebRTC + optimized LLM pipeline |
| Natural turn-taking (interruptions, pauses) | Real conversations have interruptions; existing simulation has this | MEDIUM | Existing: interrupt events, pressure mechanics |
| Persona-consistent responses (stays in character) | The AI must sound like that specific person, not a generic chatbot | HIGH | Depends on persona quality + prompt engineering |
| Visual avatar or face during call | Competitors (Retorio, Tavus, Simli) all show a face; voice-only feels incomplete | HIGH | Existing via Tavus/Simli; needs provider evaluation |
| Session recording / transcript capture | Users need to review what happened | MEDIUM | Existing: TranscriptSegment, Tavus webhook ingestion |
| Graceful session start/end | Clear flow from "ready" to "in call" to "complete" | LOW | Existing session lifecycle |

#### 3. During-Call Coaching

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Separate coaching AI (not the persona AI) | Table stakes given PROJECT.md states this as a core constraint | HIGH | Architecture exists in concept; not yet implemented as live overlay |
| Real-time feedback display (text panel alongside call) | Users need coaching they can glance at during the call | MEDIUM | Requires parallel LLM stream + UI pane |
| Basic cues: "you're being vague", "use data", "address their concern" | Minimum useful coaching; competitors (Gong, Aircall) do this in real calls | MEDIUM | Requires real-time transcript analysis |

#### 4. Post-Call Analytics & Feedback

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Scorecard with multiple dimensions | Every competitor scores performance; users expect it | MEDIUM | Existing: clarity, persuasion, evidenceDepth, objectionHandling, executiveReadiness |
| Strengths and weaknesses identification | Generic "good job" is useless; users need specifics | MEDIUM | Existing: findings.strengths, vulnerabilities |
| Actionable recommendations | "Do X next time" not just "score: 72" | MEDIUM | Existing: recommendations array |
| Full transcript with speaker labels | Basic review capability | LOW | Existing: TranscriptSegment with speaker field |
| Session report generation | A shareable/reviewable summary document | MEDIUM | Existing: SessionReport |

#### 5. User Experience & Session Management

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Session history list | Users run multiple sessions; need to find past ones | LOW | Existing: dashboard with session listing |
| Create new session flow (pick executive, add context, start) | Core user journey | LOW | Existing: session/new/ flow |
| Pin/favorite sessions | Users want to keep important sessions accessible | LOW | Existing: isPinned on PitchSession |
| Session expiration / cleanup | Data hygiene; 30-day expiry exists | LOW | Existing: maintenance/cleanup route |
| Clean, minimal UI | "Linear/Notion feel" per PROJECT.md; current dark glassmorphic is being moved away from | MEDIUM | Active redesign per Phase 3 audit |

---

### Differentiators (Competitive Advantage)

Features that set the product apart. Not required at most competitors, but define Highstake's value.

#### 1. Data Ingestion & Persona Creation

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| YouTube/podcast video ingestion (audio transcription) | Captures communication *style* and verbal patterns that text can't convey; no competitor does this from public sources for a named person | HIGH | Needs: whisper/speech-to-text, YouTube transcript extraction. Huge persona fidelity boost |
| LinkedIn profile analysis | Most direct signal of an executive's priorities, background, communication style | HIGH | Existing discovery but LinkedIn blocks scraping. Needs robust approach (user paste, browser extension, or API) |
| Multi-source synthesis with citation tracking | Users can see *why* the AI thinks the exec cares about X; builds trust in the persona. Crystal Knows does personality typing but not full behavioral synthesis | HIGH | Existing: citations array on PersonaProfile. Needs better provenance display |
| Persona versioning and regeneration | As more sources are discovered, persona should improve; shows the system learns | LOW | Existing: version field on ExecutivePersona |
| Twitter/X post analysis | Quick signal on executive's public positions, hot takes, communication tone | MEDIUM | Not yet implemented. High signal-to-noise ratio for communication style |

#### 2. Live Call Simulation

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Persona-specific opening (references exec's known positions) | Immediately signals "this AI actually knows this person"; no competitor does this | MEDIUM | Partially existing: opening-prompt.ts. Needs deeper persona integration |
| Adaptive pressure escalation based on user performance | Makes simulation progressively harder like a real tough conversation; goes beyond static difficulty | MEDIUM | Existing: pressure mechanics in simulation.ts. Already a differentiator |
| Persona-aware objections (drawn from exec's known concerns) | "Marc would push back on margins because he said X at conference Y" -- not generic objections | HIGH | Requires high-quality persona data + prompt engineering. No competitor does named-person objections |
| Scenario-specific behavior (investor pitch vs sales vs internal) | Different conversation types need different persona behaviors | MEDIUM | Existing: ScenarioType. Partially implemented |
| Conversation branching based on what user brings up | Exec follows up on topics the user introduces, rather than running a script | MEDIUM | Requires good LLM prompting; more natural than competitors' scripted paths |

#### 3. During-Call Coaching

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Coaching tied to THIS specific executive's known concerns | "This exec cares about unit economics -- mention your CAC:LTV now" instead of generic "use data" | HIGH | Requires real-time persona awareness in coaching model. No competitor does person-specific live coaching |
| Evidence gap detection in real-time | "You haven't addressed scalability yet -- this exec always asks about it" | HIGH | Needs persona's evidenceExpectations compared against live transcript |
| Objection prediction ("they're about to push back on...") | Anticipatory coaching is more valuable than reactive coaching | HIGH | Requires modeling conversation flow + persona patterns |
| Visual coaching panel with priority-ordered suggestions | Not just a text stream but structured, glanceable guidance | MEDIUM | UI design challenge. Battle-card style display |

#### 4. Post-Call Analytics & Feedback

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Annotated transcript replay ("here you lost them", "this landed well") | Moment-by-moment learning; Gong does this for real calls, nobody does it for simulations | HIGH | Existing concept in PROJECT.md active requirements. Needs timestamp-aligned annotations |
| Actionable playbook for the real conversation | "For your actual meeting with [Name], lead with X, avoid Y, prepare data on Z" -- bridges simulation to reality | HIGH | Existing: suggestions.objectionPlaybook, missingEvidenceActions. Needs to be person-specific |
| Score explainability (why each score was given) | Builds trust in scoring; existing explainability field. Competitors score but rarely explain | MEDIUM | Existing: explainability on SessionReport. Differentiator if surfaced well |
| Cross-session progress tracking | "You've improved on objection handling but clarity dropped" -- longitudinal view | MEDIUM | Requires aggregating across sessions for same executive. Existing analytics foundation |
| Comparative scoring against persona expectations | "This exec expects evidence depth of 8/10 minimum; you scored 6" -- calibrated to the person | MEDIUM | Persona's evidenceExpectations can set the bar per dimension |

#### 5. User Experience

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Executive profile page (persona data, sources, confidence) | "Know your opponent" view before the call; builds confidence in the simulation | MEDIUM | Partially exists in create-session flow. Needs dedicated view |
| Pre-call briefing (exec's hot buttons, recommended talking points) | Helps user prepare, not just practice | LOW | Can be generated from persona data. High value, low effort |
| One-click re-run with same persona | "Let me try that again" is the core loop; must be frictionless | LOW | Session creation is close to this but could be more streamlined |
| Share session report | Users share with co-founders, coaches, mentors | LOW | Report generation exists; needs shareable link or PDF export |

---

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Photorealistic deepfake of the actual executive | "I want to see their face" | Legal liability (right of publicity), uncanny valley, ethical concerns, massive compute cost. Every competitor explicitly avoids this | Stylized but polished avatar that clearly signals "AI simulation." Use executive's photo as reference image, not deepfake target |
| Multi-person group simulation (board meeting with 5 executives) | "Real board meetings have multiple people" | Exponentially harder: multiple personas, turn management, cross-talk, latency multiplied. No competitor has shipped this successfully | Single-person focused simulation. User can run separate sessions for each key decision-maker |
| Real-time video analysis of user (body language, eye contact) | Retorio does this; seems valuable | Adds massive complexity, requires camera access, creates privacy concerns. Most users practice on phone/laptop. Yoodli's delivery analysis is shallow | Focus on conversation substance (what you say, how you handle objections) not delivery mechanics. Delivery coaching is a separate product |
| Integration with CRM/calendar (auto-detect upcoming meetings) | Enterprise feature request | Premature optimization; adds integration burden, data privacy complexity, scope creep. Validate core product first | Manual session creation. Add integrations only after product-market fit |
| Authentication and team features | "My sales team needs this" | Multi-tenant adds auth, RBAC, team management, billing complexity. Single-user mode is fine for v1 per PROJECT.md | Ship single-user, validate the core experience, then add teams |
| Mobile native app | "I want to practice on my phone" | Real-time voice + avatar + coaching pane is already pushing browser limits. Native app doubles surface area | Responsive web app. Voice calls work fine in mobile browsers |
| Auto-scheduling follow-up practice sessions | "Remind me to practice again" | Notification infrastructure, timezone handling, engagement optimization is premature | Show "last practiced X days ago" on dashboard. Let users self-schedule |
| Gamification (leaderboards, badges, streaks) | PitchMonster and Hyperbound have these; drives engagement | Highstake is for high-stakes preparation, not daily drill. Gamification trivializes the gravity of the use case | Show progress over time (score trends). Celebrate improvement without making it a game |

---

## Feature Dependencies

```
[Source Discovery]
    +--requires--> [Source Ingestion (web pages)]
                       +--requires--> [Persona Generation]
                                          +--requires--> [Live Call Simulation]
                                          +--enhances--> [Pre-call Briefing]
                                          +--enhances--> [During-call Coaching (persona-aware)]

[Live Call Simulation]
    +--requires--> [Avatar/Voice Provider Integration]
    +--requires--> [Real-time Transcript Capture]
    +--produces--> [Session Transcript]
                       +--requires--> [Scoring Engine]
                                          +--requires--> [Report Generation]
                                          +--enhances--> [Annotated Transcript Replay]

[Real-time Transcript Capture]
    +--enables--> [During-call Coaching]
    +--enables--> [Evidence Gap Detection]

[Scoring Engine]
    +--requires--> [Persona Data] (for calibrated scoring)
    +--enables--> [Cross-session Progress Tracking]

[Session Report]
    +--enhances--> [Actionable Playbook]
    +--enhances--> [Share/Export]

[YouTube/Podcast Ingestion] --enhances--> [Persona Generation] (communication style fidelity)
[Twitter/X Ingestion] --enhances--> [Persona Generation] (current positions, tone)
[LinkedIn Analysis] --enhances--> [Persona Generation] (background, priorities)
```

### Dependency Notes

- **Live Call Simulation requires Persona Generation:** The call is meaningless without a persona to drive the AI's behavior. Persona quality directly determines call quality.
- **During-call Coaching requires Real-time Transcript Capture:** Coaching AI needs to read what's being said as it's being said. Both depend on the call provider supporting live transcript streaming.
- **Annotated Transcript Replay requires Scoring + Transcript:** Annotations are the scoring engine's per-segment judgments overlaid on the transcript timeline.
- **Persona-aware Coaching requires Persona Data:** Generic coaching is table stakes; the differentiator is coaching calibrated to the specific executive's known concerns.
- **Cross-session Progress requires multiple completed sessions:** Cannot show progress until a user has run 2+ sessions against the same executive.
- **YouTube/Podcast Ingestion enhances but does not block Persona Generation:** Persona can be built from text sources alone; audio/video sources add fidelity.

---

## MVP Definition

### Launch With (v1)

Minimum viable product -- what's needed to validate that "practice a conversation with a specific person's AI persona" is valuable.

- [ ] **Reliable source discovery + ingestion for a named executive** -- auto-discover 5-15 sources, ingest text, handle failures gracefully. This is the data foundation.
- [ ] **High-fidelity persona generation from ingested sources** -- communication style, priorities, objection patterns, evidence expectations. User must read the persona and think "yes, that's them."
- [ ] **Voice-based live call with sub-2s latency** -- the call experience IS the product. Must work reliably end-to-end with a real avatar provider.
- [ ] **Persona-consistent AI behavior during the call** -- AI must stay in character, reference exec's known positions, ask relevant follow-ups.
- [ ] **Post-call scorecard with dimension scores + strengths/weaknesses** -- users need to know how they did and what to improve.
- [ ] **Full transcript capture and display** -- basic review capability.
- [ ] **Session management (create, list, view report)** -- core navigation.
- [ ] **Clean, minimal UI** -- professional look that inspires confidence.

### Add After Validation (v1.x)

Features to add once core call experience is working reliably.

- [ ] **During-call coaching pane** -- trigger: core call works; coaching adds a second dimension of value
- [ ] **Annotated transcript replay** -- trigger: users want to understand specific moments, not just overall score
- [ ] **YouTube/podcast ingestion** -- trigger: users report personas feel incomplete; audio sources improve style fidelity
- [ ] **Actionable playbook for real meeting** -- trigger: users ask "so what do I do in the actual meeting?"
- [ ] **Cross-session progress tracking** -- trigger: users return for 3+ sessions
- [ ] **Pre-call briefing** -- trigger: users want preparation help, not just practice
- [ ] **Score explainability display** -- trigger: users question why scores are what they are

### Future Consideration (v2+)

Features to defer until product-market fit is established.

- [ ] **Twitter/X and LinkedIn deep ingestion** -- platform API constraints make these unreliable; defer until clear demand
- [ ] **Persona-aware live coaching** (not just generic) -- requires both systems working well independently first
- [ ] **Share/export reports** -- collaboration features after single-user validation
- [ ] **Scenario templates** (investor pitch vs sales vs board) -- structured scenarios after free-form works
- [ ] **Objection prediction during call** -- advanced coaching that requires pattern modeling
- [ ] **Team/org features** -- multi-user only after single-user PMF

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Reliable source discovery + ingestion | HIGH | MEDIUM | P1 |
| High-fidelity persona generation | HIGH | HIGH | P1 |
| Voice-based live call (sub-2s latency) | HIGH | HIGH | P1 |
| Persona-consistent AI behavior | HIGH | HIGH | P1 |
| Post-call scorecard | HIGH | LOW (exists) | P1 |
| Full transcript capture | HIGH | LOW (exists) | P1 |
| Session management | HIGH | LOW (exists) | P1 |
| Clean UI redesign | MEDIUM | MEDIUM | P1 |
| During-call coaching pane | HIGH | HIGH | P2 |
| Annotated transcript replay | HIGH | MEDIUM | P2 |
| YouTube/podcast ingestion | MEDIUM | HIGH | P2 |
| Actionable playbook | HIGH | MEDIUM | P2 |
| Pre-call briefing | MEDIUM | LOW | P2 |
| Cross-session progress | MEDIUM | MEDIUM | P2 |
| Score explainability | MEDIUM | LOW | P2 |
| Twitter/X ingestion | MEDIUM | MEDIUM | P3 |
| LinkedIn deep analysis | MEDIUM | HIGH | P3 |
| Persona-aware live coaching | HIGH | HIGH | P3 |
| Share/export reports | LOW | LOW | P3 |
| Scenario templates | LOW | MEDIUM | P3 |
| Objection prediction | MEDIUM | HIGH | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when core is working
- P3: Nice to have, future consideration

---

## Competitor Feature Analysis

| Feature | Yoodli | SecondNature | Hyperbound | Exec | Highstake Approach |
|---------|--------|--------------|------------|------|-------------------|
| Persona source | None (generic) | Uploaded scripts/playbooks | ICP descriptions, call recordings | Role-based scenarios | Auto-discovered public footprint of named individual |
| Persona depth | N/A | Objections + mood | Pre-built buyer behaviors | Scenario-defined | Communication style, strategic priorities, evidence expectations, pressure traits |
| Live call voice | Yes | Yes | Yes (25 languages) | Yes | Yes (needs provider evaluation) |
| Avatar | No (audio only) | No clear avatar | No clear avatar | No clear avatar | Yes (stylized AI avatar) |
| During-call coaching | Delivery metrics only (pacing, fillers) | No | No | No | Person-specific coaching (planned differentiator) |
| Post-call scoring | Delivery scores | Persuasion, coverage, consistency | AI scorecards per methodology | AI feedback coach | Multi-dimensional + persona-calibrated |
| Annotated transcript | No | No | Call analysis (post-hoc) | No | Planned (moment-by-moment annotations) |
| Actionable playbook | No | Tips on improvements | Coaching feedback | Personalized guidance | Person-specific playbook for the real meeting |
| Progress tracking | Session history | Team dashboards | LMS + leaderboards | Progress toward mastery | Cross-session trends per executive |
| Gamification | No | Some | Leaderboards, badges | No | No (deliberate anti-feature) |
| Target user | Anyone improving speech | Sales teams | Enterprise sales | Teams practicing conversations | Anyone with a high-stakes conversation with a specific person |

---

## Sources

- [Yoodli AI Speech Coach](https://yoodli.ai/) - Speech delivery coaching, filler word analysis
- [SecondNature AI](https://secondnature.ai/) - AI sales training roleplay ($22M Series B, Oct 2025)
- [Hyperbound](https://www.hyperbound.ai/) - AI sales coaching, ICP-based buyer personas (YC-backed)
- [PitchMonster](https://www.pitchmonster.io/) - Gamified sales roleplay training
- [Exec](https://www.exec.com/) - Voice-based conversation practice platform
- [Retorio](https://www.retorio.com/) - Behavioral analysis + video simulation (93 avatars)
- [Brevity](https://www.brevitypitch.com/) - Financial advisor training, voice-based roleplay
- [Skillsoft CAISY](https://www.skillsoft.com/caisy) - Enterprise conversation AI simulator
- [Crystal Knows](https://www.crystalknows.com/) - Personality AI from LinkedIn profiles
- [Pitchyouridea.ai](https://www.pitchyouridea.ai/) - Investor pitch practice with fixed avatars
- [Gong](https://www.gong.io/) - Conversation intelligence, post-call coaching (2025 Gartner Leader)
- [Aircall AI Assist Pro](https://aircall.io/blog/news/ai-assist-pro/) - Real-time call coaching
- [Aircover.ai](https://www.aircover.ai/) - GenAI for live sales calls
- [G2 Reviews for Yoodli](https://www.g2.com/products/yoodli-inc-yoodli/reviews)
- [G2 Reviews for Exec](https://www.g2.com/products/exec-exec/reviews)
- [Outdoo: Best AI Sales Roleplay Tools 2026](https://www.outdoo.ai/blog/best-ai-sales-roleplay-tools)

---
*Feature research for: AI-powered high-stakes conversation simulation*
*Researched: 2026-03-05*

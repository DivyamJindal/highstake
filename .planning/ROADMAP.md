# Roadmap: Highstakes

## Overview

Highstakes is a first-principles rebuild of a conversation simulator that lets users rehearse high-stakes pitches against AI personas of specific executives. The roadmap follows the data-up dependency chain identified in research: persona quality depends on ingestion quality, call quality depends on persona quality, coaching depends on a working call, and analytics depend on real conversation data. UI polish wraps around finalized features, not the other way around. Five phases deliver the 22 v1 requirements in dependency order.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Data Foundation & Persona Quality** - Reliable multi-source ingestion and high-fidelity persona generation from all ingested data
- [ ] **Phase 2: Live Call Simulation** - Real-time voice conversation with stylized AI avatar that stays in character
- [x] **Phase 3: Real-Time Coaching** - Separate AI model generates persona-aware coaching hints during the live call (completed 2026-03-05)
- [x] **Phase 4: Post-Call Analytics & Playbook** - Scorecard, annotated transcript replay, actionable playbook, and cross-session tracking (completed 2026-03-06)
- [x] **Phase 5: UI & Experience Polish** - Clean minimal redesign of all user-facing pages with executive profile and pre-call briefing (completed 2026-03-06)

## Phase Details

### Phase 1: Data Foundation & Persona Quality
**Goal**: Users can discover, ingest, and synthesize comprehensive data about any executive into a high-fidelity persona that drives accurate simulation behavior
**Depends on**: Nothing (first phase)
**Requirements**: INGEST-01, INGEST-02, INGEST-03, INGEST-04, PERSONA-01, PERSONA-02, PERSONA-03
**Success Criteria** (what must be TRUE):
  1. User can enter an executive's name and see 5-15 discovered public sources (articles, bios, interviews, talks) without manual searching
  2. User can ingest web pages, YouTube videos, and podcast episodes -- all producing extracted text visible in the source list
  3. User can upload their own notes or paste context that gets incorporated into the persona alongside auto-discovered sources
  4. User can view a generated persona profile that reflects the executive's actual communication style, priorities, and known positions -- with citations back to specific sources
  5. User can see a confidence indicator showing whether enough data exists for a reliable simulation before starting a call
**Plans**: 3 plans across 3 waves

Plans:
- [x] 01-01: Discovery upgrade (Exa-primary) + Firecrawl web ingestion (Wave 1)
- [ ] 01-02: YouTube/podcast ingestion + user file uploads (Wave 2)
- [ ] 01-03: Multi-pass persona synthesis + confidence indicator (Wave 3)

### Phase 2: Live Call Simulation
**Goal**: Users can have a real-time voice conversation with a stylized AI avatar that behaves like the target executive
**Depends on**: Phase 1
**Requirements**: CALL-01, CALL-02, CALL-03, CALL-04, CALL-05
**Success Criteria** (what must be TRUE):
  1. User can start a voice call and hear the AI persona respond with sub-2-second latency -- the conversation feels natural, not laggy
  2. AI persona stays in character throughout the call -- references the executive's known positions, asks relevant follow-ups specific to that person, and does not break character
  3. AI persona adapts pressure dynamically -- gets harder when the user is strong, backs off when the user struggles
  4. AI persona interrupts naturally when the user is being vague, missing evidence, or avoiding tough topics
  5. Full transcript with speaker labels and timestamps is captured in real-time and available immediately after the call
**Plans**: 2 plans across 2 waves

Plans:
- [ ] 02-01: Difficulty field, enriched persona system prompt, Tavus/Simli provider wiring, transcript improvements (Wave 1)
- [ ] 02-02: Pre-call briefing with difficulty selector, split layout, transcript toggle, engagement indicator (Wave 2)

### Phase 3: Real-Time Coaching
**Goal**: Users receive persona-aware coaching hints from a separate AI during the live call that help them perform better in real-time
**Depends on**: Phase 2
**Requirements**: COACH-01, COACH-02, COACH-03
**Success Criteria** (what must be TRUE):
  1. User sees a coaching text panel alongside the live call that displays actionable hints without disrupting the conversation flow
  2. Coaching hints reference the specific executive's priorities and concerns -- "this exec cares about unit economics, bring up your CAC:LTV" rather than generic "use data"
  3. Coaching detects evidence gaps in real-time -- "you haven't addressed scalability yet, they always ask about it" -- based on the persona's known concerns
**Plans**: 2 plans across 2 waves

Plans:
- [x] 03-01: Coaching engine service + API wiring (manual SSE + live avatar endpoint) (Wave 1)
- [x] 03-02: CoachingPanel UI component + simulation-console integration + visual checkpoint (Wave 2)

### Phase 4: Post-Call Analytics & Playbook
**Goal**: Users get a detailed performance breakdown and actionable preparation materials for the real conversation after each call
**Depends on**: Phase 2 (transcript data), Phase 1 (persona data for annotation)
**Requirements**: POST-01, POST-02, POST-03, POST-04
**Success Criteria** (what must be TRUE):
  1. User receives a multi-dimension scorecard after each call showing clarity, persuasion, evidence depth, objection handling, and executive readiness scores
  2. User can view an annotated transcript replay with moment-by-moment annotations -- "here you lost them", "this landed well", "missed opportunity to cite data"
  3. User receives a tailored playbook for the real conversation -- specific rewrites of weak moments, talking points, and strategy grounded in what the persona cares about
  4. User can track improvement across multiple sessions with the same executive -- score trends and strengths/weaknesses evolution over time
**Plans**: 2 plans across 2 waves

Plans:
- [x] 04-01: Service layer + data types + API endpoints (annotations, playbook, score rationales, cross-session queries) (Wave 1)
- [x] 04-02: Report page UI overhaul (pentagon chart, annotated transcript, playbook section, progress chart) + visual checkpoint (Wave 2)

### Phase 5: UI & Experience Polish
**Goal**: The entire user journey -- from executive setup to post-call review -- feels clean, professional, and confidence-inspiring
**Depends on**: Phase 1 (persona data for profile page), Phase 4 (report data for presentation)
**Requirements**: UX-01, UX-02, UX-03
**Success Criteria** (what must be TRUE):
  1. All user-facing pages follow a clean, minimal aesthetic (Linear/Notion feel) -- whitespace, professional typography, no visual clutter
  2. User can view a dedicated executive profile page showing persona data, ingested sources, confidence level, and communication style summary before starting a call
  3. User receives a pre-call briefing generated from persona data showing the executive's hot buttons, recommended talking points, and likely objections
**Plans**: 2 plans across 2 waves

Plans:
- [x] 05-01: CSS design system evolution from dark corporate to light/minimal aesthetic + inline style audit (Wave 1)
- [x] 05-02: Executive profile page + pre-call briefing enhancement with talking points + navigation links + visual checkpoint (Wave 2)

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Data Foundation & Persona Quality | 0/3 | Not started | - |
| 2. Live Call Simulation | 0/2 | Not started | - |
| 3. Real-Time Coaching | 2/2 | Complete   | 2026-03-05 |
| 4. Post-Call Analytics & Playbook | 2/2 | Complete   | 2026-03-06 |
| 5. UI & Experience Polish | 2/2 | Complete   | 2026-03-06 |

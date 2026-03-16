# Requirements: Highstakes

**Defined:** 2026-03-05
**Core Value:** The live avatar call must work reliably end-to-end — from persona greeting to post-call playbook — without depending on fallbacks.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Data Ingestion

- [x] **INGEST-01**: User can auto-discover 5-15 public sources for any named executive with reliable results (articles, bios, interviews, talks)
- [x] **INGEST-02**: User can ingest web pages (articles, blog posts, company bios) with structured text extraction that handles anti-bot measures and JS-rendered pages
- [x] **INGEST-03**: User can ingest YouTube videos and podcast episodes to capture the executive's actual communication style and verbal patterns via audio transcription
- [x] **INGEST-04**: User can manually add sources and upload their own context (notes, past meeting transcripts, pitch deck text) to enrich the persona

### Persona

- [x] **PERSONA-01**: System generates a high-fidelity persona profile from all ingested sources — communication style, strategic priorities, known objection patterns, evidence expectations, and behavioral tendencies
- [x] **PERSONA-02**: Persona includes citation tracking so users can see why the AI thinks the exec cares about specific topics
- [x] **PERSONA-03**: Persona confidence indicator shows users whether enough data exists for a reliable simulation

### Live Call

- [x] **CALL-01**: User can start a real-time voice conversation with a stylized AI avatar that responds with sub-2-second latency
- [x] **CALL-02**: AI persona stays in character throughout the call — references the executive's known positions, asks relevant follow-ups, and responds as that specific person would
- [x] **CALL-03**: Simulation adapts pressure based on user performance — gets progressively harder when the user is doing well, backs off when struggling
- [x] **CALL-04**: AI persona interrupts naturally when the user is being vague, missing key evidence, or avoiding tough topics
- [x] **CALL-05**: Full transcript is captured in real-time with speaker labels and timestamps

### During-Call Coaching

- [x] **COACH-01**: A separate AI model generates real-time coaching feedback displayed in a text panel alongside the call
- [x] **COACH-02**: Coaching is persona-aware — "this exec cares about unit economics, bring it up now" instead of generic "use data"
- [x] **COACH-03**: Coaching detects evidence gaps in real-time — "you haven't addressed scalability yet, they always ask about it"

### Post-Call Analytics

- [x] **POST-01**: User receives a multi-dimension scorecard after each call (clarity, persuasion, evidence depth, objection handling, executive readiness)
- [x] **POST-02**: User can view an annotated transcript replay with moment-by-moment annotations — "here you lost them", "this landed well", "missed opportunity to cite data"
- [x] **POST-03**: User receives an actionable playbook for the real conversation — specific rewrites, talking points, and strategy tailored to this executive
- [x] **POST-04**: User can track improvement across multiple sessions with the same executive — score trends, strengths/weaknesses evolution

### User Experience

- [x] **UX-01**: Clean, minimal UI redesign — Linear/Notion aesthetic with whitespace, professional feel that inspires confidence
- [x] **UX-02**: Executive profile page — dedicated view showing persona data, ingested sources, confidence level, and communication style summary before the call
- [x] **UX-03**: Pre-call briefing — generated from persona data showing the executive's hot buttons, recommended talking points, and likely objections

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Advanced Ingestion

- **INGEST-05**: Twitter/X post analysis for executive's public positions and communication tone
- **INGEST-06**: LinkedIn deep profile analysis for background, priorities, and career trajectory

### Advanced Coaching

- **COACH-04**: Objection prediction during call — "they're about to push back on margins"
- **COACH-05**: Coaching frequency tuning — adapts to not distract during critical moments

### Collaboration

- **COLLAB-01**: Share session report via link or PDF export
- **COLLAB-02**: Scenario templates (investor pitch vs sales vs board presentation)

### Platform

- **PLAT-01**: Authentication and multi-user support
- **PLAT-02**: Rate limiting and API key management

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Photorealistic deepfake of actual executive | Legal liability, uncanny valley, ethical concerns. Stylized avatar instead |
| Multi-person group simulation | Exponentially harder (multiple personas, turn management). Single-person focus |
| Real-time video analysis (body language, eye contact) | Adds massive complexity, privacy concerns. Focus on conversation substance |
| CRM/calendar integration | Premature optimization. Validate core product first |
| Mobile native app | Real-time voice + avatar + coaching pushes browser limits. Web-first |
| Gamification (leaderboards, badges, streaks) | Trivializes high-stakes preparation. Show progress, don't gamify it |
| Manual/text-based simulation mode | Not the core product. The live avatar call IS the product |
| Auto-scheduling follow-up sessions | Notification infrastructure is premature. Users self-schedule |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| INGEST-01 | Phase 1: Data Foundation & Persona Quality | Complete |
| INGEST-02 | Phase 1: Data Foundation & Persona Quality | Complete |
| INGEST-03 | Phase 1: Data Foundation & Persona Quality | Complete |
| INGEST-04 | Phase 1: Data Foundation & Persona Quality | Complete |
| PERSONA-01 | Phase 1: Data Foundation & Persona Quality | Complete |
| PERSONA-02 | Phase 1: Data Foundation & Persona Quality | Complete |
| PERSONA-03 | Phase 1: Data Foundation & Persona Quality | Complete |
| CALL-01 | Phase 2: Live Call Simulation | Complete |
| CALL-02 | Phase 2: Live Call Simulation | Complete |
| CALL-03 | Phase 2: Live Call Simulation | Complete |
| CALL-04 | Phase 2: Live Call Simulation | Complete |
| CALL-05 | Phase 2: Live Call Simulation | Complete |
| COACH-01 | Phase 3: Real-Time Coaching | Complete |
| COACH-02 | Phase 3: Real-Time Coaching | Complete |
| COACH-03 | Phase 3: Real-Time Coaching | Complete |
| POST-01 | Phase 4: Post-Call Analytics & Playbook | Complete |
| POST-02 | Phase 4: Post-Call Analytics & Playbook | Complete |
| POST-03 | Phase 4: Post-Call Analytics & Playbook | Complete |
| POST-04 | Phase 4: Post-Call Analytics & Playbook | Complete |
| UX-01 | Phase 5: UI & Experience Polish | Complete |
| UX-02 | Phase 5: UI & Experience Polish | Complete |
| UX-03 | Phase 5: UI & Experience Polish | Complete |

**Coverage:**
- v1 requirements: 22 total
- Mapped to phases: 22
- Unmapped: 0

---
*Requirements defined: 2026-03-05*
*Last updated: 2026-03-05 after roadmap creation*

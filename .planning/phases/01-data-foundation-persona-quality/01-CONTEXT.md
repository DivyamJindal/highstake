# Phase 1: Data Foundation & Persona Quality - Context

**Gathered:** 2026-03-05
**Status:** Ready for planning

<domain>
## Phase Boundary

Discover, ingest, and synthesize multi-source data (web pages, video/audio, user-provided context) about any named executive into a high-fidelity AI persona. The persona must be rich enough to drive realistic simulation behavior in Phase 2. This phase covers the data pipeline and persona generation — not the call, coaching, or UI redesign.

</domain>

<decisions>
## Implementation Decisions

### Source Discovery
- Smart prioritization — discover broadly across search engines, but rank and ingest highest-signal sources first (talks/interviews > articles > company bios > press mentions)
- Target 5-10 solid sources per executive — quality over quantity
- When insufficient public data exists (2-3 sources only): generate persona with a low-confidence warning AND prompt user to upload their own context to improve fidelity
- Recency weighting: Claude's discretion on how to balance recent vs older sources

### Video/Audio Ingestion
- YouTube: Start with free transcripts (auto-captions, Supadata); fall back to full audio transcription (Whisper/Deepgram) only when transcript quality is poor
- Podcasts: Auto-discover podcast appearances during the source discovery step — don't require manual URL entry
- Volume cap: Process up to ~2 hours of content total per executive, prioritizing the most relevant/recent appearances
- Speaker identification in multi-speaker content: Claude's discretion on approach (diarization vs heuristic vs user confirmation)

### Persona Output
- All three persona dimensions are equally important: communication style (how they talk), strategic positions (what they care about), and behavioral patterns (how they react)
- Presentation: Summary card as default view (key traits, style, top concerns), expandable to full detailed profile with sections for each dimension and source citations
- Persona editing: Guided corrections — user can flag things as wrong and add notes, then system re-generates the persona incorporating corrections (no direct field editing)
- Confidence indicator: Simple High/Medium/Low score based on data coverage

### User-Provided Data
- Accepted formats: Free-text notes (paste in) and file uploads (PDF, DOCX, TXT — meeting transcripts, email threads, pitch decks)
- No URL submission form or structured fields — keep it simple
- Weighting of user data vs auto-discovered data: Claude's discretion based on source type and recency
- Timing: User adds context before each call (session-specific), not locked to executive profile creation

### Claude's Discretion
- Recency weighting algorithm for source ranking
- Speaker identification approach for multi-speaker audio
- How to weight user-provided data against auto-discovered sources
- Exact source ranking algorithm (within the talks > articles > bios priority framework)
- Handling of sources with paywalls or access restrictions

</decisions>

<specifics>
## Specific Ideas

- Persona should make the user think "yes, that's them" — not a generic personality profile, but something that captures how THIS person actually thinks and communicates
- Research identified Firecrawl as the recommended replacement for the current brittle 3-tier ingestion chain (direct fetch → Jina → Exa)
- Research identified Claude Opus for persona synthesis (1M token context allows all evidence in single pass) and Gemini Flash for extraction passes
- The existing PersonaProfile type covers communication style, priorities, objection patterns, evidence expectations — extend rather than replace
- Citation tracking already exists (citations array on PersonaProfile) — needs to be surfaced better in the UI presentation

</specifics>

<deferred>
## Deferred Ideas

- Twitter/X post analysis — v2 feature, platform API constraints make this unreliable
- LinkedIn deep profile analysis — v2 feature, aggressive anti-scraping measures
- Executive profile page UI — Phase 5 (UX-02), this phase focuses on the data pipeline and persona generation logic
- Pre-call briefing generation — Phase 5 (UX-03)

</deferred>

---

*Phase: 01-data-foundation-persona-quality*
*Context gathered: 2026-03-05*

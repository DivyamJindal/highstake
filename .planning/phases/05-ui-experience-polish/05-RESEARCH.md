# Phase 5: UI & Experience Polish - Research

**Researched:** 2026-03-06
**Domain:** Frontend UI/UX redesign, executive profile page, pre-call briefing
**Confidence:** HIGH

## Summary

Phase 5 covers three requirements: a clean minimal UI redesign (UX-01), a dedicated executive profile page (UX-02), and a pre-call briefing page (UX-03). The codebase uses vanilla CSS with CSS custom properties -- no UI library (Tailwind, Radix, etc.) is installed. The current design system is a "Dark Corporate BCG/McKinsey" aesthetic with deep navy backgrounds (#080E1A-#1E293B), warm gold accents (#C9A84C), and serif display headings (DM Serif Display). The requirement calls for a "Linear/Notion feel" -- clean, minimal, whitespace-heavy, and professional.

The existing globals.css is 2164 lines and defines the entire design system including layout primitives (.page-shell, .panel, .card-grid), buttons (.primary-button, .secondary-button, .ghost-link), chips, forms, and page-specific styles. Phase 3 already did a complete CSS rewrite (per MEMORY.md), so the current system is coherent and internally consistent. The redesign needs to evolve the CSS variables and component styles toward a lighter, more minimal aesthetic while preserving all existing class names and layout structures to avoid breaking working pages.

Key finding: The pre-call briefing (UX-03) already exists as the `PreMeetingBrief` component inside `simulation-console.tsx`. It shows strategic priorities, expected objections, positive reactions, evidence expectations, and a difficulty selector. The requirement says "generated from persona data showing the executive's hot buttons, recommended talking points, and likely objections" -- this is largely implemented. The work is to elevate and present this more prominently, potentially as a standalone accessible page rather than just a pre-call gate inside the simulation console. The executive profile page (UX-02) does NOT exist -- no `/executive/[id]` route exists. All executive data (persona, sources, images) is currently only visible inside the session setup wizard review stage. A dedicated profile page needs to be created.

**Primary recommendation:** Evolve the CSS design system toward a lighter aesthetic (not a full rewrite -- preserve class names and layout structures), create a new executive profile page route at `app/executive/[id]/page.tsx`, and extract/enhance the pre-call briefing into a more prominent standalone section accessible before the simulation.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| UX-01 | Clean, minimal UI redesign -- Linear/Notion aesthetic with whitespace, professional feel | CSS variable overhaul, typography refinement, panel style updates. All 2164 lines of globals.css need systematic evolution. Layout primitives (.page-shell, .panel, .card-grid) are sound and can be preserved. |
| UX-02 | Executive profile page -- dedicated view showing persona data, ingested sources, confidence level, and communication style summary | All backend APIs exist: `GET /api/executives/[id]/persona`, `GET /api/executives/[id]/sources`, `GET /api/executives/[id]/images`. Repository functions `getExecutiveById`, `getLatestPersona`, `listSourcesForExecutive` are ready. Need new route `app/executive/[id]/page.tsx` with server component. Domain types `Executive`, `ExecutivePersona`, `PersonaProfile`, `ExecutiveSource` have all required fields. |
| UX-03 | Pre-call briefing -- generated from persona data showing hot buttons, recommended talking points, and likely objections | `PreMeetingBrief` component exists in simulation-console.tsx. `PersonaProfile` type has `strategicPriorities`, `typicalObjections`, `evidenceExpectations`, `emotionalTriggers`, `conversationPatterns`, and `vocabularyFingerprint` -- all usable for briefing content. Enhancement needed: talking points generation (currently not in briefing), standalone accessibility. |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 15.2.1 | App Router, SSR pages, file-based routing | Already installed, drives all page rendering |
| React | 19.0.0 | UI components | Already installed |
| Vanilla CSS | - | Design system via CSS custom properties | Already the pattern -- no CSS library installed, no reason to add one for a polish phase |
| Inter (Google Fonts) | - | Body typography | Already loaded via next/font |
| DM Serif Display | - | Display/heading typography | Already loaded via next/font |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| next/font | built-in | Font optimization | Already configured in layout.tsx |
| next/image | built-in | Image optimization | Already used for executive avatars |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Vanilla CSS | Tailwind CSS | Adding Tailwind to a 2164-line established CSS system would create two competing styling paradigms. Not worth it for a polish phase. |
| Vanilla CSS | CSS Modules | Could add for new components only, but mixing .module.css with globals.css adds cognitive overhead. Keep consistent. |
| No animation lib | Framer Motion | Would add pleasant transitions but increases bundle size. Use CSS transitions (already in codebase) instead. |

## Architecture Patterns

### Current Page Structure (preserve)
```
app/
  page.tsx                    # Landing page (hero-shell)
  layout.tsx                  # Root layout (fonts, globals.css)
  dashboard/page.tsx          # Session list (server component)
  session/new/page.tsx        # Setup wizard wrapper
  session/[id]/simulate/      # Live simulation
  session/[id]/report/        # Post-call report
  components/                 # Shared client components
```

### New Routes to Create
```
app/
  executive/[id]/page.tsx     # NEW: Executive profile page (UX-02)
```

### Pattern 1: Server Component Page with Data Fetching
**What:** All existing pages use server components for data fetching (dashboard, report, simulate). The executive profile page should follow the same pattern.
**When to use:** Any page that needs to read from the repository layer before rendering.
**Example:**
```typescript
// Pattern from app/session/[id]/report/page.tsx
import { getExecutiveById, getLatestPersona, listSourcesForExecutive } from "@/lib/store/repository";

export default async function ExecutiveProfilePage({ params }: PageProps): Promise<React.ReactNode> {
  const { id } = await params;
  const [executive, persona, sources] = await Promise.all([
    getExecutiveById(id),
    getLatestPersona(id),
    listSourcesForExecutive(id)
  ]);
  if (!executive) notFound();
  // Render profile with persona + sources data
}
```

### Pattern 2: CSS Variable Evolution (not replacement)
**What:** Update `:root` CSS variables to shift the aesthetic without changing class names or layout structures. Existing pages that reference `var(--bg-2)`, `var(--accent)`, etc. automatically pick up new values.
**When to use:** For UX-01 -- changing the visual feel system-wide.
**Key insight:** The current design system uses CSS custom properties consistently. Changing the variable values transforms the entire app without touching any component code.

### Pattern 3: Extracting Reusable Display Components
**What:** The session-setup-wizard review stage (lines 739-1093) renders executive data (sources, persona, avatar) inline. The executive profile page needs similar views. Extract display-only sub-components that both pages can use.
**When to use:** When the same data presentation appears in multiple pages.

### Anti-Patterns to Avoid
- **Adding a CSS framework mid-project:** The codebase has 2164 lines of coherent vanilla CSS. Adding Tailwind or another framework would create two competing styling systems and make the codebase harder to maintain.
- **Full CSS rewrite:** Phase 3 already did a complete CSS rewrite. UX-01 should be an evolution of variables and spacing, not another ground-up rewrite. The layout classes (.page-shell, .card-grid, .setup-grid) work correctly.
- **Building the executive profile as a client component:** All data needed for the profile is available server-side. Client components add unnecessary JavaScript to the bundle. Follow the existing pattern: server component page, client component only for interactive elements.
- **Duplicating PreMeetingBrief logic:** The briefing component already exists with all the right data sections. Enhance it rather than building a parallel version.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Font loading | Manual @font-face declarations | next/font (already configured) | Handles preloading, font-display, subset optimization |
| Image optimization | Manual srcset/responsive images | next/image (already used) | Automatic WebP, lazy loading, responsive sizing |
| Route-level data fetching | Client-side useEffect + loading states | Server components with async/await (existing pattern) | Eliminates loading spinners, better SEO, simpler code |
| Color system | Hardcoded hex values in components | CSS custom properties (existing pattern) | Single source of truth, theme-wide changes via :root |

## Common Pitfalls

### Pitfall 1: Breaking Existing Pages During CSS Variable Changes
**What goes wrong:** Changing CSS variable values (e.g., --bg-2 from dark to light) can break contrast ratios and readability on pages that assume dark backgrounds with light text.
**Why it happens:** Components use `color: var(--ink)` (currently light text) which becomes invisible on a light background.
**How to avoid:** When shifting to a lighter aesthetic, update ALL related variables together: backgrounds, text colors, border colors, accent colors, shadows. Test every existing page visually after changes.
**Warning signs:** Text disappearing, low contrast, buttons becoming invisible.

### Pitfall 2: Inline Styles Overriding the Design System
**What goes wrong:** Many components have inline styles (e.g., `style={{ color: "var(--ink)" }}`, `style={{ marginTop: "0.9rem" }}`). These won't automatically adapt when CSS classes change.
**Why it happens:** Inline styles were used for one-off adjustments during rapid development.
**How to avoid:** Audit components for inline styles that reference CSS variables or set colors/backgrounds directly. These need manual updates alongside the CSS variable changes.
**Warning signs:** Inconsistent spacing, colors that don't match the new system in specific spots.

### Pitfall 3: The Pre-Call Briefing Already Exists
**What goes wrong:** Building UX-03 from scratch when `PreMeetingBrief` already implements the core functionality.
**Why it happens:** The requirement says "pre-call briefing" without mentioning the existing implementation.
**How to avoid:** Start from the existing `PreMeetingBrief` component in simulation-console.tsx. It already shows: strategic priorities ("what they care about"), objections ("expect pushback on"), emotional triggers ("what will land well"), evidence expectations ("evidence to prepare"), and difficulty selector.
**Warning signs:** Duplicated data display logic, two different briefing UIs.

### Pitfall 4: Executive Profile Page Needs Route + No Existing Navigation
**What goes wrong:** Creating the executive profile page without linking to it from existing flows.
**Why it happens:** No navigation currently points to executive-level views. Sessions link to sessions; dashboard links to sessions.
**How to avoid:** Add "View Profile" links from: the dashboard session cards (next to executive name), the simulation page header, the report page header, and the session setup wizard review stage.
**Warning signs:** Page exists but users have no way to discover or navigate to it.

### Pitfall 5: Server Component vs Client Component Boundary
**What goes wrong:** Making the executive profile page a client component because it seems to need interactivity, then discovering all data fetching becomes client-side with loading states.
**Why it happens:** Habit from React SPA patterns.
**How to avoid:** Build the profile page as a server component (like dashboard and report pages). Only extract interactive elements (if any, like tab switching) into small client components.
**Warning signs:** useEffect + fetch calls for data that could be fetched server-side.

## Code Examples

### Executive Profile Page -- Server Component Data Fetching
```typescript
// app/executive/[id]/page.tsx
// Follows the same pattern as app/session/[id]/report/page.tsx
import { notFound } from "next/navigation";
import {
  getExecutiveById,
  getLatestPersona,
  listSourcesForExecutive
} from "@/lib/store/repository";

type PageProps = { params: Promise<{ id: string }> };

export default async function ExecutiveProfilePage({ params }: PageProps): Promise<React.ReactNode> {
  const { id } = await params;
  const [executive, persona, sources] = await Promise.all([
    getExecutiveById(id),
    getLatestPersona(id),
    listSourcesForExecutive(id)
  ]);
  if (!executive) notFound();

  const ingestedSources = sources.filter(s => s.status === "ingested");
  const profile = persona?.profile;
  const confidence = persona?.confidence;

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">Executive Profile</p>
          <h1>{executive.name}</h1>
          <p className="muted">{executive.company}</p>
        </div>
        {/* Navigation back */}
      </header>
      {/* Profile sections: persona summary, communication style,
          strategic priorities, source list, confidence indicator */}
    </main>
  );
}
```

### CSS Variable Evolution -- Linear/Notion Aesthetic
```css
/* Current (dark corporate) -> Target (clean minimal) */
:root {
  /* Backgrounds: navy -> near-white with subtle warmth */
  --bg-0: #FAFAFA;       /* was #080E1A */
  --bg-1: #FFFFFF;       /* was #0C1425 */
  --bg-2: #FFFFFF;       /* was #111B2E - panels become white */
  --bg-3: #F5F5F4;       /* was #172236 - subtle gray for nesting */
  --bg-4: #EBEBEB;       /* was #1E293B */

  /* Text: light-on-dark -> dark-on-light */
  --ink: #1A1A1A;        /* was #F1F5F9 */
  --ink-secondary: #6B7280; /* was #94A3B8 */
  --muted: #9CA3AF;      /* was #64748B */

  /* Borders: subtle glass -> crisp light borders */
  --line: rgba(0, 0, 0, 0.06);   /* was rgba(255,255,255,0.06) */
  --line-strong: rgba(0, 0, 0, 0.12);

  /* Accent: gold -> professional blue or keep gold muted */
  /* Decision point for planner */

  /* Panels: dark glass -> clean white with border */
  --shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.04);
}
```

### PersonaProfile Data Available for Profile Page
```typescript
// From lib/types/domain.ts -- PersonaProfile
// All these fields are available for the executive profile page:
interface PersonaProfile {
  riskTolerance: "low" | "medium" | "high";        // Display as badge
  communicationStyle: "direct" | "analytical" | "collaborative"; // Display as badge
  strategicPriorities: string[];                     // List section
  typicalObjections: string[];                       // List section
  evidenceExpectations: string[];                    // List section
  pressureTraits: string[];                          // List section
  summary: string;                                   // Hero paragraph
  citations: Array<{ sourceId: string; snippet: string }>; // Citation links
  calibration?: {
    degradedMode: boolean;
    evidenceScore: number;      // Progress bar
    sourceCoverage: number;     // Progress bar
    missingEvidenceReasons: string[];  // Warning list
  };
  vocabularyFingerprint?: {
    frequentPhrases: string[];
    formalityLevel: number;     // Scale indicator
    technicalDensity: number;   // Scale indicator
    sentenceComplexity: "simple" | "moderate" | "complex";
  };
  conversationPatterns?: {
    openingStyle: string;
    questioningStyle: string;
    redirectionTriggers: string[];
    closingPatterns: string[];
  };
  emotionalTriggers?: {
    positiveReactions: string[];   // What will land well
    negativeReactions: string[];   // What to avoid
    neutralZones: string[];        // Safe topics
  };
}
```

### Pre-Call Briefing -- Existing Data Flow
```typescript
// From app/session/[id]/simulate/page.tsx -- data already passed to SimulationConsole
<SimulationConsole
  personaSummary={context.persona?.profile.summary}
  topObjections={context.persona?.profile.typicalObjections ?? []}
  evidenceExpectations={context.persona?.profile.evidenceExpectations ?? []}
  strategicPriorities={context.persona?.profile.strategicPriorities ?? []}
  emotionalTriggers={context.persona?.profile.emotionalTriggers ? {
    positiveReactions: context.persona.profile.emotionalTriggers.positiveReactions,
    negativeReactions: context.persona.profile.emotionalTriggers.negativeReactions
  } : undefined}
  sessionDifficulty={context.session.difficulty}
  personaConfidence={context.persona?.confidence}
/>
// PreMeetingBrief renders this data in sections:
// "What they care about" (strategicPriorities)
// "Expect pushback on" (topObjections)
// "What will land well" (emotionalTriggers.positiveReactions)
// "Evidence to prepare" (evidenceExpectations)
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Glassmorphism blur effects | Solid dark panels with sharp borders | Phase 3 (2026-03-05) | Already resolved -- no glass effects in current CSS |
| Multiple font weights | DM Serif Display (400) + Inter (variable) | Phase 3 | Already resolved -- clean type hierarchy |
| Scattered inline colors | CSS custom properties throughout | Phase 3 | Foundation for theme evolution is already solid |

**Key context from MEMORY.md (Phase 3 completed):**
- globals.css was completely rewritten in Phase 3 (1680 lines at time, now 2164 after Phase 4 additions)
- Dark navy backgrounds (#0A1628), gold accents (#C9A84C), blue secondary (#3B82F6), sharp 4px corners, solid dark panels, no glassmorphism
- Google Fonts loaded via next/font (Inter body, DM Serif Display headings) with CSS variable injection

## Inventory of Pages Requiring Visual Polish (UX-01)

| Page | File | Current State | Polish Scope |
|------|------|---------------|-------------|
| Landing | `app/page.tsx` | hero-shell with grid background, feature pillars | Variable-driven color shift, adjust gradients |
| Dashboard | `app/dashboard/page.tsx` | Server component, session cards with readiness rings | Variable-driven, already clean layout |
| New Session | `app/session/new/page.tsx` + wizard | Complex wizard with pipeline log, source list, persona editor | Heaviest restyle -- many nested panels |
| Simulation | `app/session/[id]/simulate/page.tsx` | Split layout with video frame, chat, coaching panel | Variable-driven for chrome; video frame untouched |
| Report | `app/session/[id]/report/page.tsx` | Pentagon chart, annotated transcript, playbook, progress | Variable-driven; charts use SVG with CSS variables |
| **Executive Profile** | `app/executive/[id]/page.tsx` | **DOES NOT EXIST** | **New page -- build from scratch** |

## Inventory of Components

| Component | File | Interactive? | Polish Scope |
|-----------|------|-------------|-------------|
| SessionSetupWizard | `session-setup-wizard.tsx` | Yes (client) | Heavy -- many panels, forms, inline styles |
| SimulationConsole | `simulation-console.tsx` | Yes (client) | Moderate -- PreMeetingBrief inside it |
| CoachingPanel | `coaching-panel.tsx` | Yes (client) | Light -- follows panel pattern |
| ReportDashboard | `report-dashboard.tsx` | Yes (client) | Light -- chart colors reference CSS vars |
| PentagonChart | `pentagon-chart.tsx` | No | None -- pure SVG, colors from props |
| ProgressChart | `progress-chart.tsx` | No | None -- pure SVG |
| PinSessionButton | `pin-session-button.tsx` | Yes (client) | Light -- button styling |

## Open Questions

1. **Color Direction: Light vs Refined Dark?**
   - What we know: Requirement says "Linear/Notion feel" which is clean and minimal. Both Linear (dark mode) and Notion (light mode) achieve "clean minimal" differently.
   - What's unclear: Whether the user wants a light theme (Notion-style), a refined dark theme (Linear-style), or a light-by-default with dark option.
   - Recommendation: Default to **light theme** since "Linear/Notion feel" plus "inspires confidence" plus "no visual clutter" points toward Notion's clean white aesthetic. The current dark corporate theme has visual weight (gradients, glows, shadows) that conflicts with "minimal." A light theme naturally reads as more spacious and clean. But this is a planner decision.

2. **Accent Color: Keep Gold or Shift?**
   - What we know: Current gold (#C9A84C) is a "BCG consulting deck" choice. Linear uses blue/purple. Notion uses warm neutrals with a subtle accent.
   - What's unclear: Whether the gold accent carries product identity that should be preserved.
   - Recommendation: Keep a refined version of the accent (either muted gold or shift to a professional blue) but reduce its intensity. The accent is used on primary buttons, chips, links, and hover states -- it will remain prominent wherever the value lives.

3. **Pre-Call Briefing Scope (UX-03)**
   - What we know: PreMeetingBrief already renders persona data before the call starts. The requirement says "pre-call briefing generated from persona data showing hot buttons, recommended talking points, and likely objections."
   - What's unclear: Whether UX-03 needs a separate standalone page (like `/session/[id]/briefing`) or enhancement of the existing pre-call gate in SimulationConsole. "Recommended talking points" is not currently generated -- this would need a new data derivation.
   - Recommendation: Enhance the existing PreMeetingBrief with a "talking points" section (derived from evidence expectations + strategic priorities + objection patterns). Make it more visually prominent. Do NOT create a separate page -- it would fragment the flow. The briefing naturally lives right before the call starts.

## Sources

### Primary (HIGH confidence)
- Direct codebase analysis: `app/globals.css` (2164 lines), `app/layout.tsx`, all page components, `lib/types/domain.ts`
- Repository pattern: `lib/store/repository.ts` -- verified all data access functions exist for executive profile page
- Existing PreMeetingBrief component: `app/components/simulation-console.tsx` lines 82-188

### Secondary (MEDIUM confidence)
- Phase 3 completion notes in MEMORY.md -- confirmed CSS was completely rewritten, current state is post-Phase-3
- Domain type completeness: PersonaProfile has rich fields (vocabularyFingerprint, conversationPatterns, emotionalTriggers) that are currently unused in any dedicated profile view

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - direct codebase inspection, no external libraries needed
- Architecture: HIGH - follows established patterns (server components, CSS variables, repository layer)
- Pitfalls: HIGH - identified from direct code analysis (inline styles, existing PreMeetingBrief, missing navigation)
- Executive profile data availability: HIGH - verified all repository functions and API endpoints exist

**Research date:** 2026-03-06
**Valid until:** 2026-04-06 (stable -- project-specific, no external dependency changes expected)

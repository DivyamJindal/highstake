import Link from "next/link";
import { notFound } from "next/navigation";
import { SimulationConsole } from "@/app/components/simulation-console";
import { buildExecutiveGreeting } from "@/lib/services/opening-prompt";
import { getSessionWithContext } from "@/lib/store/repository";

type PageProps = { params: Promise<{ id: string }> };

export default async function SimulatePage({ params }: PageProps): Promise<React.ReactNode> {
  const { id } = await params;
  const context = await getSessionWithContext(id);

  if (!context) {
    notFound();
  }

  const openingPrompt = buildExecutiveGreeting({
    executive: context.executive,
    contextText: context.session.contextText,
    scenarioType: context.session.scenarioType,
    userRole: context.session.userRole
  });

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">Live Simulation</p>
          <h1>
            {context.executive.name} • {context.executive.company}
          </h1>
          <p className="muted">{context.session.contextText}</p>
        </div>
        <Link href="/dashboard" className="ghost-link">
          Dashboard
        </Link>
      </header>

      <section className="sim-grid">
        <SimulationConsole
          sessionId={context.session.id}
          openingPrompt={openingPrompt}
          initialPressure={context.session.pressureLevel}
          executiveName={context.executive.name}
          company={context.executive.company}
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
      </section>
    </main>
  );
}

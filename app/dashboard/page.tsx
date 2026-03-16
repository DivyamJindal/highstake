import Link from "next/link";
import {
  cleanupExpiredSessions,
  getExecutiveById,
  getLatestPersona,
  getReportBySessionId,
  getSessionAnalytics,
  listSessions
} from "@/lib/store/repository";
import { ensureSessionArtifacts } from "@/lib/services/reporting";
import { PinSessionButton } from "@/app/components/pin-session-button";

export const dynamic = "force-dynamic";

const SCENARIO_LABELS: Record<string, string> = {
  board_investor: "Board / Investor",
  sales_pitch: "Sales / Product",
  internal_proposal: "Internal Proposal"
};

function ReadinessRing({ value }: { value: number }): React.ReactNode {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="readiness-ring-wrap">
      <svg width="48" height="48" viewBox="0 0 48 48">
        <circle
          cx="24" cy="24" r={radius}
          fill="none" stroke="var(--bg-3)" strokeWidth="3"
        />
        <circle
          cx="24" cy="24" r={radius}
          fill="none" stroke="var(--accent)" strokeWidth="3"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="readiness-ring-label">{clamped}</span>
    </div>
  );
}

export default async function DashboardPage(): Promise<React.ReactNode> {
  await cleanupExpiredSessions();
  const sessions = await listSessions();

  const cards = await Promise.all(
    sessions.map(async (session) => {
      const executive = await getExecutiveById(session.executiveId);

      let report = await getReportBySessionId(session.id);
      let analytics = await getSessionAnalytics(session.id);

      if (session.status === "completed" && (!report || !analytics) && executive) {
        try {
          const persona = await getLatestPersona(session.executiveId);
          const artifacts = await ensureSessionArtifacts({
            session,
            executive,
            persona
          });
          report = artifacts.report;
          analytics = artifacts.analytics;
        } catch {
          // Best-effort: if artifact generation fails, show what we have
        }
      }

      return {
        id: session.id,
        status: session.status,
        isPinned: session.isPinned,
        expiresAt: session.expiresAt,
        createdAt: new Date(session.createdAt).toLocaleString(),
        contextText: session.contextText,
        scenarioType: session.scenarioType,
        executiveId: session.executiveId,
        executiveName: executive?.name ?? "Unknown executive",
        company: executive?.company ?? "Unknown company",
        readiness: report?.scores.executiveReadiness,
        quantifiedCoverage: analytics?.metrics.quantifiedCoverage,
        interruptionCount: analytics?.metrics.interruptionCount
      };
    })
  );

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1>Rehearsal Sessions</h1>
        </div>
        <Link href="/session/new" className="primary-button">
          New Session
        </Link>
      </header>

      {cards.length === 0 ? (
        <section className="panel empty-state">
          <h2>No sessions yet</h2>
          <p>Create your first executive simulation to start building readiness data.</p>
          <Link href="/session/new" className="primary-button" style={{ marginTop: "0.5rem" }}>
            Start Simulation
          </Link>
        </section>
      ) : (
        <section className="card-grid">
          {cards.map((card) => (
            <article className="panel session-card" key={card.id}>
              <div className="session-card-header">
                <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0 }}>
                  {card.readiness !== undefined ? (
                    <ReadinessRing value={card.readiness} />
                  ) : null}
                  <div style={{ minWidth: 0 }}>
                    <p className="session-title">{card.executiveName}</p>
                    <p className="muted tiny" style={{ marginTop: "0.1rem" }}>{card.company}</p>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "0.35rem", flexShrink: 0 }}>
                  {card.scenarioType ? (
                    <span className={`scenario-badge ${card.scenarioType}`}>
                      {SCENARIO_LABELS[card.scenarioType] ?? card.scenarioType}
                    </span>
                  ) : null}
                  <span className="chip">{card.status}</span>
                </div>
              </div>

              <p className="muted tiny">
                {card.createdAt}
                {card.isPinned ? " \u00b7 Pinned" : ` \u00b7 Expires ${new Date(card.expiresAt).toLocaleDateString()}`}
              </p>
              <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink-secondary)" }}>{card.contextText}</p>

              <div className="session-card-footer">
                <p className="score-pill">
                  Readiness: {card.readiness !== undefined ? `${card.readiness}/100` : "Pending"}
                </p>
                {card.readiness !== undefined ? (
                  <div className="readiness-track" aria-hidden>
                    <div
                      className="readiness-fill"
                      style={{ width: `${Math.max(5, Math.min(100, card.readiness))}%` }}
                    />
                  </div>
                ) : null}
                {card.quantifiedCoverage !== undefined ? (
                  <p className="muted tiny">
                    Quantified coverage: {card.quantifiedCoverage}% {"\u00b7"} Interruptions: {card.interruptionCount ?? 0}
                  </p>
                ) : null}
                <div className="actions-inline">
                  <PinSessionButton sessionId={card.id} initialPinned={card.isPinned} />
                  <Link href={`/executive/${card.executiveId}`} className="ghost-link">
                    Profile
                  </Link>
                  <Link href={`/session/${card.id}/simulate`} className="ghost-link">
                    Simulate
                  </Link>
                  <Link href={`/session/${card.id}/report`} className="ghost-link">
                    Report
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}

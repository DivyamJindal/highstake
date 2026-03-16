import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getExecutiveById,
  getLatestPersona,
  listSourcesForExecutive
} from "@/lib/store/repository";

type PageProps = { params: Promise<{ id: string }> };

const stripCitations = (s: string) => s.replace(/\[\d+\]/g, "").replace(/\[S\d+(?:,\s*S\d+)*\]/g, "").trim();

export default async function ExecutiveProfilePage({ params }: PageProps): Promise<React.ReactNode> {
  const { id } = await params;

  const [executive, persona, sources] = await Promise.all([
    getExecutiveById(id),
    getLatestPersona(id),
    listSourcesForExecutive(id)
  ]);

  if (!executive) notFound();

  const profile = persona?.profile;
  const calibration = profile?.calibration;
  const vocab = profile?.vocabularyFingerprint;
  const patterns = profile?.conversationPatterns;
  const triggers = profile?.emotionalTriggers;
  const ingestedSources = sources.filter((s) => s.status === "ingested");

  return (
    <main className="page-shell">
      <header className="page-header">
        <div>
          <p className="eyebrow">Executive Profile</p>
          <h1>{executive.name}</h1>
          <p className="muted">{executive.company}</p>
        </div>
        <Link href="/dashboard" className="ghost-link">
          Back to Dashboard
        </Link>
      </header>

      {/* Persona Summary */}
      <section className="panel">
        {profile?.summary ? (
          <p style={{ fontSize: "1.05rem", lineHeight: 1.6, marginBottom: "1rem" }}>
            {profile.summary}
          </p>
        ) : (
          <p className="muted">No persona generated yet.</p>
        )}
        {profile ? (
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <span className="chip">{profile.communicationStyle}</span>
            <span className="chip">
              {profile.riskTolerance === "high"
                ? "High Risk Tolerance"
                : profile.riskTolerance === "low"
                  ? "Low Risk Tolerance"
                  : "Moderate Risk Tolerance"}
            </span>
          </div>
        ) : null}
      </section>

      {/* Confidence Indicator */}
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Persona Confidence</h2>
        {persona ? (
          <>
            <p style={{ fontSize: "2rem", fontWeight: 700, margin: "0.5rem 0" }}>
              {Math.round(persona.confidence * 100)}%
            </p>
            {calibration ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "0.75rem" }}>
                <div>
                  <p className="muted" style={{ fontSize: "0.82rem", marginBottom: "0.25rem" }}>
                    Evidence Score
                  </p>
                  <div className="readiness-track">
                    <div
                      className="readiness-fill"
                      style={{ width: `${Math.max(5, Math.min(100, calibration.evidenceScore))}%` }}
                    />
                  </div>
                  <p className="muted" style={{ fontSize: "0.78rem", marginTop: "0.15rem" }}>
                    {calibration.evidenceScore}/100
                  </p>
                </div>
                <div>
                  <p className="muted" style={{ fontSize: "0.82rem", marginBottom: "0.25rem" }}>
                    Source Coverage
                  </p>
                  <div className="readiness-track">
                    <div
                      className="readiness-fill"
                      style={{ width: `${Math.max(5, Math.min(100, Math.round(calibration.sourceCoverage * 100)))}%` }}
                    />
                  </div>
                  <p className="muted" style={{ fontSize: "0.78rem", marginTop: "0.15rem" }}>
                    {Math.round(calibration.sourceCoverage * 100)}%
                  </p>
                </div>
                {calibration.missingEvidenceReasons.length > 0 ? (
                  <div>
                    <p className="muted" style={{ fontSize: "0.82rem", marginBottom: "0.25rem" }}>
                      Missing Evidence
                    </p>
                    <ul className="muted" style={{ fontSize: "0.82rem", margin: 0, paddingLeft: "1.2rem" }}>
                      {calibration.missingEvidenceReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : (
          <p className="muted">No persona generated yet.</p>
        )}
      </section>

      {/* Communication Style */}
      {(vocab || patterns) ? (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Communication Style</h2>
          {vocab ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "1rem", marginBottom: patterns ? "1.25rem" : 0 }}>
              <div>
                <p className="muted" style={{ fontSize: "0.78rem", marginBottom: "0.2rem" }}>Formality</p>
                <p style={{ fontWeight: 600, margin: 0 }}>
                  {vocab.formalityLevel >= 0.7
                    ? "Formal"
                    : vocab.formalityLevel >= 0.4
                      ? "Moderate"
                      : "Casual"}
                </p>
              </div>
              <div>
                <p className="muted" style={{ fontSize: "0.78rem", marginBottom: "0.2rem" }}>Technical Density</p>
                <p style={{ fontWeight: 600, margin: 0 }}>
                  {vocab.technicalDensity >= 0.7
                    ? "High"
                    : vocab.technicalDensity >= 0.4
                      ? "Moderate"
                      : "Low"}
                </p>
              </div>
              <div>
                <p className="muted" style={{ fontSize: "0.78rem", marginBottom: "0.2rem" }}>Sentence Complexity</p>
                <p style={{ fontWeight: 600, margin: 0, textTransform: "capitalize" }}>
                  {vocab.sentenceComplexity}
                </p>
              </div>
            </div>
          ) : null}
          {patterns ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div>
                <p className="muted" style={{ fontSize: "0.78rem", marginBottom: "0.2rem" }}>Opening Style</p>
                <p style={{ margin: 0, fontSize: "0.92rem" }}>{patterns.openingStyle}</p>
              </div>
              <div>
                <p className="muted" style={{ fontSize: "0.78rem", marginBottom: "0.2rem" }}>Questioning Style</p>
                <p style={{ margin: 0, fontSize: "0.92rem" }}>{patterns.questioningStyle}</p>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Strategic Priorities */}
      {profile && profile.strategicPriorities.length > 0 ? (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Strategic Priorities</h2>
          <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
            {profile.strategicPriorities.map((priority) => (
              <li key={priority} style={{ marginBottom: "0.35rem" }}>
                {stripCitations(priority)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Typical Objections */}
      {profile && profile.typicalObjections.length > 0 ? (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Typical Objections</h2>
          <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
            {profile.typicalObjections.map((objection) => (
              <li key={objection} style={{ marginBottom: "0.35rem" }}>
                {stripCitations(objection)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Evidence Expectations */}
      {profile && profile.evidenceExpectations.length > 0 ? (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Evidence They Expect</h2>
          <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
            {profile.evidenceExpectations.map((expectation) => (
              <li key={expectation} style={{ marginBottom: "0.35rem" }}>
                {stripCitations(expectation)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Emotional Triggers */}
      {triggers ? (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Emotional Triggers</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem" }}>
            {triggers.positiveReactions.length > 0 ? (
              <div>
                <p className="muted" style={{ fontSize: "0.82rem", marginBottom: "0.5rem" }}>
                  What Will Land Well
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                  {triggers.positiveReactions.map((reaction) => (
                    <span
                      key={reaction}
                      className="chip"
                      style={{
                        background: "rgba(34, 197, 94, 0.1)",
                        color: "var(--success)",
                        borderColor: "rgba(34, 197, 94, 0.25)"
                      }}
                    >
                      {stripCitations(reaction)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {triggers.negativeReactions.length > 0 ? (
              <div>
                <p className="muted" style={{ fontSize: "0.82rem", marginBottom: "0.5rem" }}>
                  What to Avoid
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                  {triggers.negativeReactions.map((reaction) => (
                    <span
                      key={reaction}
                      className="chip"
                      style={{
                        background: "rgba(239, 68, 68, 0.1)",
                        color: "var(--danger)",
                        borderColor: "rgba(239, 68, 68, 0.25)"
                      }}
                    >
                      {stripCitations(reaction)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Ingested Sources */}
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Sources ({ingestedSources.length} ingested)</h2>
        {ingestedSources.length === 0 ? (
          <p className="muted">No sources have been ingested yet.</p>
        ) : (
          <div className={ingestedSources.length > 3 ? "card-grid" : undefined} style={ingestedSources.length <= 3 ? { display: "flex", flexDirection: "column", gap: "0.75rem" } : undefined}>
            {ingestedSources.map((source) => (
              <div
                key={source.id}
                className="panel"
                style={{ padding: "0.75rem 1rem", margin: 0 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <p style={{ margin: 0, fontSize: "0.9rem", fontWeight: 500, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {source.title || (source.url.length > 60 ? source.url.slice(0, 60) + "..." : source.url)}
                  </p>
                  <div style={{ display: "flex", gap: "0.35rem", flexShrink: 0 }}>
                    <span className="chip">{source.sourceType}</span>
                    <span className="chip" style={{ fontSize: "0.72rem" }}>
                      Q: {source.metadata.qualityScore}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

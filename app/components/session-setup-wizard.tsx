"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

type SetupStage = "form" | "review";
type PersonaMode = "llm" | "heuristic" | "degraded";
type RiskTolerance = "low" | "medium" | "high";
type CommunicationStyle = "direct" | "analytical" | "collaborative";
type ScenarioType = "board_investor" | "sales_pitch" | "internal_proposal";
type PipelineStep = "idle" | "discover" | "ingest" | "persona" | "ready";

interface SourceRecord {
  id: string;
  url: string;
  sourceType: string;
  status: "pending" | "ingested" | "failed";
  title?: string;
  metadata: {
    qualityScore: number;
    trusted?: boolean;
    provider?: string;
    sourceDomain?: string;
    fetchedAt?: string;
    failureReason?: string;
    reasonCode?: string;
    extractor?: string;
    charsExtracted?: number;
    usedInPersona?: boolean;
    lastAttemptAt?: string;
  };
}

interface SourceSummary {
  pending: number;
  ingested: number;
  failed: number;
  trusted: number;
  citedInPersona: number;
}

interface DiscoveryDiagnostics {
  providerStats: Record<string, number>;
  blockedSources: Array<{
    url: string;
    reasonCode: string;
    provider: string;
  }>;
  sourceQualitySummary: {
    total: number;
    trusted: number;
    highQuality: number;
  };
}

interface PersonaEvidence {
  evidenceScore: number;
  sourceCoverage: number;
  degradedMode: boolean;
  missingEvidenceReasons: string[];
  ingestedCount: number;
  trustedCount: number;
  sourceDiversity: number;
  totalChars: number;
}

interface PersonaProfileView {
  riskTolerance: RiskTolerance;
  communicationStyle: CommunicationStyle;
  strategicPriorities: string[];
  typicalObjections: string[];
  evidenceExpectations: string[];
  pressureTraits: string[];
  summary: string;
  customContext?: string;
  citations: Array<{ sourceId: string; snippet: string }>;
  calibration?: {
    degradedMode: boolean;
    evidenceScore: number;
    sourceCoverage: number;
    missingEvidenceReasons: string[];
  };
}

interface PersonaDraft {
  summary: string;
  customContext: string;
  riskTolerance: RiskTolerance;
  communicationStyle: CommunicationStyle;
  strategicPrioritiesText: string;
  typicalObjectionsText: string;
  evidenceExpectationsText: string;
  pressureTraitsText: string;
}

interface ImageCandidate {
  id: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  qualityScore: number;
  isDefault: boolean;
  isTrusted?: boolean;
  provenanceLabel?: string;
}

interface PipelineLog {
  id: string;
  ts: string;
  level: "info" | "warn" | "error";
  message: string;
  detail?: string;
}

function normalizeOptionalUrl(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function toMultiline(values: string[]): string {
  return values.join("\n");
}

function fromMultiline(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function qualityPercent(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 100)));
}

function sourceDomain(source: SourceRecord): string {
  if (source.metadata.sourceDomain) return source.metadata.sourceDomain;

  try {
    return new URL(source.url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}

function personaDraftFromProfile(profile: PersonaProfileView): PersonaDraft {
  return {
    summary: profile.summary,
    customContext: profile.customContext ?? "",
    riskTolerance: profile.riskTolerance,
    communicationStyle: profile.communicationStyle,
    strategicPrioritiesText: toMultiline(profile.strategicPriorities),
    typicalObjectionsText: toMultiline(profile.typicalObjections),
    evidenceExpectationsText: toMultiline(profile.evidenceExpectations),
    pressureTraitsText: toMultiline(profile.pressureTraits)
  };
}

const EMPTY_PERSONA_DRAFT: PersonaDraft = {
  summary: "",
  customContext: "",
  riskTolerance: "medium",
  communicationStyle: "analytical",
  strategicPrioritiesText: "",
  typicalObjectionsText: "",
  evidenceExpectationsText: "",
  pressureTraitsText: ""
};

const STEPPER_STEPS: Array<{ key: PipelineStep; label: string }> = [
  { key: "discover", label: "Discover" },
  { key: "ingest", label: "Ingest" },
  { key: "persona", label: "Persona" },
  { key: "ready", label: "Launch" }
];

function stepIndex(step: PipelineStep): number {
  const idx = STEPPER_STEPS.findIndex((s) => s.key === step);
  return idx === -1 ? -1 : idx;
}

function ProgressStepper({ currentStep }: { currentStep: PipelineStep }): React.ReactNode {
  const current = stepIndex(currentStep);

  return (
    <div className="progress-stepper">
      {STEPPER_STEPS.map((step, index) => {
        const isDone = current > index;
        const isActive = current === index;

        return (
          <div key={step.key} style={{ display: "contents" }}>
            <div className={`stepper-step ${isDone ? "done" : ""} ${isActive ? "active" : ""}`}>
              <span className="stepper-dot">
                {isDone ? "\u2713" : index + 1}
              </span>
              <span>{step.label}</span>
            </div>
            {index < STEPPER_STEPS.length - 1 ? (
              <div className={`stepper-connector ${isDone ? "done" : ""}`} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function SessionSetupWizard(): React.ReactNode {
  const router = useRouter();

  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [contextText, setContextText] = useState("");
  const [scenarioType, setScenarioType] = useState<ScenarioType>("board_investor");
  const [userRole, setUserRole] = useState("");
  const [customPersonaContext, setCustomPersonaContext] = useState("");

  const [stage, setStage] = useState<SetupStage>("form");
  const [pipelineStep, setPipelineStep] = useState<PipelineStep>("idle");
  const [loading, setLoading] = useState(false);
  const [savingPersona, setSavingPersona] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [logs, setLogs] = useState<PipelineLog[]>([]);
  const [executiveId, setExecutiveId] = useState<string | null>(null);
  const [sourceRecords, setSourceRecords] = useState<SourceRecord[]>([]);
  const [sourceSummary, setSourceSummary] = useState<SourceSummary | null>(null);
  const [discoveryDiagnostics, setDiscoveryDiagnostics] = useState<DiscoveryDiagnostics | null>(null);
  const [personaProfile, setPersonaProfile] = useState<PersonaProfileView | null>(null);
  const [personaDraft, setPersonaDraft] = useState<PersonaDraft>(EMPTY_PERSONA_DRAFT);
  const [personaDirty, setPersonaDirty] = useState(false);
  const [personaConfidence, setPersonaConfidence] = useState<number | null>(null);
  const [personaMode, setPersonaMode] = useState<PersonaMode | null>(null);
  const [personaEvidence, setPersonaEvidence] = useState<PersonaEvidence | null>(null);
  const [images, setImages] = useState<ImageCandidate[]>([]);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);

  const canSubmit = useMemo(
    () => name.trim().length > 1 && company.trim().length > 1 && contextText.trim().length > 10,
    [name, company, contextText]
  );

  const selectedImage = useMemo(
    () => images.find((image) => image.id === selectedImageId),
    [images, selectedImageId]
  );

  function appendLog(level: PipelineLog["level"], message: string, detail?: string): void {
    const ts = new Date().toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
    setLogs((current) => [
      ...current,
      {
        id: `${Date.now()}-${Math.random()}`,
        ts,
        level,
        message,
        detail
      }
    ]);
  }

  async function refreshSources(id: string): Promise<void> {
    const sourceResponse = await fetch(`/api/executives/${id}/sources`);
    if (!sourceResponse.ok) return;
    const payload = (await sourceResponse.json()) as {
      sources: SourceRecord[];
      summary?: SourceSummary;
    };
    setSourceRecords(payload.sources ?? []);
    setSourceSummary(payload.summary ?? null);
  }

  async function runPipeline(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canSubmit) return;

    setLoading(true);
    setError(null);
    setLogs([]);
    setStage("form");
    setPipelineStep("discover");
    setSourceRecords([]);
    setSourceSummary(null);
    setPersonaProfile(null);
    setPersonaDraft(EMPTY_PERSONA_DRAFT);
    setPersonaDirty(false);
    setDiscoveryDiagnostics(null);
    setPersonaEvidence(null);
    setImages([]);
    setSelectedImageId(null);

    try {
      appendLog("info", "Discovering public executive sources...");
      const normalizedLinkedin = normalizeOptionalUrl(linkedinUrl);
      if (linkedinUrl.trim() && !normalizedLinkedin) {
        appendLog(
          "warn",
          "LinkedIn URL could not be parsed and will be ignored.",
          linkedinUrl.trim()
        );
      }
      const discoverResponse = await fetch("/api/executives/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          company,
          linkedinUrl: normalizedLinkedin
        })
      });

      if (!discoverResponse.ok) {
        const failure = (await discoverResponse.json().catch(() => null)) as
          | { error?: string; details?: unknown }
          | null;
        throw new Error(
          failure?.error
            ? `Source discovery failed: ${failure.error}`
            : "Source discovery failed"
        );
      }

      const discovered = (await discoverResponse.json()) as {
        executiveId: string;
        discoveredSources?: SourceRecord[];
        diagnostics?: DiscoveryDiagnostics;
      };

      setExecutiveId(discovered.executiveId);
      setSourceRecords(discovered.discoveredSources ?? []);
      setDiscoveryDiagnostics(discovered.diagnostics ?? null);

      const providerStats = discovered.diagnostics?.providerStats ?? {};
      const providerText = Object.entries(providerStats)
        .map(([provider, count]) => `${provider}: ${count}`)
        .join(", ");

      appendLog(
        "info",
        `Discovery complete. Found ${(discovered.discoveredSources ?? []).length} candidate sources.`,
        providerText || "No provider stats returned"
      );

      if ((discovered.diagnostics?.blockedSources.length ?? 0) > 0) {
        appendLog(
          "warn",
          "Some sources may be blocked when fetched without authentication.",
          discovered.diagnostics?.blockedSources
            .slice(0, 3)
            .map((row) => `${row.provider} \u00b7 ${row.reasonCode} \u00b7 ${row.url}`)
            .join("\n")
        );
      }

      setPipelineStep("ingest");
      appendLog("info", "Ingesting source pages and extracting public text...");
      const ingestResponse = await fetch(`/api/executives/${discovered.executiveId}/ingest`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "auto", maxPages: 14 })
      });

      if (!ingestResponse.ok) {
        throw new Error("Ingestion failed");
      }

      const ingestPayload = (await ingestResponse.json()) as {
        ingestedCount: number;
        failedCount: number;
        evidenceScore: number;
        failedSources: Array<{
          url: string;
          reasonCode: string;
          message: string;
        }>;
        blockedLinkedIn?: boolean;
      };

      appendLog(
        "info",
        `Ingestion complete: ${ingestPayload.ingestedCount} ingested, ${ingestPayload.failedCount} failed, evidence score ${ingestPayload.evidenceScore}/100.`
      );

      if ((ingestPayload.failedSources ?? []).length > 0) {
        appendLog(
          ingestPayload.blockedLinkedIn ? "warn" : "info",
          "Fetch failures were detected on some sources.",
          ingestPayload.failedSources
            .slice(0, 4)
            .map((row) => `${row.reasonCode} \u00b7 ${row.url}`)
            .join("\n")
        );
      }

      await refreshSources(discovered.executiveId);

      setPipelineStep("persona");
      appendLog("info", "Synthesizing persona from ingested evidence...");
      const personaResponse = await fetch(
        `/api/executives/${discovered.executiveId}/persona/generate`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            customContext: customPersonaContext.trim() || undefined
          })
        }
      );

      if (!personaResponse.ok) {
        throw new Error("Persona synthesis failed");
      }

      const personaPayload = (await personaResponse.json()) as {
        confidence: number;
        mode: PersonaMode;
        profile?: PersonaProfileView;
        evidence?: PersonaEvidence;
      };

      setPersonaConfidence(personaPayload.confidence);
      setPersonaMode(personaPayload.mode);
      setPersonaProfile(personaPayload.profile ?? null);
      setPersonaEvidence(personaPayload.evidence ?? null);

      if (personaPayload.profile) {
        setPersonaDraft(personaDraftFromProfile(personaPayload.profile));
      }

      appendLog(
        personaPayload.mode === "degraded" ? "warn" : "info",
        `Persona built (${personaPayload.mode}) at ${Math.round(personaPayload.confidence * 100)}% confidence.`
      );

      if ((personaPayload.evidence?.missingEvidenceReasons.length ?? 0) > 0) {
        appendLog(
          "warn",
          "Persona calibration has data gaps.",
          personaPayload.evidence?.missingEvidenceReasons.join("\n")
        );
      }

      appendLog("info", "Collecting executive avatar candidates...");
      try {
        const imageResponse = await fetch(`/api/executives/${discovered.executiveId}/images`);

        if (imageResponse.ok) {
          const imagePayload = (await imageResponse.json()) as {
            images: ImageCandidate[];
            defaultImage: ImageCandidate;
          };

          setImages(imagePayload.images);
          setSelectedImageId(imagePayload.defaultImage?.id ?? imagePayload.images[0]?.id ?? null);

          const trustedImageCount = imagePayload.images.filter((image) => image.isTrusted).length;
          appendLog(
            trustedImageCount === 0 ? "warn" : "info",
            `Avatar candidates ready: ${imagePayload.images.length} total, ${trustedImageCount} trusted.`
          );
        } else {
          appendLog("warn", "Image discovery failed \u2014 using default avatar. You can continue.");
        }
      } catch {
        appendLog("warn", "Image discovery unavailable \u2014 using default avatar. You can continue.");
      }

      setPipelineStep("ready");
      setStage("review");
      appendLog("info", "Pipeline complete. Review sources and persona, then launch simulation.");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Unexpected setup error";
      appendLog("error", message);
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  async function savePersonaEdits(): Promise<boolean> {
    if (!executiveId) return false;

    setSavingPersona(true);
    setError(null);

    try {
      const strategicPriorities = fromMultiline(personaDraft.strategicPrioritiesText);
      const typicalObjections = fromMultiline(personaDraft.typicalObjectionsText);
      const evidenceExpectations = fromMultiline(personaDraft.evidenceExpectationsText);
      const pressureTraits = fromMultiline(personaDraft.pressureTraitsText);

      const payload = {
        summary: personaDraft.summary.trim(),
        customContext: personaDraft.customContext.trim(),
        riskTolerance: personaDraft.riskTolerance,
        communicationStyle: personaDraft.communicationStyle,
        strategicPriorities:
          strategicPriorities.length > 0
            ? strategicPriorities
            : personaProfile?.strategicPriorities ?? [],
        typicalObjections:
          typicalObjections.length > 0
            ? typicalObjections
            : personaProfile?.typicalObjections ?? [],
        evidenceExpectations:
          evidenceExpectations.length > 0
            ? evidenceExpectations
            : personaProfile?.evidenceExpectations ?? [],
        pressureTraits:
          pressureTraits.length > 0 ? pressureTraits : personaProfile?.pressureTraits ?? []
      };

      const response = await fetch(`/api/executives/${executiveId}/persona`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error("Failed to save persona edits");
      }

      const patched = (await response.json()) as {
        persona?: {
          profile: PersonaProfileView;
          confidence: number;
        };
      };

      if (patched.persona?.profile) {
        setPersonaProfile(patched.persona.profile);
        setPersonaDraft(personaDraftFromProfile(patched.persona.profile));
      }

      if (typeof patched.persona?.confidence === "number") {
        setPersonaConfidence(patched.persona.confidence);
      }

      setPersonaDirty(false);
      appendLog("info", "Persona edits saved and versioned.");
      await refreshSources(executiveId);
      return true;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Failed to save persona edits";
      setError(message);
      appendLog("error", message);
      return false;
    } finally {
      setSavingPersona(false);
    }
  }

  async function createSession(): Promise<void> {
    if (!executiveId) return;

    setLoading(true);
    setError(null);

    try {
      if (personaDirty) {
        const saved = await savePersonaEdits();
        if (!saved) {
          throw new Error("Please fix persona edits before launching simulation");
        }
      }

      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          executiveId,
          contextText,
          scenarioType,
          userRole: userRole.trim() || undefined,
          selectedImageId: selectedImageId ?? undefined
        })
      });

      if (!response.ok) {
        throw new Error("Session creation failed");
      }

      const payload = (await response.json()) as { sessionId: string };
      router.push(`/session/${payload.sessionId}/simulate`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unexpected session error");
      setLoading(false);
    }
  }

  return (
    <section className="setup-shell">
      {pipelineStep !== "idle" ? (
        <ProgressStepper currentStep={pipelineStep} />
      ) : null}

      {stage === "form" ? (
        <div className="setup-grid">
          <section className="panel glass-card setup-main-panel">
            <h2 style={{ marginTop: 0, color: "var(--ink)" }}>Build Executive Persona</h2>
            <p className="muted" style={{ marginBottom: "0.8rem" }}>
              Enter executive identity and pitch context. Highstakes will discover sources, extract evidence,
              and calibrate a behavioral persona.
            </p>
            <form onSubmit={runPipeline}>
              <div className="form-grid">
                <label>
                  Executive Name
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Executive full name"
                    required
                  />
                </label>

                <label>
                  Company
                  <input
                    value={company}
                    onChange={(event) => setCompany(event.target.value)}
                    placeholder="Company name"
                    required
                  />
                </label>

                <label>
                  LinkedIn URL (optional)
                  <input
                    value={linkedinUrl}
                    onChange={(event) => setLinkedinUrl(event.target.value)}
                    placeholder="https://www.linkedin.com/in/..."
                  />
                </label>
              </div>

              <label style={{ marginTop: "0.9rem" }}>
                Pitch Context
                <textarea
                  value={contextText}
                  onChange={(event) => setContextText(event.target.value)}
                  placeholder="Example: AI rollout across audit and advisory with clear ROI, owners, and risk controls."
                  required
                />
              </label>

              <label style={{ marginTop: "0.9rem" }}>
                Scenario Type
                <div style={{ display: "flex", gap: "0.45rem", marginTop: "0.35rem" }}>
                  {([
                    ["board_investor", "Board / Investor"],
                    ["sales_pitch", "Sales / Product"],
                    ["internal_proposal", "Internal Proposal"]
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={scenarioType === value ? "chip chip-active" : "chip"}
                      onClick={() => setScenarioType(value)}
                      style={{ cursor: "pointer" }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </label>

              <label style={{ marginTop: "0.9rem" }}>
                Your Role (optional)
                <input
                  type="text"
                  value={userRole}
                  onChange={(event) => setUserRole(event.target.value)}
                  placeholder="e.g. Product Manager, Founder, Consultant"
                  maxLength={100}
                />
              </label>

              <label style={{ marginTop: "0.9rem" }}>
                Extra Persona Context (optional)
                <textarea
                  value={customPersonaContext}
                  onChange={(event) => setCustomPersonaContext(event.target.value)}
                  placeholder="Optional: calibrate the simulation (e.g., recent strategic priorities, preferred discussion style)."
                />
              </label>

              {error ? <p style={{ color: "var(--danger)", marginTop: "0.5rem" }}>{error}</p> : null}

              <div className="chat-actions" style={{ marginTop: "0.9rem" }}>
                <button type="submit" className="primary-button" disabled={!canSubmit || loading}>
                  {loading ? "Running Source Pipeline..." : "Build Executive Persona"}
                </button>
              </div>
            </form>
          </section>

          <aside className="panel glass-card setup-observability-panel">
            <div className="setup-observability-header">
              <h3 style={{ margin: 0, color: "var(--ink)" }}>Pipeline Log</h3>
              <span className="chip">Real-time</span>
            </div>
            {logs.length > 0 ? (
              <ul className="pipeline-log-list">
                {logs.map((log) => (
                  <li key={log.id} className={`pipeline-log-item ${log.level}`}>
                    <p>
                      <strong>{log.ts}</strong> {log.message}
                    </p>
                    {log.detail ? <p className="muted tiny">{log.detail}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                Pipeline logs appear here once discovery starts. You will see which providers were used,
                what got ingested, and where evidence quality is weak.
              </p>
            )}
          </aside>
        </div>
      ) : (
        <div className="setup-review-shell">
          <section className="panel glass-card setup-review-top">
            <div className="setup-review-title-row">
              <div>
                <h2 style={{ marginTop: 0, marginBottom: "0.25rem", color: "var(--ink)" }}>Review Persona + Avatar</h2>
                <p className="muted">
                  Validate evidence before you launch the simulation. You can edit persona behavior and context.
                </p>
              </div>
              {personaConfidence !== null ? (
                <div className="score-chip-row">
                  <span className="chip">
                    Confidence {Math.round(personaConfidence * 100)}%
                  </span>
                  <span className="chip">Mode {personaMode ?? "unknown"}</span>
                </div>
              ) : null}
            </div>

            <div className={`avatar-grid ${images.length <= 1 ? "single" : ""}`}>
              {images.map((image) => (
                <button
                  key={image.id}
                  type="button"
                  className={`avatar-card ${selectedImageId === image.id ? "selected" : ""} ${
                    image.isDefault ? "default" : ""
                  }`}
                  onClick={() => setSelectedImageId(image.id)}
                >
                  <div className={`avatar-image-shell ${image.isDefault ? "default" : ""}`}>
                    <Image
                      className="avatar-image"
                      src={image.thumbnailUrl}
                      alt="Executive candidate"
                      width={920}
                      height={520}
                      unoptimized
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src !== "/default-avatar.svg") {
                          target.src = "/default-avatar.svg";
                        }
                      }}
                    />
                  </div>
                  <span className="muted tiny">
                    Quality {qualityPercent(image.qualityScore)}% {"\u00b7"} {image.isTrusted ? "trusted" : "unverified"}
                  </span>
                  {image.provenanceLabel ? <span className="muted tiny">{image.provenanceLabel}</span> : null}
                </button>
              ))}
            </div>

            {selectedImage?.isDefault ? (
              <p className="muted" style={{ marginTop: "0.65rem" }}>
                No strong profile image was extracted from trusted public sources. Continue with default avatar,
                or return and provide an official profile URL.
              </p>
            ) : null}
          </section>

          <section className="setup-review-grid">
            <article className="panel glass-card setup-source-panel">
              <div className="section-title-row">
                <h3 style={{ margin: 0 }}>Source Intelligence</h3>
                <span className="chip">{sourceRecords.length} sources</span>
              </div>

              <div className="setup-stats-grid">
                <div className="setup-stat-card">
                  <p className="muted tiny">Ingested</p>
                  <strong>{sourceSummary?.ingested ?? 0}</strong>
                </div>
                <div className="setup-stat-card">
                  <p className="muted tiny">Failed</p>
                  <strong>{sourceSummary?.failed ?? 0}</strong>
                </div>
                <div className="setup-stat-card">
                  <p className="muted tiny">Trusted</p>
                  <strong>{sourceSummary?.trusted ?? 0}</strong>
                </div>
                <div className="setup-stat-card">
                  <p className="muted tiny">Used in persona</p>
                  <strong>{sourceSummary?.citedInPersona ?? 0}</strong>
                </div>
              </div>

              {discoveryDiagnostics ? (
                <div className="setup-metadata-row">
                  <p className="muted tiny" style={{ margin: 0 }}>
                    Providers: {Object.entries(discoveryDiagnostics.providerStats)
                      .map(([provider, count]) => `${provider} (${count})`)
                      .join(", ") || "none"}
                  </p>
                  <p className="muted tiny" style={{ margin: 0 }}>
                    High quality: {discoveryDiagnostics.sourceQualitySummary.highQuality}/
                    {discoveryDiagnostics.sourceQualitySummary.total}
                  </p>
                </div>
              ) : null}

              <div className="source-list source-list-large">
                {sourceRecords.slice(0, 18).map((source) => (
                  <article className="source-row" key={source.id}>
                    <div className="source-row-header">
                      <p className="source-title">{source.title || source.url}</p>
                      <span className={`source-status-chip ${source.status}`}>{source.status}</span>
                    </div>
                    <p className="muted tiny">
                      {sourceDomain(source)} {"\u00b7"} {source.sourceType} {"\u00b7"} provider {source.metadata.provider ?? "n/a"} {"\u00b7"} quality {qualityPercent(source.metadata.qualityScore)}%
                    </p>
                    <p className="muted tiny">
                      extractor {source.metadata.extractor ?? "n/a"} {"\u00b7"} chars {source.metadata.charsExtracted ?? 0} {"\u00b7"} used in persona {source.metadata.usedInPersona ? "yes" : "no"}
                    </p>
                    {source.metadata.failureReason ? (
                      <p className="muted tiny" style={{ color: "var(--danger)" }}>
                        {source.metadata.reasonCode ?? "fetch_failed"}: {source.metadata.failureReason}
                      </p>
                    ) : null}
                    <a className="ghost-link source-link" href={source.url} target="_blank" rel="noreferrer">
                      Open Source
                    </a>
                  </article>
                ))}
              </div>
            </article>

            <article className="panel glass-card setup-persona-panel">
              <div className="section-title-row">
                <h3 style={{ margin: 0 }}>Persona Editor</h3>
                {personaEvidence ? (
                  <span className="chip">Evidence {personaEvidence.evidenceScore}/100</span>
                ) : null}
              </div>

              {personaEvidence ? (
                <div style={{ marginBottom: "0.75rem" }}>
                  {personaEvidence.degradedMode ? (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.5rem 0.75rem",
                      background: "rgba(255, 180, 50, 0.12)",
                      border: "1px solid rgba(255, 180, 50, 0.3)",
                      borderRadius: "0.5rem",
                      marginBottom: "0.65rem"
                    }}>
                      <span style={{ fontSize: "1rem" }}>&#9888;</span>
                      <span style={{ color: "var(--warning, #ffb432)", fontSize: "0.82rem" }}>
                        Degraded mode — limited evidence available. Persona calibration is provisional.
                      </span>
                    </div>
                  ) : null}
                  <p className="muted tiny" style={{ margin: "0 0 0.3rem" }}>
                    Evidence breakdown: {personaEvidence.ingestedCount} ingested, {(sourceSummary?.failed ?? 0)} failed, {personaEvidence.trustedCount} trusted
                  </p>
                  <div style={{
                    display: "flex",
                    height: "6px",
                    borderRadius: "3px",
                    overflow: "hidden",
                    background: "var(--bg-3, #F5F5F4)"
                  }}>
                    {personaEvidence.ingestedCount > 0 ? (
                      <div style={{
                        flex: personaEvidence.ingestedCount,
                        background: "var(--accent, #2563EB)"
                      }} />
                    ) : null}
                    {(sourceSummary?.failed ?? 0) > 0 ? (
                      <div style={{
                        flex: sourceSummary?.failed ?? 0,
                        background: "var(--danger, #ff4466)"
                      }} />
                    ) : null}
                  </div>
                </div>
              ) : null}

              {personaProfile ? (
                <div className="setup-persona-form">
                  <label>
                    Summary
                    <textarea
                      value={personaDraft.summary}
                      onChange={(event) => {
                        setPersonaDirty(true);
                        setPersonaDraft((current) => ({ ...current, summary: event.target.value }));
                      }}
                    />
                  </label>

                  <div className="form-grid">
                    <label>
                      Risk Tolerance
                      <select
                        value={personaDraft.riskTolerance}
                        onChange={(event) => {
                          setPersonaDirty(true);
                          setPersonaDraft((current) => ({
                            ...current,
                            riskTolerance: event.target.value as RiskTolerance
                          }));
                        }}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </label>

                    <label>
                      Communication Style
                      <select
                        value={personaDraft.communicationStyle}
                        onChange={(event) => {
                          setPersonaDirty(true);
                          setPersonaDraft((current) => ({
                            ...current,
                            communicationStyle: event.target.value as CommunicationStyle
                          }));
                        }}
                      >
                        <option value="direct">Direct</option>
                        <option value="analytical">Analytical</option>
                        <option value="collaborative">Collaborative</option>
                      </select>
                    </label>
                  </div>

                  <label>
                    Strategic Priorities (one per line)
                    <textarea
                      value={personaDraft.strategicPrioritiesText}
                      onChange={(event) => {
                        setPersonaDirty(true);
                        setPersonaDraft((current) => ({
                          ...current,
                          strategicPrioritiesText: event.target.value
                        }));
                      }}
                    />
                  </label>

                  <label>
                    Typical Objections (one per line)
                    <textarea
                      value={personaDraft.typicalObjectionsText}
                      onChange={(event) => {
                        setPersonaDirty(true);
                        setPersonaDraft((current) => ({
                          ...current,
                          typicalObjectionsText: event.target.value
                        }));
                      }}
                    />
                  </label>

                  <label>
                    Evidence Expectations (one per line)
                    <textarea
                      value={personaDraft.evidenceExpectationsText}
                      onChange={(event) => {
                        setPersonaDirty(true);
                        setPersonaDraft((current) => ({
                          ...current,
                          evidenceExpectationsText: event.target.value
                        }));
                      }}
                    />
                  </label>

                  <label>
                    Pressure Traits (one per line)
                    <textarea
                      value={personaDraft.pressureTraitsText}
                      onChange={(event) => {
                        setPersonaDirty(true);
                        setPersonaDraft((current) => ({
                          ...current,
                          pressureTraitsText: event.target.value
                        }));
                      }}
                    />
                  </label>

                  <label>
                    Custom Context
                    <textarea
                      value={personaDraft.customContext}
                      onChange={(event) => {
                        setPersonaDirty(true);
                        setPersonaDraft((current) => ({
                          ...current,
                          customContext: event.target.value
                        }));
                      }}
                      placeholder="Optional additional context to influence executive behavior during simulation."
                    />
                  </label>

                  {personaEvidence?.missingEvidenceReasons.length ? (
                    <ul className="status-log" style={{ marginTop: 0 }}>
                      {personaEvidence.missingEvidenceReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="chat-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={savePersonaEdits}
                      disabled={!personaDirty || savingPersona}
                    >
                      {savingPersona ? "Saving..." : "Save Persona Edits"}
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={createSession}
                      disabled={loading || savingPersona}
                    >
                      {loading ? "Creating Session..." : "Launch Simulation"}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="muted">Persona data is not available yet.</p>
              )}
            </article>
          </section>

          <section className="panel glass-card setup-review-footer">
            <div className="chat-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setStage("form");
                  setPipelineStep("idle");
                }}
                disabled={loading || savingPersona}
              >
                Back to Setup
              </button>
              <p className="muted tiny" style={{ margin: 0 }}>
                Edits are versioned and saved before launch.
              </p>
            </div>
            {error ? <p style={{ color: "var(--danger)" }}>{error}</p> : null}
          </section>
        </div>
      )}
    </section>
  );
}

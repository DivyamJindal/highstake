"use client";

import { useMemo, useState } from "react";
import {
  SessionAnalytics,
  SessionReport,
  TranscriptAnnotation
} from "@/lib/types/domain";
import { formatClockFromMs } from "@/lib/services/transcript";
import { PentagonChart } from "@/app/components/pentagon-chart";
import { ProgressChart } from "@/app/components/progress-chart";

interface TranscriptMinute {
  minute: number;
  label: string;
  summary: string;
  startMs: number;
  endMs: number;
  segments: Array<{
    speaker: "user" | "assistant";
    text: string;
    source: string;
    startedAtMs: number;
    endedAtMs: number;
  }>;
}

interface Props {
  sessionId: string;
  executiveName: string;
  report: SessionReport;
  analytics: SessionAnalytics;
  transcriptMinutes: TranscriptMinute[];
  initialSuggestions: unknown[];
  progressData: Array<{ sessionId: string; createdAt: string; scores: SessionReport["scores"] }>;
}

type FindingsTab = "strengths" | "vulnerabilities" | "missingEvidence" | "blindSpots";

const FINDINGS_TABS: Array<{ key: FindingsTab; label: string }> = [
  { key: "strengths", label: "Strengths" },
  { key: "vulnerabilities", label: "Vulnerabilities" },
  { key: "missingEvidence", label: "Missing Evidence" },
  { key: "blindSpots", label: "Blind Spots" }
];

function Sparkline(props: {
  values: number[];
  maxY: number;
  minY?: number;
  stroke: string;
  title: string;
}): React.ReactNode {
  const { points, min, max } = useMemo(() => {
    const min = props.minY ?? Math.min(...props.values, 0);
    const max = Math.max(props.maxY, ...props.values, min + 1);
    const points = props.values.map((value, index) => {
      const x = props.values.length === 1 ? 0 : (index / (props.values.length - 1)) * 100;
      const y = 100 - ((value - min) / (max - min)) * 100;
      return `${x},${Number(y.toFixed(2))}`;
    });
    return { points, min, max };
  }, [props.maxY, props.minY, props.values]);

  return (
    <div className="chart-card">
      <p className="chart-title">{props.title}</p>
      <svg viewBox="0 0 100 100" className="sparkline" role="img" aria-label={props.title}>
        <polyline points="0,100 100,100" className="sparkline-grid" />
        <polyline points="0,0 100,0" className="sparkline-grid" />
        <polyline points={points.join(" ")} className="sparkline-line" style={{ stroke: props.stroke }} />
      </svg>
      <p className="muted tiny">
        Range: {Math.round(min)} to {Math.round(max)}
      </p>
    </div>
  );
}

function RadarChart(props: {
  data: Array<{ axis: string; value: number }>;
}): React.ReactNode {
  const points = useMemo(() => {
    if (props.data.length === 0) return "";
    const centerX = 100;
    const centerY = 100;
    const radius = 72;

    return props.data
      .map((item, index) => {
        const angle = (Math.PI * 2 * index) / props.data.length - Math.PI / 2;
        const magnitude = Math.max(0, Math.min(100, item.value)) / 100;
        const x = centerX + Math.cos(angle) * radius * magnitude;
        const y = centerY + Math.sin(angle) * radius * magnitude;
        return `${x},${y}`;
      })
      .join(" ");
  }, [props.data]);

  return (
    <div className="chart-card">
      <p className="chart-title">Evidence Coverage Radar</p>
      <svg viewBox="0 0 200 200" className="radar" role="img" aria-label="Evidence coverage radar chart">
        <circle cx="100" cy="100" r="70" className="radar-ring" />
        <circle cx="100" cy="100" r="45" className="radar-ring" />
        <circle cx="100" cy="100" r="20" className="radar-ring" />
        <polygon points={points} className="radar-shape" />
      </svg>
      <div className="legend-grid">
        {props.data.map((item) => (
          <p key={item.axis} className="muted tiny">
            {item.axis}: <strong style={{ color: "var(--ink-secondary)" }}>{Math.round(item.value)}</strong>
          </p>
        ))}
      </div>
    </div>
  );
}

function findAnnotationForSegment(
  annotations: TranscriptAnnotation[] | undefined,
  startedAtMs: number,
  endedAtMs: number
): TranscriptAnnotation | undefined {
  if (!annotations || annotations.length === 0) return undefined;
  return annotations.find(
    (a) => a.timestampMs >= startedAtMs && a.timestampMs <= endedAtMs
  );
}

export function ReportDashboard({
  sessionId,
  executiveName,
  report,
  analytics,
  transcriptMinutes,
  progressData
}: Props): React.ReactNode {
  const [transcriptMode, setTranscriptMode] = useState<"minute" | "second">("minute");
  const [findingsTab, setFindingsTab] = useState<FindingsTab>("strengths");
  const [expandedAnnotations, setExpandedAnnotations] = useState<Set<string>>(new Set());
  const [copiedPlaybook, setCopiedPlaybook] = useState(false);
  const [secondTimeline, setSecondTimeline] = useState<
    Array<{
      speaker: "user" | "assistant";
      text: string;
      source: string;
      startedAtMs: number;
      endedAtMs: number;
      startedAtSec: number;
      endedAtSec: number;
    }>
  >([]);
  const [timelineBusy, setTimelineBusy] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  const talkTotal = Math.max(
    1,
    analytics.metrics.talkTimeUserSec + analytics.metrics.talkTimeAssistantSec
  );
  const userTalkPct = Math.round((analytics.metrics.talkTimeUserSec / talkTotal) * 100);

  const findingsContent: Record<FindingsTab, string[]> = {
    strengths: report.findings.strengths,
    vulnerabilities: report.findings.vulnerabilities,
    missingEvidence: report.findings.missingEvidence,
    blindSpots: report.findings.blindSpots
  };

  // Compute progress deltas
  const progressDeltas = useMemo(() => {
    const currentIdx = progressData.findIndex((s) => s.sessionId === sessionId);
    if (currentIdx <= 0) return [];
    const current = progressData[currentIdx].scores;
    const previous = progressData[currentIdx - 1].scores;
    const dims: Array<{ key: keyof typeof current; label: string }> = [
      { key: "clarity", label: "Clarity" },
      { key: "persuasion", label: "Persuasion" },
      { key: "evidenceDepth", label: "Evidence Depth" },
      { key: "objectionHandling", label: "Objection Handling" },
      { key: "executiveReadiness", label: "Executive Readiness" }
    ];
    return dims.map((d) => {
      const delta = current[d.key] - previous[d.key];
      return {
        dimension: d.label,
        delta,
        direction: (delta > 0 ? "improved" : delta < 0 ? "declined" : "unchanged") as
          | "improved"
          | "declined"
          | "unchanged"
      };
    });
  }, [progressData, sessionId]);

  // Score rationale lookup
  const rationaleMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (report.scoreRationales) {
      for (const r of report.scoreRationales) {
        map[r.dimension] = r.rationale;
      }
    }
    return map;
  }, [report.scoreRationales]);

  function toggleAnnotation(id: string): void {
    setExpandedAnnotations((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function copyPlaybook(): Promise<void> {
    if (!report.playbook) return;
    const pb = report.playbook;
    const lines: string[] = [`PLAYBOOK: ${pb.executiveName}`, ""];

    lines.push("== REWRITES ==");
    for (const r of pb.rewrites) {
      lines.push(`Original: "${r.originalQuote}"`);
      lines.push(`Issue: ${r.weakness}`);
      lines.push(`Try instead: "${r.alternative}"`);
      lines.push("");
    }

    lines.push("== TALKING POINTS ==");
    for (const tp of pb.talkingPoints) {
      lines.push(`- ${tp}`);
    }
    lines.push("");

    lines.push("== STRATEGY ==");
    lines.push(pb.strategy);

    await navigator.clipboard.writeText(lines.join("\n"));
    setCopiedPlaybook(true);
    setTimeout(() => setCopiedPlaybook(false), 2000);
  }

  async function loadSecondTimeline(): Promise<void> {
    setTimelineBusy(true);
    setTimelineError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/transcript?granularity=second`);
      if (!response.ok) {
        throw new Error("Failed to load second-by-second transcript");
      }

      const payload = (await response.json()) as {
        segments?: Array<{
          speaker: "user" | "assistant";
          text: string;
          source: string;
          startedAtMs: number;
          endedAtMs: number;
          startedAtSec: number;
          endedAtSec: number;
        }>;
      };

      setSecondTimeline(payload.segments ?? []);
    } catch (caught) {
      setTimelineError(
        caught instanceof Error ? caught.message : "Failed to load timeline"
      );
    } finally {
      setTimelineBusy(false);
    }
  }

  async function switchTranscriptMode(mode: "minute" | "second"): Promise<void> {
    setTranscriptMode(mode);
    if (mode === "second" && secondTimeline.length === 0) {
      await loadSecondTimeline();
    }
  }

  // Render annotation-aware segment
  function renderSegment(
    segment: { speaker: "user" | "assistant"; text: string; startedAtMs: number; endedAtMs: number },
    keyPrefix: string,
    index: number
  ): React.ReactNode {
    const annotation = findAnnotationForSegment(report.annotations, segment.startedAtMs, segment.endedAtMs);
    const annotationId = annotation ? `${annotation.segmentId}-${annotation.timestampMs}` : "";
    const isExpanded = annotation ? expandedAnnotations.has(annotationId) : false;

    return (
      <div
        key={`${keyPrefix}-${index}`}
        className={annotation ? `segment-annotated ${annotation.type}` : ""}
        onClick={annotation ? () => toggleAnnotation(annotationId) : undefined}
      >
        <p className="minute-line">
          <span className={`speaker-badge ${segment.speaker}`}>{segment.speaker}</span>{" "}
          <strong>{formatClockFromMs(segment.startedAtMs)}:</strong> {segment.text}
          {annotation && (
            <span className={`annotation-badge ${annotation.type}`}>
              {annotation.label}
            </span>
          )}
        </p>
        {annotation && isExpanded && (
          <div className="annotation-explanation">
            {annotation.explanation}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="report-dashboard-grid">
      {/* === Scorecard Section (POST-01) === */}
      <section className="glass-card">
        <h2 style={{ marginTop: 0, marginBottom: "1rem" }}>Scorecard</h2>
        <div className="scorecard-top">
          <div>
            <p className="score-headline">{report.scores.executiveReadiness}</p>
            <p style={{ color: "var(--ink-secondary)", marginTop: "0.25rem", fontWeight: 600 }}>
              Executive Readiness
            </p>
            {rationaleMap.executiveReadiness && (
              <p className="dimension-rationale" style={{ marginTop: "0.5rem" }}>
                {rationaleMap.executiveReadiness}
              </p>
            )}
          </div>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <PentagonChart scores={report.scores} />
          </div>
        </div>
        <div className="scorecard-dimensions">
          {(
            [
              { key: "clarity" as const, label: "Clarity" },
              { key: "persuasion" as const, label: "Persuasion" },
              { key: "evidenceDepth" as const, label: "Evidence Depth" },
              { key: "objectionHandling" as const, label: "Objection Handling" }
            ] as const
          ).map((dim) => (
            <div key={dim.key} className="dimension-card">
              <p className="score-value" style={{ margin: 0 }}>{report.scores[dim.key]}</p>
              <p style={{ margin: 0, color: "var(--ink-secondary)", fontSize: "0.85rem", fontWeight: 600 }}>
                {dim.label}
              </p>
              {rationaleMap[dim.key] && (
                <p className="dimension-rationale">{rationaleMap[dim.key]}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* === Progress Section (POST-04) === */}
      <section className="glass-card progress-section">
        <h2 style={{ marginTop: 0, marginBottom: "0.75rem" }}>Progress</h2>
        <ProgressChart
          sessions={progressData}
          currentSessionId={sessionId}
          deltas={progressDeltas}
        />
      </section>

      {/* === Analytics Grid === */}
      <section className="analytics-grid">
        <article className="glass-card">
          <h3>Pressure + Readiness Trend</h3>
          <div className="chart-grid-two">
            <Sparkline
              title="Pressure Level"
              values={analytics.series.pressureOverTime.map((point) => point.pressureLevel)}
              maxY={5}
              minY={1}
              stroke="var(--accent)"
            />
            <Sparkline
              title="Readiness Trend"
              values={analytics.series.scoreTrend.map((point) => point.executiveReadiness)}
              maxY={100}
              minY={0}
              stroke="var(--accent-2)"
            />
          </div>
        </article>

        <article className="glass-card">
          <h3>Talk-Time Split</h3>
          <div
            className="talk-donut"
            style={{
              background: `conic-gradient(var(--accent) 0 ${userTalkPct}%, var(--accent-2) ${userTalkPct}% 100%)`
            }}
          >
            <div className="talk-donut-hole">
              <p className="muted tiny">You</p>
              <p style={{ color: "var(--ink)", fontWeight: 600 }}>{userTalkPct}%</p>
            </div>
          </div>
          <div className="legend-grid">
            <p className="muted tiny">
              Presenter: <strong style={{ color: "var(--ink-secondary)" }}>{analytics.metrics.talkTimeUserSec}s</strong>
            </p>
            <p className="muted tiny">
              Executive: <strong style={{ color: "var(--ink-secondary)" }}>{analytics.metrics.talkTimeAssistantSec}s</strong>
            </p>
            <p className="muted tiny">
              Interruptions: <strong style={{ color: "var(--ink-secondary)" }}>{analytics.metrics.interruptionCount}</strong>
            </p>
            <p className="muted tiny">
              Quantified: <strong style={{ color: "var(--ink-secondary)" }}>{analytics.metrics.quantifiedCoverage}%</strong>
            </p>
          </div>
        </article>

        <article className="glass-card">
          <h3>Objection Categories</h3>
          <div className="bar-list">
            {analytics.series.objectionCategories.map((item) => {
              const max = Math.max(
                1,
                ...analytics.series.objectionCategories.map((row) => row.count)
              );
              const width = Math.round((item.count / max) * 100);
              return (
                <div key={item.category} className="bar-row">
                  <span>{item.category}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${width}%` }} />
                  </div>
                  <strong>{item.count}</strong>
                </div>
              );
            })}
          </div>
        </article>

        <article className="glass-card">
          <RadarChart data={analytics.series.evidenceCoverageRadar} />
        </article>
      </section>

      {/* === Findings === */}
      <section className="glass-card">
        <h2 style={{ marginTop: 0, marginBottom: "0.75rem" }}>Findings</h2>
        <div className="findings-tabs">
          {FINDINGS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`findings-tab-button ${findingsTab === tab.key ? "active" : ""}`}
              onClick={() => setFindingsTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="findings-tab-content">
          <ul style={{ margin: 0, paddingLeft: "1rem", display: "grid", gap: "0.4rem", color: "var(--ink-secondary)" }}>
            {findingsContent[findingsTab].map((item) => (
              <li key={item}>{item}</li>
            ))}
            {findingsContent[findingsTab].length === 0 ? (
              <li style={{ color: "var(--muted)" }}>No items in this category.</li>
            ) : null}
          </ul>
        </div>
      </section>

      {/* === Next Rehearsal Script === */}
      <section className="glass-card">
        <h2 style={{ marginTop: 0, marginBottom: "0.55rem" }}>Next Rehearsal Script</h2>
        <ol className="status-log" style={{ marginTop: 0 }}>
          {report.recommendations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </section>

      {/* === Transcript Timeline (with annotations POST-02) === */}
      <section className="glass-card">
        <div className="section-title-row">
          <h2>Transcript Timeline</h2>
          <div className="actions-inline">
            <button
              type="button"
              className={transcriptMode === "minute" ? "chip chip-active" : "chip"}
              style={{ cursor: "pointer" }}
              onClick={() => switchTranscriptMode("minute")}
            >
              Minute
            </button>
            <button
              type="button"
              className={transcriptMode === "second" ? "chip chip-active" : "chip"}
              style={{ cursor: "pointer" }}
              onClick={() => switchTranscriptMode("second")}
              disabled={timelineBusy}
            >
              {timelineBusy ? "Loading..." : "Second"}
            </button>
          </div>
        </div>
        {timelineError ? <p style={{ color: "var(--danger)" }}>{timelineError}</p> : null}
        {transcriptMode === "minute" ? (
          <div className="minute-stack">
            {transcriptMinutes.map((minute) => (
              <article key={minute.minute} className="minute-card">
                <p className="minute-label">
                  {minute.label} {"\u00b7"} {formatClockFromMs(minute.startMs)} - {formatClockFromMs(minute.endMs)}
                </p>
                <p className="muted" style={{ marginTop: "0.2rem" }}>{minute.summary}</p>
                <div className="minute-lines">
                  {minute.segments.map((segment, index) =>
                    renderSegment(segment, `min-${minute.minute}`, index)
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="second-stack">
            {secondTimeline.length === 0 && !timelineBusy ? (
              <p className="muted">No second-by-second transcript segments available.</p>
            ) : null}
            {secondTimeline.map((segment, index) => {
              const annotation = findAnnotationForSegment(report.annotations, segment.startedAtMs, segment.endedAtMs);
              const annotationId = annotation ? `${annotation.segmentId}-${annotation.timestampMs}` : "";
              const isExpanded = annotation ? expandedAnnotations.has(annotationId) : false;

              return (
                <article
                  key={`${segment.startedAtMs}-${index}`}
                  className={`minute-card ${annotation ? `segment-annotated ${annotation.type}` : ""}`}
                  onClick={annotation ? () => toggleAnnotation(annotationId) : undefined}
                >
                  <p className="minute-label">
                    {segment.startedAtSec.toFixed(1)}s - {segment.endedAtSec.toFixed(1)}s
                  </p>
                  <p className="minute-line" style={{ marginTop: "0.35rem" }}>
                    <span className={`speaker-badge ${segment.speaker}`}>{segment.speaker}</span>{" "}
                    {segment.text}
                    {annotation && (
                      <span className={`annotation-badge ${annotation.type}`}>
                        {annotation.label}
                      </span>
                    )}
                  </p>
                  {annotation && isExpanded && (
                    <div className="annotation-explanation">
                      {annotation.explanation}
                    </div>
                  )}
                  <p className="muted tiny" style={{ marginTop: "0.35rem" }}>
                    Source: {segment.source}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* === Playbook Section (POST-03) — replaces AI Suggestions === */}
      <section className="glass-card">
        <div className="section-title-row">
          <h2>Playbook for {executiveName}</h2>
          {report.playbook && (
            copiedPlaybook ? (
              <span className="copied-feedback">Copied!</span>
            ) : (
              <button type="button" className="copy-button" onClick={copyPlaybook}>
                Copy to Clipboard
              </button>
            )
          )}
        </div>
        {report.playbook ? (
          <div>
            {/* Rewrites */}
            <div className="playbook-section">
              <h3>Rewrites</h3>
              {report.playbook.rewrites.length > 0 ? (
                report.playbook.rewrites.map((rewrite, i) => (
                  <div key={i} className="rewrite-card">
                    <p className="rewrite-original">Original: &ldquo;{rewrite.originalQuote}&rdquo;</p>
                    <p className="rewrite-issue">Issue: {rewrite.weakness}</p>
                    <p className="rewrite-alternative">Try instead: &ldquo;{rewrite.alternative}&rdquo;</p>
                  </div>
                ))
              ) : (
                <p className="muted">No weak moments identified -- strong performance.</p>
              )}
            </div>

            {/* Talking Points */}
            <div className="playbook-section">
              <h3>Talking Points</h3>
              <ul style={{ paddingLeft: "1rem", display: "grid", gap: "0.3rem" }}>
                {report.playbook.talkingPoints.map((point, i) => (
                  <li key={i} style={{ color: "var(--ink-secondary)" }}>{point}</li>
                ))}
              </ul>
            </div>

            {/* Strategy */}
            <div className="playbook-section">
              <h3>Strategy</h3>
              <p style={{ color: "var(--ink-secondary)", lineHeight: 1.6 }}>{report.playbook.strategy}</p>
            </div>
          </div>
        ) : (
          <p className="muted">
            {report.annotations && report.annotations.length === 0
              ? "Not enough conversation data for playbook."
              : "Generating playbook..."}
          </p>
        )}
      </section>

      {/* === How This Report Was Generated === */}
      <section className="glass-card">
        <h3 style={{ marginTop: 0 }}>How This Report Was Generated</h3>
        <p className="muted">
          Scoring model: <strong style={{ color: "var(--ink-secondary)" }}>{report.generatedBy?.scoringModel ?? "deterministic"}</strong>
        </p>
        <p className="muted">
          Persona confidence:{" "}
          <strong style={{ color: "var(--ink-secondary)" }}>{Math.round((report.confidence?.persona ?? 0) * 100)}%</strong> {"\u00b7"} Transcript confidence:{" "}
          <strong style={{ color: "var(--ink-secondary)" }}>{Math.round((report.confidence?.transcript ?? 0) * 100)}%</strong> {"\u00b7"} Source coverage:{" "}
          <strong style={{ color: "var(--ink-secondary)" }}>{Math.round((report.confidence?.sourceCoverage ?? 0) * 100)}%</strong>
        </p>
        <ul style={{ color: "var(--ink-secondary)" }}>
          {report.explainability?.factors.map((factor) => (
            <li key={factor.metric}>
              <strong style={{ color: "var(--ink)" }}>{factor.metric}:</strong> {factor.rationale}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

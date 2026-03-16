"use client";

import { useMemo } from "react";

interface ProgressSession {
  sessionId: string;
  createdAt: string;
  scores: {
    clarity: number;
    persuasion: number;
    evidenceDepth: number;
    objectionHandling: number;
    executiveReadiness: number;
  };
}

interface Delta {
  dimension: string;
  delta: number;
  direction: "improved" | "declined" | "unchanged";
}

interface ProgressChartProps {
  sessions: ProgressSession[];
  currentSessionId: string;
  deltas: Delta[];
}

const PAD_LEFT = 40;
const PAD_RIGHT = 10;
const PAD_TOP = 10;
const PAD_BOTTOM = 24;
const SVG_W = 400;
const SVG_H = 200;

const CHART_W = SVG_W - PAD_LEFT - PAD_RIGHT;
const CHART_H = SVG_H - PAD_TOP - PAD_BOTTOM;

const LINES: Array<{
  key: keyof ProgressSession["scores"];
  label: string;
  color: string;
  width: number;
}> = [
  { key: "executiveReadiness", label: "Readiness", color: "var(--accent)", width: 2.5 },
  { key: "clarity", label: "Clarity", color: "var(--accent-2)", width: 1.5 },
  { key: "persuasion", label: "Persuasion", color: "#10B981", width: 1.5 },
  { key: "evidenceDepth", label: "Evidence", color: "#F59E0B", width: 1.5 },
  { key: "objectionHandling", label: "Objections", color: "#EF4444", width: 1.5 }
];

function toX(index: number, total: number): number {
  if (total <= 1) return PAD_LEFT + CHART_W / 2;
  return PAD_LEFT + (index / (total - 1)) * CHART_W;
}

function toY(value: number): number {
  const clamped = Math.max(0, Math.min(100, value));
  return PAD_TOP + CHART_H - (clamped / 100) * CHART_H;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function ProgressChart({ sessions, currentSessionId, deltas }: ProgressChartProps): React.ReactNode {
  const useDate = useMemo(() => {
    if (sessions.length < 2) return false;
    const first = new Date(sessions[0].createdAt).getTime();
    const last = new Date(sessions[sessions.length - 1].createdAt).getTime();
    return last - first > 7 * 24 * 60 * 60 * 1000;
  }, [sessions]);

  const currentIndex = useMemo(
    () => sessions.findIndex((s) => s.sessionId === currentSessionId),
    [sessions, currentSessionId]
  );

  if (sessions.length < 2) {
    return (
      <p className="muted" style={{ textAlign: "center", padding: "1.5rem 0" }}>
        Complete more sessions with this executive to see progress trends.
      </p>
    );
  }

  const total = sessions.length;

  return (
    <div>
      <svg viewBox={`0 0 ${SVG_W} ${SVG_H}`} style={{ width: "100%", display: "block" }} role="img" aria-label="Cross-session progress chart">
        {/* Y-axis gridlines */}
        {[25, 50, 75].map((v) => (
          <g key={v}>
            <line
              x1={PAD_LEFT}
              y1={toY(v)}
              x2={SVG_W - PAD_RIGHT}
              y2={toY(v)}
              stroke="var(--line-faint, rgba(0,0,0,0.06))"
              strokeWidth="0.5"
            />
            <text x={PAD_LEFT - 4} y={toY(v)} fill="var(--muted)" fontSize="8" textAnchor="end" dominantBaseline="central">
              {v}
            </text>
          </g>
        ))}

        {/* X-axis labels */}
        {sessions.map((s, i) => (
          <text
            key={s.sessionId}
            x={toX(i, total)}
            y={SVG_H - 4}
            fill="var(--muted)"
            fontSize="8"
            textAnchor="middle"
          >
            {useDate ? formatShortDate(s.createdAt) : `#${i + 1}`}
          </text>
        ))}

        {/* Current session vertical dashed line */}
        {currentIndex >= 0 && (
          <line
            x1={toX(currentIndex, total)}
            y1={PAD_TOP}
            x2={toX(currentIndex, total)}
            y2={SVG_H - PAD_BOTTOM}
            stroke="var(--line-strong, rgba(0,0,0,0.12))"
            strokeWidth="1"
            strokeDasharray="4 3"
          />
        )}

        {/* Data lines */}
        {LINES.map((line) => {
          const points = sessions
            .map((s, i) => `${toX(i, total)},${toY(s.scores[line.key])}`)
            .join(" ");
          return (
            <polyline
              key={line.key}
              points={points}
              fill="none"
              stroke={line.color}
              strokeWidth={line.width}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}

        {/* Current session dot on composite line */}
        {currentIndex >= 0 && (
          <circle
            cx={toX(currentIndex, total)}
            cy={toY(sessions[currentIndex].scores.executiveReadiness)}
            r={3}
            fill="var(--accent)"
          />
        )}
      </svg>

      {/* Legend */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginTop: "0.4rem" }}>
        {LINES.map((line) => (
          <span key={line.key} className="muted" style={{ fontSize: "0.72rem", display: "flex", alignItems: "center", gap: "0.25rem" }}>
            <span style={{ display: "inline-block", width: 12, height: 3, background: line.color, borderRadius: 2 }} />
            {line.label}
          </span>
        ))}
      </div>

      {/* Delta callouts */}
      {deltas.filter((d) => d.delta !== 0).length > 0 && (
        <div className="delta-grid">
          {deltas
            .filter((d) => d.delta !== 0)
            .map((d) => (
              <div key={d.dimension} className="delta-item">
                <span>{d.dimension}</span>
                <span className={d.direction === "improved" ? "delta-improved" : "delta-declined"}>
                  {d.direction === "improved" ? "\u2191" : "\u2193"} {d.delta > 0 ? "+" : ""}
                  {d.delta}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

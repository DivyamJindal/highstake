"use client";

import { useMemo } from "react";

interface PentagonChartProps {
  scores: {
    clarity: number;
    persuasion: number;
    evidenceDepth: number;
    objectionHandling: number;
    executiveReadiness: number;
  };
}

const AXES = [
  { key: "clarity" as const, label: "Clarity" },
  { key: "persuasion" as const, label: "Persuasion" },
  { key: "evidenceDepth" as const, label: "Evidence" },
  { key: "objectionHandling" as const, label: "Objections" },
  { key: "executiveReadiness" as const, label: "Readiness" }
];

const CENTER_X = 100;
const CENTER_Y = 100;
const MAX_RADIUS = 80;
const GRID_RINGS = [0.33, 0.66, 1.0];
const LABEL_OFFSET = 16;

function vertexAt(index: number, total: number, radius: number): { x: number; y: number } {
  const angle = (Math.PI * 2 * index) / total - Math.PI / 2;
  return {
    x: CENTER_X + Math.cos(angle) * radius,
    y: CENTER_Y + Math.sin(angle) * radius
  };
}

function polygonPoints(total: number, radius: number): string {
  return Array.from({ length: total }, (_, i) => {
    const v = vertexAt(i, total, radius);
    return `${v.x},${v.y}`;
  }).join(" ");
}

function textAnchorFor(index: number, total: number): "middle" | "start" | "end" {
  const angle = (Math.PI * 2 * index) / total - Math.PI / 2;
  const x = Math.cos(angle);
  if (Math.abs(x) < 0.01) return "middle";
  return x > 0 ? "start" : "end";
}

export function PentagonChart({ scores }: PentagonChartProps): React.ReactNode {
  const { dataPoints, dataPolygon } = useMemo(() => {
    const total = AXES.length;
    const dataPoints = AXES.map((axis, i) => {
      const raw = scores[axis.key];
      const clamped = Math.max(0, Math.min(100, raw));
      const r = (clamped / 100) * MAX_RADIUS;
      return vertexAt(i, total, r);
    });
    const dataPolygon = dataPoints.map((p) => `${p.x},${p.y}`).join(" ");
    return { dataPoints, dataPolygon };
  }, [scores]);

  const total = AXES.length;

  return (
    <svg viewBox="0 0 200 200" className="pentagon-chart" role="img" aria-label="Score pentagon chart">
      {/* Grid rings */}
      {GRID_RINGS.map((fraction) => (
        <polygon
          key={fraction}
          points={polygonPoints(total, MAX_RADIUS * fraction)}
          fill="none"
          stroke="var(--line-faint, rgba(0,0,0,0.06))"
          strokeWidth="0.5"
        />
      ))}

      {/* Axis lines */}
      {AXES.map((_, i) => {
        const v = vertexAt(i, total, MAX_RADIUS);
        return (
          <line
            key={i}
            x1={CENTER_X}
            y1={CENTER_Y}
            x2={v.x}
            y2={v.y}
            stroke="var(--line-faint, rgba(0,0,0,0.06))"
            strokeWidth="0.5"
          />
        );
      })}

      {/* Data polygon fill */}
      <polygon
        points={dataPolygon}
        fill="var(--accent)"
        fillOpacity={0.25}
        stroke="var(--accent)"
        strokeWidth="2"
      />

      {/* Data point circles */}
      {dataPoints.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={3} fill="var(--accent)" />
      ))}

      {/* Axis labels */}
      {AXES.map((axis, i) => {
        const v = vertexAt(i, total, MAX_RADIUS + LABEL_OFFSET);
        return (
          <text
            key={axis.key}
            x={v.x}
            y={v.y}
            fill="var(--ink-secondary)"
            fontSize="10"
            textAnchor={textAnchorFor(i, total)}
            dominantBaseline="central"
          >
            {axis.label}
          </text>
        );
      })}
    </svg>
  );
}

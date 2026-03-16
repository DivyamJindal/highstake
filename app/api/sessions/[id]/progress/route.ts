import { NextResponse } from "next/server";
import { getSessionById, listCompletedSessionsWithScores } from "@/lib/store/repository";
import { notFound } from "@/lib/utils/http";
import type { SessionReport } from "@/lib/types/domain";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

type ScoreDelta = {
  dimension: string;
  delta: number;
  direction: "improved" | "declined" | "unchanged";
};

function computeDeltas(
  current: SessionReport["scores"],
  previous: SessionReport["scores"]
): ScoreDelta[] {
  const dimensions = ["clarity", "persuasion", "evidenceDepth", "objectionHandling", "executiveReadiness"] as const;

  return dimensions.map((dim) => {
    const delta = current[dim] - previous[dim];
    let direction: ScoreDelta["direction"];
    if (delta > 0) direction = "improved";
    else if (delta < 0) direction = "declined";
    else direction = "unchanged";

    return { dimension: dim, delta, direction };
  });
}

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;

  const session = await getSessionById(id);
  if (!session) return notFound("Session not found");

  const sessions = await listCompletedSessionsWithScores(session.executiveId);

  // Find current session in the list and compute deltas vs previous
  const currentIndex = sessions.findIndex((s) => s.sessionId === id);
  let deltas: ScoreDelta[] = [];

  if (currentIndex > 0) {
    const current = sessions[currentIndex];
    const previous = sessions[currentIndex - 1];
    deltas = computeDeltas(current.scores, previous.scores);
  } else if (currentIndex === 0 && sessions.length > 0) {
    // First session -- no previous to compare
    const dims = ["clarity", "persuasion", "evidenceDepth", "objectionHandling", "executiveReadiness"] as const;
    deltas = dims.map((dim) => ({
      dimension: dim,
      delta: 0,
      direction: "unchanged" as const
    }));
  }

  return NextResponse.json({
    sessions,
    deltas,
    currentSessionId: id
  });
}

import { NextResponse } from "next/server";
import {
  cleanupExpiredSessions,
  getExecutiveById,
  getReportBySessionId,
  getSessionAnalytics,
  listSessions
} from "@/lib/store/repository";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  await cleanupExpiredSessions();
  const sessions = await listSessions();

  const rows = await Promise.all(
    sessions.map(async (session) => {
      const [executive, report, analytics] = await Promise.all([
        getExecutiveById(session.executiveId),
        getReportBySessionId(session.id),
        getSessionAnalytics(session.id)
      ]);

      return {
        id: session.id,
        contextText: session.contextText,
        status: session.status,
        pressureLevel: session.pressureLevel,
        isPinned: session.isPinned,
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
        executiveName: executive?.name ?? "Unknown Executive",
        company: executive?.company ?? "Unknown Company",
        readinessScore: report?.scores.executiveReadiness,
        quantifiedCoverage: analytics?.metrics.quantifiedCoverage,
        interruptionCount: analytics?.metrics.interruptionCount
      };
    })
  );

  return NextResponse.json({ sessions: rows });
}

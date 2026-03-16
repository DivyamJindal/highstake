import { NextResponse } from "next/server";
import { ensureSessionArtifacts } from "@/lib/services/reporting";
import { notFound } from "@/lib/utils/http";
import {
  getSessionWithContext
} from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const sessionContext = await getSessionWithContext(id);

  if (!sessionContext) return notFound("Session not found");
  const { report, analytics } = await ensureSessionArtifacts({
    session: sessionContext.session,
    executive: sessionContext.executive,
    persona: sessionContext.persona
  });

  return NextResponse.json({
    reportId: report.id,
    scores: report.scores,
    keyFindings: report.findings,
    nextActions: report.recommendations,
    analyticsId: analytics.id
  });
}

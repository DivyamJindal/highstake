import { NextResponse } from "next/server";
import { getReportBySessionId, getSessionWithContext } from "@/lib/store/repository";
import { ensureSessionArtifacts } from "@/lib/services/reporting";
import { notFound } from "@/lib/utils/http";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  let report = await getReportBySessionId(id);

  if (!report) {
    const sessionContext = await getSessionWithContext(id);
    if (!sessionContext) return notFound("Session not found");

    try {
      const artifacts = await ensureSessionArtifacts({
        session: sessionContext.session,
        executive: sessionContext.executive,
        persona: sessionContext.persona
      });
      report = artifacts.report;
    } catch {
      return notFound("Report could not be generated");
    }
  }

  return NextResponse.json(report);
}

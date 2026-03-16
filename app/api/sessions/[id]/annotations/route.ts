import { NextResponse } from "next/server";
import { getSessionWithContext } from "@/lib/store/repository";
import { ensureSessionArtifacts } from "@/lib/services/reporting";
import { notFound } from "@/lib/utils/http";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;

  const sessionContext = await getSessionWithContext(id);
  if (!sessionContext) return notFound("Session not found");

  try {
    const artifacts = await ensureSessionArtifacts({
      session: sessionContext.session,
      executive: sessionContext.executive,
      persona: sessionContext.persona
    });

    return NextResponse.json({
      annotations: artifacts.report.annotations ?? []
    });
  } catch {
    return notFound("Annotations could not be generated");
  }
}

import { NextResponse } from "next/server";
import { notFound } from "@/lib/utils/http";
import { getSessionWithContext } from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const sessionContext = await getSessionWithContext(id);

  if (!sessionContext) {
    return notFound("Session not found");
  }

  return NextResponse.json(sessionContext);
}

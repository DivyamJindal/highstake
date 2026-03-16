import { NextResponse } from "next/server";
import { notFound } from "@/lib/utils/http";
import { getSessionById, updateSession } from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const session = await getSessionById(id);
  if (!session) return notFound("Session not found");

  const updated = await updateSession(id, (current) => ({
    ...current,
    status: "running"
  }));

  return NextResponse.json({
    sessionId: id,
    status: updated?.status ?? "running",
    liveChannel: `/api/sessions/${id}/live`
  });
}

import { NextResponse } from "next/server";
import { pinSessionSchema } from "@/lib/types/api";
import { badRequest, notFound } from "@/lib/utils/http";
import { getSessionById, updateSession } from "@/lib/store/repository";
import { nowIso } from "@/lib/utils/time";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const session = await getSessionById(id);
  if (!session) return notFound("Session not found");

  const payload = await request.json().catch(() => null);
  const parsed = pinSessionSchema.safeParse(payload);
  if (!parsed.success) {
    return badRequest("Invalid pin payload", parsed.error.flatten());
  }

  const updated = await updateSession(id, (current) => {
    const expiresAt = parsed.data.pinned
      ? current.expiresAt
      : (() => {
          const date = new Date(nowIso());
          date.setDate(date.getDate() + 30);
          return date.toISOString();
        })();

    return {
      ...current,
      isPinned: parsed.data.pinned,
      expiresAt
    };
  });

  if (!updated) return notFound("Session not found");

  return NextResponse.json({ ok: true, session: updated });
}

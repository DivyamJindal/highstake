import { NextResponse } from "next/server";
import { selectAvatarSchema } from "@/lib/types/api";
import { badRequest, notFound } from "@/lib/utils/http";
import { getSessionById, updateSession } from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const session = await getSessionById(id);

  if (!session) return notFound("Session not found");

  const payload = await request.json().catch(() => null);
  const parsed = selectAvatarSchema.safeParse(payload);

  if (!parsed.success) {
    return badRequest("Invalid request payload", parsed.error.flatten());
  }

  const updated = await updateSession(id, (current) => ({
    ...current,
    selectedImageId: parsed.data.imageId
  }));

  return NextResponse.json({ ok: true, session: updated });
}

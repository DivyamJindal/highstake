import { NextResponse } from "next/server";
import { createSessionSchema } from "@/lib/types/api";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  cleanupExpiredSessions,
  createSession,
  getExecutiveById,
  listSessions
} from "@/lib/store/repository";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  await cleanupExpiredSessions();
  const sessions = await listSessions();
  return NextResponse.json({ sessions });
}

export async function POST(request: Request): Promise<NextResponse> {
  const payload = await request.json().catch(() => null);
  const parsed = createSessionSchema.safeParse(payload);

  if (!parsed.success) {
    return badRequest("Invalid request payload", parsed.error.flatten());
  }

  const executive = await getExecutiveById(parsed.data.executiveId);
  if (!executive) {
    return notFound("Executive not found");
  }

  const session = await createSession({
    executiveId: parsed.data.executiveId,
    contextText: parsed.data.contextText,
    scenarioType: parsed.data.scenarioType,
    userRole: parsed.data.userRole || undefined,
    selectedImageId: parsed.data.selectedImageId,
    difficulty: parsed.data.difficulty
  });

  return NextResponse.json({ sessionId: session.id, session });
}

import { NextResponse } from "next/server";
import { notFound } from "@/lib/utils/http";
import { getSessionById, listSessionSuggestions } from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const session = await getSessionById(id);
  if (!session) return notFound("Session not found");

  const suggestions = await listSessionSuggestions(id);
  return NextResponse.json({ suggestions });
}

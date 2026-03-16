import { NextResponse } from "next/server";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  getSessionById,
  addDiscoveredSources,
  updateSource,
  updateSession
} from "@/lib/store/repository";
import { sanitizeExtractedText } from "@/lib/utils/text";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/sessions/[id]/context
 *
 * Attaches user-provided context to a specific session.
 * The context is stored as an ExecutiveSource with discoveredBy: "manual"
 * and linked to this session via session metadata.
 *
 * Body: { text: string; title?: string }
 */
export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const session = await getSessionById(id);

  if (!session) {
    return notFound("Session not found");
  }

  let body: { text?: string; title?: string };
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  if (!body.text || typeof body.text !== "string" || body.text.trim().length === 0) {
    return badRequest("'text' field is required and must be a non-empty string");
  }

  const sanitized = sanitizeExtractedText(body.text);
  const title = body.title || `Session context (${new Date().toISOString().slice(0, 10)})`;
  const url = `context://${id}/${Date.now()}`;

  // Store as ExecutiveSource attached to the executive
  const sources = await addDiscoveredSources({
    executiveId: session.executiveId,
    sources: [{
      url,
      sourceType: "other",
      title,
      qualityScore: 0.5,
      provider: "manual"
    }]
  });

  if (sources.length === 0) {
    return badRequest("Failed to create context source");
  }

  const source = sources[0];

  // Set rawText and mark as ingested
  const updated = await updateSource(source.id, (current) => ({
    ...current,
    rawText: sanitized,
    status: "ingested" as const,
    metadata: {
      ...current.metadata,
      charCount: sanitized.length,
      sessionId: id,
      fileType: "text"
    }
  }));

  // Store reference in session metadata so context is associated with this session
  await updateSession(id, (current) => ({
    ...current,
    contextText: current.contextText
      ? `${current.contextText}\n\n---\n\n${sanitized}`
      : sanitized
  }));

  return NextResponse.json(updated, { status: 201 });
}

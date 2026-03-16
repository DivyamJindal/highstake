import { NextResponse } from "next/server";
import {
  createEvent,
  findSessionIdByConversationId,
  listEventsForSession,
  saveTranscriptSegments
} from "@/lib/store/repository";
import { extractTranscriptLines } from "@/lib/services/tavus";

export const runtime = "nodejs";

function getConversationId(payload: Record<string, unknown>): string | undefined {
  const direct = payload.conversation_id;
  if (typeof direct === "string" && direct.trim().length > 0) return direct;

  const properties = payload.properties;
  if (!properties || typeof properties !== "object") return undefined;

  const nested = (properties as Record<string, unknown>).conversation_id;
  if (typeof nested === "string" && nested.trim().length > 0) return nested;

  return undefined;
}

export async function POST(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const configuredToken = process.env.TAVUS_WEBHOOK_TOKEN?.trim();

  if (configuredToken) {
    const providedToken = url.searchParams.get("token");
    if (providedToken !== configuredToken) {
      return NextResponse.json({ error: "Unauthorized webhook token" }, { status: 401 });
    }
  }

  const payload = (await request.json().catch(() => null)) as
    | Record<string, unknown>
    | null;
  if (!payload || typeof payload !== "object") {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  const eventType =
    typeof payload.event_type === "string" ? payload.event_type : "unknown_event";
  const conversationId = getConversationId(payload);

  let sessionId = url.searchParams.get("session_id") ?? undefined;
  if (!sessionId && conversationId) {
    sessionId = await findSessionIdByConversationId(conversationId);
  }

  if (!sessionId) {
    return NextResponse.json({
      ok: true,
      ignored: "session_not_found",
      conversationId: conversationId ?? null,
      eventType
    });
  }

  if (eventType !== "application.transcription_ready") {
    return NextResponse.json({
      ok: true,
      ignored: "unsupported_event_type",
      sessionId,
      eventType
    });
  }

  const priorEvents = await listEventsForSession(sessionId);
  const alreadyImported = priorEvents.some((event) => {
    if (event.eventType !== "call_transcript_imported") return false;
    return (
      event.payload.source === "webhook" &&
      event.payload.conversationId === conversationId
    );
  });

  if (alreadyImported) {
    return NextResponse.json({
      ok: true,
      duplicate: true,
      sessionId,
      conversationId: conversationId ?? null
    });
  }

  const transcriptLines = extractTranscriptLines(payload).slice(0, 120);
  const persistedSegments = await saveTranscriptSegments({
    sessionId,
    source: "tavus_webhook",
    conversationId: conversationId ?? undefined,
    segments: transcriptLines.map((line, index) => {
      const fallbackStart = index * 5200;
      const startedAtMs = line.startedAtMs ?? fallbackStart;
      const endedAtMs = line.endedAtMs ?? startedAtMs + 3800;
      return {
        speaker: line.speaker,
        text: line.text,
        startedAtMs,
        endedAtMs
      };
    })
  });
  const importedTurns = persistedSegments.length || transcriptLines.length;

  for (const line of transcriptLines) {
    await createEvent({
      sessionId,
      eventType: line.speaker === "user" ? "user_turn" : "ai_turn",
      payload:
        line.speaker === "user"
          ? { text: line.text, source: "tavus_webhook" }
          : {
              text: line.text,
              source: "tavus_webhook",
              deliveryMode: "avatar_live"
            }
    });
  }

  await createEvent({
    sessionId,
    eventType: "call_transcript_imported",
    payload: {
      provider: "tavus",
      source: "webhook",
      eventType,
      conversationId: conversationId ?? null,
      importedTurns
    }
  });

  return NextResponse.json({
    ok: true,
    sessionId,
    conversationId: conversationId ?? null,
    importedTurns
  });
}

import { NextResponse } from "next/server";
import { endCallSchema } from "@/lib/types/api";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  createEvent,
  getSessionById,
  listEventsForSession,
  saveTranscriptSegments,
  updateSession
} from "@/lib/store/repository";
import {
  extractTranscriptLines,
  getTavusConversationVerbose,
  hasTavusConfigured
} from "@/lib/services/tavus";
import { hasSimliConfigured } from "@/lib/services/simli";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

function findConversationIdFromEvents(events: Awaited<ReturnType<typeof listEventsForSession>>): string | undefined {
  const latestStart = [...events]
    .reverse()
    .find((event) => event.eventType === "call_started");

  const value = latestStart?.payload.conversationId;
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function findProviderFromEvents(events: Awaited<ReturnType<typeof listEventsForSession>>): string {
  const latestStart = [...events]
    .reverse()
    .find((event) => event.eventType === "call_started");

  const provider = latestStart?.payload.provider;
  return typeof provider === "string" ? provider : "manual";
}

function findSimliSessionIdFromEvents(events: Awaited<ReturnType<typeof listEventsForSession>>): string | undefined {
  const latestStart = [...events]
    .reverse()
    .find((event) => event.eventType === "call_started");

  const value = latestStart?.payload.simliSessionId;
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const session = await getSessionById(id);
  if (!session) return notFound("Session not found");

  const payload = await request.json().catch(() => null);
  const parsed = endCallSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    return badRequest("Invalid call end payload", parsed.error.flatten());
  }

  const events = await listEventsForSession(id);
  const provider = findProviderFromEvents(events);
  const conversationId =
    parsed.data.conversationId ?? findConversationIdFromEvents(events);
  let importedTurns = 0;
  const sessionCreatedAtMs = Date.parse(session.createdAt);
  const alreadyImported = events.some(
    (event) =>
      event.eventType === "call_transcript_imported" &&
      event.payload.conversationId === conversationId
  );

  // Only attempt Tavus transcript import for Tavus-originated calls
  if (provider === "tavus" && conversationId && !alreadyImported && hasTavusConfigured()) {
    try {
      const verbose = await getTavusConversationVerbose(conversationId);
      const transcriptLines = extractTranscriptLines(verbose).slice(0, 80);

      for (const line of transcriptLines) {
        await createEvent({
          sessionId: id,
          eventType: line.speaker === "user" ? "user_turn" : "ai_turn",
          payload:
            line.speaker === "user"
              ? { text: line.text, source: "tavus_transcript" }
              : { text: line.text, source: "tavus_transcript", deliveryMode: "avatar_live" }
        });
      }

      const persistedSegments = await saveTranscriptSegments({
        sessionId: id,
        source: "tavus_transcript",
        conversationId,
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

      importedTurns = persistedSegments.length || transcriptLines.length;
      await createEvent({
        sessionId: id,
        eventType: "call_transcript_imported",
        payload: {
          provider: "tavus",
          conversationId,
          importedTurns
        }
      });
    } catch {
      // Transcript import is best-effort. The session can continue without it.
    }
  }
  // Simli transcript fetch — retrieve transcript from Simli API when provider is simli
  if (provider === "simli" && !alreadyImported && hasSimliConfigured()) {
    const simliSessionId = findSimliSessionIdFromEvents(events);
    if (simliSessionId) {
      const simliApiKey = process.env.SIMLI_API_KEY?.trim();
      if (simliApiKey) {
        // Retry up to 3 times with delay — transcript may not be ready immediately
        for (let attempt = 0; attempt < 3 && importedTurns === 0; attempt++) {
          if (attempt > 0) {
            await new Promise((r) => setTimeout(r, 2000));
          }
          try {
            const transcriptResponse = await fetch(
              `https://api.simli.ai/auto/transcript/${simliSessionId}`,
              {
                headers: { "api-key": simliApiKey }
              }
            );

            if (!transcriptResponse.ok) {
              const errText = await transcriptResponse.text().catch(() => "");
              console.warn(
                `[call/end] Simli transcript attempt ${attempt + 1}/3 failed: ${transcriptResponse.status} ${errText.slice(0, 200)}`
              );
              continue;
            }

            const transcriptData = await transcriptResponse.json();
            console.info(
              `[call/end] Simli transcript response (attempt ${attempt + 1}): keys=${Object.keys(transcriptData).join(",")}, preview=${JSON.stringify(transcriptData).slice(0, 300)}`
            );
            const transcriptLines = extractTranscriptLines(transcriptData).slice(0, 80);

            if (transcriptLines.length > 0) {
              const persistedSegments = await saveTranscriptSegments({
                sessionId: id,
                source: "derived",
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

              importedTurns = persistedSegments.length || transcriptLines.length;
              await createEvent({
                sessionId: id,
                eventType: "call_transcript_imported",
                payload: {
                  provider: "simli",
                  simliSessionId,
                  importedTurns
                }
              });
              console.info(`[call/end] Simli transcript imported: ${importedTurns} turns`);
            } else {
              console.warn(`[call/end] Simli transcript attempt ${attempt + 1}: extractTranscriptLines returned 0 lines`);
            }
          } catch (err) {
            console.error(`[call/end] Simli transcript attempt ${attempt + 1} error:`, err);
          }
        }
      }
    }
  }

  if (parsed.data.notes && parsed.data.notes.trim().length > 0) {
    const noteText = parsed.data.notes.trim();

    await createEvent({
      sessionId: id,
      eventType: "user_turn",
      payload: {
        text: noteText,
        source: "post_call_notes"
      }
    });

    const nowMs = Date.now();
    const relativeStartMs =
      Number.isNaN(sessionCreatedAtMs) ? 0 : Math.max(0, nowMs - sessionCreatedAtMs);
    await saveTranscriptSegments({
      sessionId: id,
      source: "manual",
      segments: [
        {
          speaker: "user",
          text: noteText,
          startedAtMs: relativeStartMs,
          endedAtMs: relativeStartMs + 5000
        }
      ]
    });
  }

  await createEvent({
    sessionId: id,
    eventType: "call_ended",
    payload: {
      provider: provider !== "manual" ? provider : conversationId ? "tavus" : "manual",
      conversationId,
      importedTurns
    }
  });

  await updateSession(id, (current) => ({
    ...current,
    status: "completed"
  }));

  const transcriptMissing = (provider === "simli" || provider === "tavus") && importedTurns === 0 && !alreadyImported;

  return NextResponse.json({
    ok: true,
    conversationId: conversationId ?? null,
    importedTurns,
    ...(transcriptMissing && {
      warning: "Provider transcript could not be retrieved. If browser speech capture was active, those segments are still available for scoring.",
      transcriptRetrievalFailed: true
    })
  });
}

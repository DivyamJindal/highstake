import { NextResponse } from "next/server";
import { deriveRawTranscriptFromEvents, toMinuteBuckets } from "@/lib/services/transcript";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  createEvent,
  getSessionById,
  getSessionWithContext,
  listEventsForSession,
  listTranscriptSegments,
  saveTranscriptSegments
} from "@/lib/store/repository";
import { z } from "zod";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

const browserSegmentSchema = z.object({
  speaker: z.enum(["user", "assistant"]),
  text: z.string().min(1).max(5000),
  startedAtMs: z.number().optional(),
  endedAtMs: z.number().optional()
});

const browserTranscriptSchema = z.object({
  segments: z.array(browserSegmentSchema).min(1).max(20)
});

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const url = new URL(_request.url);
  const granularity = url.searchParams.get("granularity") === "second" ? "second" : "minute";
  const { id } = await context.params;
  const sessionContext = await getSessionWithContext(id);
  if (!sessionContext) return notFound("Session not found");

  let segments = await listTranscriptSegments(id);
  if (segments.length === 0) {
    const events = await listEventsForSession(id);
    const derived = deriveRawTranscriptFromEvents(events);
    if (derived.length > 0) {
      segments = await saveTranscriptSegments({
        sessionId: id,
        source: "derived",
        segments: derived
      });
    }
  }

  const minuteBuckets = toMinuteBuckets(segments).map((bucket) => ({
    minute: bucket.minute,
    label: bucket.label,
    summary: bucket.summary,
    startMs: bucket.startMs,
    endMs: bucket.endMs,
    segments: bucket.segments.map((segment) => ({
      speaker: segment.speaker,
      text: segment.text,
      source: segment.source,
      startedAtMs: segment.startedAtMs,
      endedAtMs: segment.endedAtMs
    }))
  }));

  if (granularity === "second") {
    return NextResponse.json({
      sessionId: id,
      granularity: "second",
      totalSegments: segments.length,
      segments: segments.map((segment) => ({
        speaker: segment.speaker,
        text: segment.text,
        source: segment.source,
        startedAtMs: segment.startedAtMs,
        endedAtMs: segment.endedAtMs,
        startedAtSec: Number((segment.startedAtMs / 1000).toFixed(1)),
        endedAtSec: Number((segment.endedAtMs / 1000).toFixed(1))
      }))
    });
  }

  return NextResponse.json({
    sessionId: id,
    granularity: "minute",
    totalSegments: segments.length,
    minutes: minuteBuckets
  });
}

/**
 * POST /api/sessions/{id}/transcript
 * Accepts browser-captured speech segments (from Web Speech API).
 * Saves them as transcript segments AND creates session events for scoring.
 */
export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const session = await getSessionById(id);
  if (!session) return notFound("Session not found");

  const body = await request.json().catch(() => null);
  const parsed = browserTranscriptSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid transcript payload", parsed.error.flatten());
  }

  const sessionCreatedAtMs = Date.parse(session.createdAt);
  const nowMs = Date.now();

  // Save each segment as a session event (so scoring can use it)
  for (const seg of parsed.data.segments) {
    await createEvent({
      sessionId: id,
      eventType: seg.speaker === "user" ? "user_turn" : "ai_turn",
      payload: {
        text: seg.text,
        source: "browser_speech"
      }
    });
  }

  // Save as transcript segments (for display and analytics)
  const persisted = await saveTranscriptSegments({
    sessionId: id,
    source: "browser_speech",
    segments: parsed.data.segments.map((seg, index) => {
      const fallbackStart = Number.isNaN(sessionCreatedAtMs)
        ? index * 5000
        : Math.max(0, (seg.startedAtMs ?? nowMs) - sessionCreatedAtMs);
      return {
        speaker: seg.speaker,
        text: seg.text,
        startedAtMs: seg.startedAtMs ?? fallbackStart,
        endedAtMs: seg.endedAtMs ?? fallbackStart + 3000
      };
    })
  });

  return NextResponse.json({
    ok: true,
    savedSegments: persisted.length
  });
}

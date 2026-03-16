import { generateExecutiveTurn } from "@/lib/services/llm";
import {
  detectTriggers,
  generateHint,
  pickHighestUrgency,
  shouldEmitHint,
  type CoachingHint
} from "@/lib/services/coaching";
import {
  AvatarClipResult,
  generateAvatarClip,
  getTurnLatencyBudgetMs,
  toAbsoluteUrl
} from "@/lib/services/avatar-worker";
import { simulateTurnSchema } from "@/lib/types/api";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  createEvent,
  getSessionWithContext,
  listEventsForSession,
  listSourcesForExecutive,
  saveTranscriptSegments,
  updateSession
} from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

function toSseFrame(event: string, payload: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
}

function chunkAssistantMessage(message: string): string[] {
  const clauses = message
    .split(/(?<=[.!?])\s+/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  if (clauses.length === 0) return [message];
  return clauses;
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const turnStart = Date.now();
  const { id } = await context.params;
  const payload = await request.json().catch(() => null);
  const parsed = simulateTurnSchema.safeParse(payload);

  if (!parsed.success) {
    return badRequest("Invalid request payload", parsed.error.flatten());
  }

  const sessionContext = await getSessionWithContext(id);
  if (!sessionContext) return notFound("Session not found");
  const sessionCreatedAtMs = Date.parse(sessionContext.session.createdAt);
  const userRelativeStartMs = Number.isNaN(sessionCreatedAtMs)
    ? 0
    : Math.max(0, Date.now() - sessionCreatedAtMs);
  const userDurationMs = Math.max(
    900,
    Math.min(9000, parsed.data.text.split(/\s+/).filter(Boolean).length * 320)
  );
  const userRelativeEndMs = userRelativeStartMs + userDurationMs;

  await createEvent({
    sessionId: id,
    eventType: "user_turn",
    payload: { text: parsed.data.text }
  });
  await saveTranscriptSegments({
    sessionId: id,
    source: "manual",
    segments: [
      {
        speaker: "user",
        text: parsed.data.text,
        startedAtMs: userRelativeStartMs,
        endedAtMs: userRelativeEndMs
      }
    ]
  });

  const priorEvents = await listEventsForSession(id);
  const latencyBudgetMs = getTurnLatencyBudgetMs();
  const deadline = turnStart + latencyBudgetMs;

  // Build coaching context
  const coveredTopics = priorEvents
    .filter((e) => e.eventType === "user_turn")
    .map((e) => String(e.payload.text ?? ""));
  const sourceTitles = new Map<string, string>();
  if (sessionContext.persona) {
    const sources = await listSourcesForExecutive(sessionContext.executive.id);
    for (const s of sources) {
      if (s.title) sourceTitles.set(s.id, s.title);
    }
  }

  const turnCount = priorEvents.filter((e) => e.eventType === "user_turn").length;
  const meetingPhase =
    turnCount <= 1 ? "opening" : turnCount <= 4 ? "substantive" : turnCount <= 8 ? "challenge" : "closing";

  const simulation = await generateExecutiveTurn({
    userMessage: parsed.data.text,
    priorEvents,
    currentPressureLevel: sessionContext.session.pressureLevel,
    persona: sessionContext.persona,
    sessionContext: sessionContext.session.contextText,
    scenarioType: sessionContext.session.scenarioType,
    userRole: sessionContext.session.userRole,
    meetingPhase: meetingPhase as "opening" | "substantive" | "challenge" | "closing",
    timeoutMs: Math.max(900, Math.min(2800, latencyBudgetMs - 2000))
  });

  const createdEvents: Array<{ type: string; payload: Record<string, unknown> }> = [];

  if (simulation.interrupt) {
    await createEvent({
      sessionId: id,
      eventType: "interrupt",
      payload: { text: simulation.interrupt }
    });
    createdEvents.push({ type: "interrupt", payload: { text: simulation.interrupt } });
  }

  if (simulation.pressureLevel !== sessionContext.session.pressureLevel) {
    await createEvent({
      sessionId: id,
      eventType: "pressure_level_changed",
      payload: {
        level: simulation.pressureLevel,
        reason: simulation.pressureReason
      }
    });

    await updateSession(id, (current) => ({
      ...current,
      status: "running",
      pressureLevel: simulation.pressureLevel
    }));

    createdEvents.push({
      type: "pressure",
      payload: { level: simulation.pressureLevel, reason: simulation.pressureReason }
    });
  }

  const remainingBudget = deadline - Date.now();

  // Coaching: detect triggers and generate hint (rate-limited)
  const lastHintAtHeader = request.headers.get("x-last-hint-at");
  const lastHintAt = lastHintAtHeader ? Number(lastHintAtHeader) : 0;
  const coachingAllowed = shouldEmitHint(lastHintAt) && Boolean(sessionContext.persona);

  let coachingHintPromise: Promise<CoachingHint | null>;
  if (coachingAllowed && sessionContext.persona) {
    const triggers = detectTriggers({
      userMessage: parsed.data.text,
      executiveMessage: simulation.assistantMessage,
      persona: sessionContext.persona.profile,
      coveredTopics
    });
    const topTrigger = pickHighestUrgency(triggers);
    coachingHintPromise = topTrigger
      ? generateHint({
          trigger: topTrigger,
          persona: sessionContext.persona.profile,
          executiveName: sessionContext.executive.name,
          sourceTitles,
          timeoutMs: 1500
        }).catch((err) => {
          console.warn("[live] coaching hint generation failed:", err instanceof Error ? err.message : "unknown");
          return null;
        })
      : Promise.resolve(null);
  } else {
    coachingHintPromise = Promise.resolve(null);
  }

  const [avatarResult, coachingHint] = await Promise.all([
    remainingBudget > 850
      ? generateAvatarClip({
          text: simulation.assistantMessage,
          imageUrl: toAbsoluteUrl({
            imageUrl: sessionContext.image?.imageUrl,
            request
          }),
          timeoutMs: Math.max(220, remainingBudget - 480)
        })
      : Promise.resolve<AvatarClipResult>({ mode: "text_voice_fallback", fallbackReason: "latency_budget_exceeded" }),
    coachingHintPromise
  ]);

  await createEvent({
    sessionId: id,
    eventType: "ai_turn",
    payload: {
      text: simulation.assistantMessage,
      deliveryMode: avatarResult.mode,
      avatarClipUrl: avatarResult.clipUrl,
      avatarFallbackReason: avatarResult.fallbackReason,
      generationMode: simulation.mode
    }
  });
  const aiRelativeStartMs = Number.isNaN(sessionCreatedAtMs)
    ? userRelativeEndMs + 240
    : Math.max(userRelativeEndMs + 240, Date.now() - sessionCreatedAtMs);
  const aiDurationMs = Math.max(
    1100,
    Math.min(10000, simulation.assistantMessage.split(/\s+/).filter(Boolean).length * 300)
  );
  await saveTranscriptSegments({
    sessionId: id,
    source: "manual",
    segments: [
      {
        speaker: "assistant",
        text: simulation.assistantMessage,
        startedAtMs: aiRelativeStartMs,
        endedAtMs: aiRelativeStartMs + aiDurationMs
      }
    ]
  });

  const encoder = new TextEncoder();
  const assistantChunks = chunkAssistantMessage(simulation.assistantMessage);

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for (const event of createdEvents) {
          controller.enqueue(encoder.encode(toSseFrame(event.type, event.payload)));
        }

        for (const chunk of assistantChunks) {
          controller.enqueue(
            encoder.encode(
              toSseFrame("assistant_chunk", {
                text: chunk
              })
            )
          );
          if (Date.now() + 55 < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 55));
          }
        }

        controller.enqueue(
          encoder.encode(
            toSseFrame("assistant_done", {
              text: simulation.assistantMessage,
              pressureLevel: simulation.pressureLevel,
              deliveryMode: avatarResult.mode,
              avatarClipUrl: avatarResult.clipUrl,
              avatarFallbackReason: avatarResult.fallbackReason,
              generationMode: simulation.mode,
              coachingHint: coachingHint?.text ?? undefined
            })
          )
        );

        // Emit structured coaching events after assistant_done
        controller.enqueue(
          encoder.encode(toSseFrame("coaching_status", { status: "listening" }))
        );
        if (coachingHint) {
          controller.enqueue(
            encoder.encode(
              toSseFrame("coaching_hint", {
                id: coachingHint.id,
                category: coachingHint.category,
                urgency: coachingHint.urgency,
                text: coachingHint.text,
                sourceRef: coachingHint.sourceRef
              })
            )
          );
        }
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}

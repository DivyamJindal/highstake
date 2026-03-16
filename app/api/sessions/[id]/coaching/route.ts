import {
  detectTriggers,
  generateHint,
  generatePersonaPrimedHints
} from "@/lib/services/coaching";
import { getSessionWithContext, listSourcesForExecutive } from "@/lib/store/repository";
import { notFound } from "@/lib/utils/http";
import { NextRequest } from "next/server";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

function toSseFrame(event: string, payload: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export async function GET(request: NextRequest, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  const notes = request.nextUrl.searchParams.get("notes") ?? "";

  const sessionContext = await getSessionWithContext(id);
  if (!sessionContext) return notFound("Session not found");

  // If no persona, return empty hints as JSON (not SSE)
  if (!sessionContext.persona) {
    return Response.json({ hints: [] });
  }

  // Build source titles map
  const sources = await listSourcesForExecutive(sessionContext.executive.id);
  const sourceTitles = new Map<string, string>();
  for (const s of sources) {
    if (s.title) sourceTitles.set(s.id, s.title);
  }

  const encoder = new TextEncoder();

  if (notes.trim()) {
    // Notes-based hints: detect triggers from user notes and generate hints
    const triggers = detectTriggers({
      userMessage: notes,
      executiveMessage: "",
      persona: sessionContext.persona.profile,
      coveredTopics: [notes]
    });

    const hintsToGenerate = triggers.slice(0, 2);
    const hints = await Promise.all(
      hintsToGenerate.map((trigger) =>
        generateHint({
          trigger,
          persona: sessionContext.persona!.profile,
          executiveName: sessionContext.executive.name,
          sourceTitles,
          timeoutMs: 1500
        }).catch(() => null)
      )
    );

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(toSseFrame("coaching_status", { status: "listening" }))
        );
        for (const hint of hints) {
          if (hint) {
            controller.enqueue(
              encoder.encode(
                toSseFrame("coaching_hint", {
                  id: hint.id,
                  category: hint.category,
                  urgency: hint.urgency,
                  text: hint.text,
                  sourceRef: hint.sourceRef
                })
              )
            );
          }
        }
        controller.close();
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

  // Initial call: generate persona-primed hints at session start
  const hints = await generatePersonaPrimedHints({
    persona: sessionContext.persona.profile,
    executiveName: sessionContext.executive.name,
    sessionContext: sessionContext.session.contextText,
    sourceTitles
  });

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(toSseFrame("coaching_status", { status: "listening" }))
      );
      for (const hint of hints) {
        controller.enqueue(
          encoder.encode(
            toSseFrame("coaching_hint", {
              id: hint.id,
              category: hint.category,
              urgency: hint.urgency,
              text: hint.text,
              sourceRef: hint.sourceRef
            })
          )
        );
      }
      controller.close();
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

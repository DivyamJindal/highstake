import { NextResponse } from "next/server";
import { callStartSchema } from "@/lib/types/api";
import { Difficulty } from "@/lib/types/domain";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  createEvent,
  getSessionWithContext,
  updateSession
} from "@/lib/store/repository";
import {
  TavusRuntimeOverrides,
  hasTavusConfigured,
  startTavusConversation
} from "@/lib/services/tavus";
import { hasSimliConfigured, createSimliSession } from "@/lib/services/simli";
import {
  buildExecutiveGreeting,
  buildExecutiveOpeningPrompt
} from "@/lib/services/opening-prompt";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

function maskApiKey(apiKey?: string): string | null {
  if (!apiKey) return null;
  const trimmed = apiKey.trim();
  if (trimmed.length < 8) return null;
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

function mapLiveStartFailure(error: unknown): {
  reasonCode: string;
  reason: string;
  reasonDetails?: string;
} {
  const raw = error instanceof Error ? error.message : "live_start_failed";
  const normalized = raw.toLowerCase();

  if (normalized.includes("402") || normalized.includes("out of conversational credits")) {
    return {
      reasonCode: "tavus_credits_exhausted",
      reason:
        "Tavus conversational credits are exhausted for this API key. Manual coach mode is active.",
      reasonDetails: raw
    };
  }

  if (normalized.includes("persona") && (normalized.includes("invalid") || normalized.includes("not found"))) {
    return {
      reasonCode: "tavus_persona_invalid",
      reason:
        "Tavus persona is invalid or expired. A new ephemeral persona will be created on retry.",
      reasonDetails: raw
    };
  }

  if (normalized.includes("401") || normalized.includes("unauthorized")) {
    return {
      reasonCode: "auth_failed",
      reason: "Authentication failed. Check API key configuration.",
      reasonDetails: raw
    };
  }

  if (normalized.includes("simli")) {
    return {
      reasonCode: "simli_start_failed",
      reason: "Simli avatar could not be started. Manual coach mode is active.",
      reasonDetails: raw
    };
  }

  return {
    reasonCode: "live_start_failed",
    reason: "Live avatar could not be started. Manual coach mode is active.",
    reasonDetails: raw
  };
}

export async function POST(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  const payload = await request.json().catch(() => ({}));
  const parsed = callStartSchema.safeParse(payload);
  if (!parsed.success) {
    return badRequest("Invalid live call start payload", parsed.error.flatten());
  }

  const sessionContext = await getSessionWithContext(id);

  if (!sessionContext) {
    return notFound("Session not found");
  }

  const difficulty: Difficulty = (parsed.data.difficulty ?? sessionContext.session.difficulty ?? "medium") as Difficulty;

  const greeting = buildExecutiveGreeting({
    executive: sessionContext.executive,
    contextText: sessionContext.session.contextText,
    scenarioType: sessionContext.session.scenarioType,
    userRole: sessionContext.session.userRole
  });

  // --- Simli path (preferred) — uses preset Simli faces ---
  if (hasSimliConfigured()) {
    const systemPrompt = buildExecutiveOpeningPrompt({
      executive: sessionContext.executive,
      contextText: sessionContext.session.contextText,
      persona: sessionContext.persona,
      scenarioType: sessionContext.session.scenarioType,
      userRole: sessionContext.session.userRole,
      difficulty
    });

    try {
      const simliSession = await createSimliSession({
        sessionId: id,
        systemPrompt,
        firstMessage: greeting,
        difficulty,
        executive: sessionContext.executive,
        persona: sessionContext.persona,
        contextText: sessionContext.session.contextText,
        scenarioType: sessionContext.session.scenarioType
      });

      await createEvent({
        sessionId: id,
        eventType: "call_started",
        payload: {
          provider: simliSession.provider,
          simliSessionId: simliSession.sessionId,
          faceId: simliSession.faceId,
          faceName: simliSession.faceName
        }
      });

      await updateSession(id, (current) => ({
        ...current,
        status: "running"
      }));

      return NextResponse.json({
        mode: "simli_live",
        provider: "simli",
        sessionToken: simliSession.sessionToken,
        faceName: simliSession.faceName
      });
    } catch (error) {
      console.error("[call/start] Simli session creation failed:", error);
      const mapped = mapLiveStartFailure(error);
      return NextResponse.json({
        mode: "manual",
        provider: "none",
        reasonCode: mapped.reasonCode,
        reason: mapped.reason,
        reasonDetails: mapped.reasonDetails
      });
    }
  }

  // --- Tavus fallback path ---
  const usingByok = Boolean(parsed.data.tavusApiKey && parsed.data.tavusApiKey.trim().length > 0);
  const tavusOverrides: TavusRuntimeOverrides | undefined = usingByok
    ? {
        apiKey: parsed.data.tavusApiKey
      }
    : undefined;

  if (!hasTavusConfigured(tavusOverrides)) {
    return NextResponse.json({
      mode: "manual",
      provider: "none",
      reasonCode: "live_not_configured",
      reason:
        "No live avatar provider configured (Simli or Tavus). Manual coach mode is active."
    });
  }

  let started;
  try {
    started = await startTavusConversation({
      sessionId: sessionContext.session.id,
      executiveName: sessionContext.executive.name,
      company: sessionContext.executive.company,
      contextText: sessionContext.session.contextText,
      persona: sessionContext.persona,
      openingPrompt: greeting,
      overrides: tavusOverrides,
      difficulty,
      executive: sessionContext.executive
    });
  } catch (error) {
    const mapped = mapLiveStartFailure(error);
    return NextResponse.json({
      mode: "manual",
      provider: "none",
      reasonCode: mapped.reasonCode,
      reason: mapped.reason,
      reasonDetails: mapped.reasonDetails
    });
  }

  await createEvent({
    sessionId: id,
    eventType: "call_started",
    payload: {
      provider: started.provider,
      conversationId: started.conversationId,
      conversationUrl: started.conversationUrl,
      personaId: started.personaId,
      memoryStoreId: started.memoryStoreId
    }
  });

  if (usingByok) {
    await createEvent({
      sessionId: id,
      eventType: "tavus_byok_used",
      payload: {
        keyHint: maskApiKey(parsed.data.tavusApiKey)
      }
    });
  }

  await updateSession(id, (current) => ({
    ...current,
    status: "running"
  }));

  return NextResponse.json({
    mode: "tavus_live",
    provider: started.provider,
    conversationId: started.conversationId,
    conversationUrl: started.conversationUrl
  });
}

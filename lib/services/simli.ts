import { Difficulty, Executive, ExecutivePersona, ScenarioType } from "@/lib/types/domain";
import { buildEnrichedSystemPrompt } from "@/lib/services/tavus";
import { truncate } from "@/lib/utils/text";

const SIMLI_API_URL = "https://api.simli.ai/startE2ESession";

// Default Simli preset faces (professional-looking)
const DEFAULT_FACES = [
  { id: "804c347a-26c9-4dcf-bb49-13df4bed61e8", name: "Mark" },
  { id: "1c6aa65c-d858-4721-a4d9-bda9fde03141", name: "Fred" },
  { id: "d2a5c7c6-fed9-4f55-bcb3-062f7cd20103", name: "Kate" },
  { id: "b9e5fba3-071a-4e35-896e-211c4d6eaa7b", name: "Laila" },
  { id: "7e74d6e7-d559-4394-bd56-4923a3ab75ad", name: "Sabour" },
  { id: "5fc23ea5-8175-4a82-aaaf-cdd8c88543dc", name: "Madison" }
];

interface SimliConfig {
  apiKey: string;
}

export interface SimliSession {
  provider: "simli";
  sessionToken: string;
  sessionId: string;
  faceId: string;
  faceName: string;
}

function getSimliConfig(): SimliConfig | null {
  const apiKey = process.env.SIMLI_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey };
}

export function hasSimliConfigured(): boolean {
  return Boolean(getSimliConfig());
}

export function pickDefaultFace(sessionId: string): { id: string; name: string } {
  let hash = 0;
  for (let i = 0; i < sessionId.length; i++) {
    hash = ((hash << 5) - hash + sessionId.charCodeAt(i)) | 0;
  }
  return DEFAULT_FACES[Math.abs(hash) % DEFAULT_FACES.length];
}

export function resolveSessionToken(payload: Record<string, unknown>): string | null {
  // snake_case (documented)
  if (typeof payload.session_token === "string" && payload.session_token) {
    return payload.session_token;
  }
  // camelCase
  if (typeof payload.sessionToken === "string" && payload.sessionToken) {
    return payload.sessionToken;
  }
  // nested data.session_token / data.sessionToken
  if (payload.data && typeof payload.data === "object") {
    const data = payload.data as Record<string, unknown>;
    if (typeof data.session_token === "string" && data.session_token) {
      return data.session_token;
    }
    if (typeof data.sessionToken === "string" && data.sessionToken) {
      return data.sessionToken;
    }
  }
  // roomUrl (newer API response format)
  if (typeof payload.roomUrl === "string" && payload.roomUrl) {
    return payload.roomUrl;
  }
  if (typeof payload.room_url === "string" && payload.room_url) {
    return payload.room_url;
  }
  // last resort
  if (typeof payload.token === "string" && payload.token) {
    return payload.token;
  }
  return null;
}

export function resolveSessionId(payload: Record<string, unknown>, fallback: string): string {
  if (typeof payload.session_id === "string" && payload.session_id) {
    return payload.session_id;
  }
  if (typeof payload.sessionId === "string" && payload.sessionId) {
    return payload.sessionId;
  }
  if (payload.data && typeof payload.data === "object") {
    const data = payload.data as Record<string, unknown>;
    if (typeof data.session_id === "string" && data.session_id) {
      return data.session_id;
    }
    if (typeof data.sessionId === "string" && data.sessionId) {
      return data.sessionId;
    }
  }
  return fallback;
}

export async function createSimliSession(input: {
  sessionId: string;
  systemPrompt: string;
  firstMessage: string;
  difficulty?: Difficulty;
  executive?: Executive;
  persona?: ExecutivePersona;
  contextText?: string;
  scenarioType?: ScenarioType;
}): Promise<SimliSession> {
  const config = getSimliConfig();
  if (!config) {
    throw new Error("Simli is not configured (missing SIMLI_API_KEY)");
  }

  const face = pickDefaultFace(input.sessionId);

  // Use enriched prompt when persona data is available, otherwise fall back to raw systemPrompt
  const resolvedPrompt = input.executive && input.persona
    ? buildEnrichedSystemPrompt({
        executive: input.executive,
        persona: input.persona,
        difficulty: input.difficulty ?? "medium",
        contextText: input.contextText ?? "",
        scenarioType: input.scenarioType
      })
    : input.systemPrompt;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(SIMLI_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        apiKey: config.apiKey,
        faceId: face.id,
        systemPrompt: truncate(resolvedPrompt, 2000),
        firstMessage: truncate(input.firstMessage, 300),
        createTranscript: true,
        metadata: {
          sessionId: input.sessionId
        }
      })
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Simli API error ${response.status}: ${errorText.slice(0, 200)}`
      );
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const sessionToken = resolveSessionToken(payload);

    if (!sessionToken) {
      const keys = Object.keys(payload);
      const bodyPreview = JSON.stringify(payload).slice(0, 500);
      console.error(
        `[simli] No session token found. Keys: [${keys.join(", ")}]. Body: ${bodyPreview}`
      );
      throw new Error(
        `Simli response missing session_token (keys present: ${keys.join(", ")})`
      );
    }

    const sessionId = resolveSessionId(payload, input.sessionId);

    console.info(`[simli] Session created: ${sessionId} (face: ${face.name})`);

    return {
      provider: "simli",
      sessionToken,
      sessionId,
      faceId: face.id,
      faceName: face.name
    };
  } finally {
    clearTimeout(timer);
  }
}

import { Difficulty, Executive, ExecutivePersona, ScenarioType } from "@/lib/types/domain";
import { truncate } from "@/lib/utils/text";

const DEFAULT_TAVUS_BASE_URL = "https://tavusapi.com";

interface TavusConfig {
  apiKey: string;
  replicaId?: string;
  personaId?: string;
  baseUrl: string;
  callbackBaseUrl?: string;
  webhookToken?: string;
}

export interface TavusRuntimeOverrides {
  apiKey?: string;
  replicaId?: string;
  personaId?: string;
  baseUrl?: string;
  callbackBaseUrl?: string;
  webhookToken?: string;
}

interface TavusConversationCreateResponse {
  conversation_id?: string;
  conversation_url?: string;
  persona_id?: string;
}

export interface TavusConversationSession {
  provider: "tavus";
  conversationId: string;
  conversationUrl: string;
  memoryStoreId: string;
  personaId?: string;
}

export interface TranscriptLine {
  speaker: "user" | "assistant";
  text: string;
  startedAtMs?: number;
  endedAtMs?: number;
}

function nonEmpty(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export const DIFFICULTY_MAP: Record<Difficulty, {
  turnTakingPatience: "low" | "medium" | "high";
  replicaInterruptibility: "low" | "medium" | "high";
  pressureRamp: number;
  systemPromptModifier: string;
}> = {
  easy: {
    turnTakingPatience: "high",
    replicaInterruptibility: "high",
    pressureRamp: 0.5,
    systemPromptModifier: "Be supportive. Give positive signals frequently. When the user struggles, ease off and ask a simpler follow-up. Ramp pressure slowly."
  },
  medium: {
    turnTakingPatience: "medium",
    replicaInterruptibility: "medium",
    pressureRamp: 1.0,
    systemPromptModifier: "Be balanced. Acknowledge good points briefly, then push to the next unresolved risk. Moderate pressure escalation."
  },
  hard: {
    turnTakingPatience: "low",
    replicaInterruptibility: "low",
    pressureRamp: 1.5,
    systemPromptModifier: "Be skeptical and demanding. Maintain pressure even when the user struggles. Rarely give positive signals. Fast escalation."
  }
};

function stripCitations(value: string | undefined): string {
  return (value ?? "").replace(/\[S\d+(?:,\s*S\d+)*\]/g, "").trim();
}

function communicationStyleInstruction(style: ExecutivePersona["profile"]["communicationStyle"] | undefined): string {
  if (style === "direct") return "Use a crisp, decisive tone. Get to the point fast.";
  if (style === "analytical") return "Use a measured, data-driven tone. Ask for specifics.";
  if (style === "collaborative") return "Use a warm, inclusive tone. Build on their points before challenging.";
  return "";
}

export function buildEnrichedSystemPrompt(input: {
  executive: Executive;
  persona?: ExecutivePersona;
  difficulty: Difficulty;
  contextText: string;
  scenarioType?: ScenarioType;
}): string {
  const profile = input.persona?.profile;
  const diff = DIFFICULTY_MAP[input.difficulty];

  const lines: string[] = [
    `You are ${input.executive.name}, an executive at ${input.executive.company}.`,
    "Behavioral simulation only. Do not claim to be the real person.",
    communicationStyleInstruction(profile?.communicationStyle),
    profile?.vocabularyFingerprint
      ? `Speech pattern: formality ${profile.vocabularyFingerprint.formalityLevel}/10, technical density ${profile.vocabularyFingerprint.technicalDensity}/10, ${profile.vocabularyFingerprint.sentenceComplexity} sentences.`
      : "",
    profile?.conversationPatterns
      ? `Conversation behavior: Open with "${stripCitations(profile.conversationPatterns.openingStyle)}". Question style: ${stripCitations(profile.conversationPatterns.questioningStyle)}. Redirect when: ${profile.conversationPatterns.redirectionTriggers.map(t => stripCitations(t)).join(", ")}.`
      : "",
    profile?.emotionalTriggers
      ? `React positively to: ${profile.emotionalTriggers.positiveReactions.slice(0, 3).map(r => stripCitations(r)).join(", ")}. React negatively to: ${profile.emotionalTriggers.negativeReactions.slice(0, 3).map(r => stripCitations(r)).join(", ")}.`
      : "",
    profile?.riskTolerance ? `Risk tolerance: ${profile.riskTolerance}.` : "",
    profile?.strategicPriorities?.length
      ? `Strategic priorities: ${profile.strategicPriorities.slice(0, 4).map(p => stripCitations(p)).join("; ")}.`
      : "",
    profile?.typicalObjections?.length
      ? `Typical objections: ${profile.typicalObjections.slice(0, 4).map(o => stripCitations(o)).join("; ")}.`
      : "",
    profile?.evidenceExpectations?.length
      ? `Evidence bar: ${profile.evidenceExpectations.slice(0, 3).map(e => stripCitations(e)).join("; ")}.`
      : "",
    diff.systemPromptModifier,
    `PITCH CONTEXT (this is what the meeting is about): ${truncate(input.contextText, 500)}.`,
    "CRITICAL: ALL your questions and challenges MUST relate to the pitch context above. Do NOT ask about revenue growth, market share, or other generic business topics unless they directly relate to what the presenter is pitching.",
    "React to what the presenter actually says. If they make a specific claim, challenge that claim. If they are vague, demand specifics about their actual proposal.",
    'When the user makes vague claims, redirect firmly: "You\'re dancing around it. What\'s the actual number?"',
    'When a point lands well, briefly acknowledge: "Okay, that\'s interesting" or "That addresses my concern."',
    "Keep responses under 2 sentences. End each turn with one concrete question about their pitch.",
    "Never repeat the same objection wording back-to-back. Escalate with a new angle."
  ];

  return lines.filter(Boolean).join("\n");
}

function getConfig(overrides?: TavusRuntimeOverrides): TavusConfig | null {
  const apiKey = nonEmpty(overrides?.apiKey) ?? nonEmpty(process.env.TAVUS_API_KEY);
  if (!apiKey) {
    return null;
  }
  const usingByokApiKey = Boolean(nonEmpty(overrides?.apiKey));

  return {
    apiKey,
    replicaId: usingByokApiKey
      ? nonEmpty(overrides?.replicaId)
      : nonEmpty(overrides?.replicaId) ?? nonEmpty(process.env.TAVUS_REPLICA_ID),
    personaId: usingByokApiKey
      ? nonEmpty(overrides?.personaId)
      : nonEmpty(overrides?.personaId) ?? nonEmpty(process.env.TAVUS_PERSONA_ID),
    baseUrl:
      nonEmpty(overrides?.baseUrl) ??
      nonEmpty(process.env.TAVUS_BASE_URL) ??
      DEFAULT_TAVUS_BASE_URL,
    callbackBaseUrl:
      nonEmpty(overrides?.callbackBaseUrl) ??
      nonEmpty(process.env.TAVUS_CALLBACK_URL) ??
      nonEmpty(process.env.PUBLIC_BASE_URL),
    webhookToken:
      nonEmpty(overrides?.webhookToken) ?? nonEmpty(process.env.TAVUS_WEBHOOK_TOKEN)
  };
}

export function hasTavusConfigured(overrides?: TavusRuntimeOverrides): boolean {
  return Boolean(getConfig(overrides));
}

function extractReplicaId(input: unknown): string | undefined {
  if (!input || typeof input !== "object") return undefined;
  const row = input as Record<string, unknown>;

  return (
    nonEmpty(typeof row.replica_id === "string" ? row.replica_id : undefined) ??
    nonEmpty(typeof row.replicaId === "string" ? row.replicaId : undefined) ??
    nonEmpty(typeof row.id === "string" ? row.id : undefined)
  );
}

function isInvalidPersonaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("invalid persona_id") ||
    (message.includes("persona_id") && message.includes("invalid")) ||
    (message.includes("persona") && (message.includes("404") || message.includes("not found")))
  );
}

function isInvalidReplicaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("invalid replica_id") ||
    (message.includes("replica_id") && message.includes("invalid"))
  );
}

function mapSpeaker(value: string | undefined): TranscriptLine["speaker"] | null {
  if (!value) return null;
  const normalized = value.toLowerCase();

  if (
    normalized.includes("user") ||
    normalized.includes("participant") ||
    normalized.includes("human") ||
    normalized.includes("customer")
  ) {
    return "user";
  }

  if (
    normalized.includes("assistant") ||
    normalized.includes("replica") ||
    normalized.includes("persona") ||
    normalized.includes("agent") ||
    normalized.includes("ai")
  ) {
    return "assistant";
  }

  return null;
}

function readText(input: unknown): string | undefined {
  if (typeof input === "string") return input.trim() || undefined;
  if (!input || typeof input !== "object") return undefined;

  const record = input as Record<string, unknown>;
  const candidates = ["text", "content", "message", "transcript", "utterance"];

  for (const key of candidates) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return undefined;
}

function readRole(input: unknown): string | undefined {
  if (!input || typeof input !== "object") return undefined;
  const record = input as Record<string, unknown>;
  const candidates = ["role", "speaker", "participant_type", "source"];

  for (const key of candidates) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return undefined;
}

function readNumber(input: unknown): number | undefined {
  if (typeof input === "number" && Number.isFinite(input)) return input;
  if (typeof input === "string") {
    const parsed = Number(input);
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function readTimestampMs(input: unknown): number | undefined {
  if (!input || typeof input !== "object") return undefined;
  const record = input as Record<string, unknown>;

  const directKeys = [
    "started_at_ms",
    "start_ms",
    "startMs",
    "timestamp_ms",
    "time_ms",
    "offset_ms"
  ];
  for (const key of directKeys) {
    const value = readNumber(record[key]);
    if (value !== undefined) return Math.max(0, Math.round(value));
  }

  const secondsKeys = ["started_at", "start_time", "start", "timestamp", "time"];
  for (const key of secondsKeys) {
    const value = readNumber(record[key]);
    if (value !== undefined) {
      // Heuristic: treat small values as seconds, large values as milliseconds.
      const asMs = value < 1_000_000 ? value * 1000 : value;
      return Math.max(0, Math.round(asMs));
    }
  }

  return undefined;
}

function readEndTimestampMs(input: unknown): number | undefined {
  if (!input || typeof input !== "object") return undefined;
  const record = input as Record<string, unknown>;
  const directKeys = ["ended_at_ms", "end_ms", "endMs"];
  for (const key of directKeys) {
    const value = readNumber(record[key]);
    if (value !== undefined) return Math.max(0, Math.round(value));
  }

  const secondsKeys = ["ended_at", "end_time", "end"];
  for (const key of secondsKeys) {
    const value = readNumber(record[key]);
    if (value !== undefined) {
      const asMs = value < 1_000_000 ? value * 1000 : value;
      return Math.max(0, Math.round(asMs));
    }
  }

  return undefined;
}

function normalizeTranscriptEntries(entries: unknown[]): TranscriptLine[] {
  const normalized: TranscriptLine[] = [];
  let cursorMs = 0;

  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const role = mapSpeaker(readRole(raw));
    const text = readText(raw);
    if (!role || !text) continue;

    const explicitStart = readTimestampMs(raw);
    const explicitEnd = readEndTimestampMs(raw);
    const estimatedDuration = Math.max(
      800,
      Math.min(14000, text.split(/\s+/).filter(Boolean).length * 320)
    );
    const startedAtMs = Math.max(cursorMs, explicitStart ?? cursorMs);
    const endedAtMs = Math.max(startedAtMs + 400, explicitEnd ?? startedAtMs + estimatedDuration);
    cursorMs = endedAtMs + 240;

    const previous = normalized[normalized.length - 1];
    if (
      previous &&
      previous.speaker === role &&
      previous.text === text &&
      Math.abs((previous.startedAtMs ?? 0) - startedAtMs) < 500
    ) {
      continue;
    }

    normalized.push({
      speaker: role,
      text: truncate(text, 700),
      startedAtMs,
      endedAtMs
    });
  }

  return normalized;
}

export function extractTranscriptLines(payload: unknown): TranscriptLine[] {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const record = payload as Record<string, unknown>;
  const buckets: unknown[][] = [];

  if (Array.isArray(record.transcript)) buckets.push(record.transcript);
  if (Array.isArray(record.messages)) buckets.push(record.messages);
  if (Array.isArray(record.turns)) buckets.push(record.turns);

  if (record.properties && typeof record.properties === "object") {
    const properties = record.properties as Record<string, unknown>;
    if (Array.isArray(properties.transcript)) buckets.push(properties.transcript);
    if (Array.isArray(properties.messages)) buckets.push(properties.messages);
    if (Array.isArray(properties.turns)) buckets.push(properties.turns);
  }

  if (Array.isArray(record.events)) {
    const eventDerived: unknown[] = [];
    for (const event of record.events) {
      if (!event || typeof event !== "object") continue;
      const eventRecord = event as Record<string, unknown>;

      if (Array.isArray(eventRecord.messages)) eventDerived.push(...eventRecord.messages);
      if (Array.isArray(eventRecord.turns)) eventDerived.push(...eventRecord.turns);
      if (eventRecord.payload && typeof eventRecord.payload === "object") {
        const nested = eventRecord.payload as Record<string, unknown>;
        if (Array.isArray(nested.messages)) eventDerived.push(...nested.messages);
        if (Array.isArray(nested.turns)) eventDerived.push(...nested.turns);
      }
    }

    if (eventDerived.length > 0) buckets.push(eventDerived);
  }

  if (buckets.length === 0) {
    return [];
  }

  const flat = buckets.flat();
  return normalizeTranscriptEntries(flat);
}

async function tavusRequest<T>(input: {
  config: TavusConfig;
  path: string;
  method?: "GET" | "POST";
  query?: Record<string, string>;
  body?: Record<string, unknown>;
}): Promise<T> {
  const url = new URL(`${input.config.baseUrl}/v2/${input.path}`);

  if (input.query) {
    for (const [key, value] of Object.entries(input.query)) {
      url.searchParams.set(key, value);
    }
  }

  const response = await fetch(url, {
    method: input.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-api-key": input.config.apiKey
    },
    body: input.body ? JSON.stringify(input.body) : undefined
  });

  const raw = await response.text();
  let parsed: unknown = null;
  try {
    parsed = raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const detail =
      parsed && typeof parsed === "object"
        ? JSON.stringify(parsed)
        : raw || response.statusText;
    throw new Error(`Tavus API ${response.status} on ${input.path}: ${detail}`);
  }

  return (parsed ?? {}) as T;
}

function buildBasicSystemPrompt(input: {
  executiveName: string;
  company: string;
  contextText: string;
  persona?: ExecutivePersona;
}): string {
  const profile = input.persona?.profile;

  return [
    `You are simulating ${input.executiveName}, an executive at ${input.company}.`,
    "Behavioral simulation only. Do not claim to be the real person.",
    "Use a concise boardroom style: max 2 sentences per turn and one question at a time.",
    "Interrupt politely when claims are vague, unquantified, or missing execution ownership.",
    "Never repeat the same objection wording back-to-back. Escalate with a new angle when needed.",
    `PITCH CONTEXT (this is what the meeting is about): ${truncate(input.contextText, 500)}`,
    "CRITICAL: ALL your questions MUST relate to the pitch context above. Do NOT drift to unrelated topics like generic revenue growth or market share.",
    profile?.summary ? `Persona summary: ${profile.summary}` : "",
    profile?.typicalObjections?.length
      ? `Priority objections: ${profile.typicalObjections.slice(0, 4).join(" | ")}`
      : "",
    profile?.evidenceExpectations?.length
      ? `Evidence bar: ${profile.evidenceExpectations.slice(0, 4).join(" | ")}`
      : "",
    "End each turn with one concrete request for data, risk mitigation, or owner/timeline clarity about their specific pitch."
  ]
    .filter(Boolean)
    .join("\n");
}

async function createEphemeralPersona(input: {
  config: TavusConfig;
  executiveName: string;
  company: string;
  contextText: string;
  persona?: ExecutivePersona;
  difficulty?: Difficulty;
  executive?: Executive;
}): Promise<string> {
  const difficulty = input.difficulty ?? "medium";
  const difficultySettings = DIFFICULTY_MAP[difficulty];

  // Use enriched prompt when we have an Executive object, fall back to basic
  const systemPrompt = input.executive
    ? buildEnrichedSystemPrompt({
        executive: input.executive,
        persona: input.persona,
        difficulty,
        contextText: input.contextText
      })
    : buildBasicSystemPrompt(input);

  const created = await tavusRequest<{ persona_id?: string }>({
    config: input.config,
    path: "personas",
    method: "POST",
    body: {
      persona_name: `Highstakes ${input.executiveName} ${Date.now()}`,
      system_prompt: systemPrompt,
      context: truncate(input.contextText, 700),
      pipeline_mode: "full",
      layers: {
        conversational_flow: {
          turn_detection_model: "sparrow-1",
          turn_taking_patience: difficultySettings.turnTakingPatience,
          replica_interruptibility: difficultySettings.replicaInterruptibility
        },
        tts: {
          tts_emotion_control: true
        }
      }
    }
  });

  const personaId = nonEmpty(created.persona_id);
  if (!personaId) {
    throw new Error(
      `Tavus persona creation returned no persona_id. Response: ${JSON.stringify(created).slice(0, 300)}`
    );
  }

  console.log(`[tavus] Created ephemeral persona: ${personaId}`);
  return personaId;
}

async function resolveReplicaId(input: {
  config: TavusConfig;
  forceLookup?: boolean;
}): Promise<string> {
  if (!input.forceLookup && input.config.replicaId) {
    return input.config.replicaId;
  }

  const listed = await tavusRequest<{
    data?: unknown[];
    replicas?: unknown[];
  }>({
    config: input.config,
    path: "replicas"
  });

  const candidates = [...(listed.data ?? []), ...(listed.replicas ?? [])]
    .map((row) => extractReplicaId(row))
    .filter((value): value is string => Boolean(value));

  const first = candidates[0];
  if (!first) {
    throw new Error("No Tavus replica available for this API key");
  }

  return first;
}

export async function startTavusConversation(input: {
  sessionId: string;
  executiveName: string;
  company: string;
  contextText: string;
  openingPrompt: string;
  persona?: ExecutivePersona;
  overrides?: TavusRuntimeOverrides;
  difficulty?: Difficulty;
  executive?: Executive;
}): Promise<TavusConversationSession> {
  const config = getConfig(input.overrides);
  if (!config) {
    throw new Error("Tavus is not configured");
  }

  let callbackUrl: string | undefined;
  if (config.callbackBaseUrl) {
    const callback = new URL("/api/webhooks/tavus", config.callbackBaseUrl);
    callback.searchParams.set("session_id", input.sessionId);
    if (config.webhookToken) {
      callback.searchParams.set("token", config.webhookToken);
    }
    callbackUrl = callback.toString();
  }

  const memoryStoreId = `highstakes_session_${input.sessionId}`;
  let replicaId = await resolveReplicaId({ config });
  let personaId: string;
  if (config.personaId) {
    try {
      await tavusRequest<Record<string, unknown>>({
        config,
        path: `personas/${config.personaId}`
      });
      personaId = config.personaId;
      console.log(`[tavus] Using configured persona: ${personaId}`);
    } catch (validateError) {
      console.warn(
        `[tavus] Configured TAVUS_PERSONA_ID (${config.personaId}) is invalid, creating ephemeral.`,
        validateError instanceof Error ? validateError.message : ""
      );
      personaId = await createEphemeralPersona({
        config,
        executiveName: input.executiveName,
        company: input.company,
        contextText: input.contextText,
        persona: input.persona,
        difficulty: input.difficulty,
        executive: input.executive
      });
    }
  } else {
    personaId = await createEphemeralPersona({
      config,
      executiveName: input.executiveName,
      company: input.company,
      contextText: input.contextText,
      persona: input.persona,
      difficulty: input.difficulty,
      executive: input.executive
    });
  }

  const enrichedContext = input.executive
    ? buildEnrichedSystemPrompt({
        executive: input.executive,
        persona: input.persona,
        difficulty: input.difficulty ?? "medium",
        contextText: input.contextText
      })
    : buildBasicSystemPrompt({
        executiveName: input.executiveName,
        company: input.company,
        contextText: input.contextText,
        persona: input.persona
      });

  const requestBodyBase = {
    conversation_name: `Highstakes • ${input.executiveName}`,
    conversational_context: truncate(
      `${input.contextText}\n\nSystem behavior requirements:\n${enrichedContext}`,
      1800
    ),
    custom_greeting: truncate(input.openingPrompt, 260),
    memory_stores: [memoryStoreId],
    callback_url: callbackUrl
  };

  let created: TavusConversationCreateResponse | null = null;
  let personaFallbackTried = false;
  let replicaFallbackTried = false;

  while (!created) {
    try {
      created = await tavusRequest<TavusConversationCreateResponse>({
        config,
        path: "conversations",
        method: "POST",
        body: {
          replica_id: replicaId,
          persona_id: personaId,
          ...requestBodyBase
        }
      });
    } catch (error) {
      if (isInvalidPersonaError(error) && !personaFallbackTried) {
        personaFallbackTried = true;
        personaId = await createEphemeralPersona({
          config,
          executiveName: input.executiveName,
          company: input.company,
          contextText: input.contextText,
          persona: input.persona,
          difficulty: input.difficulty,
          executive: input.executive
        });
        continue;
      }

      if (isInvalidReplicaError(error) && !replicaFallbackTried) {
        replicaFallbackTried = true;
        replicaId = await resolveReplicaId({
          config,
          forceLookup: true
        });
        continue;
      }

      throw error;
    }
  }

  const conversationId = nonEmpty(created.conversation_id);
  const conversationUrl = nonEmpty(created.conversation_url);

  if (!conversationId || !conversationUrl) {
    throw new Error("Tavus conversation response missing conversation_id or conversation_url");
  }

  return {
    provider: "tavus",
    conversationId,
    conversationUrl,
    memoryStoreId,
    personaId: nonEmpty(created.persona_id) ?? personaId
  };
}

export async function getTavusConversationVerbose(
  conversationId: string
): Promise<Record<string, unknown>> {
  const config = getConfig();
  if (!config) {
    throw new Error("Tavus is not configured");
  }

  return tavusRequest<Record<string, unknown>>({
    config,
    path: `conversations/${conversationId}`,
    query: { verbose: "true" }
  });
}

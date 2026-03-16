import {
  Executive,
  ExecutiveImage,
  ExecutivePersona,
  ExecutiveSource,
  PitchSession,
  SessionAiSuggestion,
  SessionAnalytics,
  SessionEvent,
  SessionReport,
  TranscriptSegment,
  SourceType
} from "@/lib/types/domain";
import { getSupabaseAdminClient } from "@/lib/store/supabase-client";
import { createId } from "@/lib/utils/id";
import { nowIso } from "@/lib/utils/time";

const DEFAULT_USER_ID = "single_user";
const RETENTION_DAYS = 30;

interface ExecutiveRow {
  id: string;
  name: string;
  company: string;
  linkedin_url: string | null;
  created_by: string;
  created_at: string;
}

interface SourceRow {
  id: string;
  executive_id: string;
  url: string;
  source_type: SourceType;
  status: ExecutiveSource["status"];
  title: string | null;
  raw_text: string | null;
  metadata_json: ExecutiveSource["metadata"];
}

interface PersonaRow {
  id: string;
  executive_id: string;
  version: number;
  confidence: number;
  generated_at: string;
  profile_json: ExecutivePersona["profile"];
}

interface ImageRow {
  id: string;
  executive_id: string;
  image_url: string;
  thumbnail_url: string;
  source_url: string;
  quality_score: number;
  face_confidence: number;
  is_default: boolean;
  is_trusted: boolean | null;
  provenance_label: string | null;
}

interface SessionRow {
  id: string;
  user_id: string;
  executive_id: string;
  context_text: string;
  status: PitchSession["status"];
  scenario_type: string | null;
  user_role: string | null;
  difficulty: string | null;
  selected_persona_version: number | null;
  selected_image_id: string | null;
  pressure_level: number;
  is_pinned: boolean;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

interface EventRow {
  id: string;
  session_id: string;
  event_type: SessionEvent["eventType"];
  payload_json: SessionEvent["payload"];
  event_at: string;
}

interface ReportRow {
  id: string;
  session_id: string;
  scores_json: SessionReport["scores"];
  findings_json: SessionReport["findings"];
  recommendations_json: SessionReport["recommendations"];
  explainability_json: SessionReport["explainability"] | null;
  confidence_json: SessionReport["confidence"] | null;
  generated_by_json: SessionReport["generatedBy"] | null;
  chart_refs_json: SessionReport["chartRefs"] | null;
  annotations_json: SessionReport["annotations"] | null;
  playbook_json: SessionReport["playbook"] | null;
  score_rationales_json: SessionReport["scoreRationales"] | null;
  generated_at: string;
}

interface TranscriptSegmentRow {
  id: string;
  session_id: string;
  source: TranscriptSegment["source"];
  speaker: TranscriptSegment["speaker"];
  text: string;
  started_at_ms: number;
  ended_at_ms: number;
  minute_bucket: number;
  created_at: string;
}

interface AnalyticsRow {
  id: string;
  session_id: string;
  metrics_json: SessionAnalytics["metrics"];
  series_json: SessionAnalytics["series"];
  generated_at: string;
}

interface SuggestionRow {
  id: string;
  session_id: string;
  provider: SessionAiSuggestion["provider"];
  model: string;
  variant_label: string;
  summary: string;
  suggestions_json: SessionAiSuggestion["suggestions"];
  created_at: string;
}

function getClient() {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error("Supabase client is not configured.");
  }
  return client;
}

function addDays(iso: string, days: number): string {
  const date = new Date(iso);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function isSessionActive(session: PitchSession, now = new Date()): boolean {
  if (session.isPinned) return true;
  return new Date(session.expiresAt).getTime() > now.getTime();
}

function ensure<T>(payload: T | null, error: { message: string } | null, context: string): T {
  if (error) {
    throw new Error(`${context}: ${error.message}`);
  }
  if (!payload) {
    throw new Error(`${context}: empty payload`);
  }
  return payload;
}

function mapExecutive(row: ExecutiveRow): Executive {
  return {
    id: row.id,
    name: row.name,
    company: row.company,
    linkedinUrl: row.linkedin_url ?? undefined,
    createdBy: row.created_by,
    createdAt: row.created_at
  };
}

function mapSource(row: SourceRow): ExecutiveSource {
  return {
    id: row.id,
    executiveId: row.executive_id,
    url: row.url,
    sourceType: row.source_type,
    status: row.status,
    title: row.title ?? undefined,
    rawText: row.raw_text ?? undefined,
    metadata: row.metadata_json
  };
}

function mapPersona(row: PersonaRow): ExecutivePersona {
  return {
    id: row.id,
    executiveId: row.executive_id,
    version: row.version,
    confidence: Number(row.confidence),
    generatedAt: row.generated_at,
    profile: row.profile_json
  };
}

function mapImage(row: ImageRow): ExecutiveImage {
  return {
    id: row.id,
    executiveId: row.executive_id,
    imageUrl: row.image_url,
    thumbnailUrl: row.thumbnail_url,
    sourceUrl: row.source_url,
    qualityScore: Number(row.quality_score),
    faceConfidence: Number(row.face_confidence),
    isDefault: row.is_default,
    isTrusted: row.is_trusted ?? undefined,
    provenanceLabel: row.provenance_label ?? undefined
  };
}

function mapSession(row: SessionRow): PitchSession {
  return {
    id: row.id,
    userId: row.user_id,
    executiveId: row.executive_id,
    contextText: row.context_text,
    status: row.status,
    scenarioType: (row.scenario_type as PitchSession["scenarioType"]) ?? undefined,
    userRole: row.user_role ?? undefined,
    difficulty: (row.difficulty as PitchSession["difficulty"]) ?? "medium",
    selectedPersonaVersion: row.selected_persona_version ?? undefined,
    selectedImageId: row.selected_image_id ?? undefined,
    pressureLevel: row.pressure_level,
    isPinned: row.is_pinned,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapEvent(row: EventRow): SessionEvent {
  return {
    id: row.id,
    sessionId: row.session_id,
    eventType: row.event_type,
    payload: row.payload_json,
    timestamp: row.event_at
  };
}

function mapReport(row: ReportRow): SessionReport {
  return {
    id: row.id,
    sessionId: row.session_id,
    generatedAt: row.generated_at,
    scores: row.scores_json,
    findings: row.findings_json,
    recommendations: row.recommendations_json,
    explainability: row.explainability_json ?? undefined,
    confidence: row.confidence_json ?? undefined,
    generatedBy: row.generated_by_json ?? undefined,
    chartRefs: row.chart_refs_json ?? undefined,
    annotations: row.annotations_json ?? undefined,
    playbook: row.playbook_json ?? undefined,
    scoreRationales: row.score_rationales_json ?? undefined
  };
}

function mapTranscriptSegment(row: TranscriptSegmentRow): TranscriptSegment {
  return {
    id: row.id,
    sessionId: row.session_id,
    source: row.source,
    speaker: row.speaker,
    text: row.text,
    startedAtMs: Number(row.started_at_ms),
    endedAtMs: Number(row.ended_at_ms),
    minuteBucket: Number(row.minute_bucket),
    createdAt: row.created_at
  };
}

function mapAnalytics(row: AnalyticsRow): SessionAnalytics {
  return {
    id: row.id,
    sessionId: row.session_id,
    generatedAt: row.generated_at,
    metrics: row.metrics_json,
    series: row.series_json
  };
}

function mapSuggestion(row: SuggestionRow): SessionAiSuggestion {
  return {
    id: row.id,
    sessionId: row.session_id,
    provider: row.provider,
    model: row.model,
    variantLabel: row.variant_label,
    summary: row.summary,
    suggestions: row.suggestions_json,
    createdAt: row.created_at
  };
}

export async function upsertExecutive(input: {
  name: string;
  company: string;
  linkedinUrl?: string;
}): Promise<Executive> {
  const client = getClient();

  const { data: existingRaw, error: existingError } = await client
    .from("executives")
    .select("*")
    .ilike("name", input.name)
    .ilike("company", input.company)
    .limit(1)
    .maybeSingle<ExecutiveRow>();

  if (existingError) {
    throw new Error(`Failed to load executive: ${existingError.message}`);
  }

  if (existingRaw) {
    if (input.linkedinUrl && existingRaw.linkedin_url !== input.linkedinUrl) {
      const { data: updatedRaw, error: updateError } = await client
        .from("executives")
        .update({ linkedin_url: input.linkedinUrl })
        .eq("id", existingRaw.id)
        .select("*")
        .single<ExecutiveRow>();

      const updated = ensure(updatedRaw, updateError, "Failed to update executive");
      return mapExecutive(updated);
    }

    return mapExecutive(existingRaw);
  }

  const payload = {
    id: createId("exec"),
    name: input.name,
    company: input.company,
    linkedin_url: input.linkedinUrl ?? null,
    created_by: DEFAULT_USER_ID,
    created_at: nowIso()
  };

  const { data: insertedRaw, error: insertError } = await client
    .from("executives")
    .insert(payload)
    .select("*")
    .single<ExecutiveRow>();

  const inserted = ensure(insertedRaw, insertError, "Failed to insert executive");
  return mapExecutive(inserted);
}

export async function getExecutiveById(id: string): Promise<Executive | undefined> {
  const client = getClient();
  const { data, error } = await client
    .from("executives")
    .select("*")
    .eq("id", id)
    .maybeSingle<ExecutiveRow>();

  if (error) {
    throw new Error(`Failed to get executive: ${error.message}`);
  }

  return data ? mapExecutive(data) : undefined;
}

export async function addDiscoveredSources(input: {
  executiveId: string;
  sources: Array<{
    url: string;
    sourceType: SourceType;
    title?: string;
    qualityScore: number;
    trusted?: boolean;
    provider?: string;
    sourceDomain?: string;
    profileImageUrl?: string;
  }>;
}): Promise<ExecutiveSource[]> {
  const client = getClient();

  const { data: existingRows, error: existingError } = await client
    .from("executive_sources")
    .select("url")
    .eq("executive_id", input.executiveId);

  if (existingError) {
    throw new Error(`Failed to list existing sources: ${existingError.message}`);
  }

  const existingUrls = new Set((existingRows ?? []).map((row: { url: string }) => row.url));
  const newRows = input.sources
    .filter((source) => !existingUrls.has(source.url))
    .map((source) => ({
      id: createId("src"),
      executive_id: input.executiveId,
      url: source.url,
      source_type: source.sourceType,
      status: "pending" as const,
      title: source.title ?? null,
      raw_text: null,
      metadata_json: {
        discoveredBy: source.provider === "manual" ? ("manual" as const) : ("auto" as const),
        qualityScore: source.qualityScore,
        trusted: source.trusted,
        provider: source.provider,
        profileImageUrl: source.profileImageUrl,
        sourceDomain: source.sourceDomain
      }
    }));

  if (newRows.length === 0) return [];

  const { data, error } = await client
    .from("executive_sources")
    .insert(newRows)
    .select("*");

  if (error) {
    throw new Error(`Failed to insert sources: ${error.message}`);
  }

  return (data as SourceRow[]).map(mapSource);
}

export async function listSourcesForExecutive(executiveId: string): Promise<ExecutiveSource[]> {
  const client = getClient();
  const { data, error } = await client
    .from("executive_sources")
    .select("*")
    .eq("executive_id", executiveId);

  if (error) {
    throw new Error(`Failed to list sources: ${error.message}`);
  }

  return (data as SourceRow[]).map(mapSource);
}

export async function updateSource(
  sourceId: string,
  updater: (source: ExecutiveSource) => ExecutiveSource
): Promise<ExecutiveSource | undefined> {
  const client = getClient();

  const { data: currentRaw, error: currentError } = await client
    .from("executive_sources")
    .select("*")
    .eq("id", sourceId)
    .maybeSingle<SourceRow>();

  if (currentError) {
    throw new Error(`Failed to load source: ${currentError.message}`);
  }

  if (!currentRaw) return undefined;

  const updated = updater(mapSource(currentRaw));

  const { data, error } = await client
    .from("executive_sources")
    .update({
      url: updated.url,
      source_type: updated.sourceType,
      status: updated.status,
      title: updated.title ?? null,
      raw_text: updated.rawText ?? null,
      metadata_json: updated.metadata
    })
    .eq("id", sourceId)
    .select("*")
    .single<SourceRow>();

  const row = ensure(data, error, "Failed to update source");
  return mapSource(row);
}

export async function savePersona(input: {
  executiveId: string;
  profile: ExecutivePersona["profile"];
  confidence: number;
}): Promise<ExecutivePersona> {
  const client = getClient();

  const { data: latestRaw, error: latestError } = await client
    .from("executive_personas")
    .select("version")
    .eq("executive_id", input.executiveId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle<{ version: number }>();

  if (latestError) {
    throw new Error(`Failed to get latest persona version: ${latestError.message}`);
  }

  const payload = {
    id: createId("persona"),
    executive_id: input.executiveId,
    version: (latestRaw?.version ?? 0) + 1,
    confidence: input.confidence,
    generated_at: nowIso(),
    profile_json: input.profile
  };

  const { data, error } = await client
    .from("executive_personas")
    .insert(payload)
    .select("*")
    .single<PersonaRow>();

  const row = ensure(data, error, "Failed to insert persona");
  return mapPersona(row);
}

export async function getLatestPersona(executiveId: string): Promise<ExecutivePersona | undefined> {
  const client = getClient();
  const { data, error } = await client
    .from("executive_personas")
    .select("*")
    .eq("executive_id", executiveId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle<PersonaRow>();

  if (error) {
    throw new Error(`Failed to load persona: ${error.message}`);
  }

  return data ? mapPersona(data) : undefined;
}

export async function replaceExecutiveImages(input: {
  executiveId: string;
  images: Omit<ExecutiveImage, "id" | "executiveId">[];
}): Promise<ExecutiveImage[]> {
  const client = getClient();

  const { error: deleteError } = await client
    .from("executive_images")
    .delete()
    .eq("executive_id", input.executiveId);

  if (deleteError) {
    throw new Error(`Failed to clear images: ${deleteError.message}`);
  }

  const payload = input.images.map((image) => ({
    id: createId("img"),
    executive_id: input.executiveId,
    image_url: image.imageUrl,
    thumbnail_url: image.thumbnailUrl,
    source_url: image.sourceUrl,
    quality_score: image.qualityScore,
    face_confidence: image.faceConfidence,
    is_default: image.isDefault,
    is_trusted: image.isTrusted ?? null,
    provenance_label: image.provenanceLabel ?? null
  }));

  if (payload.length === 0) return [];

  const { data, error } = await client
    .from("executive_images")
    .insert(payload)
    .select("*");

  if (error) {
    throw new Error(`Failed to insert images: ${error.message}`);
  }

  return (data as ImageRow[]).map(mapImage);
}

export async function listImagesForExecutive(executiveId: string): Promise<ExecutiveImage[]> {
  const client = getClient();
  const { data, error } = await client
    .from("executive_images")
    .select("*")
    .eq("executive_id", executiveId);

  if (error) {
    throw new Error(`Failed to list images: ${error.message}`);
  }

  return (data as ImageRow[]).map(mapImage);
}

export async function createSession(input: {
  executiveId: string;
  contextText: string;
  scenarioType?: string;
  userRole?: string;
  selectedImageId?: string;
  difficulty?: string;
}): Promise<PitchSession> {
  const client = getClient();

  const { data: personaRow, error: personaError } = await client
    .from("executive_personas")
    .select("version")
    .eq("executive_id", input.executiveId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle<{ version: number }>();

  if (personaError) {
    throw new Error(`Failed to load persona version: ${personaError.message}`);
  }

  const createdAt = nowIso();

  const payload = {
    id: createId("sess"),
    user_id: DEFAULT_USER_ID,
    executive_id: input.executiveId,
    context_text: input.contextText,
    status: "ready" as const,
    scenario_type: input.scenarioType ?? null,
    user_role: input.userRole ?? null,
    difficulty: input.difficulty ?? "medium",
    selected_persona_version: personaRow?.version ?? null,
    selected_image_id: input.selectedImageId ?? null,
    pressure_level: 1,
    is_pinned: false,
    expires_at: addDays(createdAt, RETENTION_DAYS),
    created_at: createdAt,
    updated_at: createdAt
  };

  let { data, error } = await client
    .from("pitch_sessions")
    .insert(payload)
    .select("*")
    .single<SessionRow>();

  // Fallback: if scenario_type/user_role columns don't exist in schema cache, retry without them
  if (error?.message?.includes("schema cache")) {
    const fallbackPayload = Object.fromEntries(
      Object.entries(payload).filter(([key]) => key !== "scenario_type" && key !== "user_role" && key !== "difficulty")
    );
    const fallback = await client
      .from("pitch_sessions")
      .insert(fallbackPayload)
      .select("*")
      .single<SessionRow>();
    data = fallback.data;
    error = fallback.error;
  }

  const row = ensure(data, error, "Failed to insert session");
  return mapSession(row);
}

export async function listSessions(): Promise<PitchSession[]> {
  const client = getClient();
  const { data, error } = await client
    .from("pitch_sessions")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to list sessions: ${error.message}`);
  }

  return (data as SessionRow[])
    .map(mapSession)
    .filter((session) => isSessionActive(session));
}

export async function getSessionById(id: string): Promise<PitchSession | undefined> {
  const client = getClient();
  const { data, error } = await client
    .from("pitch_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle<SessionRow>();

  if (error) {
    throw new Error(`Failed to get session: ${error.message}`);
  }

  if (!data) return undefined;

  const session = mapSession(data);
  return isSessionActive(session) ? session : undefined;
}

export async function updateSession(
  sessionId: string,
  updater: (session: PitchSession) => PitchSession
): Promise<PitchSession | undefined> {
  const client = getClient();

  const { data: currentRaw, error: currentError } = await client
    .from("pitch_sessions")
    .select("*")
    .eq("id", sessionId)
    .maybeSingle<SessionRow>();

  if (currentError) {
    throw new Error(`Failed to load session: ${currentError.message}`);
  }

  if (!currentRaw) return undefined;

  const current = mapSession(currentRaw);
  const updated = updater(current);

  const payload = {
    user_id: updated.userId,
    executive_id: updated.executiveId,
    context_text: updated.contextText,
    status: updated.status,
    selected_persona_version: updated.selectedPersonaVersion ?? null,
    selected_image_id: updated.selectedImageId ?? null,
    pressure_level: updated.pressureLevel,
    is_pinned: updated.isPinned,
    expires_at: updated.expiresAt,
    updated_at: nowIso()
  };

  const { data, error } = await client
    .from("pitch_sessions")
    .update(payload)
    .eq("id", sessionId)
    .select("*")
    .single<SessionRow>();

  const row = ensure(data, error, "Failed to update session");
  return mapSession(row);
}

export async function createEvent(input: {
  sessionId: string;
  eventType: SessionEvent["eventType"];
  payload: SessionEvent["payload"];
}): Promise<SessionEvent> {
  const client = getClient();

  const { data, error } = await client
    .from("session_events")
    .insert({
      id: createId("evt"),
      session_id: input.sessionId,
      event_type: input.eventType,
      payload_json: input.payload,
      event_at: nowIso()
    })
    .select("*")
    .single<EventRow>();

  const row = ensure(data, error, "Failed to create session event");
  return mapEvent(row);
}

export async function listEventsForSession(sessionId: string): Promise<SessionEvent[]> {
  const client = getClient();

  const { data, error } = await client
    .from("session_events")
    .select("*")
    .eq("session_id", sessionId)
    .order("event_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to list session events: ${error.message}`);
  }

  return (data as EventRow[]).map(mapEvent);
}

export async function saveReport(input: Omit<SessionReport, "id" | "generatedAt">): Promise<SessionReport> {
  const client = getClient();

  const { error: deleteError } = await client
    .from("session_reports")
    .delete()
    .eq("session_id", input.sessionId);

  if (deleteError) {
    throw new Error(`Failed to clear previous report: ${deleteError.message}`);
  }

  const { data, error } = await client
    .from("session_reports")
    .insert({
      id: createId("report"),
      session_id: input.sessionId,
      scores_json: input.scores,
      findings_json: input.findings,
      recommendations_json: input.recommendations,
      explainability_json: input.explainability ?? null,
      confidence_json: input.confidence ?? null,
      generated_by_json: input.generatedBy ?? null,
      chart_refs_json: input.chartRefs ?? null,
      annotations_json: input.annotations ?? null,
      playbook_json: input.playbook ?? null,
      score_rationales_json: input.scoreRationales ?? null,
      generated_at: nowIso()
    })
    .select("*")
    .single<ReportRow>();

  const row = ensure(data, error, "Failed to save session report");
  return mapReport(row);
}

export async function getReportBySessionId(sessionId: string): Promise<SessionReport | undefined> {
  const client = getClient();

  const { data, error } = await client
    .from("session_reports")
    .select("*")
    .eq("session_id", sessionId)
    .maybeSingle<ReportRow>();

  if (error) {
    throw new Error(`Failed to load report: ${error.message}`);
  }

  return data ? mapReport(data) : undefined;
}

export async function saveTranscriptSegments(input: {
  sessionId: string;
  source: TranscriptSegment["source"];
  conversationId?: string;
  segments: Array<{
    speaker: TranscriptSegment["speaker"];
    text: string;
    startedAtMs: number;
    endedAtMs: number;
  }>;
}): Promise<TranscriptSegment[]> {
  const client = getClient();
  const normalized = input.segments
    .map((segment) => {
      const text = segment.text.trim();
      if (!text) return null;
      const startedAtMs = Math.max(0, Math.round(segment.startedAtMs));
      const endedAtMs = Math.max(startedAtMs, Math.round(segment.endedAtMs));
      return {
        speaker: segment.speaker,
        text,
        startedAtMs,
        endedAtMs,
        minuteBucket: Math.max(0, Math.floor(startedAtMs / 60000))
      };
    })
    .filter((segment): segment is NonNullable<typeof segment> => Boolean(segment));

  if (normalized.length === 0) {
    return [];
  }

  const { data: existingRows, error: existingError } = await client
    .from("session_transcript_segments")
    .select("speaker,text,started_at_ms,ended_at_ms")
    .eq("session_id", input.sessionId);

  if (existingError) {
    throw new Error(`Failed to check existing transcript segments: ${existingError.message}`);
  }

  const existingKeys = new Set(
    (existingRows ?? []).map((row: { speaker: string; text: string; started_at_ms: number; ended_at_ms: number }) =>
      `${row.speaker}|${row.started_at_ms}|${row.ended_at_ms}|${row.text}`
    )
  );

  const rowsToInsert = normalized
    .filter((segment) => {
      const key = `${segment.speaker}|${segment.startedAtMs}|${segment.endedAtMs}|${segment.text}`;
      return !existingKeys.has(key);
    })
    .map((segment) => ({
      id: createId("seg"),
      session_id: input.sessionId,
      source: input.source,
      speaker: segment.speaker,
      text: segment.text,
      started_at_ms: segment.startedAtMs,
      ended_at_ms: segment.endedAtMs,
      minute_bucket: segment.minuteBucket,
      created_at: nowIso()
    }));

  if (rowsToInsert.length > 0) {
    const { error } = await client
      .from("session_transcript_segments")
      .insert(rowsToInsert);

    if (error) {
      throw new Error(`Failed to save transcript segments: ${error.message}`);
    }
  }

  return listTranscriptSegments(input.sessionId);
}

export async function listTranscriptSegments(sessionId: string): Promise<TranscriptSegment[]> {
  const client = getClient();
  const { data, error } = await client
    .from("session_transcript_segments")
    .select("*")
    .eq("session_id", sessionId)
    .order("started_at_ms", { ascending: true });

  if (error) {
    throw new Error(`Failed to list transcript segments: ${error.message}`);
  }

  return (data as TranscriptSegmentRow[]).map(mapTranscriptSegment);
}

export async function saveSessionAnalytics(
  input: Omit<SessionAnalytics, "id" | "generatedAt">
): Promise<SessionAnalytics> {
  const client = getClient();

  const { error: clearError } = await client
    .from("session_analytics")
    .delete()
    .eq("session_id", input.sessionId);

  if (clearError) {
    throw new Error(`Failed to clear previous analytics: ${clearError.message}`);
  }

  const { data, error } = await client
    .from("session_analytics")
    .insert({
      id: createId("analytics"),
      session_id: input.sessionId,
      metrics_json: input.metrics,
      series_json: input.series,
      generated_at: nowIso()
    })
    .select("*")
    .single<AnalyticsRow>();

  const row = ensure(data, error, "Failed to save session analytics");
  return mapAnalytics(row);
}

export async function getSessionAnalytics(
  sessionId: string
): Promise<SessionAnalytics | undefined> {
  const client = getClient();
  const { data, error } = await client
    .from("session_analytics")
    .select("*")
    .eq("session_id", sessionId)
    .maybeSingle<AnalyticsRow>();

  if (error) {
    throw new Error(`Failed to get session analytics: ${error.message}`);
  }

  return data ? mapAnalytics(data) : undefined;
}

export async function saveSessionSuggestion(
  input: Omit<SessionAiSuggestion, "id" | "createdAt">
): Promise<SessionAiSuggestion> {
  const client = getClient();

  const { data, error } = await client
    .from("session_suggestions")
    .insert({
      id: createId("suggestion"),
      session_id: input.sessionId,
      provider: input.provider,
      model: input.model,
      variant_label: input.variantLabel,
      summary: input.summary,
      suggestions_json: input.suggestions,
      created_at: nowIso()
    })
    .select("*")
    .single<SuggestionRow>();

  const row = ensure(data, error, "Failed to save session suggestion");
  return mapSuggestion(row);
}

export async function listSessionSuggestions(sessionId: string): Promise<SessionAiSuggestion[]> {
  const client = getClient();
  const { data, error } = await client
    .from("session_suggestions")
    .select("*")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to list session suggestions: ${error.message}`);
  }

  return (data as SuggestionRow[]).map(mapSuggestion);
}

export async function getExecutiveForSession(sessionId: string): Promise<Executive | undefined> {
  const session = await getSessionById(sessionId);
  if (!session) return undefined;
  return getExecutiveById(session.executiveId);
}

export async function getSessionWithContext(sessionId: string): Promise<{
  session: PitchSession;
  executive: Executive;
  persona?: ExecutivePersona;
  image?: ExecutiveImage;
} | null> {
  const session = await getSessionById(sessionId);
  if (!session) return null;

  const [executive, persona, image] = await Promise.all([
    getExecutiveById(session.executiveId),
    getLatestPersona(session.executiveId),
    session.selectedImageId
      ? (async () => {
          const client = getClient();
          const { data, error } = await client
            .from("executive_images")
            .select("*")
            .eq("id", session.selectedImageId)
            .maybeSingle<ImageRow>();

          if (error) {
            throw new Error(`Failed to load selected image: ${error.message}`);
          }

          return data ? mapImage(data) : undefined;
        })()
      : Promise.resolve(undefined)
  ]);

  if (!executive) return null;

  return { session, executive, persona, image };
}

export async function findSessionIdByConversationId(
  conversationId: string
): Promise<string | undefined> {
  const client = getClient();

  const { data, error } = await client
    .from("session_events")
    .select("session_id,event_at,payload_json")
    .eq("event_type", "call_started")
    .order("event_at", { ascending: false })
    .limit(250);

  if (error) {
    throw new Error(`Failed to resolve session by conversation id: ${error.message}`);
  }

  const matched = (data as Array<{
    session_id: string;
    event_at: string;
    payload_json: Record<string, unknown>;
  }>).find((row) => row.payload_json?.conversationId === conversationId);

  return matched?.session_id;
}

export async function listCompletedSessionsWithScores(executiveId: string): Promise<Array<{
  sessionId: string;
  createdAt: string;
  scores: SessionReport["scores"];
}>> {
  const client = getClient();

  const { data, error } = await client
    .from("pitch_sessions")
    .select("id, created_at, session_reports!inner(scores_json)")
    .eq("executive_id", executiveId)
    .eq("status", "completed")
    .order("created_at", { ascending: true })
    .limit(20);

  if (error) {
    throw new Error(`Failed to list completed sessions with scores: ${error.message}`);
  }

  return (data ?? []).map((row: { id: string; created_at: string; session_reports: Array<{ scores_json: SessionReport["scores"] }> | { scores_json: SessionReport["scores"] } }) => {
    const report = Array.isArray(row.session_reports) ? row.session_reports[0] : row.session_reports;
    return {
      sessionId: row.id,
      createdAt: row.created_at,
      scores: report?.scores_json ?? { clarity: 0, persuasion: 0, evidenceDepth: 0, objectionHandling: 0, executiveReadiness: 0 }
    };
  });
}

export async function cleanupExpiredSessions(): Promise<{ deletedSessions: number }> {
  const client = getClient();

  const now = nowIso();
  const { data: candidates, error: listError } = await client
    .from("pitch_sessions")
    .select("id")
    .eq("is_pinned", false)
    .lte("expires_at", now);

  if (listError) {
    throw new Error(`Failed to list expired sessions: ${listError.message}`);
  }

  const ids = (candidates ?? []).map((row: { id: string }) => row.id);
  if (ids.length === 0) {
    return { deletedSessions: 0 };
  }

  const { error: deleteError } = await client
    .from("pitch_sessions")
    .delete()
    .in("id", ids);

  if (deleteError) {
    throw new Error(`Failed to delete expired sessions: ${deleteError.message}`);
  }

  return { deletedSessions: ids.length };
}

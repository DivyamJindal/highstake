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
import { readDb, withWriteLock } from "@/lib/store/db";
import { createId } from "@/lib/utils/id";
import { nowIso } from "@/lib/utils/time";

const DEFAULT_USER_ID = "local_user";
const RETENTION_DAYS = 30;

function addDays(iso: string, days: number): string {
  const date = new Date(iso);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function normalizeSession(session: PitchSession): PitchSession {
  return {
    ...session,
    isPinned: session.isPinned ?? false,
    expiresAt: session.expiresAt ?? addDays(session.createdAt, RETENTION_DAYS)
  };
}

function isSessionActive(session: PitchSession, now = new Date()): boolean {
  if (session.isPinned ?? false) return true;
  if (!session.expiresAt) return true;
  return new Date(session.expiresAt).getTime() > now.getTime();
}

export async function upsertExecutive(input: {
  name: string;
  company: string;
  linkedinUrl?: string;
}): Promise<Executive> {
  return withWriteLock(async (db) => {
    const existing = db.executives.find(
      (executive) =>
        executive.name.toLowerCase() === input.name.toLowerCase() &&
        executive.company.toLowerCase() === input.company.toLowerCase()
    );

    if (existing) {
      if (input.linkedinUrl && existing.linkedinUrl !== input.linkedinUrl) {
        existing.linkedinUrl = input.linkedinUrl;
      }
      return existing;
    }

    const executive: Executive = {
      id: createId("exec"),
      name: input.name,
      company: input.company,
      linkedinUrl: input.linkedinUrl,
      createdBy: DEFAULT_USER_ID,
      createdAt: nowIso()
    };

    db.executives.push(executive);
    return executive;
  });
}

export async function getExecutiveById(id: string): Promise<Executive | undefined> {
  const db = await readDb();
  return db.executives.find((executive) => executive.id === id);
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
  return withWriteLock(async (db) => {
    const currentUrls = new Set(
      db.sources
        .filter((source) => source.executiveId === input.executiveId)
        .map((source) => source.url)
    );

    const created: ExecutiveSource[] = [];

    for (const source of input.sources) {
      if (currentUrls.has(source.url)) continue;

      const row: ExecutiveSource = {
        id: createId("src"),
        executiveId: input.executiveId,
        url: source.url,
        sourceType: source.sourceType,
        title: source.title,
        status: "pending",
        metadata: {
          discoveredBy: source.provider === "manual" ? "manual" : "auto",
          qualityScore: source.qualityScore,
          trusted: source.trusted,
          provider: source.provider,
          profileImageUrl: source.profileImageUrl,
          sourceDomain: source.sourceDomain
        }
      };

      db.sources.push(row);
      created.push(row);
    }

    return created;
  });
}

export async function listSourcesForExecutive(executiveId: string): Promise<ExecutiveSource[]> {
  const db = await readDb();
  return db.sources.filter((source) => source.executiveId === executiveId);
}

export async function updateSource(
  sourceId: string,
  updater: (source: ExecutiveSource) => ExecutiveSource
): Promise<ExecutiveSource | undefined> {
  return withWriteLock(async (db) => {
    const index = db.sources.findIndex((source) => source.id === sourceId);
    if (index === -1) return undefined;

    const updated = updater(db.sources[index]);
    db.sources[index] = updated;
    return updated;
  });
}

export async function savePersona(input: {
  executiveId: string;
  profile: ExecutivePersona["profile"];
  confidence: number;
}): Promise<ExecutivePersona> {
  return withWriteLock(async (db) => {
    const latestVersion = db.personas
      .filter((persona) => persona.executiveId === input.executiveId)
      .map((persona) => persona.version)
      .sort((a, b) => b - a)[0];

    const persona: ExecutivePersona = {
      id: createId("persona"),
      executiveId: input.executiveId,
      version: (latestVersion ?? 0) + 1,
      profile: input.profile,
      confidence: input.confidence,
      generatedAt: nowIso()
    };

    db.personas.push(persona);
    return persona;
  });
}

export async function getLatestPersona(
  executiveId: string
): Promise<ExecutivePersona | undefined> {
  const db = await readDb();
  const personas = db.personas
    .filter((persona) => persona.executiveId === executiveId)
    .sort((a, b) => b.version - a.version);
  return personas[0];
}

export async function replaceExecutiveImages(input: {
  executiveId: string;
  images: Omit<ExecutiveImage, "id" | "executiveId">[];
}): Promise<ExecutiveImage[]> {
  return withWriteLock(async (db) => {
    db.images = db.images.filter((image) => image.executiveId !== input.executiveId);

    const created = input.images.map((image) => {
      const row: ExecutiveImage = {
        id: createId("img"),
        executiveId: input.executiveId,
        ...image
      };
      db.images.push(row);
      return row;
    });

    return created;
  });
}

export async function listImagesForExecutive(executiveId: string): Promise<ExecutiveImage[]> {
  const db = await readDb();
  return db.images.filter((image) => image.executiveId === executiveId);
}

export async function createSession(input: {
  executiveId: string;
  contextText: string;
  scenarioType?: string;
  userRole?: string;
  selectedImageId?: string;
  difficulty?: string;
}): Promise<PitchSession> {
  return withWriteLock(async (db) => {
    const persona = db.personas
      .filter((item) => item.executiveId === input.executiveId)
      .sort((a, b) => b.version - a.version)[0];

    const createdAt = nowIso();

    const session: PitchSession = {
      id: createId("sess"),
      userId: DEFAULT_USER_ID,
      executiveId: input.executiveId,
      contextText: input.contextText,
      status: "ready",
      scenarioType: input.scenarioType as PitchSession["scenarioType"],
      userRole: input.userRole,
      difficulty: (input.difficulty as PitchSession["difficulty"]) ?? "medium",
      selectedPersonaVersion: persona?.version,
      selectedImageId: input.selectedImageId,
      pressureLevel: 1,
      isPinned: false,
      expiresAt: addDays(createdAt, RETENTION_DAYS),
      createdAt,
      updatedAt: createdAt
    };

    db.sessions.push(session);
    return session;
  });
}

export async function listSessions(): Promise<PitchSession[]> {
  const db = await readDb();
  return db.sessions
    .map((session) => normalizeSession(session))
    .filter((session) => isSessionActive(session))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getSessionById(id: string): Promise<PitchSession | undefined> {
  const db = await readDb();
  const session = db.sessions.find((item) => item.id === id);
  if (!session) return undefined;
  const normalized = normalizeSession(session);
  return isSessionActive(normalized) ? normalized : undefined;
}

export async function updateSession(
  sessionId: string,
  updater: (session: PitchSession) => PitchSession
): Promise<PitchSession | undefined> {
  return withWriteLock(async (db) => {
    const index = db.sessions.findIndex((session) => session.id === sessionId);
    if (index === -1) return undefined;

    const updated = updater(normalizeSession(db.sessions[index]));
    updated.updatedAt = nowIso();
    db.sessions[index] = updated;
    return updated;
  });
}

export async function createEvent(input: {
  sessionId: string;
  eventType: SessionEvent["eventType"];
  payload: SessionEvent["payload"];
}): Promise<SessionEvent> {
  return withWriteLock(async (db) => {
    const event: SessionEvent = {
      id: createId("evt"),
      sessionId: input.sessionId,
      eventType: input.eventType,
      payload: input.payload,
      timestamp: nowIso()
    };
    db.events.push(event);
    return event;
  });
}

export async function listEventsForSession(sessionId: string): Promise<SessionEvent[]> {
  const db = await readDb();
  return db.events
    .filter((event) => event.sessionId === sessionId)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

export async function saveReport(input: Omit<SessionReport, "id" | "generatedAt">): Promise<SessionReport> {
  return withWriteLock(async (db) => {
    db.reports = db.reports.filter((report) => report.sessionId !== input.sessionId);

    const report: SessionReport = {
      id: createId("report"),
      generatedAt: nowIso(),
      ...input
    };

    db.reports.push(report);
    return report;
  });
}

export async function getReportBySessionId(
  sessionId: string
): Promise<SessionReport | undefined> {
  const db = await readDb();
  return db.reports.find((report) => report.sessionId === sessionId);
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
  return withWriteLock(async (db) => {
    const created: TranscriptSegment[] = [];

    for (const segment of input.segments) {
      const minuteBucket = Math.max(0, Math.floor(segment.startedAtMs / 60000));
      const normalizedText = segment.text.trim();
      if (!normalizedText) continue;

      const duplicate = db.transcriptSegments.find(
        (existing) =>
          existing.sessionId === input.sessionId &&
          existing.speaker === segment.speaker &&
          existing.startedAtMs === segment.startedAtMs &&
          existing.endedAtMs === segment.endedAtMs &&
          existing.text === normalizedText
      );

      if (duplicate) continue;

      const row: TranscriptSegment = {
        id: createId("seg"),
        sessionId: input.sessionId,
        source: input.source,
        speaker: segment.speaker,
        text: normalizedText,
        startedAtMs: Math.max(0, Math.round(segment.startedAtMs)),
        endedAtMs: Math.max(
          Math.max(0, Math.round(segment.startedAtMs)),
          Math.round(segment.endedAtMs)
        ),
        minuteBucket,
        createdAt: nowIso()
      };

      db.transcriptSegments.push(row);
      created.push(row);
    }

    return db.transcriptSegments
      .filter((segment) => segment.sessionId === input.sessionId)
      .sort((a, b) => a.startedAtMs - b.startedAtMs);
  });
}

export async function listTranscriptSegments(sessionId: string): Promise<TranscriptSegment[]> {
  const db = await readDb();
  return db.transcriptSegments
    .filter((segment) => segment.sessionId === sessionId)
    .sort((a, b) => a.startedAtMs - b.startedAtMs);
}

export async function saveSessionAnalytics(input: Omit<SessionAnalytics, "id" | "generatedAt">): Promise<SessionAnalytics> {
  return withWriteLock(async (db) => {
    db.analytics = db.analytics.filter((row) => row.sessionId !== input.sessionId);

    const row: SessionAnalytics = {
      id: createId("analytics"),
      generatedAt: nowIso(),
      ...input
    };

    db.analytics.push(row);
    return row;
  });
}

export async function getSessionAnalytics(sessionId: string): Promise<SessionAnalytics | undefined> {
  const db = await readDb();
  return db.analytics.find((row) => row.sessionId === sessionId);
}

export async function saveSessionSuggestion(input: Omit<SessionAiSuggestion, "id" | "createdAt">): Promise<SessionAiSuggestion> {
  return withWriteLock(async (db) => {
    const row: SessionAiSuggestion = {
      id: createId("suggestion"),
      createdAt: nowIso(),
      ...input
    };

    db.suggestions.push(row);
    return row;
  });
}

export async function listSessionSuggestions(sessionId: string): Promise<SessionAiSuggestion[]> {
  const db = await readDb();
  return db.suggestions
    .filter((row) => row.sessionId === sessionId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getExecutiveForSession(sessionId: string): Promise<Executive | undefined> {
  const db = await readDb();
  const session = db.sessions.find((item) => item.id === sessionId);
  if (!session) return undefined;
  return db.executives.find((executive) => executive.id === session.executiveId);
}

export async function getSessionWithContext(sessionId: string): Promise<{
  session: PitchSession;
  executive: Executive;
  persona?: ExecutivePersona;
  image?: ExecutiveImage;
} | null> {
  const db = await readDb();
  const session = db.sessions.find((item) => item.id === sessionId);
  if (!session) return null;
  const normalized = normalizeSession(session);
  if (!isSessionActive(normalized)) return null;

  const executive = db.executives.find((item) => item.id === session.executiveId);
  if (!executive) return null;

  const persona = db.personas
    .filter((item) => item.executiveId === executive.id)
    .sort((a, b) => b.version - a.version)[0];
  const image = db.images.find((item) => item.id === session.selectedImageId);

  return { session: normalized, executive, persona, image };
}

export async function findSessionIdByConversationId(
  conversationId: string
): Promise<string | undefined> {
  const db = await readDb();
  const matched = db.events
    .filter((event) => {
      if (event.eventType !== "call_started") return false;
      return event.payload.conversationId === conversationId;
    })
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];

  return matched?.sessionId;
}

export async function listCompletedSessionsWithScores(executiveId: string): Promise<Array<{
  sessionId: string;
  createdAt: string;
  scores: SessionReport["scores"];
}>> {
  const db = await readDb();

  const completedSessions = db.sessions
    .filter((s) => s.executiveId === executiveId && s.status === "completed")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, 20);

  const results: Array<{ sessionId: string; createdAt: string; scores: SessionReport["scores"] }> = [];

  for (const session of completedSessions) {
    const report = db.reports.find((r) => r.sessionId === session.id);
    if (report) {
      results.push({
        sessionId: session.id,
        createdAt: session.createdAt,
        scores: report.scores
      });
    }
  }

  return results;
}

export async function cleanupExpiredSessions(): Promise<{ deletedSessions: number }> {
  return withWriteLock(async (db) => {
    const activeSessionIds = new Set(
      db.sessions
        .map((session) => normalizeSession(session))
        .filter((session) => isSessionActive(session))
        .map((session) => session.id)
    );

    const before = db.sessions.length;
    db.sessions = db.sessions.filter((session) => activeSessionIds.has(session.id));
    db.events = db.events.filter((event) => activeSessionIds.has(event.sessionId));
    db.reports = db.reports.filter((report) => activeSessionIds.has(report.sessionId));
    db.transcriptSegments = db.transcriptSegments.filter((row) =>
      activeSessionIds.has(row.sessionId)
    );
    db.analytics = db.analytics.filter((row) => activeSessionIds.has(row.sessionId));
    db.suggestions = db.suggestions.filter((row) => activeSessionIds.has(row.sessionId));

    return { deletedSessions: before - db.sessions.length };
  });
}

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
import { hasSupabaseConfigured } from "@/lib/store/supabase-client";
import * as fileRepository from "@/lib/store/file-repository";
import * as supabaseRepository from "@/lib/store/supabase-repository";

function isSupabaseEnabled(): boolean {
  return hasSupabaseConfigured();
}

export async function upsertExecutive(input: {
  name: string;
  company: string;
  linkedinUrl?: string;
}): Promise<Executive> {
  if (isSupabaseEnabled()) return supabaseRepository.upsertExecutive(input);
  return fileRepository.upsertExecutive(input);
}

export async function getExecutiveById(id: string): Promise<Executive | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.getExecutiveById(id);
  return fileRepository.getExecutiveById(id);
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
  if (isSupabaseEnabled()) return supabaseRepository.addDiscoveredSources(input);
  return fileRepository.addDiscoveredSources(input);
}

export async function listSourcesForExecutive(executiveId: string): Promise<ExecutiveSource[]> {
  if (isSupabaseEnabled()) return supabaseRepository.listSourcesForExecutive(executiveId);
  return fileRepository.listSourcesForExecutive(executiveId);
}

export async function updateSource(
  sourceId: string,
  updater: (source: ExecutiveSource) => ExecutiveSource
): Promise<ExecutiveSource | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.updateSource(sourceId, updater);
  return fileRepository.updateSource(sourceId, updater);
}

export async function savePersona(input: {
  executiveId: string;
  profile: ExecutivePersona["profile"];
  confidence: number;
}): Promise<ExecutivePersona> {
  if (isSupabaseEnabled()) return supabaseRepository.savePersona(input);
  return fileRepository.savePersona(input);
}

export async function getLatestPersona(executiveId: string): Promise<ExecutivePersona | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.getLatestPersona(executiveId);
  return fileRepository.getLatestPersona(executiveId);
}

export async function replaceExecutiveImages(input: {
  executiveId: string;
  images: Omit<ExecutiveImage, "id" | "executiveId">[];
}): Promise<ExecutiveImage[]> {
  if (isSupabaseEnabled()) return supabaseRepository.replaceExecutiveImages(input);
  return fileRepository.replaceExecutiveImages(input);
}

export async function listImagesForExecutive(executiveId: string): Promise<ExecutiveImage[]> {
  if (isSupabaseEnabled()) return supabaseRepository.listImagesForExecutive(executiveId);
  return fileRepository.listImagesForExecutive(executiveId);
}

export async function createSession(input: {
  executiveId: string;
  contextText: string;
  scenarioType?: string;
  userRole?: string;
  selectedImageId?: string;
  difficulty?: string;
}): Promise<PitchSession> {
  if (isSupabaseEnabled()) return supabaseRepository.createSession(input);
  return fileRepository.createSession(input);
}

export async function listSessions(): Promise<PitchSession[]> {
  if (isSupabaseEnabled()) return supabaseRepository.listSessions();
  return fileRepository.listSessions();
}

export async function getSessionById(id: string): Promise<PitchSession | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.getSessionById(id);
  return fileRepository.getSessionById(id);
}

export async function updateSession(
  sessionId: string,
  updater: (session: PitchSession) => PitchSession
): Promise<PitchSession | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.updateSession(sessionId, updater);
  return fileRepository.updateSession(sessionId, updater);
}

export async function createEvent(input: {
  sessionId: string;
  eventType: SessionEvent["eventType"];
  payload: SessionEvent["payload"];
}): Promise<SessionEvent> {
  if (isSupabaseEnabled()) return supabaseRepository.createEvent(input);
  return fileRepository.createEvent(input);
}

export async function listEventsForSession(sessionId: string): Promise<SessionEvent[]> {
  if (isSupabaseEnabled()) return supabaseRepository.listEventsForSession(sessionId);
  return fileRepository.listEventsForSession(sessionId);
}

export async function saveReport(input: Omit<SessionReport, "id" | "generatedAt">): Promise<SessionReport> {
  if (isSupabaseEnabled()) return supabaseRepository.saveReport(input);
  return fileRepository.saveReport(input);
}

export async function getReportBySessionId(sessionId: string): Promise<SessionReport | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.getReportBySessionId(sessionId);
  return fileRepository.getReportBySessionId(sessionId);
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
  if (isSupabaseEnabled()) return supabaseRepository.saveTranscriptSegments(input);
  return fileRepository.saveTranscriptSegments(input);
}

export async function listTranscriptSegments(sessionId: string): Promise<TranscriptSegment[]> {
  if (isSupabaseEnabled()) return supabaseRepository.listTranscriptSegments(sessionId);
  return fileRepository.listTranscriptSegments(sessionId);
}

export async function saveSessionAnalytics(input: Omit<SessionAnalytics, "id" | "generatedAt">): Promise<SessionAnalytics> {
  if (isSupabaseEnabled()) return supabaseRepository.saveSessionAnalytics(input);
  return fileRepository.saveSessionAnalytics(input);
}

export async function getSessionAnalytics(sessionId: string): Promise<SessionAnalytics | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.getSessionAnalytics(sessionId);
  return fileRepository.getSessionAnalytics(sessionId);
}

export async function saveSessionSuggestion(input: Omit<SessionAiSuggestion, "id" | "createdAt">): Promise<SessionAiSuggestion> {
  if (isSupabaseEnabled()) return supabaseRepository.saveSessionSuggestion(input);
  return fileRepository.saveSessionSuggestion(input);
}

export async function listSessionSuggestions(sessionId: string): Promise<SessionAiSuggestion[]> {
  if (isSupabaseEnabled()) return supabaseRepository.listSessionSuggestions(sessionId);
  return fileRepository.listSessionSuggestions(sessionId);
}

export async function getExecutiveForSession(sessionId: string): Promise<Executive | undefined> {
  if (isSupabaseEnabled()) return supabaseRepository.getExecutiveForSession(sessionId);
  return fileRepository.getExecutiveForSession(sessionId);
}

export async function getSessionWithContext(sessionId: string): Promise<{
  session: PitchSession;
  executive: Executive;
  persona?: ExecutivePersona;
  image?: ExecutiveImage;
} | null> {
  if (isSupabaseEnabled()) return supabaseRepository.getSessionWithContext(sessionId);
  return fileRepository.getSessionWithContext(sessionId);
}

export async function findSessionIdByConversationId(
  conversationId: string
): Promise<string | undefined> {
  if (isSupabaseEnabled()) {
    return supabaseRepository.findSessionIdByConversationId(conversationId);
  }
  return fileRepository.findSessionIdByConversationId(conversationId);
}

export async function cleanupExpiredSessions(): Promise<{ deletedSessions: number }> {
  if (isSupabaseEnabled()) return supabaseRepository.cleanupExpiredSessions();
  return fileRepository.cleanupExpiredSessions();
}

export async function listCompletedSessionsWithScores(executiveId: string): Promise<Array<{
  sessionId: string;
  createdAt: string;
  scores: SessionReport["scores"];
}>> {
  if (isSupabaseEnabled()) return supabaseRepository.listCompletedSessionsWithScores(executiveId);
  return fileRepository.listCompletedSessionsWithScores(executiveId);
}

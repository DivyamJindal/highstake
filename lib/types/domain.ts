export type SourceType =
  | "linkedin"
  | "interview"
  | "article"
  | "talk"
  | "post"
  | "podcast"
  | "website"
  | "other";

export type SourceStatus = "pending" | "ingested" | "failed";

export interface Executive {
  id: string;
  name: string;
  company: string;
  linkedinUrl?: string;
  createdBy: string;
  createdAt: string;
}

export interface ExecutiveSource {
  id: string;
  executiveId: string;
  url: string;
  sourceType: SourceType;
  status: SourceStatus;
  title?: string;
  rawText?: string;
  metadata: {
    discoveredBy: "auto" | "manual";
    qualityScore: number;
    fetchedAt?: string;
    failureReason?: string;
    trusted?: boolean;
    provider?: string;
    profileImageUrl?: string;
    sourceDomain?: string;
    reasonCode?: string;
    extractor?: string;
    charsExtracted?: number;
    usedInPersona?: boolean;
    lastAttemptAt?: string;
    deferredStrategy?: string;
    skipReason?: string;
    duration?: number;
    quality?: "high" | "medium" | "low";
    speakerIdentified?: boolean;
    originalFilename?: string;
    fileType?: string;
    charCount?: number;
    sessionId?: string;
  };
}

export interface PersonaProfile {
  riskTolerance: "low" | "medium" | "high";
  strategicPriorities: string[];
  communicationStyle: "direct" | "analytical" | "collaborative";
  typicalObjections: string[];
  evidenceExpectations: string[];
  pressureTraits: string[];
  summary: string;
  citations: Array<{
    sourceId: string;
    snippet: string;
  }>;
  customContext?: string;
  calibration?: {
    degradedMode: boolean;
    evidenceScore: number;
    sourceCoverage: number;
    missingEvidenceReasons: string[];
  };
  vocabularyFingerprint?: {
    frequentPhrases: string[];
    formalityLevel: number;
    technicalDensity: number;
    sentenceComplexity: "simple" | "moderate" | "complex";
  };
  conversationPatterns?: {
    openingStyle: string;
    questioningStyle: string;
    redirectionTriggers: string[];
    closingPatterns: string[];
  };
  emotionalTriggers?: {
    positiveReactions: string[];
    negativeReactions: string[];
    neutralZones: string[];
  };
}

export interface ExecutivePersona {
  id: string;
  executiveId: string;
  version: number;
  confidence: number;
  generatedAt: string;
  profile: PersonaProfile;
}

export interface ExecutiveImage {
  id: string;
  executiveId: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  qualityScore: number;
  faceConfidence: number;
  isDefault: boolean;
  isTrusted?: boolean;
  provenanceLabel?: string;
}

export type Difficulty = "easy" | "medium" | "hard";

export type SessionStatus =
  | "draft"
  | "ready"
  | "running"
  | "completed"
  | "failed";

export type ScenarioType = "board_investor" | "sales_pitch" | "internal_proposal";

export interface PitchSession {
  id: string;
  userId: string;
  executiveId: string;
  contextText: string;
  status: SessionStatus;
  scenarioType?: ScenarioType;
  userRole?: string;
  difficulty?: Difficulty;
  selectedPersonaVersion?: number;
  selectedImageId?: string;
  pressureLevel: number;
  isPinned: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export type EventType =
  | "user_turn"
  | "ai_turn"
  | "interrupt"
  | "pressure_level_changed"
  | "call_started"
  | "call_ended"
  | "call_transcript_imported"
  | "suggestions_generated"
  | "source_pipeline_run"
  | "persona_regenerated"
  | "tavus_byok_used"
  | "linkedin_blocked";

export interface SessionEvent {
  id: string;
  sessionId: string;
  eventType: EventType;
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface SessionReport {
  id: string;
  sessionId: string;
  generatedAt: string;
  scores: {
    clarity: number;
    persuasion: number;
    evidenceDepth: number;
    objectionHandling: number;
    executiveReadiness: number;
  };
  findings: {
    strengths: string[];
    vulnerabilities: string[];
    missingEvidence: string[];
    blindSpots: string[];
  };
  recommendations: string[];
  explainability?: {
    method: string;
    factors: Array<{
      metric: string;
      value: number;
      impact: string;
      rationale: string;
    }>;
    notes?: string[];
  };
  confidence?: {
    persona: number;
    transcript: number;
    sourceCoverage: number;
    overall: number;
  };
  generatedBy?: {
    scoringModel: string;
    suggestionModel?: string;
  };
  chartRefs?: {
    analyticsId?: string;
    suggestionIds?: string[];
  };
  annotations?: TranscriptAnnotation[];
  playbook?: Playbook;
  scoreRationales?: ScoreRationale[];
}

export interface TranscriptSegment {
  id: string;
  sessionId: string;
  source: "tavus_webhook" | "tavus_transcript" | "manual" | "derived" | "browser_speech";
  speaker: "user" | "assistant";
  text: string;
  startedAtMs: number;
  endedAtMs: number;
  minuteBucket: number;
  createdAt: string;
}

export interface SessionAnalytics {
  id: string;
  sessionId: string;
  generatedAt: string;
  metrics: {
    talkTimeUserSec: number;
    talkTimeAssistantSec: number;
    interruptionCount: number;
    quantifiedCoverage: number;
    objectionCategoryCounts: Record<string, number>;
  };
  series: {
    pressureOverTime: Array<{ minute: number; pressureLevel: number }>;
    scoreTrend: Array<{
      minute: number;
      clarity: number;
      persuasion: number;
      evidenceDepth: number;
      objectionHandling: number;
      executiveReadiness: number;
    }>;
    objectionCategories: Array<{ category: string; count: number }>;
    talkTimeSplit: Array<{ speaker: "user" | "assistant"; seconds: number }>;
    interruptionHeatmap: Array<{ minute: number; count: number }>;
    evidenceCoverageRadar: Array<{ axis: string; value: number }>;
  };
}

export interface SessionAiSuggestion {
  id: string;
  sessionId: string;
  provider: "gemini" | "heuristic";
  model: string;
  variantLabel: string;
  summary: string;
  suggestions: {
    openingRewrite: string;
    objectionPlaybook: string[];
    missingEvidenceActions: string[];
    nextRehearsalDrills: string[];
  };
  createdAt: string;
}

export type AnnotationType = "strength" | "weakness" | "opportunity";

export interface TranscriptAnnotation {
  segmentId: string;
  type: AnnotationType;
  label: string;
  explanation: string;
  timestampMs: number;
}

export interface PlaybookRewrite {
  originalQuote: string;
  weakness: string;
  alternative: string;
  segmentId?: string;
}

export interface Playbook {
  rewrites: PlaybookRewrite[];
  talkingPoints: string[];
  strategy: string;
  executiveName: string;
  generatedBy: "gemini" | "heuristic";
}

export interface ScoreRationale {
  dimension: string;
  score: number;
  rationale: string;
}

export interface DatabaseModel {
  executives: Executive[];
  sources: ExecutiveSource[];
  personas: ExecutivePersona[];
  images: ExecutiveImage[];
  sessions: PitchSession[];
  events: SessionEvent[];
  reports: SessionReport[];
  transcriptSegments: TranscriptSegment[];
  analytics: SessionAnalytics[];
  suggestions: SessionAiSuggestion[];
}

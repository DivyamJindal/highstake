import { generateSessionAnalytics } from "@/lib/services/analytics";
import { generateAnnotations } from "@/lib/services/annotations";
import { generatePlaybook } from "@/lib/services/playbook";
import { generateReport, generateScoreRationales } from "@/lib/services/scoring";
import { deriveRawTranscriptFromEvents } from "@/lib/services/transcript";
import {
  getReportBySessionId,
  getSessionAnalytics,
  listCompletedSessionsWithScores,
  listEventsForSession,
  listTranscriptSegments,
  saveReport,
  saveSessionAnalytics,
  saveTranscriptSegments,
  updateSession
} from "@/lib/store/repository";
import { Executive, ExecutivePersona, PitchSession, SessionAnalytics, SessionReport, TranscriptSegment } from "@/lib/types/domain";

export async function ensureSessionArtifacts(input: {
  session: PitchSession;
  executive: Executive;
  persona?: ExecutivePersona;
}): Promise<{
  events: Awaited<ReturnType<typeof listEventsForSession>>;
  transcriptSegments: TranscriptSegment[];
  report: SessionReport;
  analytics: SessionAnalytics;
  progressData: Array<{ sessionId: string; createdAt: string; scores: SessionReport["scores"] }>;
}> {
  const events = await listEventsForSession(input.session.id);

  let transcriptSegments = await listTranscriptSegments(input.session.id);
  if (transcriptSegments.length === 0) {
    const derived = deriveRawTranscriptFromEvents(events);
    if (derived.length > 0) {
      transcriptSegments = await saveTranscriptSegments({
        sessionId: input.session.id,
        source: "derived",
        segments: derived
      });
    }
  }

  let report = await getReportBySessionId(input.session.id);
  const shouldRefreshReport =
    !report ||
    !report.explainability ||
    !report.confidence ||
    !report.generatedBy;

  if (shouldRefreshReport) {
    const payload = generateReport({
      session: input.session,
      events,
      persona: input.persona
    });
    report = await saveReport(payload);
  }
  if (!report) {
    throw new Error("Failed to generate session report artifacts");
  }

  let analytics = await getSessionAnalytics(input.session.id);
  const currentTotalTalkTime = transcriptSegments.reduce(
    (sum, seg) => sum + (seg.endedAtMs - seg.startedAtMs) / 1000,
    0
  );
  const storedTotalTalkTime = analytics
    ? analytics.metrics.talkTimeUserSec + analytics.metrics.talkTimeAssistantSec
    : 0;
  const shouldRefreshAnalytics =
    !analytics ||
    (storedTotalTalkTime === 0 && transcriptSegments.length > 0) ||
    (transcriptSegments.length > 0 && Math.abs(currentTotalTalkTime - storedTotalTalkTime) > 2);

  if (shouldRefreshAnalytics) {
    const payload = generateSessionAnalytics({
      session: input.session,
      events,
      report,
      transcriptSegments
    });
    analytics = await saveSessionAnalytics(payload);
  }
  if (!analytics) {
    throw new Error("Failed to generate session analytics artifacts");
  }

  // --- Phase 4: Generate annotations, playbook, and score rationales ---
  let needsSave = false;

  const userSegmentCount = transcriptSegments.filter((s) => s.speaker === "user").length;
  const hasMinimumTranscript = userSegmentCount >= 3;

  // Annotations
  if (!report.annotations || report.annotations.length === 0) {
    if (hasMinimumTranscript) {
      report.annotations = await generateAnnotations({
        segments: transcriptSegments,
        persona: input.persona?.profile,
        scores: report.scores,
        executiveName: input.executive.name
      });
    } else {
      report.annotations = [];
    }
    needsSave = true;
  }

  // Playbook
  if (!report.playbook) {
    if (hasMinimumTranscript) {
      report.playbook = await generatePlaybook({
        executive: input.executive,
        session: input.session,
        persona: input.persona,
        report,
        segments: transcriptSegments
      });
    }
    // If not enough transcript, leave playbook undefined
    needsSave = true;
  }

  // Score rationales (always generated since scores are always computed)
  if (!report.scoreRationales || report.scoreRationales.length === 0) {
    report.scoreRationales = generateScoreRationales({
      scores: report.scores,
      explainability: report.explainability,
      findings: report.findings,
      persona: input.persona
    });
    needsSave = true;
  }

  // Save if any new artifacts were generated, also update chartRefs
  const missingChartRef = !report.chartRefs?.analyticsId;
  if (needsSave || missingChartRef || report.chartRefs?.analyticsId !== analytics.id) {
    report = await saveReport({
      sessionId: input.session.id,
      scores: report.scores,
      findings: report.findings,
      recommendations: report.recommendations,
      explainability: report.explainability,
      confidence: report.confidence,
      generatedBy: report.generatedBy,
      chartRefs: {
        ...(report.chartRefs ?? {}),
        analyticsId: analytics.id
      },
      annotations: report.annotations,
      playbook: report.playbook,
      scoreRationales: report.scoreRationales
    });
  }

  if (input.session.status !== "completed") {
    await updateSession(input.session.id, (current) => ({
      ...current,
      status: "completed"
    }));
  }

  // Cross-session progress data
  const progressData = await listCompletedSessionsWithScores(input.session.executiveId);

  return { events, transcriptSegments, report, analytics, progressData };
}

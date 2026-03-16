import { PitchSession, SessionAnalytics, SessionEvent, SessionReport, TranscriptSegment } from "@/lib/types/domain";
import { containsQuantSignal } from "@/lib/utils/text";

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function minuteFromEvent(event: SessionEvent, sessionCreatedAt: string): number {
  const base = Date.parse(sessionCreatedAt);
  const at = Date.parse(event.timestamp);
  if (Number.isNaN(base) || Number.isNaN(at)) return 0;
  return Math.max(0, Math.floor((at - base) / 60000));
}

function categorizeObjection(text: string): string {
  const normalized = text.toLowerCase();
  if (/(roi|payback|return|capital|cost)/.test(normalized)) return "ROI / Capital";
  if (/(risk|compliance|governance|regulat|security)/.test(normalized)) return "Risk / Governance";
  if (/(timeline|milestone|quarter|deadline|cadence)/.test(normalized)) return "Timeline";
  if (/(owner|execution|rollout|adoption|team)/.test(normalized)) return "Execution / Adoption";
  return "Other";
}

export function generateSessionAnalytics(input: {
  session: PitchSession;
  events: SessionEvent[];
  report: Omit<SessionReport, "id" | "generatedAt"> | SessionReport;
  transcriptSegments: TranscriptSegment[];
}): Omit<SessionAnalytics, "id" | "generatedAt"> {
  const segments = input.transcriptSegments
    .slice()
    .sort((a, b) => a.startedAtMs - b.startedAtMs);
  const maxMinute = Math.max(
    0,
    ...segments.map((segment) => segment.minuteBucket),
    ...input.events.map((event) => minuteFromEvent(event, input.session.createdAt))
  );

  const userSegments = segments.filter((segment) => segment.speaker === "user");
  const assistantSegments = segments.filter((segment) => segment.speaker === "assistant");
  const userTalkTimeSec = userSegments.reduce(
    (sum, segment) => sum + (segment.endedAtMs - segment.startedAtMs) / 1000,
    0
  );
  const assistantTalkTimeSec = assistantSegments.reduce(
    (sum, segment) => sum + (segment.endedAtMs - segment.startedAtMs) / 1000,
    0
  );

  const interruptionEvents = input.events.filter((event) => event.eventType === "interrupt");
  const interruptionCount = interruptionEvents.length;
  const quantifiedCount = userSegments.filter((segment) => containsQuantSignal(segment.text)).length;
  const quantifiedCoverage = userSegments.length
    ? Math.round((quantifiedCount / userSegments.length) * 100)
    : 0;

  const objectionCategoryCounts: Record<string, number> = {};
  for (const segment of assistantSegments) {
    const category = categorizeObjection(segment.text);
    objectionCategoryCounts[category] = (objectionCategoryCounts[category] ?? 0) + 1;
  }

  const pressureChanges = input.events
    .filter((event) => event.eventType === "pressure_level_changed")
    .map((event) => {
      const level = Number(event.payload.level ?? input.session.pressureLevel);
      return {
        minute: minuteFromEvent(event, input.session.createdAt),
        level: Number.isNaN(level) ? input.session.pressureLevel : level
      };
    })
    .sort((a, b) => a.minute - b.minute);

  const pressureOverTime: Array<{ minute: number; pressureLevel: number }> = [];
  let pressureCursor = pressureChanges[0]?.level ?? 1;

  for (let minute = 0; minute <= maxMinute; minute += 1) {
    for (const change of pressureChanges) {
      if (change.minute <= minute) {
        pressureCursor = change.level;
      }
    }
    pressureOverTime.push({
      minute,
      pressureLevel: Math.max(1, Math.min(5, pressureCursor))
    });
  }

  const interruptionsByMinute = new Map<number, number>();
  for (const event of interruptionEvents) {
    const minute = minuteFromEvent(event, input.session.createdAt);
    interruptionsByMinute.set(minute, (interruptionsByMinute.get(minute) ?? 0) + 1);
  }

  const scoreTrend: SessionAnalytics["series"]["scoreTrend"] = [];
  for (let minute = 0; minute <= maxMinute; minute += 1) {
    const minuteSegments = userSegments.filter((segment) => segment.minuteBucket === minute);
    const minuteQuantified = minuteSegments.filter((segment) => containsQuantSignal(segment.text)).length;
    const minuteQuantRatio = minuteSegments.length
      ? minuteQuantified / minuteSegments.length
      : 0;
    const minuteInterrupts = interruptionsByMinute.get(minute) ?? 0;
    const pressure = pressureOverTime[minute]?.pressureLevel ?? 1;

    const clarity = clampScore(
      input.report.scores.clarity - minuteInterrupts * 8 + minuteQuantRatio * 9 - (pressure - 1)
    );
    const persuasion = clampScore(
      input.report.scores.persuasion + minuteQuantRatio * 12 - minuteInterrupts * 5
    );
    const evidenceDepth = clampScore(
      input.report.scores.evidenceDepth + minuteQuantRatio * 18 - minuteInterrupts * 3
    );
    const objectionHandling = clampScore(
      input.report.scores.objectionHandling - minuteInterrupts * 7 + minuteQuantRatio * 8
    );
    const executiveReadiness = clampScore(
      clarity * 0.25 +
        persuasion * 0.3 +
        evidenceDepth * 0.2 +
        objectionHandling * 0.25
    );

    scoreTrend.push({
      minute,
      clarity,
      persuasion,
      evidenceDepth,
      objectionHandling,
      executiveReadiness
    });
  }

  const objectionCategories = Object.entries(objectionCategoryCounts)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const interruptionHeatmap = Array.from({ length: maxMinute + 1 }, (_, minute) => ({
    minute,
    count: interruptionsByMinute.get(minute) ?? 0
  }));

  const talkTimeSplit: SessionAnalytics["series"]["talkTimeSplit"] = [
    { speaker: "user", seconds: Math.round(userTalkTimeSec) },
    { speaker: "assistant", seconds: Math.round(assistantTalkTimeSec) }
  ];

  const evidenceCoverageRadar: SessionAnalytics["series"]["evidenceCoverageRadar"] = [
    { axis: "Clarity", value: input.report.scores.clarity },
    { axis: "Persuasion", value: input.report.scores.persuasion },
    { axis: "Evidence Depth", value: input.report.scores.evidenceDepth },
    { axis: "Objection Handling", value: input.report.scores.objectionHandling },
    { axis: "Quantified Evidence", value: quantifiedCoverage }
  ];

  return {
    sessionId: input.session.id,
    metrics: {
      talkTimeUserSec: Math.round(userTalkTimeSec),
      talkTimeAssistantSec: Math.round(assistantTalkTimeSec),
      interruptionCount,
      quantifiedCoverage,
      objectionCategoryCounts
    },
    series: {
      pressureOverTime,
      scoreTrend,
      objectionCategories,
      talkTimeSplit,
      interruptionHeatmap,
      evidenceCoverageRadar
    }
  };
}

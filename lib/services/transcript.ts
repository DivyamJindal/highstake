import { SessionEvent, TranscriptSegment } from "@/lib/types/domain";

export interface RawTranscriptSegment {
  speaker: TranscriptSegment["speaker"];
  text: string;
  startedAtMs: number;
  endedAtMs: number;
}

export interface MinuteTranscriptBucket {
  minute: number;
  startMs: number;
  endMs: number;
  label: string;
  summary: string;
  segments: TranscriptSegment[];
}

function estimateDurationMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const estimated = words * 320;
  return Math.max(900, Math.min(12000, estimated));
}

function asTimestamp(value: string): number | null {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export function deriveRawTranscriptFromEvents(events: SessionEvent[]): RawTranscriptSegment[] {
  const turns = events.filter(
    (event) =>
      (event.eventType === "user_turn" || event.eventType === "ai_turn") &&
      typeof event.payload.text === "string" &&
      String(event.payload.text).trim().length > 0
  );

  if (turns.length === 0) return [];

  const firstTimestamp = asTimestamp(turns[0].timestamp);
  let cursorMs = 0;

  return turns.map((event) => {
    const text = String(event.payload.text).trim();
    const speaker: TranscriptSegment["speaker"] =
      event.eventType === "user_turn" ? "user" : "assistant";
    const estimatedDuration = estimateDurationMs(text);
    const eventTimestamp = asTimestamp(event.timestamp);
    const relativeStartMs =
      firstTimestamp !== null && eventTimestamp !== null
        ? Math.max(0, eventTimestamp - firstTimestamp)
        : cursorMs;
    const startedAtMs = Math.max(cursorMs, relativeStartMs);
    const endedAtMs = startedAtMs + estimatedDuration;
    cursorMs = endedAtMs + 220;

    return {
      speaker,
      text,
      startedAtMs,
      endedAtMs
    };
  });
}

export function toMinuteBuckets(segments: TranscriptSegment[]): MinuteTranscriptBucket[] {
  const byMinute = new Map<number, TranscriptSegment[]>();

  for (const segment of segments) {
    const minute = Math.max(0, segment.minuteBucket ?? Math.floor(segment.startedAtMs / 60000));
    const current = byMinute.get(minute) ?? [];
    current.push(segment);
    byMinute.set(minute, current);
  }

  const minutes = [...byMinute.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([minute, items]) => {
      const sorted = items.slice().sort((a, b) => a.startedAtMs - b.startedAtMs);
      const userTurns = sorted.filter((segment) => segment.speaker === "user");
      const assistantTurns = sorted.filter((segment) => segment.speaker === "assistant");

      const userTopic = userTurns[0]?.text.slice(0, 80) ?? "No presenter input captured.";
      const assistantPushback =
        assistantTurns[0]?.text.slice(0, 80) ?? "No executive challenge captured.";

      return {
        minute,
        startMs: minute * 60000,
        endMs: minute * 60000 + 59999,
        label: `Minute ${minute + 1}`,
        summary: `Presenter: ${userTopic}${userTopic.endsWith(".") ? "" : "."} Executive: ${assistantPushback}${assistantPushback.endsWith(".") ? "" : "."}`,
        segments: sorted
      };
    });

  return minutes;
}

export function formatClockFromMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

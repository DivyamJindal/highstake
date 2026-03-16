import { describe, expect, it } from "vitest";
import { generateReport } from "@/lib/services/scoring";
import { PitchSession, SessionEvent } from "@/lib/types/domain";

const session: PitchSession = {
  id: "sess_1",
  userId: "u_1",
  executiveId: "exec_1",
  contextText: "Pitching enterprise AI rollout",
  status: "running",
  pressureLevel: 2,
  isPinned: false,
  expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

describe("generateReport", () => {
  it("returns scores in expected bounds", () => {
    const events: SessionEvent[] = [
      {
        id: "evt_1",
        sessionId: session.id,
        eventType: "user_turn",
        payload: { text: "We project $4M savings in 9 months." },
        timestamp: new Date().toISOString()
      },
      {
        id: "evt_2",
        sessionId: session.id,
        eventType: "interrupt",
        payload: { text: "Be specific." },
        timestamp: new Date().toISOString()
      }
    ];

    const report = generateReport({ session, events });

    expect(report.scores.executiveReadiness).toBeGreaterThanOrEqual(0);
    expect(report.scores.executiveReadiness).toBeLessThanOrEqual(100);
    expect(report.recommendations.length).toBeGreaterThan(0);
  });
});

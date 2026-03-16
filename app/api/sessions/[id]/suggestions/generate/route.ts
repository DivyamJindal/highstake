import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSessionArtifacts } from "@/lib/services/reporting";
import { generateAiSuggestions } from "@/lib/services/suggestions";
import { toMinuteBuckets } from "@/lib/services/transcript";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  createEvent,
  getSessionWithContext,
  listSessionSuggestions,
  saveReport,
  saveSessionSuggestion
} from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

const requestSchema = z.object({
  variantLabel: z.string().min(3).max(100).optional()
});

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const sessionContext = await getSessionWithContext(id);
  if (!sessionContext) return notFound("Session not found");

  const body = await request.json().catch(() => ({}));
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid suggestions payload", parsed.error.flatten());
  }

  const { transcriptSegments, report, analytics } = await ensureSessionArtifacts({
    session: sessionContext.session,
    executive: sessionContext.executive,
    persona: sessionContext.persona
  });

  const minuteSummaries = toMinuteBuckets(transcriptSegments).map(
    (bucket) => `${bucket.label}: ${bucket.summary}`
  );

  const generated = await generateAiSuggestions({
    executive: sessionContext.executive,
    session: sessionContext.session,
    persona: sessionContext.persona,
    report,
    analytics,
    minuteSummaries
  });

  const suggestion = await saveSessionSuggestion({
    ...generated,
    variantLabel: parsed.data.variantLabel ?? generated.variantLabel
  });

  await createEvent({
    sessionId: id,
    eventType: "suggestions_generated",
    payload: {
      suggestionId: suggestion.id,
      provider: suggestion.provider,
      model: suggestion.model
    }
  });

  const prior = await listSessionSuggestions(id);
  const suggestionIds = prior.map((row) => row.id);

  await saveReport({
    sessionId: report.sessionId,
    scores: report.scores,
    findings: report.findings,
    recommendations: report.recommendations,
    explainability: report.explainability,
    confidence: report.confidence,
    generatedBy: report.generatedBy,
    chartRefs: {
      ...(report.chartRefs ?? {}),
      analyticsId: analytics.id,
      suggestionIds
    }
  });

  return NextResponse.json({
    suggestion,
    provider: suggestion.provider,
    model: suggestion.model
  });
}

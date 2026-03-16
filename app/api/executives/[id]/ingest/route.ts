import { NextResponse } from "next/server";
import { ingestSchema } from "@/lib/types/api";
import { badRequest, notFound } from "@/lib/utils/http";
import { ingestExecutiveSources } from "@/lib/services/ingestion";
import { getExecutiveById } from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const executive = await getExecutiveById(id);

  if (!executive) {
    return notFound("Executive not found");
  }

  const payload = await request.json().catch(() => null);
  const parsed = ingestSchema.safeParse(payload ?? {});

  if (!parsed.success) {
    return badRequest("Invalid request payload", parsed.error.flatten());
  }

  const result = await ingestExecutiveSources({
    executiveId: id,
    maxPages: parsed.data.maxPages
  });

  const failureReasonCounts = result.failedSources.reduce<Record<string, number>>(
    (counts, failure) => {
      counts[failure.reasonCode] = (counts[failure.reasonCode] ?? 0) + 1;
      return counts;
    },
    {}
  );

  return NextResponse.json({
    jobId: `ingest_${id}`,
    status: "completed",
    ...result,
    failureReasonCounts,
    blockedLinkedIn: Object.keys(failureReasonCounts).some((code) =>
      code.startsWith("linkedin_")
    )
  });
}

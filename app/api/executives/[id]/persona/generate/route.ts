import { NextResponse } from "next/server";
import { z } from "zod";
import { notFound } from "@/lib/utils/http";
import {
  getExecutiveById,
  listSourcesForExecutive,
  savePersona,
  updateSource
} from "@/lib/store/repository";
import { synthesizePersonaProfile } from "@/lib/services/persona";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };
const requestSchema = z.object({
  customContext: z.string().min(6).max(1200).optional().or(z.literal(""))
});

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const executive = await getExecutiveById(id);

  if (!executive) {
    return notFound("Executive not found");
  }

  const payload = await request.json().catch(() => ({}));
  const parsed = requestSchema.safeParse(payload);
  const customContext =
    parsed.success && parsed.data.customContext
      ? parsed.data.customContext.trim()
      : undefined;

  const sources = await listSourcesForExecutive(id);
  const built = await synthesizePersonaProfile({ executive, sources });
  const profile = customContext
    ? {
        ...built.profile,
        customContext
      }
    : built.profile;

  const persona = await savePersona({
    executiveId: id,
    profile,
    confidence: built.confidence
  });

  const usedSourceIds = new Set(profile.citations.map((citation) => citation.sourceId));
  await Promise.all(
    sources.map(async (source) => {
      await updateSource(source.id, (current) => ({
        ...current,
        metadata: {
          ...current.metadata,
          usedInPersona: usedSourceIds.has(current.id)
        }
      }));
    })
  );

  const responseBody: Record<string, unknown> = {
    executiveId: id,
    personaVersion: persona.version,
    profileSummary: profile.summary,
    profile,
    confidence: built.confidence,
    confidenceLevel: built.evidence.confidenceLevel,
    modelVersion: built.modelVersion,
    evidence: built.evidence
  };

  // Low confidence: include message prompting user to upload context
  if (built.evidence.confidenceLevel === "low") {
    responseBody.lowConfidenceMessage =
      "Limited public data found for this executive. Upload your own notes, meeting transcripts, or other context to improve persona fidelity.";
  }

  // Degraded mode: include missing evidence reasons
  if (built.evidence.degradedMode) {
    responseBody.missingEvidenceReasons = built.evidence.missingEvidenceReasons;
  }

  return NextResponse.json(responseBody);
}

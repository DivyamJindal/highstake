import { NextResponse } from "next/server";
import { patchPersonaSchema } from "@/lib/types/api";
import { badRequest, notFound } from "@/lib/utils/http";
import {
  getExecutiveById,
  getLatestPersona,
  listSourcesForExecutive,
  savePersona
} from "@/lib/store/repository";
import { synthesizePersonaProfile } from "@/lib/services/persona";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const executive = await getExecutiveById(id);
  if (!executive) return notFound("Executive not found");

  const [persona, sources] = await Promise.all([
    getLatestPersona(id),
    listSourcesForExecutive(id)
  ]);

  if (!persona) {
    const fallback = await synthesizePersonaProfile({ executive, sources });
    return NextResponse.json({
      executiveId: id,
      persona: null,
      fallback: {
        profile: fallback.profile,
        confidence: fallback.confidence,
        evidence: fallback.evidence
      }
    });
  }

  return NextResponse.json({
    executiveId: id,
    persona
  });
}

export async function PATCH(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const executive = await getExecutiveById(id);
  if (!executive) return notFound("Executive not found");

  const body = await request.json().catch(() => null);
  const parsed = patchPersonaSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid persona patch payload", parsed.error.flatten());
  }

  const [existing, sources] = await Promise.all([
    getLatestPersona(id),
    listSourcesForExecutive(id)
  ]);

  const fallback = await synthesizePersonaProfile({ executive, sources });
  const baseProfile = existing?.profile ?? fallback.profile;
  const customContext =
    parsed.data.customContext === ""
      ? undefined
      : parsed.data.customContext ?? baseProfile.customContext;

  const profile = {
    ...baseProfile,
    ...parsed.data,
    customContext
  };

  const confidence =
    parsed.data.confidence ??
    existing?.confidence ??
    fallback.confidence;

  const saved = await savePersona({
    executiveId: id,
    profile,
    confidence
  });

  return NextResponse.json({
    executiveId: id,
    personaVersion: saved.version,
    persona: saved
  });
}

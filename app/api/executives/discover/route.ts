import { NextResponse } from "next/server";
import { discoverExecutiveSchema } from "@/lib/types/api";
import { badRequest } from "@/lib/utils/http";
import { discoverExecutiveSourcesWithDiagnostics } from "@/lib/services/discovery";
import {
  addDiscoveredSources,
  listSourcesForExecutive,
  upsertExecutive
} from "@/lib/store/repository";

export const runtime = "nodejs";

function coerceLinkedinUrl(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const rawPayload = (await request.json().catch(() => null)) as
    | Record<string, unknown>
    | null;
  const payload = rawPayload
    ? {
        ...rawPayload,
        linkedinUrl: coerceLinkedinUrl(rawPayload.linkedinUrl) ?? ""
      }
    : null;
  const parsed = discoverExecutiveSchema.safeParse(payload);

  if (!parsed.success) {
    return badRequest("Invalid request payload", parsed.error.flatten());
  }

  const executive = await upsertExecutive({
    name: parsed.data.name,
    company: parsed.data.company,
    linkedinUrl: parsed.data.linkedinUrl || undefined
  });

  const discovered = await discoverExecutiveSourcesWithDiagnostics({
    name: executive.name,
    company: executive.company,
    linkedinUrl: executive.linkedinUrl
  });

  await addDiscoveredSources({
    executiveId: executive.id,
    sources: discovered.sources.map((source) => ({
      url: source.url,
      sourceType: source.sourceType,
      title: source.title,
      qualityScore: source.qualityScore,
      trusted: source.trusted,
      provider: source.provider,
      sourceDomain: source.sourceDomain,
      profileImageUrl: source.profileImageUrl
    }))
  });

  const persistedSources = await listSourcesForExecutive(executive.id);
  const ranked = persistedSources
    .slice()
    .sort((a, b) => b.metadata.qualityScore - a.metadata.qualityScore);

  return NextResponse.json({
    executiveId: executive.id,
    discoveredSources: ranked,
    diagnostics: discovered.diagnostics
  });
}

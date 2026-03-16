import { NextResponse } from "next/server";
import { notFound } from "@/lib/utils/http";
import { getExecutiveById, listSourcesForExecutive } from "@/lib/store/repository";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

function canonicalizeSourceUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.hostname = hostname === "in.linkedin.com" ? "linkedin.com" : hostname;
    url.hash = "";
    if (url.pathname !== "/") {
      url.pathname = url.pathname.replace(/\/+$/, "");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function statusScore(status: "pending" | "ingested" | "failed"): number {
  if (status === "ingested") return 3;
  if (status === "pending") return 2;
  return 1;
}

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  const executive = await getExecutiveById(id);
  if (!executive) return notFound("Executive not found");

  const sources = await listSourcesForExecutive(id);
  const deduped = new Map<string, (typeof sources)[number]>();
  for (const source of sources) {
    const key = canonicalizeSourceUrl(source.url);
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, source);
      continue;
    }

    const existingRank =
      statusScore(existing.status) * 10 + existing.metadata.qualityScore;
    const nextRank = statusScore(source.status) * 10 + source.metadata.qualityScore;
    if (nextRank > existingRank) {
      deduped.set(key, source);
    }
  }

  const ranked = [...deduped.values()].sort(
    (a, b) =>
      statusScore(b.status) * 10 +
      b.metadata.qualityScore -
      (statusScore(a.status) * 10 + a.metadata.qualityScore)
  );

  const summary = {
    pending: ranked.filter((source) => source.status === "pending").length,
    ingested: ranked.filter((source) => source.status === "ingested").length,
    failed: ranked.filter((source) => source.status === "failed").length,
    trusted: ranked.filter((source) => source.metadata.trusted).length,
    citedInPersona: ranked.filter((source) => source.metadata.usedInPersona).length
  };

  return NextResponse.json({
    executiveId: id,
    sourceCount: ranked.length,
    summary,
    sources: ranked
  });
}

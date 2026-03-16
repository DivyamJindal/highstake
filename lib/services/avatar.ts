import { ExecutiveSource } from "@/lib/types/domain";

interface ImageCandidate {
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  qualityScore: number;
  faceConfidence: number;
  isDefault: boolean;
  isTrusted?: boolean;
  provenanceLabel?: string;
}

const DEFAULT_AVATAR = "/default-avatar.svg";
const TRUSTED_SOURCE_PATTERNS = [
  /linkedin\.com/i,
  /wikipedia\.org/i,
  /youtube\.com/i,
  /ted\.com/i,
  /forbes\.com/i,
  /fortune\.com/i,
  /ft\.com/i,
  /wsj\.com/i
];

function isLinkedInProfileUrl(url: string): boolean {
  return /linkedin\.com\/in\//i.test(url);
}

function extractOgImage(html: string): string | null {
  const og = html.match(/<meta[^>]*(property|name)=["']og:image["'][^>]*content=["']([^"']+)["'][^>]*>/i);
  if (og?.[2]) return og[2];

  const twitter = html.match(
    /<meta[^>]*(property|name)=["']twitter:image["'][^>]*content=["']([^"']+)["'][^>]*>/i
  );
  if (twitter?.[2]) return twitter[2];

  return null;
}

function extractProfileLikeImage(html: string): string | null {
  const imgRegex = /<img[^>]*>/gi;
  const candidates: Array<{ src: string; score: number }> = [];
  let match = imgRegex.exec(html);

  while (match) {
    const tag = match[0];
    const srcMatch = tag.match(/\s(?:src|data-src)=["']([^"']+)["']/i);
    if (!srcMatch?.[1]) {
      match = imgRegex.exec(html);
      continue;
    }

    const src = srcMatch[1];
    const signal = `${tag}`.toLowerCase();
    let score = 0;

    if (/(profile|headshot|speaker|author|leadership|team|executive|person)/.test(signal)) {
      score += 3;
    }
    if (/(avatar|thumbnail|thumb|photo)/.test(signal)) {
      score += 2;
    }
    if (/(logo|icon|favicon|sprite|banner|cover|placeholder)/.test(signal)) {
      score -= 4;
    }

    if (score > 0) {
      candidates.push({ src, score });
    }

    match = imgRegex.exec(html);
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].src;
}

function sourceDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}

function isTrustedSource(source: ExecutiveSource): boolean {
  if (source.sourceType === "linkedin") return true;
  if (source.metadata.trusted === true) return true;
  return TRUSTED_SOURCE_PATTERNS.some((pattern) => pattern.test(source.url));
}

function looksLikeNonPortraitImage(url: string): boolean {
  return (
    /(logo|sprite|icon|favicon|cover|banner|share-default|default-avatar|placeholder)/i.test(
      url
    ) ||
    /static\.licdn\.com\/aero-v1\/sc\/h\//i.test(url) ||
    /(feedshare|thumbnail-with-play-button|playlist\/vid|dms\.licdn\.com\/playlist)/i.test(url)
  );
}

function resolveImageUrl(imageUrl: string, sourceUrl: string): string | null {
  try {
    return new URL(imageUrl, sourceUrl).toString();
  } catch {
    return null;
  }
}

function portraitSignalScore(url: string): number {
  const lower = url.toLowerCase();
  let score = 0;

  if (
    /(profile|headshot|portrait|author|speaker|leadership|team|contact|contacts|executive|person)/.test(
      lower
    )
  ) {
    score += 0.2;
  }

  if (/(cover|banner|hero|thumbnail|maxresdefault|feedshare|playlist|street|crowd|storefront)/.test(lower)) {
    score -= 0.24;
  }

  return score;
}

async function findImageForSource(source: ExecutiveSource): Promise<ImageCandidate | null> {
  if (!source.url.startsWith("http")) return null;
  if (!isTrustedSource(source)) return null;

  const sourceLevelProfileImage = source.metadata.profileImageUrl;
  if (sourceLevelProfileImage) {
    const resolvedProfileImage = resolveImageUrl(sourceLevelProfileImage, source.url);
    if (resolvedProfileImage && !looksLikeNonPortraitImage(resolvedProfileImage)) {
      const trusted = isTrustedSource(source);
      const domain = sourceDomain(source.url);

    return {
      imageUrl: resolvedProfileImage,
      thumbnailUrl: resolvedProfileImage,
      sourceUrl: source.url,
      qualityScore: Math.max(
        0.1,
        Math.min(0.99, source.metadata.qualityScore + 0.24 + portraitSignalScore(resolvedProfileImage))
      ),
      faceConfidence: 0.86,
      isDefault: false,
      isTrusted: trusted,
      provenanceLabel: `${domain} (${source.sourceType}) profile image`
      };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(source.url, {
      signal: controller.signal,
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
      },
      next: { revalidate: 0 }
    });

    if (!response.ok) return null;
    const html = await response.text();
    const image = extractOgImage(html) ?? extractProfileLikeImage(html);
    if (!image) return null;
    const resolvedImage = resolveImageUrl(image, source.url);
    if (!resolvedImage) return null;
    if (looksLikeNonPortraitImage(resolvedImage)) return null;

    const trusted = isTrustedSource(source);
    const domain = sourceDomain(source.url);
    const sourceLabel =
      source.sourceType === "linkedin"
        ? "LinkedIn profile"
        : `${domain} (${source.sourceType})`;

    return {
      imageUrl: resolvedImage,
      thumbnailUrl: resolvedImage,
      sourceUrl: source.url,
      qualityScore: Math.max(
        0.1,
        Math.min(
          0.98,
          source.metadata.qualityScore +
            (trusted ? 0.2 : 0.08) +
            portraitSignalScore(resolvedImage)
        )
      ),
      faceConfidence: Math.max(
        0.45,
        Math.min(
          0.9,
          (source.sourceType === "linkedin" ? 0.84 : 0.72) +
            portraitSignalScore(resolvedImage) * 0.6
        )
      ),
      isDefault: false,
      isTrusted: trusted,
      provenanceLabel: sourceLabel
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function dedupeImages(candidates: ImageCandidate[]): ImageCandidate[] {
  const map = new Map<string, ImageCandidate>();

  for (const candidate of candidates) {
    const current = map.get(candidate.imageUrl);
    if (!current || candidate.qualityScore > current.qualityScore) {
      map.set(candidate.imageUrl, candidate);
    }
  }

  return [...map.values()]
    .sort((a, b) => b.qualityScore - a.qualityScore)
    .slice(0, 6);
}

export async function gatherExecutiveImageCandidates(
  sources: ExecutiveSource[]
): Promise<Omit<ImageCandidate, "executiveId" | "id">[]> {
  const prioritizedSources = sources
    .filter((source) => source.status === "ingested" || source.sourceType === "linkedin")
    .filter((source) =>
      source.sourceType === "linkedin" ? isLinkedInProfileUrl(source.url) : true
    )
    .filter((source) => isTrustedSource(source))
    .sort((a, b) => {
      const trustBoostA = sourceDomain(a.url).includes("linkedin.com") ? 0.3 : 0;
      const trustBoostB = sourceDomain(b.url).includes("linkedin.com") ? 0.3 : 0;
      const profileImageBoostA = a.metadata.profileImageUrl ? 0.28 : 0;
      const profileImageBoostB = b.metadata.profileImageUrl ? 0.28 : 0;
      return (
        b.metadata.qualityScore + trustBoostB + profileImageBoostB -
        (a.metadata.qualityScore + trustBoostA + profileImageBoostA)
      );
    })
    .slice(0, 14);

  const settled = await Promise.allSettled(
    prioritizedSources.map((source) => findImageForSource(source))
  );
  const discovered = settled.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : []
  );

  const ranked = dedupeImages(discovered);
  if (ranked.length > 0) return ranked;

  return [
    {
      imageUrl: DEFAULT_AVATAR,
      thumbnailUrl: DEFAULT_AVATAR,
      sourceUrl: "default",
      qualityScore: 0.5,
      faceConfidence: 1,
      isDefault: true,
      isTrusted: false,
      provenanceLabel: "Default placeholder"
    }
  ];
}

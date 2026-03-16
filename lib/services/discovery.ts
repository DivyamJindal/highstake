import { SourceType } from "@/lib/types/domain";
import { cleanText } from "@/lib/utils/text";

export interface DiscoveredSource {
  url: string;
  title: string;
  sourceType: SourceType;
  qualityScore: number;
  trusted: boolean;
  provider: string;
  sourceDomain: string;
  profileImageUrl?: string;
  publishedDate?: string;
}

export interface DiscoveryDiagnostics {
  providerStats: Record<string, number>;
  blockedSources: Array<{
    url: string;
    reasonCode: string;
    provider: string;
  }>;
  sourceQualitySummary: {
    total: number;
    trusted: number;
    highQuality: number;
  };
}

const SEARCH_ENDPOINT = "https://duckduckgo.com/html/";
const PERPLEXITY_ENDPOINT = "https://api.perplexity.ai/chat/completions";
const EXA_ENDPOINT = "https://api.exa.ai/search";

const SOURCE_HINTS: Array<{ pattern: RegExp; sourceType: SourceType; boost: number }> = [
  { pattern: /linkedin\.com/i, sourceType: "linkedin", boost: 0.25 },
  { pattern: /(youtube\.com|youtu\.be|ted\.com|vimeo\.com)/i, sourceType: "talk", boost: 0.22 },
  { pattern: /(anchor\.fm|spotify\.com\/episode|podcasts\.apple\.com|podcast)/i, sourceType: "podcast", boost: 0.22 },
  { pattern: /(interview|q&a)/i, sourceType: "interview", boost: 0.2 },
  { pattern: /(blog|post|medium|substack)/i, sourceType: "post", boost: 0.12 },
  { pattern: /(news|forbes|fortune|wsj|ft\.com|bloomberg|hbr)/i, sourceType: "article", boost: 0.2 }
];

const TRUSTED_DOMAIN_HINTS = [
  /linkedin\.com/i,
  /wikipedia\.org/i,
  /youtube\.com/i,
  /ted\.com/i,
  /forbes\.com/i,
  /fortune\.com/i,
  /wsj\.com/i,
  /ft\.com/i,
  /bloomberg\.com/i,
  /hbr\.org/i,
  /kpmg\.com/i,
  /mckinsey\.com/i,
  /bcg\.com/i,
  /spotify\.com/i,
  /podcasts\.apple\.com/i
];

const DOMAIN_QUALITY_TIERS: Array<{ pattern: RegExp; boost: number }> = [
  // Tier 1: Authoritative sources
  { pattern: /linkedin\.com/i, boost: 0.3 },
  { pattern: /wikipedia\.org/i, boost: 0.3 },
  { pattern: /youtube\.com/i, boost: 0.3 },
  { pattern: /hbr\.org/i, boost: 0.3 },
  { pattern: /wsj\.com/i, boost: 0.3 },
  { pattern: /forbes\.com/i, boost: 0.3 },
  { pattern: /fortune\.com/i, boost: 0.3 },
  { pattern: /bloomberg\.com/i, boost: 0.3 },
  { pattern: /ted\.com/i, boost: 0.3 },
  { pattern: /spotify\.com/i, boost: 0.25 },
  { pattern: /podcasts\.apple\.com/i, boost: 0.25 },
  // Tier 2: Company blogs and industry sources
  { pattern: /\/blog\b/i, boost: 0.15 },
  { pattern: /medium\.com/i, boost: 0.15 },
  { pattern: /substack\.com/i, boost: 0.15 },
  { pattern: /mckinsey\.com/i, boost: 0.15 },
  { pattern: /bcg\.com/i, boost: 0.15 },
  { pattern: /kpmg\.com/i, boost: 0.15 },
];

const LOW_SIGNAL_DOMAIN_HINTS = [
  /duckduckgo\.com/i,
  /jobrapido\.com/i,
  /rocketreach\.co/i,
  /zoominfo\.com/i,
  /facebook\.com/i,
  /instagram\.com/i,
  /x\.com/i,
  /twitter\.com/i,
  /pinterest\.com/i,
  /tiktok\.com/i
];

const LOW_SIGNAL_URL_HINTS = [
  /\/y\.js/i,
  /[?&]ad_domain=/i,
  /[?&]ad_provider=/i,
  /\/jobs?\b/i
];

/** Source type priority multiplier for ranking */
const SOURCE_TYPE_PRIORITY: Record<SourceType, number> = {
  talk: 1.5,
  interview: 1.5,
  podcast: 1.5,
  article: 1.0,
  linkedin: 0.8,
  post: 0.7,
  website: 0.5,
  other: 0.3
};

/**
 * Recency weight based on age of source.
 * Exponential decay with ~2-year half-life.
 * <1yr: 1.0, 1-3yr: 0.7, 3-5yr: 0.4, 5+yr: 0.2
 */
export function computeRecencyWeight(publishedDate?: string): number {
  if (!publishedDate) return 0.7; // Unknown date: assume moderately recent

  const pubDate = new Date(publishedDate);
  if (isNaN(pubDate.getTime())) return 0.7;

  const now = new Date();
  const ageYears = (now.getTime() - pubDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);

  if (ageYears < 1) return 1.0;
  if (ageYears < 3) return 0.7;
  if (ageYears < 5) return 0.4;
  return 0.2;
}

function hasPerplexityConfigured(): boolean {
  return Boolean(
    process.env.PERPLEXITY_API_KEY || process.env.PPLX_API_KEY
  );
}

function hasExaConfigured(): boolean {
  return Boolean(process.env.EXA_API_KEY);
}

function decodeDuckDuckGoUrl(raw: string): string {
  if (!raw) return raw;

  if (raw.startsWith("//duckduckgo.com/l/?")) {
    const params = new URLSearchParams(raw.split("?")[1]);
    const encoded = params.get("uddg");
    return encoded ? decodeURIComponent(encoded) : raw;
  }

  if (raw.includes("duckduckgo.com/l/?")) {
    const parsed = new URL(raw);
    const encoded = parsed.searchParams.get("uddg");
    return encoded ? decodeURIComponent(encoded) : raw;
  }

  return raw;
}

export function inferSourceType(url: string, title: string): SourceType {
  const input = `${url} ${title}`;

  // Podcast URL patterns (check before general patterns)
  if (/anchor\.fm|spotify\.com\/episode|podcasts\.apple\.com|\/podcast\//i.test(url)) {
    return "podcast";
  }

  // YouTube/video URL patterns
  if (/youtube\.com|youtu\.be/i.test(url)) {
    return "talk";
  }

  const match = SOURCE_HINTS.find((hint) => hint.pattern.test(input));
  if (match) return match.sourceType;
  return "website";
}

function getSourceDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}

function canonicalizeUrl(raw: string): string {
  try {
    const url = new URL(raw.trim());
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");

    if (hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")) {
      url.hostname = "linkedin.com";
    } else {
      url.hostname = hostname;
    }

    url.hash = "";

    const blockedParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "gclid",
      "fbclid",
      "msclkid",
      "ved",
      "ei",
      "oq",
      "source",
      "ad_domain",
      "ad_provider",
      "ad_type",
      "click_metadata",
      "rut"
    ];
    for (const param of blockedParams) {
      url.searchParams.delete(param);
    }

    if (url.pathname !== "/") {
      url.pathname = url.pathname.replace(/\/+$/, "");
    }

    const normalized = url.toString();
    return normalized.endsWith("/") && url.pathname !== "/"
      ? normalized.slice(0, -1)
      : normalized;
  } catch {
    return raw.trim();
  }
}

function isTrustedUrl(url: string, sourceType: SourceType): boolean {
  if (sourceType === "linkedin") return true;
  return TRUSTED_DOMAIN_HINTS.some((pattern) => pattern.test(url));
}

function isLowSignalUrl(url: string): boolean {
  return (
    LOW_SIGNAL_DOMAIN_HINTS.some((pattern) => pattern.test(url)) ||
    LOW_SIGNAL_URL_HINTS.some((pattern) => pattern.test(url))
  );
}

function computeQualityScore(url: string, title: string): number {
  let score = 0.4;
  const input = `${url} ${title}`;

  for (const hint of SOURCE_HINTS) {
    if (hint.pattern.test(input)) score += hint.boost;
  }

  if (/\b(ceo|cto|chair|board|strategy|earnings|partner|principal)\b/i.test(input)) {
    score += 0.18;
  }

  if (isTrustedUrl(url, inferSourceType(url, title))) {
    score += 0.1;
  }

  const tierMatch = DOMAIN_QUALITY_TIERS.find((tier) => tier.pattern.test(url));
  if (tierMatch) {
    score += tierMatch.boost;
  }

  return Math.max(0.1, Math.min(0.99, Number(score.toFixed(2))));
}

function normalizeDiscoveredSource(input: {
  url: string;
  title: string;
  provider: string;
  sourceType?: SourceType;
  qualityScore?: number;
  profileImageUrl?: string;
  publishedDate?: string;
}): DiscoveredSource | null {
  const url = canonicalizeUrl(input.url);
  if (!/^https?:\/\//i.test(url)) return null;
  if (isLowSignalUrl(url)) return null;

  const title = cleanText(input.title || url);
  const sourceType = input.sourceType ?? inferSourceType(url, title);
  const qualityScore =
    input.qualityScore !== undefined
      ? Math.max(0.1, Math.min(0.99, input.qualityScore))
      : computeQualityScore(url, title);

  return {
    url,
    title,
    sourceType,
    qualityScore,
    trusted: isTrustedUrl(url, sourceType),
    provider: input.provider,
    sourceDomain: getSourceDomain(url),
    profileImageUrl: input.profileImageUrl,
    publishedDate: input.publishedDate
  };
}

function parseSearchHtml(html: string): DiscoveredSource[] {
  const results: DiscoveredSource[] = [];
  const anchorRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi;

  let match = anchorRegex.exec(html);
  while (match) {
    const resolvedUrl = decodeDuckDuckGoUrl(match[1]);
    const title = cleanText(match[2].replace(/<[^>]*>/g, ""));
    const normalized = normalizeDiscoveredSource({
      url: resolvedUrl,
      title,
      provider: "duckduckgo"
    });
    if (normalized) results.push(normalized);
    match = anchorRegex.exec(html);
  }

  return results;
}

function extractUrls(input: string): string[] {
  const matches = input.match(/https?:\/\/[^\s"'<>\]\)]+/g) ?? [];
  return [...new Set(matches.map((url) => url.replace(/[\]\),.]+$/, "")))];
}

function parsePerplexityJsonContent(content: string): DiscoveredSource[] {
  const cleaned = content
    .replace(/^```json\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as
      | { sources?: Array<{ url?: string; title?: string; type?: string }> }
      | Array<{ url?: string; title?: string; type?: string }>;

    const items = Array.isArray(parsed) ? parsed : parsed.sources ?? [];

    return items
      .map((item) => {
        const candidate = normalizeDiscoveredSource({
          url: item.url ?? "",
          title: item.title ?? item.url ?? "",
          provider: "perplexity",
          sourceType:
            item.type && ["linkedin", "interview", "article", "talk", "post", "podcast", "website"].includes(item.type)
              ? (item.type as SourceType)
              : undefined
        });
        return candidate;
      })
      .filter((item): item is DiscoveredSource => Boolean(item));
  } catch {
    const urls = extractUrls(cleaned);
    return urls
      .map((url) =>
        normalizeDiscoveredSource({
          url,
          title: url,
          provider: "perplexity"
        })
      )
      .filter((item): item is DiscoveredSource => Boolean(item));
  }
}

async function searchDuckDuckGo(query: string): Promise<DiscoveredSource[]> {
  const response = await fetch(`${SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`, {
    headers: {
      "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    },
    next: { revalidate: 0 }
  });

  if (!response.ok) return [];
  const html = await response.text();
  return parseSearchHtml(html);
}

async function searchPerplexity(input: { name: string; company: string }): Promise<DiscoveredSource[]> {
  const apiKey = process.env.PERPLEXITY_API_KEY ?? process.env.PPLX_API_KEY;
  if (!apiKey) return [];

  const prompt = [
    `Find authoritative public sources about ${input.name} at ${input.company}.`,
    "Prioritize interviews, talks, articles, company bio pages, podcasts, and conference pages.",
    "Return strict JSON with key sources as array of objects:",
    '[{"url":"...","title":"...","type":"interview|talk|article|post|podcast|website|linkedin"}]',
    "Avoid private or paywalled-only links where possible."
  ].join("\n");

  try {
    const response = await fetch(PERPLEXITY_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.PERPLEXITY_MODEL ?? "sonar",
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content:
              "You are a source discovery assistant. Return only JSON when asked."
          },
          {
            role: "user",
            content: prompt
          }
        ]
      })
    });

    if (!response.ok) return [];

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const content = payload.choices?.[0]?.message?.content;
    if (!content) return [];
    return parsePerplexityJsonContent(content);
  } catch {
    return [];
  }
}

/**
 * Build Exa search queries. Includes general queries and podcast-specific queries.
 */
export function buildExaQueries(name: string, company: string): string[] {
  return [
    `${name} ${company} interview OR profile OR keynote`,
    `${name} podcast interview episode`,
    `${name} keynote talk conference`
  ];
}

async function searchExa(input: { name: string; company: string }): Promise<DiscoveredSource[]> {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) return [];

  const queries = buildExaQueries(input.name, input.company);

  try {
    const queryResults = await Promise.allSettled(
      queries.map(async (query) => {
        const response = await fetch(EXA_ENDPOINT, {
          method: "POST",
          headers: {
            "x-api-key": apiKey,
            "content-type": "application/json"
          },
          body: JSON.stringify({
            query,
            numResults: 10,
            useAutoprompt: true,
            type: "auto"
          })
        });

        if (!response.ok) return [];

        const payload = (await response.json()) as {
          results?: Array<{
            url?: string;
            title?: string;
            score?: number;
            image?: string;
            publishedDate?: string;
          }>;
        };

        return (payload.results ?? [])
          .map((row) =>
            normalizeDiscoveredSource({
              url: row.url ?? "",
              title: row.title ?? row.url ?? "",
              provider: "exa",
              qualityScore:
                typeof row.score === "number"
                  ? Math.max(0.2, Math.min(0.99, row.score))
                  : undefined,
              profileImageUrl: row.image,
              publishedDate: row.publishedDate
            })
          )
          .filter((item): item is DiscoveredSource => Boolean(item));
      })
    );

    return queryResults.flatMap((result) =>
      result.status === "fulfilled" ? result.value : []
    );
  } catch {
    return [];
  }
}

export function dedupeAndRankDiscoveredSources(
  sources: DiscoveredSource[],
  limit = 15
): DiscoveredSource[] {
  const byUrl = new Map<string, DiscoveredSource>();

  for (const source of sources) {
    const key = canonicalizeUrl(source.url);
    const current = byUrl.get(key);
    if (!current || source.qualityScore > current.qualityScore) {
      byUrl.set(key, {
        ...source,
        url: key,
        sourceDomain: getSourceDomain(key)
      });
    }
  }

  // Apply recency weighting and source type priority
  const scored = [...byUrl.values()].map((source) => {
    const recencyWeight = computeRecencyWeight(source.publishedDate);
    const typePriority = SOURCE_TYPE_PRIORITY[source.sourceType] ?? 0.5;
    const combinedScore = source.qualityScore * recencyWeight * typePriority;
    return { source, combinedScore };
  });

  scored.sort((a, b) => b.combinedScore - a.combinedScore);

  const perDomainCap = new Map<string, number>();
  const selected: DiscoveredSource[] = [];

  for (const { source } of scored) {
    const domain = source.sourceDomain || "unknown";
    const used = perDomainCap.get(domain) ?? 0;
    const cap = source.sourceType === "linkedin" ? 6 : source.trusted ? 3 : 2;
    if (used >= cap) continue;
    perDomainCap.set(domain, used + 1);
    selected.push(source);
    if (selected.length >= limit) break;
  }

  if (selected.length < 5 && selected.length < [...byUrl.values()].length) {
    console.warn(
      `[discovery] Only ${selected.length} sources selected after domain caps. ` +
      `Consider broadening search queries.`
    );
  }

  return selected;
}

function buildDiagnostics(sources: DiscoveredSource[]): DiscoveryDiagnostics {
  const providerStats: Record<string, number> = {};
  const blockedSources: DiscoveryDiagnostics["blockedSources"] = [];

  for (const source of sources) {
    providerStats[source.provider] = (providerStats[source.provider] ?? 0) + 1;

    if (source.sourceType === "linkedin") {
      blockedSources.push({
        url: source.url,
        reasonCode: "linkedin_may_block_unauthenticated",
        provider: source.provider
      });
    }
  }

  return {
    providerStats,
    blockedSources,
    sourceQualitySummary: {
      total: sources.length,
      trusted: sources.filter((source) => source.trusted).length,
      highQuality: sources.filter((source) => source.qualityScore >= 0.75).length
    }
  };
}

function relevanceBoost(input: {
  source: DiscoveredSource;
  name: string;
  company: string;
}): number {
  const nameTokens = input.name
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 4);
  const companyTokens = input.company
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 3);

  const haystack = `${input.source.title} ${input.source.url}`.toLowerCase();
  const nameHits = nameTokens.filter((token) => haystack.includes(token)).length;
  const companyHits = companyTokens.filter((token) => haystack.includes(token)).length;

  return Math.min(0.28, nameHits * 0.08 + companyHits * 0.06);
}

function isLikelyExecutiveLinkedInSource(input: {
  source: DiscoveredSource;
  name: string;
  company: string;
}): boolean {
  if (input.source.provider === "manual") return true;

  const haystack = `${input.source.url} ${input.source.title}`.toLowerCase();
  const nameTokens = input.name
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 4);
  const companyTokens = input.company
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 3);

  const nameHits = nameTokens.filter((token) => haystack.includes(token)).length;
  if (nameHits > 0) return true;

  const companyHits = companyTokens.filter((token) => haystack.includes(token)).length;
  if (companyHits === 0) return false;

  return /(\/company\/|\/posts\/|\/feed\/update\/|\/pulse\/)/i.test(input.source.url);
}

export async function discoverExecutiveSourcesWithDiagnostics(input: {
  name: string;
  company: string;
  linkedinUrl?: string;
}): Promise<{ sources: DiscoveredSource[]; diagnostics: DiscoveryDiagnostics }> {
  // Exa is PRIMARY discovery engine
  const exaResults = hasExaConfigured()
    ? await searchExa({ name: input.name, company: input.company })
    : [];

  // Perplexity is secondary
  const perplexityResults = hasPerplexityConfigured()
    ? await searchPerplexity({ name: input.name, company: input.company })
    : [];

  // DuckDuckGo is LAST-RESORT fallback -- only used when both Exa and Perplexity return zero
  let duckResults: DiscoveredSource[] = [];
  if (exaResults.length === 0 && perplexityResults.length === 0) {
    const duckQueries = [
      `${input.name} ${input.company} interview`,
      `${input.name} ${input.company} strategy talk`,
      `${input.name} podcast episode interview`
    ];
    const settled = await Promise.allSettled(
      duckQueries.map((query) => searchDuckDuckGo(query))
    );
    duckResults = settled.flatMap((result) =>
      result.status === "fulfilled" ? result.value : []
    );
  }

  const merged = [...exaResults, ...perplexityResults, ...duckResults];

  if (input.linkedinUrl) {
    const linkedInCandidate = normalizeDiscoveredSource({
      url: input.linkedinUrl,
      title: `${input.name} LinkedIn`,
      sourceType: "linkedin",
      provider: "manual",
      qualityScore: 0.95
    });
    if (linkedInCandidate) merged.push(linkedInCandidate);
  }

  const rescored = merged
    .filter((source) => !isLowSignalUrl(source.url))
    .map((source) => ({
      ...source,
      qualityScore: Number(
        Math.min(0.99, source.qualityScore + relevanceBoost({ source, name: input.name, company: input.company })).toFixed(2)
      )
    }))
    .filter((source) =>
      source.sourceType === "linkedin"
        ? isLikelyExecutiveLinkedInSource({
            source,
            name: input.name,
            company: input.company
          })
        : true
    );

  const ranked = dedupeAndRankDiscoveredSources(rescored, 15).filter(
    (source) => source.trusted || source.qualityScore >= 0.45
  );

  if (ranked.length === 0) {
    const fallback = [
      normalizeDiscoveredSource({
        url: `https://www.${input.company.toLowerCase().replace(/\s+/g, "")}.com/newsroom`,
        title: `${input.company} newsroom`,
        sourceType: "article",
        qualityScore: 0.6,
        provider: "fallback"
      }),
      normalizeDiscoveredSource({
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(input.name.replace(/\s+/g, "_"))}`,
        title: `${input.name} profile`,
        sourceType: "article",
        qualityScore: 0.55,
        provider: "fallback"
      })
    ].filter((item): item is DiscoveredSource => Boolean(item));

    return {
      sources: fallback,
      diagnostics: buildDiagnostics(fallback)
    };
  }

  return {
    sources: ranked,
    diagnostics: buildDiagnostics(ranked)
  };
}

export async function discoverExecutiveSources(input: {
  name: string;
  company: string;
  linkedinUrl?: string;
}): Promise<DiscoveredSource[]> {
  const result = await discoverExecutiveSourcesWithDiagnostics(input);
  return result.sources;
}

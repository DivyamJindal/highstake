import { truncate } from "@/lib/utils/text";

export type AvatarDeliveryMode = "avatar_clip" | "text_voice_fallback";

export interface AvatarClipResult {
  mode: AvatarDeliveryMode;
  clipUrl?: string;
  fallbackReason?: string;
}

export function getTurnLatencyBudgetMs(): number {
  const configured = Number(process.env.TURN_LATENCY_BUDGET_MS ?? 5000);
  if (Number.isNaN(configured)) return 5000;
  return Math.max(2500, configured);
}

export function toAbsoluteUrl(input: {
  imageUrl?: string;
  request: Request;
}): string | undefined {
  const { imageUrl } = input;
  if (!imageUrl) return undefined;

  if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://") || imageUrl.startsWith("data:")) {
    return imageUrl;
  }

  if (imageUrl.startsWith("/")) {
    const base = process.env.PUBLIC_BASE_URL ?? new URL(input.request.url).origin;
    return `${base}${imageUrl}`;
  }

  return undefined;
}

export async function generateAvatarClip(input: {
  text: string;
  imageUrl?: string;
  timeoutMs: number;
}): Promise<AvatarClipResult> {
  const endpoint = process.env.AVATAR_CLIP_ENDPOINT ?? process.env.MODAL_AVATAR_ENDPOINT;
  if (!endpoint) {
    return { mode: "text_voice_fallback", fallbackReason: "clip_endpoint_missing" };
  }

  if (!input.imageUrl) {
    return { mode: "text_voice_fallback", fallbackReason: "image_missing" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        ...((process.env.AVATAR_CLIP_TOKEN ?? process.env.MODAL_AVATAR_TOKEN)
          ? {
              authorization: `Bearer ${process.env.AVATAR_CLIP_TOKEN ?? process.env.MODAL_AVATAR_TOKEN}`
            }
          : {})
      },
      body: JSON.stringify({
        text: truncate(input.text, 380),
        image_url: input.imageUrl,
        voice: "neutral-executive"
      })
    });

    if (!response.ok) {
      return {
        mode: "text_voice_fallback",
        fallbackReason: `clip_http_${response.status}`
      };
    }

    const payload = (await response.json()) as {
      clip_url?: string;
      clip_data_url?: string;
    };

    const clipUrl = payload.clip_url ?? payload.clip_data_url;
    if (!clipUrl) {
      return { mode: "text_voice_fallback", fallbackReason: "clip_empty_payload" };
    }

    return {
      mode: "avatar_clip",
      clipUrl
    };
  } catch {
    return { mode: "text_voice_fallback", fallbackReason: "clip_timeout_or_error" };
  } finally {
    clearTimeout(timer);
  }
}

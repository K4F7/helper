import type { SyncEnvelope } from "../src/services/syncSchema";

export const RATE_LIMIT_WINDOW_SECONDS = 60;

export const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
} satisfies Readonly<Record<string, string>>;

export interface RateLimiterBinding {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

export type JsonResponseBody =
  | {
      readonly ok: true;
      readonly id?: string;
      readonly record?: SyncEnvelope;
      readonly updatedAt?: number;
      readonly unchanged?: boolean;
    }
  | { readonly ok: false; readonly error: string }
  | {
      readonly ok: false;
      readonly conflict: true;
      readonly record: SyncEnvelope;
    };

export const jsonResponse = (
  body: JsonResponseBody,
  status = 200,
  extraHeaders?: Record<string, string>
) =>
  Response.json(body, {
    status,
    headers: extraHeaders ? { ...JSON_HEADERS, ...extraHeaders } : JSON_HEADERS,
  });

export const rateLimitedResponse = (
  retryAfterSeconds = RATE_LIMIT_WINDOW_SECONDS
) =>
  jsonResponse({ ok: false, error: "rate_limited" }, 429, {
    "Retry-After": String(retryAfterSeconds),
  });

/** Stream-read request body with a strict byte ceiling to prevent unbounded memory buffering. */
export const readBoundedText = async (request: Request, maxBytes: number) => {
  const contentLengthHeader = request.headers.get("content-length");

  if (contentLengthHeader !== null && contentLengthHeader.length > 0) {
    const declared = Number(contentLengthHeader);

    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false } as const;
    }
  }

  if (!request.body) {
    return { ok: true, text: "" } as const;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const readResult = await reader.read();

      if (readResult.done) {
        break;
      }

      if (!(readResult.value instanceof Uint8Array)) {
        continue;
      }

      total += readResult.value.byteLength;

      if (total > maxBytes) {
        await reader.cancel();

        return { ok: false } as const;
      }

      chunks.push(readResult.value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder().decode(merged) } as const;
};

export const isSameOriginWrite = (request: Request, requestOrigin: string) => {
  const fetchSite = request.headers.get("sec-fetch-site");

  if (fetchSite !== null && fetchSite !== "same-origin") {
    return false;
  }

  const origin = request.headers.get("origin");

  return origin !== null && origin === requestOrigin;
};

export const clientIp = (request: Request) => {
  const ip = request.headers.get("cf-connecting-ip")?.trim();

  return ip !== undefined && ip.length > 0 ? ip : "unknown";
};

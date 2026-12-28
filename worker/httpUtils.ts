export const RATE_LIMIT_WINDOW_SECONDS = 60;

export const JSON_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export interface RateLimiterBinding {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return Response.json(body, {
    status,
    headers: extraHeaders ? { ...JSON_HEADERS, ...extraHeaders } : JSON_HEADERS,
  });
}

export function rateLimitedResponse(
  retryAfterSeconds = RATE_LIMIT_WINDOW_SECONDS
): Response {
  return jsonResponse({ ok: false, error: "rate_limited" }, 429, {
    "Retry-After": String(retryAfterSeconds),
  });
}

/** Stream-read request body with a strict byte ceiling to prevent unbounded memory buffering. */
export async function readBoundedText(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false }> {
  const contentLengthHeader = request.headers.get("content-length");

  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);

    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false };
    }
  }

  if (!request.body) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      if (!(value instanceof Uint8Array)) {
        continue;
      }

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel();

        return { ok: false };
      }

      chunks.push(value);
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

  return { ok: true, text: new TextDecoder().decode(merged) };
}

export function isSameOriginWrite(
  request: Request,
  requestOrigin: string
): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");

  if (fetchSite !== null && fetchSite !== "same-origin") {
    return false;
  }

  const origin = request.headers.get("origin");

  return Boolean(origin && origin === requestOrigin);
}

export function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip")?.trim() || "unknown";
}

import {
  SYNC_HASH_RE,
  SYNC_MAX_BYTES,
  SYNC_TTL_SECONDS,
  SyncEnvelopeSchema,
} from "../src/services/syncSchema";
import type { SyncEnvelope } from "../src/services/syncSchema";
import {
  clientIp,
  isSameOriginWrite,
  jsonResponse,
  rateLimitedResponse,
  readBoundedText,
} from "./httpUtils";
import type { RateLimiterBinding } from "./httpUtils";

const SYNC_PATH_PREFIX = "/api/sync/";
const KV_KEY_PREFIX = "sync:v1:";

export { RATE_LIMIT_WINDOW_SECONDS as SYNC_RATE_LIMIT_WINDOW_SECONDS } from "./httpUtils";

export { JSON_HEADERS, jsonResponse } from "./httpUtils";

function corruptedRecordResponse(
  reason: "invalid_json" | "schema_mismatch",
  keyHash: string
) {
  console.error(
    JSON.stringify({
      event: "sync_corrupted_record",
      reason,
      keyPrefix: keyHash.slice(0, 12),
    })
  );

  return jsonResponse({ ok: false, error: "corrupted_record" }, 500);
}

function parseExpectedUpdatedAt(request: Request): number | null {
  const raw = request.headers.get("x-expected-updated-at");

  if (raw === null || raw.trim() === "") {
    return null;
  }

  const num = Number(raw);

  return Number.isInteger(num) && num >= 0 ? num : null;
}

function parseSyncHash(pathname: string): string | null {
  if (!pathname.startsWith(SYNC_PATH_PREFIX)) {
    return null;
  }

  const keyHash = pathname.slice(SYNC_PATH_PREFIX.length);

  return SYNC_HASH_RE.test(keyHash) ? keyHash : null;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)
  );

  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

function syncContentEquals(a: SyncEnvelope, b: SyncEnvelope): boolean {
  return (
    a.includeOverflow === b.includeOverflow &&
    canonicalJson(a.state) === canonicalJson(b.state)
  );
}

export interface SyncKvStore {
  get: (key: string, type: "text") => Promise<string | null>;
  put: (
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ) => Promise<void>;
}

export type SyncRateLimiter = RateLimiterBinding;

export interface SyncRateLimiters {
  readonly readByIp: SyncRateLimiter;
  readonly writeByKey: SyncRateLimiter;
  readonly writeByIp: SyncRateLimiter;
}

export async function handleSyncRequest(
  request: Request,
  kv: SyncKvStore,
  limiters: SyncRateLimiters
): Promise<Response> {
  const url = new URL(request.url);

  if (!url.pathname.startsWith(SYNC_PATH_PREFIX)) {
    return jsonResponse({ ok: false, error: "not_found" }, 404);
  }

  const keyHash = parseSyncHash(url.pathname);

  if (!keyHash) {
    return jsonResponse({ ok: false, error: "invalid_key" }, 400);
  }

  const kvKey = `${KV_KEY_PREFIX}${keyHash}`;
  const ip = clientIp(request);

  if (request.method === "GET") {
    const { success } = await limiters.readByIp.limit({ key: ip });

    if (!success) {
      return rateLimitedResponse();
    }

    const raw = await kv.get(kvKey, "text");

    if (raw === null) {
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }

    let parsedJson: unknown;

    try {
      parsedJson = JSON.parse(raw);
    } catch {
      return corruptedRecordResponse("invalid_json", keyHash);
    }

    const validated = SyncEnvelopeSchema.safeParse(parsedJson);

    if (!validated.success) {
      return corruptedRecordResponse("schema_mismatch", keyHash);
    }

    return jsonResponse({ ok: true, record: validated.data }, 200);
  }

  if (request.method === "PUT") {
    if (!isSameOriginWrite(request, url.origin)) {
      return jsonResponse({ ok: false, error: "forbidden_origin" }, 403);
    }

    // Check per-key limit first so one noisy sync link cannot burn a shared campus NAT's IP budget
    const keyLimit = await limiters.writeByKey.limit({ key: keyHash });

    if (!keyLimit.success) {
      return rateLimitedResponse();
    }

    const ipLimit = await limiters.writeByIp.limit({ key: ip });

    if (!ipLimit.success) {
      return rateLimitedResponse();
    }

    const bodyResult = await readBoundedText(request, SYNC_MAX_BYTES);

    if (!bodyResult.ok) {
      return jsonResponse({ ok: false, error: "payload_too_large" }, 413);
    }

    let parsedJson: unknown;

    try {
      parsedJson = JSON.parse(bodyResult.text);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400);
    }

    const validated = SyncEnvelopeSchema.safeParse(parsedJson);

    if (!validated.success) {
      return jsonResponse({ ok: false, error: "invalid_payload" }, 400);
    }

    const incoming: SyncEnvelope = validated.data;
    const expectedUpdatedAt = parseExpectedUpdatedAt(request);

    // Optimistic concurrency + no-op write deduplication (saves KV write quota)
    const existingRaw = await kv.get(kvKey, "text");

    if (existingRaw !== null) {
      try {
        const existingParsed = SyncEnvelopeSchema.safeParse(
          JSON.parse(existingRaw)
        );

        if (existingParsed.success) {
          const existing = existingParsed.data;

          if (syncContentEquals(existing, incoming)) {
            return jsonResponse(
              { ok: true, updatedAt: existing.updatedAt, unchanged: true },
              200
            );
          }

          const staleBase =
            expectedUpdatedAt !== null &&
            existing.updatedAt > expectedUpdatedAt;

          if (existing.updatedAt > incoming.updatedAt || staleBase) {
            return jsonResponse(
              { ok: false, conflict: true, record: existing },
              409
            );
          }
        }
      } catch {
        // Corrupted legacy record can be safely overwritten
      }
    }

    await kv.put(kvKey, JSON.stringify(incoming), {
      expirationTtl: SYNC_TTL_SECONDS,
    });

    return jsonResponse({ ok: true, updatedAt: incoming.updatedAt }, 200);
  }

  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, {
    Allow: "GET, PUT",
  });
}

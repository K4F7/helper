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

const corruptedRecordResponse = (
  reason: "invalid_json" | "schema_mismatch",
  keyHash: string
) => {
  console.error(
    JSON.stringify({
      event: "sync_corrupted_record",
      reason,
      keyPrefix: keyHash.slice(0, 12),
    })
  );

  return jsonResponse({ ok: false, error: "corrupted_record" }, 500);
};

const parseExpectedUpdatedAt = (request: Request) => {
  const raw = request.headers.get("x-expected-updated-at");

  if (raw === null || raw.trim() === "") {
    return null;
  }

  const num = Number(raw);

  return Number.isInteger(num) && num >= 0 ? num : null;
};

const parseSyncHash = (pathname: string) => {
  if (!pathname.startsWith(SYNC_PATH_PREFIX)) {
    return null;
  }

  const keyHash = pathname.slice(SYNC_PATH_PREFIX.length);

  return SYNC_HASH_RE.test(keyHash) ? keyHash : null;
};

const compareStrings = (a: string, b: string) => {
  if (a < b) {
    return -1;
  }

  return a > b ? 1 : 0;
};

const sortedNumberRecord = (record: Readonly<Record<string, number>>) =>
  Object.fromEntries(
    Object.entries(record).sort(([a], [b]) => compareStrings(a, b))
  );

const sortedBackupsRecord = (backups: SyncEnvelope["state"]["backups"]) =>
  Object.fromEntries(
    Object.entries(backups)
      .sort(([a], [b]) => compareStrings(a, b))
      .map(([k, list]) => [k, list.map(({ kind, key }) => ({ key, kind }))])
  );

const canonicalSnapshotJson = (state: SyncEnvelope["state"]) =>
  JSON.stringify({
    backups: sortedBackupsRecord(state.backups),
    completedModules: state.completedModules,
    creditLimit: state.creditLimit,
    currentClass: state.currentClass,
    hiddenPendingRowIds: state.hiddenPendingRowIds,
    lockedKeys: state.lockedKeys,
    pendingKeys: state.pendingKeys,
    priorExternalOnlineCredits: state.priorExternalOnlineCredits,
    priorModuleCredits: sortedNumberRecord(state.priorModuleCredits),
    priorSchoolMoocCredits: state.priorSchoolMoocCredits,
    req: sortedNumberRecord(state.req),
    requiredSeededClass: state.requiredSeededClass,
    selectedKeys: state.selectedKeys,
    selectedMooc: state.selectedMooc,
    selectedRowIds: state.selectedRowIds,
    week: state.week,
  });

const syncContentEquals = (a: SyncEnvelope, b: SyncEnvelope) =>
  a.includeOverflow === b.includeOverflow &&
  canonicalSnapshotJson(a.state) === canonicalSnapshotJson(b.state);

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

const handleSyncGet = async (
  kv: SyncKvStore,
  limiters: SyncRateLimiters,
  kvKey: string,
  keyHash: string,
  ip: string
) => {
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
};

const readExistingSyncRecord = async (kv: SyncKvStore, kvKey: string) => {
  const existingRaw = await kv.get(kvKey, "text");

  if (existingRaw === null) {
    return null;
  }

  try {
    const existingParsed = SyncEnvelopeSchema.safeParse(
      JSON.parse(existingRaw)
    );

    return existingParsed.success ? existingParsed.data : null;
  } catch {
    return null;
  }
};

const handleSyncPut = async (
  request: Request,
  origin: string,
  kv: SyncKvStore,
  limiters: SyncRateLimiters,
  kvKey: string,
  keyHash: string,
  ip: string
) => {
  if (!isSameOriginWrite(request, origin)) {
    return jsonResponse({ ok: false, error: "forbidden_origin" }, 403);
  }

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
  const existing = await readExistingSyncRecord(kv, kvKey);

  if (existing !== null) {
    if (syncContentEquals(existing, incoming)) {
      return jsonResponse(
        { ok: true, updatedAt: existing.updatedAt, unchanged: true },
        200
      );
    }

    const staleBase =
      expectedUpdatedAt !== null && existing.updatedAt > expectedUpdatedAt;

    if (existing.updatedAt > incoming.updatedAt || staleBase) {
      return jsonResponse({ ok: false, conflict: true, record: existing }, 409);
    }
  }

  await kv.put(kvKey, JSON.stringify(incoming), {
    expirationTtl: SYNC_TTL_SECONDS,
  });

  return jsonResponse({ ok: true, updatedAt: incoming.updatedAt }, 200);
};

export const handleSyncRequest = async (
  request: Request,
  kv: SyncKvStore,
  limiters: SyncRateLimiters
) => {
  const url = new URL(request.url);

  if (!url.pathname.startsWith(SYNC_PATH_PREFIX)) {
    return jsonResponse({ ok: false, error: "not_found" }, 404);
  }

  const keyHash = parseSyncHash(url.pathname);

  if (keyHash === null) {
    return jsonResponse({ ok: false, error: "invalid_key" }, 400);
  }

  const kvKey = `${KV_KEY_PREFIX}${keyHash}`;
  const ip = clientIp(request);

  if (request.method === "GET") {
    const response = await handleSyncGet(kv, limiters, kvKey, keyHash, ip);

    return response;
  }

  if (request.method === "PUT") {
    const response = await handleSyncPut(
      request,
      url.origin,
      kv,
      limiters,
      kvKey,
      keyHash,
      ip
    );

    return response;
  }

  return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, {
    Allow: "GET, PUT",
  });
};

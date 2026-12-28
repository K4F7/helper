import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

import { createDefaultState } from "@/domain/selector";
import {
  buildSyncEnvelope,
  buildSyncShareText,
  buildSyncUrl,
  extractSyncTokenFromHash,
  generateSyncToken,
  hashSyncToken,
} from "@/services/cloudSync";
import {
  SYNC_HASH_RE,
  SYNC_MAX_BYTES,
  SYNC_TOKEN_RE,
  SYNC_TTL_SECONDS,
  SyncEnvelopeSchema,
} from "@/services/syncSchema";

import {
  handleSyncRequest,
  SYNC_RATE_LIMIT_WINDOW_SECONDS,
} from "../worker/syncHandler";
import type {
  SyncKvStore,
  SyncRateLimiter,
  SyncRateLimiters,
} from "../worker/syncHandler";

interface StoredEntry {
  value: string;
  expirationTtl?: number;
}

const SAME_ORIGIN = "https://pick.sein.moe";

const SyncConflictResponseSchema = z.object({
  conflict: z.boolean(),
  record: SyncEnvelopeSchema,
});

const SyncGetResponseSchema = z.object({
  record: SyncEnvelopeSchema,
});

const createMockKv = () => {
  const store = new Map<string, StoredEntry>();
  let getCount = 0;
  let putCount = 0;

  const kv: SyncKvStore = {
    async get(key: string) {
      getCount += 1;

      return await Promise.resolve(store.get(key)?.value ?? null);
    },
    async put(
      key: string,
      value: string,
      options?: { expirationTtl?: number }
    ) {
      putCount += 1;
      store.set(key, { value, expirationTtl: options?.expirationTtl });

      await Promise.resolve();
    },
  };

  return {
    store,
    kv,
    counts: () => ({ getCount, putCount }),
  };
};

const makeCounterLimiter = (maxHits: number) => {
  const hits = new Map<string, number>();

  return {
    async limit({ key }) {
      const next = (hits.get(key) ?? 0) + 1;
      hits.set(key, next);

      return await Promise.resolve({ success: next <= maxHits });
    },
  } satisfies SyncRateLimiter;
};

const createMockLimiters = (readByIp = 180, writeByKey = 15, writeByIp = 120) =>
  ({
    readByIp: makeCounterLimiter(readByIp),
    writeByKey: makeCounterLimiter(writeByKey),
    writeByIp: makeCounterLimiter(writeByIp),
  }) satisfies SyncRateLimiters;

const putRequest = (
  url: string,
  body: BodyInit,
  extraHeaders?: Record<string, string>
) =>
  new Request(url, {
    method: "PUT",
    headers: {
      Origin: SAME_ORIGIN,
      "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body,
  });

const createSyncSampleState = () => ({
  ...createDefaultState(),
  currentClass: "软件工程257",
  selectedKeys: ["1005404612|001|胡蓉"],
  completedModules: ["美育选修"],
  priorModuleCredits: { 专业方向选修课: 3 },
  req: { 专业方向选修课: 21, 学科开放选修课: 2 },
});

const setupSyncContext = async (readByIp = 60, writeByKey = 15) => {
  const { store, kv, counts } = createMockKv();
  const limiters = createMockLimiters(readByIp, writeByKey);
  const token = generateSyncToken();
  const keyHash = await hashSyncToken(token);
  const apiUrl = `${SAME_ORIGIN}/api/sync/${keyHash}`;

  return { store, kv, counts, limiters, keyHash, apiUrl };
};

describe("cloud sync token helpers", () => {
  it("generates high-entropy unique base64url tokens", () => {
    const token1 = generateSyncToken();
    const token2 = generateSyncToken();

    expect(SYNC_TOKEN_RE.test(token1)).toBeTruthy();
    expect(token1).toHaveLength(24);
    expect(token1).not.toBe(token2);
  });

  it("hashes tokens deterministically into 64-char hex digests", async () => {
    const token1 = generateSyncToken();
    const token2 = generateSyncToken();
    const hashA = await hashSyncToken(token1);
    const hashB = await hashSyncToken(token1);
    const hashOther = await hashSyncToken(token2);

    expect(SYNC_HASH_RE.test(hashA)).toBeTruthy();
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashOther);
  });

  it("extracts valid sync tokens from URL hashes and rejects invalid ones", () => {
    const token1 = generateSyncToken();

    expect(extractSyncTokenFromHash(`#sync=${token1}`)).toBe(token1);
    expect(extractSyncTokenFromHash(`#sync=${token1}&tab=round1`)).toBe(token1);
    expect(extractSyncTokenFromHash("#sync=short")).toBeNull();
    expect(
      extractSyncTokenFromHash("#sync=../escape-attempt-12345")
    ).toBeNull();
    expect(extractSyncTokenFromHash("#other=1234567890123456")).toBeNull();
  });

  it("builds shareable sync URLs and text containing the sync link", () => {
    const token1 = generateSyncToken();
    const shareText = buildSyncShareText(`${SAME_ORIGIN}/`, token1);

    expect(buildSyncUrl(`${SAME_ORIGIN}/`, token1)).toBe(
      `${SAME_ORIGIN}/#sync=${token1}`
    );
    expect(shareText.endsWith(`\n${SAME_ORIGIN}/#sync=${token1}`)).toBeTruthy();
  });
});

describe("cloud sync Worker KV API", () => {
  it("rejects unknown paths, invalid key hashes, and disallowed methods", async () => {
    const { kv, limiters, apiUrl } = await setupSyncContext();

    const unknownRes = await handleSyncRequest(
      new Request(`${SAME_ORIGIN}/api/other`),
      kv,
      limiters
    );

    const badKeyRes = await handleSyncRequest(
      new Request(`${SAME_ORIGIN}/api/sync/not-a-sha256`),
      kv,
      limiters
    );

    const postRes = await handleSyncRequest(
      new Request(apiUrl, { method: "POST" }),
      kv,
      limiters
    );

    expect(unknownRes.status).toBe(404);
    expect(badKeyRes.status).toBe(400);
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get("Allow")).toBe("GET, PUT");
  });

  it("rejects missing-origin, cross-origin, cross-site, and empty Sec-Fetch-Site PUTs before touching KV", async () => {
    const { kv, counts, limiters, apiUrl } = await setupSyncContext();

    const noOriginPut = await handleSyncRequest(
      new Request(apiUrl, { method: "PUT", body: "{}" }),
      kv,
      limiters
    );

    const evilOriginPut = await handleSyncRequest(
      new Request(apiUrl, {
        method: "PUT",
        headers: {
          Origin: "https://evil.example",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      kv,
      limiters
    );

    const crossSitePut = await handleSyncRequest(
      new Request(apiUrl, {
        method: "PUT",
        headers: { Origin: SAME_ORIGIN, "Sec-Fetch-Site": "cross-site" },
        body: "{}",
      }),
      kv,
      limiters
    );

    const emptyFetchSitePut = await handleSyncRequest(
      new Request(apiUrl, {
        method: "PUT",
        headers: { Origin: SAME_ORIGIN, "Sec-Fetch-Site": "" },
        body: "{}",
      }),
      kv,
      limiters
    );

    expect(noOriginPut.status).toBe(403);
    expect(evilOriginPut.status).toBe(403);
    expect(crossSitePut.status).toBe(403);
    expect(emptyFetchSitePut.status).toBe(403);
    expect(counts()).toStrictEqual({ getCount: 0, putCount: 0 });
  });

  it("returns 404 with security headers on missing GET", async () => {
    const { kv, limiters, apiUrl } = await setupSyncContext();

    const missRes = await handleSyncRequest(
      new Request(apiUrl, { method: "GET" }),
      kv,
      limiters
    );

    expect(missRes.status).toBe(404);
    expect(missRes.headers.get("Cache-Control")).toBe("no-store");
    expect(missRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("stores valid PUT snapshot with 400-day TTL and returns it verbatim on GET", async () => {
    const { store, kv, counts, limiters, keyHash, apiUrl } =
      await setupSyncContext();

    const envV1 = buildSyncEnvelope(
      createSyncSampleState(),
      false,
      1_700_000_000_100
    );

    const put1 = await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(envV1)),
      kv,
      limiters
    );

    const get1 = await handleSyncRequest(
      new Request(apiUrl, { method: "GET" }),
      kv,
      limiters
    );

    expect(put1.status).toBe(200);
    expect(store.get(`sync:v1:${keyHash}`)?.expirationTtl).toBe(
      SYNC_TTL_SECONDS
    );
    expect(counts().putCount).toBe(1);
    expect(get1.status).toBe(200);
    await expect(get1.json()).resolves.toStrictEqual({
      ok: true,
      record: envV1,
    });
  });

  it("deduplicates identical state PUTs regardless of req key order", async () => {
    const { kv, counts, limiters, apiUrl } = await setupSyncContext();
    const state = createSyncSampleState();
    const envV1 = buildSyncEnvelope(state, false, 1_700_000_000_100);

    await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(envV1)),
      kv,
      limiters
    );

    const envSame = buildSyncEnvelope(
      { ...state, req: { 学科开放选修课: 2, 专业方向选修课: 21 } },
      false,
      1_700_000_000_150
    );

    const putNoop = await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(envSame), {
        "X-Expected-Updated-At": String(envV1.updatedAt),
      }),
      kv,
      limiters
    );

    expect(putNoop.status).toBe(200);
    await expect(putNoop.json()).resolves.toStrictEqual({
      ok: true,
      unchanged: true,
      updatedAt: envV1.updatedAt,
    });
    expect(counts().putCount).toBe(1);
  });

  it("returns 409 conflict for older updatedAt or stale X-Expected-Updated-At", async () => {
    const { kv, limiters, apiUrl } = await setupSyncContext();
    const state = createSyncSampleState();
    const envV1 = buildSyncEnvelope(state, false, 1_700_000_000_100);

    await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(envV1)),
      kv,
      limiters
    );

    const staleEnv = buildSyncEnvelope(
      { ...state, currentClass: "会计学251" },
      false,
      1_700_000_000_050
    );

    const putStale = await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(staleEnv)),
      kv,
      limiters
    );

    const staleJson = SyncConflictResponseSchema.parse(await putStale.json());

    const staleBaseEnv = buildSyncEnvelope(
      { ...state, currentClass: "金融学251" },
      false,
      1_700_000_000_180
    );

    const putStaleBase = await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(staleBaseEnv), {
        "X-Expected-Updated-At": "1700000000050",
      }),
      kv,
      limiters
    );

    expect(putStale.status).toBe(409);
    expect(staleJson.conflict).toBeTruthy();
    expect(staleJson.record.state.currentClass).toBe("软件工程257");
    expect(putStaleBase.status).toBe(409);
  });

  it("overwrites cleanly when X-Expected-Updated-At matches and updatedAt is newer", async () => {
    const { kv, counts, limiters, apiUrl } = await setupSyncContext();
    const state = createSyncSampleState();
    const envV1 = buildSyncEnvelope(state, false, 1_700_000_000_100);

    await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(envV1)),
      kv,
      limiters
    );

    const newerEnv = buildSyncEnvelope(
      { ...state, priorModuleCredits: { 专业方向选修课: 6 } },
      true,
      1_700_000_000_200
    );

    const putNew = await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(newerEnv), {
        "X-Expected-Updated-At": String(envV1.updatedAt),
      }),
      kv,
      limiters
    );

    const get2 = await handleSyncRequest(
      new Request(apiUrl, { method: "GET" }),
      kv,
      limiters
    );

    const get2Json = SyncGetResponseSchema.parse(await get2.json());

    expect(putNew.status).toBe(200);
    expect(counts().putCount).toBe(2);
    expect(get2Json.record.includeOverflow).toBeTruthy();
    expect(get2Json.record.state.priorModuleCredits.专业方向选修课).toBe(6);
  });

  it("rejects oversized streaming bodies, invalid JSON, and invalid schemas", async () => {
    const { kv, limiters, apiUrl } = await setupSyncContext();

    const hugeBody = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode("x".repeat(SYNC_MAX_BYTES + 128))
        );
        controller.close();
      },
    });

    const tooBigRes = await handleSyncRequest(
      new Request(apiUrl, {
        method: "PUT",
        headers: { Origin: SAME_ORIGIN, "Sec-Fetch-Site": "same-origin" },
        body: hugeBody,
        // @ts-expect-error duplex is required by Node/Undici for streaming request bodies
        duplex: "half",
      }),
      kv,
      limiters
    );

    const badJsonRes = await handleSyncRequest(
      putRequest(apiUrl, "{bad-json"),
      kv,
      limiters
    );

    const badSchemaRes = await handleSyncRequest(
      putRequest(
        apiUrl,
        JSON.stringify({
          version: 2,
          updatedAt: 1,
          includeOverflow: false,
          state: {},
        })
      ),
      kv,
      limiters
    );

    expect(tooBigRes.status).toBe(413);
    expect(badJsonRes.status).toBe(400);
    expect(badSchemaRes.status).toBe(400);
  });

  it("enforces per-key write rate limit without touching KV", async () => {
    const { kv, counts } = createMockKv();
    const tightLimiters = createMockLimiters(2, 1, 2);
    const urlA = `${SAME_ORIGIN}/api/sync/${await hashSyncToken(generateSyncToken())}`;

    const env = buildSyncEnvelope(
      createDefaultState(),
      false,
      1_700_000_000_001
    );

    const wA1 = await handleSyncRequest(
      putRequest(urlA, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    const countsAfterWA1 = counts();

    const wA2 = await handleSyncRequest(
      putRequest(urlA, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    expect(wA1.status).toBe(200);
    expect(wA2.status).toBe(429);
    expect(wA2.headers.get("Retry-After")).toBe(
      String(SYNC_RATE_LIMIT_WINDOW_SECONDS)
    );
    expect(counts()).toStrictEqual(countsAfterWA1);
  });

  it("enforces per-IP write rate ceiling without cross-throttling shared NAT users", async () => {
    const { kv } = createMockKv();
    const tightLimiters = createMockLimiters(2, 1, 2);
    const urlA = `${SAME_ORIGIN}/api/sync/${await hashSyncToken(generateSyncToken())}`;
    const urlB = `${SAME_ORIGIN}/api/sync/${await hashSyncToken(generateSyncToken())}`;
    const urlC = `${SAME_ORIGIN}/api/sync/${await hashSyncToken(generateSyncToken())}`;

    const env = buildSyncEnvelope(
      createDefaultState(),
      false,
      1_700_000_000_001
    );

    await handleSyncRequest(
      putRequest(urlA, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    const wB1 = await handleSyncRequest(
      putRequest(urlB, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    const wC1 = await handleSyncRequest(
      putRequest(urlC, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    expect(wB1.status).toBe(200);
    expect(wC1.status).toBe(429);
    expect(wC1.headers.get("Retry-After")).toBe(
      String(SYNC_RATE_LIMIT_WINDOW_SECONDS)
    );
  });

  it("enforces per-IP read rate limits with Retry-After before touching KV", async () => {
    const { kv, counts } = createMockKv();
    const tightLimiters = createMockLimiters(2, 1, 2);
    const urlA = `${SAME_ORIGIN}/api/sync/${await hashSyncToken(generateSyncToken())}`;

    const env = buildSyncEnvelope(
      createDefaultState(),
      false,
      1_700_000_000_001
    );

    await handleSyncRequest(
      putRequest(urlA, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    const r1 = await handleSyncRequest(
      new Request(urlA, { headers: { "CF-Connecting-IP": "9.9.9.9" } }),
      kv,
      tightLimiters
    );

    const r2 = await handleSyncRequest(
      new Request(urlA, { headers: { "CF-Connecting-IP": "9.9.9.9" } }),
      kv,
      tightLimiters
    );

    const countsBeforeR3 = counts();

    const r3 = await handleSyncRequest(
      new Request(urlA, { headers: { "CF-Connecting-IP": "9.9.9.9" } }),
      kv,
      tightLimiters
    );

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.headers.get("Retry-After")).toBe(
      String(SYNC_RATE_LIMIT_WINDOW_SECONDS)
    );
    expect(counts()).toStrictEqual(countsBeforeR3);
  });
});

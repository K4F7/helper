import { describe, expect, it } from "vitest";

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

function createMockKv() {
  const store = new Map<string, StoredEntry>();
  let getCount = 0;
  let putCount = 0;

  const kv: SyncKvStore = {
    async get(key: string) {
      getCount += 1;

      return store.get(key)?.value ?? null;
    },
    async put(
      key: string,
      value: string,
      options?: { expirationTtl?: number }
    ) {
      putCount += 1;
      store.set(key, { value, expirationTtl: options?.expirationTtl });
    },
  };

  return {
    store,
    kv,
    counts: () => ({ getCount, putCount }),
  };
}

function makeCounterLimiter(maxHits: number): SyncRateLimiter {
  const hits = new Map<string, number>();

  return {
    async limit({ key }) {
      const next = (hits.get(key) ?? 0) + 1;
      hits.set(key, next);

      return { success: next <= maxHits };
    },
  };
}

function createMockLimiters(
  readByIp = 180,
  writeByKey = 15,
  writeByIp = 120
): SyncRateLimiters {
  return {
    readByIp: makeCounterLimiter(readByIp),
    writeByKey: makeCounterLimiter(writeByKey),
    writeByIp: makeCounterLimiter(writeByIp),
  };
}

function putRequest(
  url: string,
  body: BodyInit,
  extraHeaders?: Record<string, string>
) {
  return new Request(url, {
    method: "PUT",
    headers: {
      Origin: SAME_ORIGIN,
      "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body,
  });
}

describe("cloud sync helpers and Worker KV API", () => {
  it("generates high-entropy base64url tokens, hashes deterministically, and parses URL hash safely", async () => {
    const token1 = generateSyncToken();
    const token2 = generateSyncToken();

    expect(SYNC_TOKEN_RE.test(token1)).toBe(true);
    expect(token1.length).toBe(24);
    expect(token1).not.toBe(token2);

    const hashA = await hashSyncToken(token1);
    const hashB = await hashSyncToken(token1);
    const hashOther = await hashSyncToken(token2);

    expect(SYNC_HASH_RE.test(hashA)).toBe(true);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashOther);

    expect(extractSyncTokenFromHash(`#sync=${token1}`)).toBe(token1);
    expect(extractSyncTokenFromHash(`#sync=${token1}&tab=round1`)).toBe(token1);
    expect(extractSyncTokenFromHash("#sync=short")).toBeNull();
    expect(
      extractSyncTokenFromHash("#sync=../escape-attempt-12345")
    ).toBeNull();
    expect(extractSyncTokenFromHash("#other=1234567890123456")).toBeNull();
    expect(buildSyncUrl(`${SAME_ORIGIN}/`, token1)).toBe(
      `${SAME_ORIGIN}/#sync=${token1}`
    );

    const shareText = buildSyncShareText(`${SAME_ORIGIN}/`, token1);

    expect(shareText.endsWith(`\n${SAME_ORIGIN}/#sync=${token1}`)).toBe(true);
  });

  it("handles GET, PUT, conflict detection, write deduplication, origin check, rate limits, and size cap", async () => {
    const { store, kv, counts } = createMockKv();
    const limiters = createMockLimiters(60, 15);
    const token = generateSyncToken();
    const keyHash = await hashSyncToken(token);
    const apiUrl = `${SAME_ORIGIN}/api/sync/${keyHash}`;

    // 1. Unknown API path -> 404
    const unknownRes = await handleSyncRequest(
      new Request(`${SAME_ORIGIN}/api/other`),
      kv,
      limiters
    );

    expect(unknownRes.status).toBe(404);

    // 2. Invalid key hash -> 400
    const badKeyRes = await handleSyncRequest(
      new Request(`${SAME_ORIGIN}/api/sync/not-a-sha256`),
      kv,
      limiters
    );

    expect(badKeyRes.status).toBe(400);

    // 3. Disallowed method -> 405
    const postRes = await handleSyncRequest(
      new Request(apiUrl, { method: "POST" }),
      kv,
      limiters
    );

    expect(postRes.status).toBe(405);
    expect(postRes.headers.get("Allow")).toBe("GET, PUT");

    // 4. Cross-origin / missing-origin PUT -> 403 before touching KV
    const noOriginPut = await handleSyncRequest(
      new Request(apiUrl, { method: "PUT", body: "{}" }),
      kv,
      limiters
    );

    expect(noOriginPut.status).toBe(403);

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

    expect(evilOriginPut.status).toBe(403);

    const crossSitePut = await handleSyncRequest(
      new Request(apiUrl, {
        method: "PUT",
        headers: { Origin: SAME_ORIGIN, "Sec-Fetch-Site": "cross-site" },
        body: "{}",
      }),
      kv,
      limiters
    );

    expect(crossSitePut.status).toBe(403);

    const emptyFetchSitePut = await handleSyncRequest(
      new Request(apiUrl, {
        method: "PUT",
        headers: { Origin: SAME_ORIGIN, "Sec-Fetch-Site": "" },
        body: "{}",
      }),
      kv,
      limiters
    );

    expect(emptyFetchSitePut.status).toBe(403);
    expect(counts()).toEqual({ getCount: 0, putCount: 0 });

    // 5. GET missing -> 404 with no-store headers
    const missRes = await handleSyncRequest(
      new Request(apiUrl, { method: "GET" }),
      kv,
      limiters
    );

    expect(missRes.status).toBe(404);
    expect(missRes.headers.get("Cache-Control")).toBe("no-store");
    expect(missRes.headers.get("X-Content-Type-Options")).toBe("nosniff");

    // 6. PUT valid snapshot -> 200 and stores with 400-day TTL
    const state = {
      ...createDefaultState(),
      currentClass: "软件工程257",
      selectedKeys: ["1005404612|001|胡蓉"],
      completedModules: ["美育选修"],
      priorModuleCredits: { 专业方向选修课: 3 },
      req: { 专业方向选修课: 21, 学科开放选修课: 2 },
    };

    const envV1 = buildSyncEnvelope(state, false, 1_700_000_000_100);

    const put1 = await handleSyncRequest(
      putRequest(apiUrl, JSON.stringify(envV1)),
      kv,
      limiters
    );

    expect(put1.status).toBe(200);
    expect(store.get(`sync:v1:${keyHash}`)?.expirationTtl).toBe(
      SYNC_TTL_SECONDS
    );
    expect(counts().putCount).toBe(1);

    // 7. No-op PUT (identical state with different req key order & newer timestamp) skips kv.put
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

    const noopJson = (await putNoop.json()) as {
      ok: boolean;
      unchanged: boolean;
      updatedAt: number;
    };

    expect(noopJson).toEqual({
      ok: true,
      unchanged: true,
      updatedAt: envV1.updatedAt,
    });
    expect(counts().putCount).toBe(1);

    // 8. GET returns stored envelope verbatim
    const get1 = await handleSyncRequest(
      new Request(apiUrl, { method: "GET" }),
      kv,
      limiters
    );

    expect(get1.status).toBe(200);

    const get1Json = (await get1.json()) as {
      ok: boolean;
      record: typeof envV1;
    };

    expect(get1Json.ok).toBe(true);
    expect(get1Json.record).toEqual(envV1);

    // 9. PUT with older updatedAt -> 409 Conflict with newer cloud record preserved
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

    expect(putStale.status).toBe(409);

    const staleJson = (await putStale.json()) as {
      conflict: boolean;
      record: typeof envV1;
    };

    expect(staleJson.conflict).toBe(true);
    expect(staleJson.record.state.currentClass).toBe("软件工程257");

    // 10. PUT with newer updatedAt BUT stale X-Expected-Updated-At -> 409 Conflict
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

    expect(putStaleBase.status).toBe(409);

    // 11. PUT with matching X-Expected-Updated-At and newer updatedAt -> 200 overwrites cleanly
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

    expect(putNew.status).toBe(200);
    expect(counts().putCount).toBe(2);

    const get2 = await handleSyncRequest(
      new Request(apiUrl, { method: "GET" }),
      kv,
      limiters
    );

    const get2Json = (await get2.json()) as { record: typeof newerEnv };

    expect(get2Json.record.includeOverflow).toBe(true);
    expect(get2Json.record.state.priorModuleCredits.专业方向选修课).toBe(6);

    // 12. Oversized body (>32 KB) -> 413 Payload Too Large (even without Content-Length header)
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

    expect(tooBigRes.status).toBe(413);

    // 13. Invalid JSON and schema-violating payloads -> 400
    const badJsonRes = await handleSyncRequest(
      putRequest(apiUrl, "{bad-json"),
      kv,
      limiters
    );

    expect(badJsonRes.status).toBe(400);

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

    expect(badSchemaRes.status).toBe(400);
  });

  it("enforces per-key and per-IP rate limits with 429 before touching KV (without cross-throttling shared NAT users)", async () => {
    const { kv, counts } = createMockKv();
    const tightLimiters = createMockLimiters(2, 1, 2);
    const keyHashA = await hashSyncToken(generateSyncToken());
    const keyHashB = await hashSyncToken(generateSyncToken());
    const keyHashC = await hashSyncToken(generateSyncToken());
    const urlA = `${SAME_ORIGIN}/api/sync/${keyHashA}`;
    const urlB = `${SAME_ORIGIN}/api/sync/${keyHashB}`;
    const urlC = `${SAME_ORIGIN}/api/sync/${keyHashC}`;

    const env = buildSyncEnvelope(
      createDefaultState(),
      false,
      1_700_000_000_001
    );

    // First write on key A from campus NAT IP passes
    const wA1 = await handleSyncRequest(
      putRequest(urlA, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    expect(wA1.status).toBe(200);

    const countsAfterWA1 = counts();

    // Second write on same key A hits per-key limit (1) -> 429 without touching KV
    const wA2 = await handleSyncRequest(
      putRequest(urlA, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    expect(wA2.status).toBe(429);
    expect(wA2.headers.get("Retry-After")).toBe(
      String(SYNC_RATE_LIMIT_WINDOW_SECONDS)
    );
    expect(counts()).toEqual(countsAfterWA1);

    // Different student (key B) behind same campus NAT IP succeeds because per-IP ceiling (2) allows it
    const wB1 = await handleSyncRequest(
      putRequest(urlB, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    expect(wB1.status).toBe(200);

    // Third distinct key from same attacker IP hits per-IP write ceiling -> 429
    const wC1 = await handleSyncRequest(
      putRequest(urlC, JSON.stringify(env), { "CF-Connecting-IP": "1.2.3.4" }),
      kv,
      tightLimiters
    );

    expect(wC1.status).toBe(429);
    expect(wC1.headers.get("Retry-After")).toBe(
      String(SYNC_RATE_LIMIT_WINDOW_SECONDS)
    );

    // Read limiter allows 2 reads then blocks the 3rd with Retry-After without touching KV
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
    expect(counts()).toEqual(countsBeforeR3);
  });
});

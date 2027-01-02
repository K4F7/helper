import { describe, expect, it } from "vitest";

import { handleDatasetRequest, matchDatasetKey } from "../worker/datasetHandler";
import type { DatasetR2Bucket } from "../worker/datasetHandler";

const makeBucket = (objects: Record<string, { etag: string; body: string }>) => {
  const entries = new Map(Object.entries(objects));

  return {
    async head(key: string) {
      const hit = entries.get(key);

      return await Promise.resolve(hit ? { httpEtag: hit.etag } : null);
    },
    async get(key: string) {
      const hit = entries.get(key);

      if (!hit) {
        return await Promise.resolve(null);
      }

      const bytes = new TextEncoder().encode(hit.body);

      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });

      return await Promise.resolve({ httpEtag: hit.etag, body });
    },
  } satisfies DatasetR2Bucket;
};

const createTrackedBucket = () => {
  let getCalls = 0;

  const baseBucket = makeBucket({
    "courses-262.json": { etag: '"abc123"', body: '{"ok":true}' },
  });

  const bucket: DatasetR2Bucket = {
    head: async (key) => await baseBucket.head(key),
    get: async (key) => {
      getCalls += 1;

      return await baseBucket.get(key);
    },
  };

  return { bucket, getCount: () => getCalls };
};

describe("datasetHandler", () => {
  it("matches flat courses-*.json and teacher-reviews.json keys and rejects traversal or private R2 prefixes", () => {
    expect(matchDatasetKey("/courses-262.json")).toBe("courses-262.json");
    expect(matchDatasetKey("/courses-262-v4.json")).toBe("courses-262-v4.json");
    expect(matchDatasetKey("/teacher-reviews.json")).toBe("teacher-reviews.json");
    expect(matchDatasetKey("/teacher-reviews-262.json")).toBeNull();
    expect(matchDatasetKey("/courses-../secret.json")).toBeNull();
    expect(matchDatasetKey("/backups/teacher-reviews/latest.tar.gz")).toBeNull();
    expect(matchDatasetKey("/api/sync/abc")).toBeNull();
  });

  it("serves R2 JSON with ETag and Cache-Control headers on GET", async () => {
    const { bucket } = createTrackedBucket();

    const res = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json"),
      bucket
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('"abc123"');
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  it("streams R2 JSON body and calls bucket.get once on GET", async () => {
    const { bucket, getCount } = createTrackedBucket();

    const res = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json"),
      bucket
    );

    await expect(res.text()).resolves.toBe('{"ok":true}');
    expect(getCount()).toBe(1);
  });

  it("returns 304 without calling bucket.get on matching If-None-Match", async () => {
    const { bucket, getCount } = createTrackedBucket();

    const notModified = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json", {
        headers: { "If-None-Match": '"abc123"' },
      }),
      bucket
    );

    expect(notModified.status).toBe(304);
    expect(notModified.headers.get("content-type")).toBeNull();
    await expect(notModified.text()).resolves.toBe("");
    expect(getCount()).toBe(0);
  });

  it("handles HEAD requests with ETag without calling bucket.get", async () => {
    const { bucket, getCount } = createTrackedBucket();

    const headRes = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json", { method: "HEAD" }),
      bucket
    );

    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("etag")).toBe('"abc123"');
    expect(getCount()).toBe(0);
  });

  it("passes through 304 responses from static assets fallback on R2 miss", async () => {
    const bucket = makeBucket({});

    const assets304 = {
      fetch: async () =>
        await Promise.resolve(
          new Response(null, {
            status: 304,
            headers: { ETag: '"local-1"' },
          })
        ),
    };

    const res = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json", {
        headers: { "If-None-Match": '"local-1"' },
      }),
      bucket,
      assets304
    );

    expect(res.status).toBe(304);
    expect(res.headers.get("etag")).toBe('"local-1"');
  });

  it("serves teacher-reviews.json from R2 with ETag revalidation", async () => {
    const bucket = makeBucket({
      "teacher-reviews.json": { etag: '"rev1"', body: '{"version":1,"reviews":{}}' },
    });

    const res = await handleDatasetRequest(
      new Request("https://pick.sein.moe/teacher-reviews.json"),
      bucket
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('"rev1"');
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(res.headers.get("content-type")).toContain("application/json");
    await expect(res.text()).resolves.toBe('{"version":1,"reviews":{}}');

    const notModified = await handleDatasetRequest(
      new Request("https://pick.sein.moe/teacher-reviews.json", {
        headers: { "If-None-Match": '"rev1"' },
      }),
      bucket
    );

    expect(notModified.status).toBe(304);
  });

  it("rejects non-GET/HEAD methods with 405", async () => {
    const bucket = makeBucket({});

    const res = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json", { method: "POST" }),
      bucket
    );

    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET, HEAD");
  });

  it("falls back to non-HTML static assets on R2 miss and returns 404 JSON for SPA HTML", async () => {
    const bucket = makeBucket({});

    const jsonAssets = {
      fetch: async () =>
        await Promise.resolve(
          new Response('{"local":true}', {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        ),
    };

    const hitFallback = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json"),
      bucket,
      jsonAssets
    );

    expect(hitFallback.status).toBe(200);
    await expect(hitFallback.text()).resolves.toBe('{"local":true}');

    const spaAssets = {
      fetch: async () =>
        await Promise.resolve(
          new Response("<!doctype html>", {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          })
        ),
    };

    const missFallback = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json"),
      bucket,
      spaAssets
    );

    expect(missFallback.status).toBe(404);
    await expect(missFallback.json()).resolves.toStrictEqual({
      ok: false,
      error: "not_found",
    });
  });
});

import { describe, expect, it } from "vitest";

import {
  handleDatasetRequest,
  matchDatasetKey,
} from "../worker/datasetHandler";
import type {
  DatasetBucketObject,
  DatasetR2Bucket,
} from "../worker/datasetHandler";

function makeBucket(
  objects: Record<string, { etag: string; body: string }>
): DatasetR2Bucket {
  return {
    async head(key: string): Promise<DatasetBucketObject | null> {
      const hit = objects[key];

      return hit ? { httpEtag: hit.etag } : null;
    },
    async get(key: string): Promise<DatasetBucketObject | null> {
      const hit = objects[key];

      if (!hit) {
        return null;
      }

      const bytes = new TextEncoder().encode(hit.body);

      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });

      return { httpEtag: hit.etag, body };
    },
  };
}

describe("datasetHandler", () => {
  it("matches only flat courses-*.json keys and rejects traversal", () => {
    expect(matchDatasetKey("/courses-262.json")).toBe("courses-262.json");
    expect(matchDatasetKey("/courses-262-v4.json")).toBe("courses-262-v4.json");
    expect(matchDatasetKey("/courses-../secret.json")).toBeNull();
    expect(matchDatasetKey("/api/sync/abc")).toBeNull();
  });

  it("serves R2 JSON with ETag and returns 304 without calling bucket.get on matching If-None-Match", async () => {
    let getCalls = 0;

    const baseBucket = makeBucket({
      "courses-262.json": { etag: '"abc123"', body: '{"ok":true}' },
    });

    const bucket: DatasetR2Bucket = {
      head: (key) => baseBucket.head(key),
      get: (key) => {
        getCalls += 1;

        return baseBucket.get(key);
      },
    };

    const res = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json"),
      bucket
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('"abc123"');
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=0, must-revalidate"
    );
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.text()).toBe('{"ok":true}');
    expect(getCalls).toBe(1);

    const notModified = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json", {
        headers: { "If-None-Match": '"abc123"' },
      }),
      bucket
    );

    expect(notModified.status).toBe(304);
    expect(notModified.headers.get("content-type")).toBeNull();
    expect(await notModified.text()).toBe("");
    expect(getCalls).toBe(1);

    const headRes = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json", { method: "HEAD" }),
      bucket
    );

    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("etag")).toBe('"abc123"');
    expect(getCalls).toBe(1);
  });

  it("passes through 304 responses from static assets fallback on R2 miss", async () => {
    const bucket = makeBucket({});

    const assets304 = {
      async fetch() {
        return new Response(null, {
          status: 304,
          headers: { ETag: '"local-1"' },
        });
      },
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
      async fetch() {
        return new Response('{"local":true}', {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    };

    const hitFallback = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json"),
      bucket,
      jsonAssets
    );

    expect(hitFallback.status).toBe(200);
    expect(await hitFallback.text()).toBe('{"local":true}');

    const spaAssets = {
      async fetch() {
        return new Response("<!doctype html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      },
    };

    const missFallback = await handleDatasetRequest(
      new Request("https://pick.sein.moe/courses-262.json"),
      bucket,
      spaAssets
    );

    expect(missFallback.status).toBe(404);
    expect(await missFallback.json()).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

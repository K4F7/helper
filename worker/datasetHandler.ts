import { jsonResponse } from "./syncHandler";

const DATASET_PATH_RE = /^\/(courses-[a-zA-Z0-9._-]+\.json)$/;

const DATASET_CACHE_CONTROL = "public, max-age=0, must-revalidate";

export interface DatasetBucketObject {
  readonly httpEtag: string;
  readonly body?: ReadableStream | null;
}

export interface DatasetR2Bucket {
  head: (key: string) => Promise<DatasetBucketObject | null>;
  get: (key: string) => Promise<DatasetBucketObject | null>;
}

export interface StaticAssetsFetcher {
  fetch: (input: Request) => Promise<Response>;
}

function etagMatches(ifNoneMatch: string | null, httpEtag: string): boolean {
  if (!ifNoneMatch) {
    return false;
  }

  const trimmed = ifNoneMatch.trim();

  if (trimmed === "*") {
    return true;
  }

  return trimmed
    .split(",")
    .map((part) => part.trim())
    .some(
      (tag) =>
        tag === httpEtag || tag === `W/${httpEtag}` || `W/${tag}` === httpEtag
    );
}

export function matchDatasetKey(pathname: string): string | null {
  const match = DATASET_PATH_RE.exec(pathname);

  if (!match) {
    return null;
  }

  const key = match[1];

  if (key.includes("..")) {
    return null;
  }

  return key;
}

export async function handleDatasetRequest(
  request: Request,
  bucket: DatasetR2Bucket,
  assets?: StaticAssetsFetcher
): Promise<Response> {
  const url = new URL(request.url);
  const key = matchDatasetKey(url.pathname);

  if (!key) {
    return jsonResponse({ ok: false, error: "not_found" }, 404);
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, {
      Allow: "GET, HEAD",
    });
  }

  const isHead = request.method === "HEAD";
  const ifNoneMatch = request.headers.get("if-none-match");

  // Check metadata first on HEAD or conditional GET to avoid opening an unused R2 body stream
  if (isHead || ifNoneMatch) {
    const meta = await bucket.head(key);

    if (meta) {
      const revalidateHeaders: Record<string, string> = {
        "Cache-Control": DATASET_CACHE_CONTROL,
        ETag: meta.httpEtag,
      };

      if (etagMatches(ifNoneMatch, meta.httpEtag)) {
        return new Response(null, { status: 304, headers: revalidateHeaders });
      }

      if (isHead) {
        return new Response(null, {
          status: 200,
          headers: {
            ...revalidateHeaders,
            "Content-Type": "application/json; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    } else if (assets) {
      const fallback = await assets.fetch(request);

      const contentType = (
        fallback.headers.get("content-type") || ""
      ).toLowerCase();

      if (
        (fallback.ok || fallback.status === 304) &&
        !contentType.includes("text/html")
      ) {
        return fallback;
      }

      return jsonResponse({ ok: false, error: "not_found" }, 404);
    } else {
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }
  }

  const obj = await bucket.get(key);

  if (!obj) {
    if (assets) {
      const fallback = await assets.fetch(request);

      const contentType = (
        fallback.headers.get("content-type") || ""
      ).toLowerCase();

      if (
        (fallback.ok || fallback.status === 304) &&
        !contentType.includes("text/html")
      ) {
        return fallback;
      }
    }

    return jsonResponse({ ok: false, error: "not_found" }, 404);
  }

  if (etagMatches(ifNoneMatch, obj.httpEtag)) {
    await obj.body?.cancel();

    return new Response(null, {
      status: 304,
      headers: {
        "Cache-Control": DATASET_CACHE_CONTROL,
        ETag: obj.httpEtag,
      },
    });
  }

  return new Response(obj.body ?? null, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": DATASET_CACHE_CONTROL,
      ETag: obj.httpEtag,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

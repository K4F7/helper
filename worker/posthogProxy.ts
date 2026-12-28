import { jsonResponse } from "./httpUtils";

/**
 * Neutral first-party path prefix matching `/api/*` in `cloudflare.config.ts`.
 * Avoids adblock filter keywords (`/analytics`, `/telemetry`, `/posthog`, `/ingest`, `/track`).
 */
export const POSTHOG_PROXY_PREFIX = "/api/s";
export const POSTHOG_API_HOST = "us.i.posthog.com";
export const POSTHOG_ASSETS_HOST = "us-assets.i.posthog.com";
export const POSTHOG_MAX_PROXY_BYTES = 5 * 1024 * 1024;

const STRIPPED_REQUEST_HEADERS = [
  "cookie",
  "authorization",
  "host",
  "cf-connecting-ip",
  "cf-ipcountry",
  "x-forwarded-for",
  "x-real-ip",
  "true-client-ip",
] as const;

export const isPosthogProxyPath = (pathname: string) =>
  pathname === POSTHOG_PROXY_PREFIX ||
  pathname.startsWith(`${POSTHOG_PROXY_PREFIX}/`);

const isAssetsSubpath = (subpath: string) =>
  subpath.startsWith("/static/") || subpath.startsWith("/array/");

const buildUpstreamHeaders = (incoming: Headers, targetHost: string) => {
  const headers = new Headers(incoming);

  for (const name of STRIPPED_REQUEST_HEADERS) {
    headers.delete(name);
  }

  headers.set("Host", targetHost);

  return headers;
};

type StreamingRequestInit = RequestInit & {
  readonly duplex?: "half";
};

export const handlePosthogProxy = async (
  request: Request,
  fetchImpl: typeof fetch = fetch
) => {
  const url = new URL(request.url);

  if (!isPosthogProxyPath(url.pathname)) {
    return jsonResponse({ ok: false, error: "not_found" }, 404);
  }

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: "GET, HEAD, POST, OPTIONS",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    request.method !== "POST"
  ) {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, {
      Allow: "GET, HEAD, POST, OPTIONS",
    });
  }

  const contentLength = request.headers.get("content-length");

  if (contentLength !== null && contentLength.length > 0) {
    const declared = Number(contentLength);

    if (Number.isFinite(declared) && declared > POSTHOG_MAX_PROXY_BYTES) {
      return jsonResponse({ ok: false, error: "payload_too_large" }, 413);
    }
  }

  const rawSubpath = url.pathname.slice(POSTHOG_PROXY_PREFIX.length);
  const subpath = rawSubpath.startsWith("/") ? rawSubpath : `/${rawSubpath}`;
  const isAsset = isAssetsSubpath(subpath);
  const targetHost = isAsset ? POSTHOG_ASSETS_HOST : POSTHOG_API_HOST;

  const upstreamUrl = new URL(`https://${targetHost}${subpath}${url.search}`);

  if (!isAsset && !upstreamUrl.searchParams.has("ip")) {
    upstreamUrl.searchParams.set("ip", "0");
  }

  const hasBody = request.method === "POST" && request.body !== null;

  const init: StreamingRequestInit = hasBody
    ? {
        method: request.method,
        headers: buildUpstreamHeaders(request.headers, targetHost),
        body: request.body,
        redirect: "follow",
        duplex: "half",
      }
    : {
        method: request.method,
        headers: buildUpstreamHeaders(request.headers, targetHost),
        redirect: "follow",
      };

  const upstreamRequest = new Request(upstreamUrl.toString(), init);

  try {
    const upstreamResponse = await fetchImpl(upstreamRequest);
    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.delete("set-cookie");
    responseHeaders.delete("set-cookie2");
    responseHeaders.set("X-Content-Type-Options", "nosniff");

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "posthog_proxy_error",
        subpath,
        message: error instanceof Error ? error.message : String(error),
      })
    );

    return jsonResponse({ ok: false, error: "upstream_unavailable" }, 502);
  }
};

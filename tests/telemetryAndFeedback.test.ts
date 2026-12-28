import { beforeEach, describe, expect, it, vi } from "vitest";

import { FEEDBACK_MAX_BYTES } from "@/services/feedbackSchema";
import type { StoredFeedbackRecord } from "@/services/feedbackSchema";
import {
  checkCourseQuickRevert,
  maskSensitiveInput,
  noteCourseSelection,
  QUICK_REVERT_WINDOW_MS,
  redactSyncHash,
  resetQuickRevertStateForTest,
  sanitizeSearchQueryForEvent,
  sanitizeTelemetryProperties,
} from "@/services/telemetry";

import {
  buildWebhookPayload,
  FEEDBACK_KV_PREFIX,
  FEEDBACK_PATH,
  FEEDBACK_TTL_SECONDS,
  handleFeedbackRequest,
} from "../worker/feedbackHandler";
import type { FeedbackKvStore } from "../worker/feedbackHandler";
import type { RateLimiterBinding } from "../worker/httpUtils";
import {
  handlePosthogProxy,
  isPosthogProxyPath,
  POSTHOG_API_HOST,
  POSTHOG_ASSETS_HOST,
  POSTHOG_MAX_PROXY_BYTES,
} from "../worker/posthogProxy";

const SAME_ORIGIN = "https://pick.sein.moe";

function makeCounterLimiter(maxHits: number): RateLimiterBinding {
  const hits = new Map<string, number>();

  return {
    async limit({ key }) {
      const next = (hits.get(key) ?? 0) + 1;
      hits.set(key, next);

      return { success: next <= maxHits };
    },
  };
}

function createMockFeedbackKv() {
  const store = new Map<string, { value: string; expirationTtl?: number }>();

  const kv: FeedbackKvStore = {
    async put(key, value, options) {
      store.set(key, { value, expirationTtl: options?.expirationTtl });
    },
  };

  return { store, kv };
}

function postFeedbackRequest(
  body: BodyInit,
  extraHeaders?: Record<string, string>
) {
  return new Request(`${SAME_ORIGIN}${FEEDBACK_PATH}`, {
    method: "POST",
    headers: {
      Origin: SAME_ORIGIN,
      "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body,
  });
}

describe("PostHog first-party Worker reverse proxy (/api/s/*)", () => {
  it("matches only /api/s and /api/s/* paths", () => {
    expect(isPosthogProxyPath("/api/s")).toBe(true);
    expect(isPosthogProxyPath("/api/s/e/")).toBe(true);
    expect(isPosthogProxyPath("/api/s/static/recorder.js")).toBe(true);
    expect(isPosthogProxyPath("/api/sync/abc")).toBe(false);
    expect(isPosthogProxyPath("/api/feedback")).toBe(false);
  });

  it("routes ingestion vs static/array assets, strips client IP & cookies, and streams binary bodies intact", async () => {
    const capturedRequests: Request[] = [];

    const binaryPayload = new Uint8Array([
      0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef,
    ]);

    const fakeFetch: typeof fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      capturedRequests.push(req);

      return new Response('{"status":1}', {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Set-Cookie": "ph_cookie=should_be_stripped; Path=/",
        },
      });
    };

    // 1. Ingestion POST (/api/s/s/ session replay chunk) -> us.i.posthog.com with ip=0 & raw binary preserved
    const ingestReq = new Request(`${SAME_ORIGIN}/api/s/s/?v=1`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "gzip",
        Cookie: "local_cookie=secret",
        "CF-Connecting-IP": "203.0.113.42",
        "X-Forwarded-For": "203.0.113.42",
      },
      body: binaryPayload,
    });

    const ingestRes = await handlePosthogProxy(ingestReq, fakeFetch);

    expect(ingestRes.status).toBe(200);
    expect(ingestRes.headers.get("set-cookie")).toBeNull();
    expect(capturedRequests).toHaveLength(1);

    const forwardedIngest = capturedRequests[0];
    const forwardedUrl = new URL(forwardedIngest.url);

    expect(forwardedUrl.hostname).toBe(POSTHOG_API_HOST);
    expect(forwardedUrl.pathname).toBe("/s/");
    expect(forwardedUrl.searchParams.get("v")).toBe("1");
    expect(forwardedUrl.searchParams.get("ip")).toBe("0");
    expect(forwardedIngest.headers.get("cookie")).toBeNull();
    expect(forwardedIngest.headers.get("cf-connecting-ip")).toBeNull();
    expect(forwardedIngest.headers.get("x-forwarded-for")).toBeNull();

    const forwardedBytes = new Uint8Array(await forwardedIngest.arrayBuffer());

    expect([...forwardedBytes]).toEqual([...binaryPayload]);

    // 2. Static asset GET (/api/s/static/recorder.js) -> us-assets.i.posthog.com without mutating query
    const assetReq = new Request(
      `${SAME_ORIGIN}/api/s/static/recorder.js?v=1.467.13`
    );

    const assetRes = await handlePosthogProxy(assetReq, fakeFetch);

    expect(assetRes.status).toBe(200);

    const forwardedAssetUrl = new URL(capturedRequests[1].url);

    expect(forwardedAssetUrl.hostname).toBe(POSTHOG_ASSETS_HOST);
    expect(forwardedAssetUrl.pathname).toBe("/static/recorder.js");
    expect(forwardedAssetUrl.searchParams.has("ip")).toBe(false);

    // 3. Remote array config (/api/s/array/phc_test/config.js) -> us-assets.i.posthog.com
    const arrayReq = new Request(
      `${SAME_ORIGIN}/api/s/array/phc_test/config.js`
    );

    await handlePosthogProxy(arrayReq, fakeFetch);

    expect(new URL(capturedRequests[2].url).hostname).toBe(POSTHOG_ASSETS_HOST);
  });

  it("rejects disallowed methods, oversized payloads, and handles upstream failures cleanly", async () => {
    const methodRes = await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/e/`, { method: "DELETE" })
    );

    expect(methodRes.status).toBe(405);

    const largeRes = await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/s/`, {
        method: "POST",
        headers: { "Content-Length": String(POSTHOG_MAX_PROXY_BYTES + 1) },
        body: "x",
      })
    );

    expect(largeRes.status).toBe(413);

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const failRes = await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/e/`, { method: "POST", body: "{}" }),
      async () => {
        throw new Error("network down");
      }
    );

    expect(failRes.status).toBe(502);

    errSpy.mockRestore();
  });
});

describe("In-app micro-feedback Worker API (/api/feedback)", () => {
  it("validates origin, method, rate limit, size cap, and schema, then stores to KV and triggers webhook", async () => {
    const { store, kv } = createMockFeedbackKv();
    const limiter = makeCounterLimiter(2);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    // 1. Wrong method -> 405
    const getRes = await handleFeedbackRequest(
      new Request(`${SAME_ORIGIN}${FEEDBACK_PATH}`),
      kv,
      limiter
    );

    expect(getRes.status).toBe(405);

    // 2. Cross-origin POST -> 403
    const crossOriginRes = await handleFeedbackRequest(
      new Request(`${SAME_ORIGIN}${FEEDBACK_PATH}`, {
        method: "POST",
        headers: {
          Origin: "https://evil.example",
          "Sec-Fetch-Site": "cross-site",
        },
        body: JSON.stringify({ category: "ux", message: "test" }),
      }),
      kv,
      limiter
    );

    expect(crossOriginRes.status).toBe(403);

    // 3. Whitespace-only message -> 400 (consumes 1 of 2 rate-limit tokens)
    const shortRes = await handleFeedbackRequest(
      postFeedbackRequest(JSON.stringify({ category: "ux", message: "   " })),
      kv,
      limiter
    );

    expect(shortRes.status).toBe(400);

    // 4. Valid submission with context, PostHog session ID & Feishu webhook via waitUntil
    const webhookCalls: { url: string; body: unknown }[] = [];
    const waited: Promise<unknown>[] = [];

    const validRes = await handleFeedbackRequest(
      postFeedbackRequest(
        JSON.stringify({
          category: "missing_course",
          message: "  第一轮搜不到博弈论通识课  ",
          contact: " 123456@qq.com ",
          posthogSessionId: "0195f000-1111-7000-8000-abcdef123456",
          context: {
            activeTab: "round1",
            grade: "24",
            currentClass: "24会计1",
            campus: "蛟桥园南区",
            selectedCount: 5,
            totalCredits: 18.5,
            includeOverflow: false,
            viewport: "1440x900",
            touch: false,
          },
        })
      ),
      kv,
      limiter,
      {
        now: () => 1_766_838_000_000,
        webhookUrl: "https://open.feishu.cn/open-apis/bot/v2/hook/mock",
        ctx: {
          waitUntil(p) {
            waited.push(p);
          },
        },
        fetchImpl: async (input, init) => {
          webhookCalls.push({
            url: String(input),
            body: JSON.parse(String(init?.body ?? "{}")),
          });

          return new Response('{"code":0}', { status: 200 });
        },
      }
    );

    expect(validRes.status).toBe(200);

    const json = (await validRes.json()) as { ok: boolean; id: string };

    expect(json.ok).toBe(true);
    expect(json.id.length).toBeGreaterThan(10);

    await Promise.all(waited);

    expect(store.size).toBe(1);

    const [[kvKey, entry]] = [...store.entries()];

    expect(kvKey.startsWith(`${FEEDBACK_KV_PREFIX}1766838000000:`)).toBe(true);
    expect(entry.expirationTtl).toBe(FEEDBACK_TTL_SECONDS);

    const stored = JSON.parse(entry.value) as StoredFeedbackRecord;

    expect(stored.message).toBe("第一轮搜不到博弈论通识课");
    expect(stored.contact).toBe("123456@qq.com");
    expect(stored.posthogSessionId).toBe(
      "0195f000-1111-7000-8000-abcdef123456"
    );
    expect(stored.context?.activeTab).toBe("round1");

    expect(webhookCalls).toHaveLength(1);

    const feishuBody = webhookCalls[0].body as {
      msg_type: string;
      content: { text: string };
    };

    expect(feishuBody.msg_type).toBe("text");
    expect(feishuBody.content.text).toContain("找不到课");
    expect(feishuBody.content.text).toContain(
      "https://us.posthog.com/replay/0195f000-1111-7000-8000-abcdef123456"
    );

    // 5. Third hit from same IP exceeds limiter(2) -> 429
    const limitedRes = await handleFeedbackRequest(
      postFeedbackRequest(
        JSON.stringify({ category: "ux", message: "第三条触发限流" })
      ),
      kv,
      limiter
    );

    expect(limitedRes.status).toBe(429);

    // 6. Oversized body -> 413
    const freshLimiter = makeCounterLimiter(5);

    const hugeRes = await handleFeedbackRequest(
      postFeedbackRequest("a".repeat(FEEDBACK_MAX_BYTES + 100)),
      kv,
      freshLimiter
    );

    expect(hugeRes.status).toBe(413);

    infoSpy.mockRestore();
  });

  it("adapts webhook payloads for WeCom, Discord, and generic JSON endpoints", () => {
    const sample: StoredFeedbackRecord = {
      version: 1,
      id: "test-id",
      createdAt: "2026-12-27T12:00:00.000Z",
      category: "suggestion",
      message: "希望能导出日历 ICS",
    };

    const wecom = buildWebhookPayload(
      "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=1",
      sample
    ) as { msgtype: string; text: { content: string } };

    expect(wecom.msgtype).toBe("text");
    expect(wecom.text.content).toContain("功能建议");

    const discord = buildWebhookPayload(
      "https://discord.com/api/webhooks/1/abc",
      sample
    ) as {
      content: string;
    };

    expect(discord.content).toContain("希望能导出日历 ICS");

    const generic = buildWebhookPayload(
      "https://hooks.example.com/notify",
      sample
    ) as {
      text: string;
      feedback: StoredFeedbackRecord;
    };

    expect(generic.feedback.id).toBe("test-id");
  });
});

describe("Frontend telemetry privacy guards & quick-revert friction detector", () => {
  beforeEach(() => {
    resetQuickRevertStateForTest();
  });

  it("scrubs #sync= secret tokens and $ip while keeping normal URLs and course queries readable", () => {
    expect(
      redactSyncHash("https://pick.sein.moe/#sync=AbCdEfGhIjKlMnOpQrStUvWx")
    ).toBe("https://pick.sein.moe/#sync=[REDACTED]");
    expect(
      redactSyncHash(
        "https://pick.sein.moe/#sync=AbCdEfGhIjKlMnOpQrStUvWx&tab=round2"
      )
    ).toBe("https://pick.sein.moe/#sync=[REDACTED]&tab=round2");
    expect(redactSyncHash("https://pick.sein.moe/#top")).toBe(
      "https://pick.sein.moe/#top"
    );

    const props = sanitizeTelemetryProperties({
      $current_url: "https://pick.sein.moe/#sync=SecretToken1234567890",
      $ip: "198.51.100.8",
      active_tab: "round1",
    });

    expect(props.$current_url).toBe("https://pick.sein.moe/#sync=[REDACTED]");
    expect("$ip" in props).toBe(false);
    expect(props.active_tab).toBe("round1");
  });

  it("masks tagged inputs and 6+ digit personal IDs while preserving course & class search text", () => {
    expect(maskSensitiveInput("博弈论")).toBe("博弈论");
    expect(maskSensitiveInput("24会计1")).toBe("24会计1");
    expect(maskSensitiveInput("15校级慕课")).toBe("15校级慕课");
    // 7-digit student ID or 10-digit campus card -> masked
    expect(maskSensitiveInput("2202401234")).toBe("**********");
    expect(maskSensitiveInput("学号2201234")).toBe("学号*******");
    expect(sanitizeSearchQueryForEvent("  博弈论 1901603866  ")).toBe(
      "博弈论 **********"
    );

    const fakeMaskedEl = {
      dataset: { phMask: "true" },
    };

    expect(maskSensitiveInput("user@example.com", fakeMaskedEl)).toBe(
      "****************"
    );
  });

  it("detects quick course revert within 12s window without false positives", () => {
    noteCourseSelection("offer-1", "round1", 1000);

    // Removing a different course does not trigger quick revert
    expect(
      checkCourseQuickRevert("remove", { targetKey: "offer-other", now: 3000 })
    ).toBe(false);
    // Removing the newly added course within 12s triggers quick revert once
    expect(
      checkCourseQuickRevert("remove", { targetKey: "offer-1", now: 4500 })
    ).toBe(true);
    // Consumed after firing once
    expect(checkCourseQuickRevert("undo", { now: 5000 })).toBe(false);

    // Undo after window (> 12s) does not count as quick revert
    noteCourseSelection("offer-2", "round2", 10_000);

    expect(
      checkCourseQuickRevert("undo", {
        now: 10_000 + QUICK_REVERT_WINDOW_MS + 1,
      })
    ).toBe(false);
  });
});

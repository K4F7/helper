import { beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod/mini";

import {
  FEEDBACK_MAX_BYTES,
  FeedbackCategorySchema,
  FeedbackContextSchema,
} from "@/services/feedbackSchema";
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

const FeedbackResponseSchema = z.object({
  ok: z.boolean(),
  id: z.string(),
});

const StoredFeedbackRecordSchema = z.object({
  version: z.literal(1),
  id: z.string(),
  createdAt: z.string(),
  category: FeedbackCategorySchema,
  message: z.string(),
  contact: z.optional(z.string()),
  posthogSessionId: z.optional(z.string()),
  posthogDistinctId: z.optional(z.string()),
  context: z.optional(FeedbackContextSchema),
});

const FeishuPayloadSchema = z.object({
  msg_type: z.string(),
  content: z.object({
    text: z.string(),
  }),
});

const WecomPayloadSchema = z.object({
  msgtype: z.string(),
  text: z.object({
    content: z.string(),
  }),
});

const DiscordPayloadSchema = z.object({
  content: z.string(),
});

const GenericPayloadSchema = z.object({
  feedback: StoredFeedbackRecordSchema,
});

const makeCounterLimiter = (maxHits: number) => {
  const hits = new Map<string, number>();

  return {
    async limit({ key }) {
      const next = (hits.get(key) ?? 0) + 1;
      hits.set(key, next);

      return await Promise.resolve({ success: next <= maxHits });
    },
  } satisfies RateLimiterBinding;
};

const createMockFeedbackKv = () => {
  const store = new Map<string, { value: string; expirationTtl?: number }>();

  const kv: FeedbackKvStore = {
    async put(key, value, options) {
      store.set(key, { value, expirationTtl: options?.expirationTtl });

      await Promise.resolve();
    },
  };

  return { store, kv };
};

const postFeedbackRequest = (
  body: BodyInit,
  extraHeaders?: Record<string, string>
) =>
  new Request(`${SAME_ORIGIN}${FEEDBACK_PATH}`, {
    method: "POST",
    headers: {
      Origin: SAME_ORIGIN,
      "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body,
  });

const requestUrlOf = (input: RequestInfo | URL) => {
  if (input instanceof Request) {
    return input.url;
  }

  if (input instanceof URL) {
    return input.href;
  }

  return input;
};

const createProxyCapture = () => {
  const capturedRequests: Request[] = [];

  const fakeFetch: typeof fetch = async (input) => {
    const req = input instanceof Request ? input : new Request(input);
    capturedRequests.push(req);

    return await Promise.resolve(
      new Response('{"status":1}', {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Set-Cookie": "ph_cookie=should_be_stripped; Path=/",
        },
      })
    );
  };

  return { capturedRequests, fakeFetch };
};

const buildValidFeedbackBody = () =>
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
  });

const submitValidFeedback = async (maxHits = 2) => {
  const { store, kv } = createMockFeedbackKv();
  const limiter = makeCounterLimiter(maxHits);
  const webhookCalls: { url: string; body: unknown }[] = [];
  const waited: Promise<unknown>[] = [];

  const validRes = await handleFeedbackRequest(
    postFeedbackRequest(buildValidFeedbackBody()),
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
        const req = new Request(input, init);
        const body: unknown = await req.json();

        webhookCalls.push({
          url: requestUrlOf(input),
          body,
        });

        return new Response('{"code":0}', { status: 200 });
      },
    }
  );

  await Promise.all(waited);

  return { store, kv, limiter, webhookCalls, validRes };
};

describe("PostHog first-party Worker reverse proxy (/api/s/*)", () => {
  it("matches only /api/s and /api/s/* paths", () => {
    expect(isPosthogProxyPath("/api/s")).toBeTruthy();
    expect(isPosthogProxyPath("/api/s/e/")).toBeTruthy();
    expect(isPosthogProxyPath("/api/s/static/recorder.js")).toBeTruthy();
    expect(isPosthogProxyPath("/api/sync/abc")).toBeFalsy();
    expect(isPosthogProxyPath("/api/feedback")).toBeFalsy();
  });

  it("strips response Set-Cookie and forwards ingestion POSTs with ip=0", async () => {
    const { capturedRequests, fakeFetch } = createProxyCapture();

    const binaryPayload = new Uint8Array([
      0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef,
    ]);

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
    const [forwardedIngest] = capturedRequests;
    const forwardedUrl = new URL(forwardedIngest.url);

    expect(ingestRes.status).toBe(200);
    expect(ingestRes.headers.get("set-cookie")).toBeNull();
    expect(capturedRequests).toHaveLength(1);
    expect(forwardedUrl.hostname).toBe(POSTHOG_API_HOST);
    expect(forwardedUrl.pathname).toBe("/s/");
  });

  it("preserves ingestion query params and raw binary body", async () => {
    const { capturedRequests, fakeFetch } = createProxyCapture();

    const binaryPayload = new Uint8Array([
      0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef,
    ]);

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

    await handlePosthogProxy(ingestReq, fakeFetch);

    const [forwardedIngest] = capturedRequests;
    const forwardedUrl = new URL(forwardedIngest.url);
    const forwardedBytes = new Uint8Array(await forwardedIngest.arrayBuffer());

    expect(forwardedUrl.searchParams.get("v")).toBe("1");
    expect(forwardedUrl.searchParams.get("ip")).toBe("0");
    expect([...forwardedBytes]).toStrictEqual([...binaryPayload]);
  });

  it("strips client IP and cookie headers on forwarded ingestion requests", async () => {
    const { capturedRequests, fakeFetch } = createProxyCapture();

    const binaryPayload = new Uint8Array([
      0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef,
    ]);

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

    await handlePosthogProxy(ingestReq, fakeFetch);

    const [forwardedIngest] = capturedRequests;

    expect(forwardedIngest.headers.get("cookie")).toBeNull();
    expect(forwardedIngest.headers.get("cf-connecting-ip")).toBeNull();
    expect(forwardedIngest.headers.get("x-forwarded-for")).toBeNull();
  });

  it("routes static assets and remote array config to us-assets without adding ip param", async () => {
    const { capturedRequests, fakeFetch } = createProxyCapture();

    const assetRes = await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/static/recorder.js?v=1.467.13`),
      fakeFetch
    );

    await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/array/phc_test/config.js`),
      fakeFetch
    );

    const forwardedAssetUrl = new URL(capturedRequests[0].url);

    expect(assetRes.status).toBe(200);
    expect(forwardedAssetUrl.hostname).toBe(POSTHOG_ASSETS_HOST);
    expect(forwardedAssetUrl.pathname).toBe("/static/recorder.js");
    expect(forwardedAssetUrl.searchParams.has("ip")).toBeFalsy();
    expect(new URL(capturedRequests[1].url).hostname).toBe(POSTHOG_ASSETS_HOST);
  });

  it("rejects disallowed methods, oversized payloads, and handles upstream failures cleanly", async () => {
    const methodRes = await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/e/`, { method: "DELETE" })
    );

    const largeRes = await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/s/`, {
        method: "POST",
        headers: { "Content-Length": String(POSTHOG_MAX_PROXY_BYTES + 1) },
        body: "x",
      })
    );

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const failRes = await handlePosthogProxy(
      new Request(`${SAME_ORIGIN}/api/s/e/`, { method: "POST", body: "{}" }),
      async () => await Promise.reject(new Error("network down"))
    );

    errSpy.mockRestore();

    expect(methodRes.status).toBe(405);
    expect(largeRes.status).toBe(413);
    expect(failRes.status).toBe(502);
  });
});

describe("In-app micro-feedback Worker API (/api/feedback)", () => {
  it("rejects wrong method, cross-origin POST, and whitespace-only message", async () => {
    const { kv } = createMockFeedbackKv();
    const limiter = makeCounterLimiter(2);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const getRes = await handleFeedbackRequest(
      new Request(`${SAME_ORIGIN}${FEEDBACK_PATH}`),
      kv,
      limiter
    );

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

    const shortRes = await handleFeedbackRequest(
      postFeedbackRequest(JSON.stringify({ category: "ux", message: "   " })),
      kv,
      limiter
    );

    infoSpy.mockRestore();

    expect(getRes.status).toBe(405);
    expect(crossOriginRes.status).toBe(403);
    expect(shortRes.status).toBe(400);
  });

  it("returns ok response with generated id for valid feedback submission", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { validRes } = await submitValidFeedback();

    infoSpy.mockRestore();

    const json = FeedbackResponseSchema.parse(await validRes.json());

    expect(validRes.status).toBe(200);
    expect(json.ok).toBeTruthy();
    expect(json.id.length).toBeGreaterThan(10);
  });

  it("stores feedback records to KV with expected key prefix and TTL", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { store } = await submitValidFeedback();

    infoSpy.mockRestore();

    const [[kvKey, entry]] = [...store.entries()];

    expect(store.size).toBe(1);
    expect(
      kvKey.startsWith(`${FEEDBACK_KV_PREFIX}1766838000000:`)
    ).toBeTruthy();
    expect(entry.expirationTtl).toBe(FEEDBACK_TTL_SECONDS);
  });

  it("persists trimmed feedback fields and context to KV", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { store } = await submitValidFeedback();

    infoSpy.mockRestore();

    const [[, entry]] = [...store.entries()];
    const stored = StoredFeedbackRecordSchema.parse(JSON.parse(entry.value));

    expect(stored.message).toBe("第一轮搜不到博弈论通识课");
    expect(stored.contact).toBe("123456@qq.com");
    expect(stored.posthogSessionId).toBe(
      "0195f000-1111-7000-8000-abcdef123456"
    );
    expect(stored.context?.activeTab).toBe("round1");
  });

  it("dispatches Feishu webhook with category label and replay link", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { webhookCalls } = await submitValidFeedback();

    infoSpy.mockRestore();

    const feishuBody = FeishuPayloadSchema.parse(webhookCalls[0].body);

    expect(webhookCalls).toHaveLength(1);
    expect(feishuBody.msg_type).toBe("text");
    expect(feishuBody.content.text).toContain("找不到课");
    expect(feishuBody.content.text).toContain(
      "https://us.posthog.com/replay/0195f000-1111-7000-8000-abcdef123456"
    );
  });

  it("enforces rate limit 429 and oversized payload 413", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { kv, limiter } = await submitValidFeedback(2);

    await handleFeedbackRequest(
      postFeedbackRequest(JSON.stringify({ category: "ux", message: "   " })),
      kv,
      limiter
    );

    const limitedRes = await handleFeedbackRequest(
      postFeedbackRequest(
        JSON.stringify({ category: "ux", message: "第三条触发限流" })
      ),
      kv,
      limiter
    );

    const hugeRes = await handleFeedbackRequest(
      postFeedbackRequest("a".repeat(FEEDBACK_MAX_BYTES + 100)),
      kv,
      makeCounterLimiter(5)
    );

    infoSpy.mockRestore();

    expect(limitedRes.status).toBe(429);
    expect(hugeRes.status).toBe(413);
  });

  it("adapts webhook payloads for WeCom, Discord, and generic JSON endpoints", () => {
    const sample: StoredFeedbackRecord = {
      version: 1,
      id: "test-id",
      createdAt: "2026-12-27T12:00:00.000Z",
      category: "suggestion",
      message: "希望能导出日历 ICS",
    };

    const wecom = WecomPayloadSchema.parse(
      buildWebhookPayload(
        "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=1",
        sample
      )
    );

    const discord = DiscordPayloadSchema.parse(
      buildWebhookPayload("https://discord.com/api/webhooks/1/abc", sample)
    );

    const generic = GenericPayloadSchema.parse(
      buildWebhookPayload("https://hooks.example.com/notify", sample)
    );

    expect(
      wecom.msgtype === "text" && wecom.text.content.includes("功能建议")
    ).toBeTruthy();
    expect(discord.content).toContain("希望能导出日历 ICS");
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
  });

  it("redacts $current_url and drops $ip from telemetry properties", () => {
    const props = sanitizeTelemetryProperties({
      $current_url: "https://pick.sein.moe/#sync=SecretToken1234567890",
      $ip: "198.51.100.8",
      active_tab: "round1",
    });

    expect(props.$current_url).toBe("https://pick.sein.moe/#sync=[REDACTED]");
    expect("$ip" in props).toBeFalsy();
    expect(props.active_tab).toBe("round1");
  });

  it("preserves course and class search text while masking 6+ digit personal IDs", () => {
    expect(maskSensitiveInput("博弈论")).toBe("博弈论");
    expect(maskSensitiveInput("24会计1")).toBe("24会计1");
    expect(maskSensitiveInput("15校级慕课")).toBe("15校级慕课");
    expect(maskSensitiveInput("2202401234")).toBe("**********");
    expect(maskSensitiveInput("学号2201234")).toBe("学号*******");
  });

  it("sanitizes search queries and masks tagged sensitive inputs", () => {
    const fakeMaskedEl = {
      dataset: { phMask: "true" },
    };

    expect(sanitizeSearchQueryForEvent("  博弈论 1901603866  ")).toBe(
      "博弈论 **********"
    );
    expect(maskSensitiveInput("user@example.com", fakeMaskedEl)).toBe(
      "****************"
    );
  });

  it("detects quick course revert within 12s window without false positives", () => {
    noteCourseSelection("offer-1", "round1", 1000);

    expect(
      checkCourseQuickRevert("remove", { targetKey: "offer-other", now: 3000 })
    ).toBeFalsy();
    expect(
      checkCourseQuickRevert("remove", { targetKey: "offer-1", now: 4500 })
    ).toBeTruthy();
    expect(checkCourseQuickRevert("undo", { now: 5000 })).toBeFalsy();

    noteCourseSelection("offer-2", "round2", 10_000);

    expect(
      checkCourseQuickRevert("undo", {
        now: 10_000 + QUICK_REVERT_WINDOW_MS + 1,
      })
    ).toBeFalsy();
  });
});

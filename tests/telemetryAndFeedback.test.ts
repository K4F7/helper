import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as z from "zod/mini";

import { collectCrossTabSearchHints } from "@/components/catalog/view/crossTabSearchHelpers";
import { applyLoadClass, buildIndexedDataset, createDefaultState } from "@/domain/selector";
import {
  FEEDBACK_MAX_BYTES,
  FeedbackCategorySchema,
  FeedbackContextSchema,
} from "@/services/feedbackSchema";
import type { StoredFeedbackRecord } from "@/services/feedbackSchema";
import {
  checkCourseQuickRevert,
  classifyImportErrorForTelemetry,
  extractFileExtForTelemetry,
  isAutomatedTelemetryEnvironment,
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

const postFeedbackRequest = (body: BodyInit, extraHeaders?: Record<string, string>) =>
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

interface CapturedProxyRequest {
  readonly url: string;
  readonly headers: Headers;
  readonly bytes: Uint8Array;
}

const capturedProxyRequests: CapturedProxyRequest[] = [];
const capturedWebhooks: { url: string; body: unknown }[] = [];

const mswServer = setupServer(
  http.post(`https://${POSTHOG_API_HOST}/*`, async ({ request }) => {
    capturedProxyRequests.push({
      url: request.url,
      headers: new Headers(request.headers),
      bytes: new Uint8Array(await request.arrayBuffer()),
    });

    return HttpResponse.json(
      { status: 1 },
      {
        headers: {
          "Set-Cookie": "ph_cookie=should_be_stripped; Path=/",
        },
      }
    );
  }),
  http.get(`https://${POSTHOG_ASSETS_HOST}/*`, async ({ request }) => {
    capturedProxyRequests.push({
      url: request.url,
      headers: new Headers(request.headers),
      bytes: new Uint8Array(await request.arrayBuffer()),
    });

    return HttpResponse.json(
      { status: 1 },
      {
        headers: {
          "Set-Cookie": "ph_cookie=should_be_stripped; Path=/",
        },
      }
    );
  }),
  http.post("https://open.feishu.cn/open-apis/bot/v2/hook/mock", async ({ request }) => {
    const body: unknown = await request.json();
    capturedWebhooks.push({ url: request.url, body });

    return HttpResponse.json({ code: 0 });
  })
);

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
    }
  );

  await Promise.all(waited);

  return { store, kv, limiter, webhookCalls: [...capturedWebhooks], validRes };
};

describe("Worker HTTP handlers (MSW)", () => {
  beforeAll(() => {
    mswServer.listen({ onUnhandledFrame: "error" });
  });

  afterEach(() => {
    mswServer.resetHandlers();
    capturedProxyRequests.length = 0;
    capturedWebhooks.length = 0;
  });

  afterAll(() => {
    mswServer.close();
  });

  describe("PostHog first-party Worker reverse proxy (/api/s/*)", () => {
    it("matches only /api/s and /api/s/* paths", () => {
      expect(isPosthogProxyPath("/api/s")).toBeTruthy();
      expect(isPosthogProxyPath("/api/s/e/")).toBeTruthy();
      expect(isPosthogProxyPath("/api/s/static/recorder.js")).toBeTruthy();
      expect(isPosthogProxyPath("/api/sync/abc")).toBeFalsy();
      expect(isPosthogProxyPath("/api/feedback")).toBeFalsy();
    });

    it("strips response Set-Cookie and forwards ingestion POSTs with ip=0", async () => {
      const binaryPayload = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef]);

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

      const ingestRes = await handlePosthogProxy(ingestReq);
      const [forwardedIngest] = capturedProxyRequests;
      const forwardedUrl = new URL(forwardedIngest.url);

      expect(ingestRes.status).toBe(200);
      expect(ingestRes.headers.get("set-cookie")).toBeNull();
      expect(capturedProxyRequests).toHaveLength(1);
      expect(forwardedUrl.hostname).toBe(POSTHOG_API_HOST);
      expect(forwardedUrl.pathname).toBe("/s/");
    });

    it("preserves ingestion query params and raw binary body", async () => {
      const binaryPayload = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef]);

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

      await handlePosthogProxy(ingestReq);

      const [forwardedIngest] = capturedProxyRequests;
      const forwardedUrl = new URL(forwardedIngest.url);

      expect(forwardedUrl.searchParams.get("v")).toBe("1");
      expect(forwardedUrl.searchParams.get("ip")).toBe("0");
      expect([...forwardedIngest.bytes]).toStrictEqual([...binaryPayload]);
    });

    it("strips client IP and cookie headers on forwarded ingestion requests", async () => {
      const binaryPayload = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef]);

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

      await handlePosthogProxy(ingestReq);

      const [forwardedIngest] = capturedProxyRequests;

      expect(forwardedIngest.headers.get("cookie")).toBeNull();
      expect(forwardedIngest.headers.get("cf-connecting-ip")).toBeNull();
      expect(forwardedIngest.headers.get("x-forwarded-for")).toBeNull();
    });

    it("routes static assets and remote array config to us-assets without adding ip param", async () => {
      const assetRes = await handlePosthogProxy(
        new Request(`${SAME_ORIGIN}/api/s/static/recorder.js?v=1.467.13`)
      );

      await handlePosthogProxy(new Request(`${SAME_ORIGIN}/api/s/array/phc_test/config.js`));

      const forwardedAssetUrl = new URL(capturedProxyRequests[0].url);

      expect(assetRes.status).toBe(200);
      expect(forwardedAssetUrl.hostname).toBe(POSTHOG_ASSETS_HOST);
      expect(forwardedAssetUrl.pathname).toBe("/static/recorder.js");
      expect(forwardedAssetUrl.searchParams.has("ip")).toBeFalsy();
      expect(new URL(capturedProxyRequests[1].url).hostname).toBe(POSTHOG_ASSETS_HOST);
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

      mswServer.use(http.post(`https://${POSTHOG_API_HOST}/e/`, () => HttpResponse.error()));

      const failRes = await handlePosthogProxy(
        new Request(`${SAME_ORIGIN}/api/s/e/`, { method: "POST", body: "{}" })
      );

      expect(methodRes.status).toBe(405);
      expect(largeRes.status).toBe(413);
      expect(failRes.status).toBe(502);
    });
  });

  describe("In-app micro-feedback Worker API (/api/feedback)", () => {
    it("rejects wrong method, cross-origin POST, and whitespace-only message", async () => {
      const { kv } = createMockFeedbackKv();
      const limiter = makeCounterLimiter(2);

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

      expect(getRes.status).toBe(405);
      expect(crossOriginRes.status).toBe(403);
      expect(shortRes.status).toBe(400);
    });

    it("returns ok response with generated id for valid feedback submission", async () => {
      const { validRes } = await submitValidFeedback();

      const json = FeedbackResponseSchema.parse(await validRes.json());

      expect(validRes.status).toBe(200);
      expect(json.ok).toBeTruthy();
      expect(json.id.length).toBeGreaterThan(10);
    });

    it("stores feedback records to KV with expected key prefix and TTL", async () => {
      const { store } = await submitValidFeedback();

      const [[kvKey, entry]] = [...store.entries()];

      expect(store.size).toBe(1);
      expect(kvKey.startsWith(`${FEEDBACK_KV_PREFIX}1766838000000:`)).toBeTruthy();
      expect(entry.expirationTtl).toBe(FEEDBACK_TTL_SECONDS);
    });

    it("persists trimmed feedback fields and context to KV", async () => {
      const { store } = await submitValidFeedback();

      const [[, entry]] = [...store.entries()];
      const stored = StoredFeedbackRecordSchema.parse(JSON.parse(entry.value));

      expect(stored.message).toBe("第一轮搜不到博弈论通识课");
      expect(stored.contact).toBe("123456@qq.com");
      expect(stored.posthogSessionId).toBe("0195f000-1111-7000-8000-abcdef123456");
      expect(stored.context?.activeTab).toBe("round1");
    });

    it("dispatches Feishu webhook with category label and replay link", async () => {
      const { webhookCalls } = await submitValidFeedback();

      const feishuBody = FeishuPayloadSchema.parse(webhookCalls[0].body);

      expect(webhookCalls).toHaveLength(1);
      expect(feishuBody.msg_type).toBe("text");
      expect(feishuBody.content.text).toContain("找不到课");
      expect(feishuBody.content.text).toContain(
        "https://us.posthog.com/replay/0195f000-1111-7000-8000-abcdef123456"
      );
    });

    it("enforces rate limit 429 and oversized payload 413", async () => {
      const { kv, limiter } = await submitValidFeedback(2);

      await handleFeedbackRequest(
        postFeedbackRequest(JSON.stringify({ category: "ux", message: "   " })),
        kv,
        limiter
      );

      const limitedRes = await handleFeedbackRequest(
        postFeedbackRequest(JSON.stringify({ category: "ux", message: "第三条触发限流" })),
        kv,
        limiter
      );

      const hugeRes = await handleFeedbackRequest(
        postFeedbackRequest("a".repeat(FEEDBACK_MAX_BYTES + 100)),
        kv,
        makeCounterLimiter(5)
      );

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
        buildWebhookPayload("https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=1", sample)
      );

      const discord = DiscordPayloadSchema.parse(
        buildWebhookPayload("https://discord.com/api/webhooks/1/abc", sample)
      );

      const generic = GenericPayloadSchema.parse(
        buildWebhookPayload("https://hooks.example.com/notify", sample)
      );

      expect(wecom.msgtype === "text" && wecom.text.content.includes("功能建议")).toBeTruthy();
      expect(discord.content).toContain("希望能导出日历 ICS");
      expect(generic.feedback.id).toBe("test-id");
    });
  });
});

describe("Frontend telemetry privacy guards & quick-revert friction detector", () => {
  beforeEach(() => {
    resetQuickRevertStateForTest();
  });

  it("scrubs #sync= secret tokens and $ip while keeping normal URLs and course queries readable", () => {
    expect(redactSyncHash("https://pick.sein.moe/#sync=AbCdEfGhIjKlMnOpQrStUvWx")).toBe(
      "https://pick.sein.moe/#sync=[REDACTED]"
    );
    expect(redactSyncHash("https://pick.sein.moe/#sync=AbCdEfGhIjKlMnOpQrStUvWx&tab=round2")).toBe(
      "https://pick.sein.moe/#sync=[REDACTED]&tab=round2"
    );
    expect(redactSyncHash("https://pick.sein.moe/#top")).toBe("https://pick.sein.moe/#top");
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

    expect(sanitizeSearchQueryForEvent("  博弈论 1901603866  ")).toBe("博弈论 **********");
    expect(maskSensitiveInput("user@example.com", fakeMaskedEl)).toBe("****************");
  });

  it("detects quick course revert within 12s window without false positives", () => {
    noteCourseSelection("offer-1", "round1", 1000);

    expect(checkCourseQuickRevert("remove", { targetKey: "offer-other", now: 3000 })).toBeFalsy();
    expect(checkCourseQuickRevert("remove", { targetKey: "offer-1", now: 4500 })).toBeTruthy();
    expect(checkCourseQuickRevert("undo", { now: 5000 })).toBeFalsy();

    noteCourseSelection("offer-2", "round2", 10_000);

    expect(
      checkCourseQuickRevert("undo", {
        now: 10_000 + QUICK_REVERT_WINDOW_MS + 1,
      })
    ).toBeFalsy();
  });

  it("extracts privacy-safe file extensions and classifies import error codes", () => {
    expect(extractFileExtForTelemetry("262学期预排课表.XLS")).toBe("xls");
    expect(extractFileExtForTelemetry("export.xlsx")).toBe("xlsx");
    expect(extractFileExtForTelemetry("data.csv")).toBe("csv");
    expect(extractFileExtForTelemetry("backup.json")).toBe("json");
    expect(extractFileExtForTelemetry("我的课表.pdf")).toBe("other");
    expect(extractFileExtForTelemetry("noext")).toBe("none");

    expect(classifyImportErrorForTelemetry("文件超过 30 MB 上限")).toBe("too_large");
    expect(classifyImportErrorForTelemetry("仅支持导入 .xls / .xlsx")).toBe("unsupported_ext");
    expect(classifyImportErrorForTelemetry("未识别到有效的排课表表头")).toBe("header_mismatch");
    expect(classifyImportErrorForTelemetry("Excel 文件中没有任何工作表")).toBe("empty_workbook");
    expect(classifyImportErrorForTelemetry("未解析出任何有效的排课记录")).toBe("empty_schedule");
    expect(classifyImportErrorForTelemetry("JSON 格式无效，无法解析")).toBe("invalid_json");
    expect(classifyImportErrorForTelemetry("JSON 数据结构不符合课表 Schema 要求")).toBe(
      "schema_invalid"
    );
    expect(classifyImportErrorForTelemetry("保存课表到本地 IndexedDB 失败")).toBe("storage_error");
    expect(classifyImportErrorForTelemetry("云端课表不可用（HTTP 404）")).toBe(
      "remote_fetch_error"
    );
    expect(classifyImportErrorForTelemetry("未知错误")).toBe("parse_error");
  });

  it("detects automated webdriver and zero-dimension viewport environments", () => {
    expect(
      isAutomatedTelemetryEnvironment({ webdriver: true }, { innerWidth: 1440, innerHeight: 900 })
    ).toBeTruthy();
    expect(
      isAutomatedTelemetryEnvironment({ webdriver: false }, { innerWidth: 0, innerHeight: 0 })
    ).toBeTruthy();
    expect(
      isAutomatedTelemetryEnvironment({ webdriver: false }, { innerWidth: 1280, innerHeight: 0 })
    ).toBeTruthy();
    expect(
      isAutomatedTelemetryEnvironment({ webdriver: false }, { innerWidth: 390, innerHeight: 844 })
    ).toBeFalsy();
    expect(
      isAutomatedTelemetryEnvironment({ webdriver: false }, { innerWidth: 1440, innerHeight: 900 })
    ).toBeFalsy();
  });

  it("suggests cross-tab hits when a search has zero matches on the current tab", () => {
    const dataset = buildIndexedDataset({
      blocks: ["必修课", "专业方向选修"],
      classes: [
        { name: "网络空间安全241", count: 1 },
        { name: "计算机科学与技术241", count: 1 },
      ],
      schedule: [
        {
          id: 1,
          offerKey: "1001|001|张老师",
          code: "1001",
          name: "密码学",
          credit: 3,
          teacher: "张老师",
          category: "2024专业教育课/专业方向课/必修课",
          block: "必修课",
          type: "major",
          adminClass: "网络空间安全241",
          weeksRaw: "1-16",
          weeks: [1, 2, 3, 4],
          periodRaw: "一[1-2节]",
          weekday: 1,
          start: 1,
          end: 2,
          place: "麦一教101",
          campus: "麦庐校区",
        },
        {
          id: 2,
          offerKey: "1002|001|黄玉坤",
          code: "1002",
          name: "大数据管理技术",
          credit: 2,
          teacher: "黄玉坤",
          category: "2024专业教育课/专业方向课/选修课",
          block: "专业方向选修",
          type: "elective",
          adminClass: "计算机科学与技术241",
          weeksRaw: "1-16",
          weeks: [1, 2, 3, 4],
          periodRaw: "二[3-4节]",
          weekday: 2,
          start: 3,
          end: 4,
          place: "麦一教202",
          campus: "麦庐校区",
        },
      ],
      generalCourses: [],
    });

    const state = applyLoadClass(dataset, createDefaultState(), "网络空间安全241", false);

    const emptyHints = collectCrossTabSearchHints({
      dataset,
      state,
      activeTab: "round1",
      searchQuery: "   ",
      allowOverflow: true,
      includeOverflow: false,
      allowRound2: true,
      allowOnline: true,
      isFreshman: false,
      pickedRows: [],
      mainCampus: "麦庐校区",
      lockedSet: new Set(state.lockedKeys),
      selectedKeySet: new Set(state.selectedKeys),
    });

    expect(emptyHints).toStrictEqual([]);

    const hints = collectCrossTabSearchHints({
      dataset,
      state,
      activeTab: "round1",
      searchQuery: "黄玉",
      allowOverflow: true,
      includeOverflow: false,
      allowRound2: true,
      allowOnline: true,
      isFreshman: false,
      pickedRows: [],
      mainCampus: "麦庐校区",
      lockedSet: new Set(state.lockedKeys),
      selectedKeySet: new Set(state.selectedKeys),
    });

    expect(hints).toStrictEqual([
      {
        kind: "tab",
        tab: "retake",
        label: "重修 / 跨专业 / 辅修",
        count: 1,
      },
    ]);
  });
});

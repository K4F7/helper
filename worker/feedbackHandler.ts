import {
  FEEDBACK_CATEGORY_OPTIONS,
  FEEDBACK_MAX_BYTES,
  FEEDBACK_TTL_SECONDS,
  FeedbackSubmissionSchema,
} from "../src/services/feedbackSchema";
import type {
  FeedbackCategory,
  StoredFeedbackRecord,
} from "../src/services/feedbackSchema";
import {
  clientIp,
  isSameOriginWrite,
  jsonResponse,
  rateLimitedResponse,
  readBoundedText,
} from "./httpUtils";
import type { RateLimiterBinding } from "./httpUtils";

export const FEEDBACK_PATH = "/api/feedback";
export const FEEDBACK_KV_PREFIX = "feedback:v1:";

export { FEEDBACK_TTL_SECONDS } from "../src/services/feedbackSchema";

const POSTHOG_REPLAY_BASE_URL = "https://us.posthog.com/replay/";

export interface FeedbackKvStore {
  put: (
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ) => Promise<void>;
}

export interface FeedbackExecutionContext {
  waitUntil: (promise: Promise<unknown>) => void;
}

export interface FeedbackHandlerOptions {
  readonly webhookUrl?: string;
  readonly ctx?: FeedbackExecutionContext;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
}

const categoryLabelOf = (category: FeedbackCategory) =>
  FEEDBACK_CATEGORY_OPTIONS.find((item) => item.value === category)?.label ??
  category;

export const formatFeedbackNotificationText = (
  record: StoredFeedbackRecord
) => {
  const lines: string[] = [
    `【课表助手反馈】${categoryLabelOf(record.category)}`,
    record.message,
  ];

  if (record.contact !== undefined && record.contact.length > 0) {
    lines.push(`联系方式：${record.contact}`);
  }

  if (record.context !== undefined) {
    const ctxParts: string[] = [];

    if (
      record.context.currentClass !== undefined &&
      record.context.currentClass.length > 0
    ) {
      ctxParts.push(record.context.currentClass);
    } else if (
      record.context.grade !== undefined &&
      record.context.grade.length > 0
    ) {
      ctxParts.push(`${record.context.grade}级`);
    }

    if (
      record.context.campus !== undefined &&
      record.context.campus.length > 0
    ) {
      ctxParts.push(record.context.campus);
    }

    if (record.context.activeTab !== undefined) {
      ctxParts.push(`Tab:${record.context.activeTab}`);
    }

    if (record.context.totalCredits !== undefined) {
      ctxParts.push(
        `${record.context.totalCredits}分/${record.context.selectedCount ?? 0}门`
      );
    }

    if (
      record.context.viewport !== undefined &&
      record.context.viewport.length > 0
    ) {
      ctxParts.push(
        `${record.context.viewport}${record.context.touch === true ? "(触屏)" : ""}`
      );
    }

    if (ctxParts.length > 0) {
      lines.push(`上下文：${ctxParts.join(" · ")}`);
    }
  }

  if (
    record.posthogSessionId !== undefined &&
    record.posthogSessionId.length > 0
  ) {
    lines.push(
      `录屏回放：${POSTHOG_REPLAY_BASE_URL}${record.posthogSessionId}`
    );
  }

  return lines.join("\n");
};

export type WebhookPayload =
  | { readonly msg_type: "text"; readonly content: { readonly text: string } }
  | {
      readonly msgtype: "text";
      readonly text: { readonly content: string };
    }
  | { readonly content: string }
  | { readonly text: string; readonly feedback: StoredFeedbackRecord };

export const buildWebhookPayload = (
  webhookUrl: string,
  record: StoredFeedbackRecord
) => {
  const text = formatFeedbackNotificationText(record);

  const host = (() => {
    try {
      return new URL(webhookUrl).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();

  if (host.includes("feishu.cn") || host.includes("larksuite.com")) {
    return { msg_type: "text", content: { text } } satisfies WebhookPayload;
  }

  if (host.includes("qyapi.weixin.qq.com") || host.includes("dingtalk.com")) {
    return {
      msgtype: "text",
      text: { content: text },
    } satisfies WebhookPayload;
  }

  if (host.includes("discord.com") || host.includes("discordapp.com")) {
    return { content: text } satisfies WebhookPayload;
  }

  return { text, feedback: record } satisfies WebhookPayload;
};

const dispatchFeedbackWebhook = async (
  webhookUrl: string,
  record: StoredFeedbackRecord,
  fetchImpl: typeof fetch
) => {
  try {
    const response = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(buildWebhookPayload(webhookUrl, record)),
    });

    if (!response.ok) {
      console.error(
        JSON.stringify({
          event: "feedback_webhook_failed",
          id: record.id,
          status: response.status,
        })
      );
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "feedback_webhook_error",
        id: record.id,
        message: error instanceof Error ? error.message : String(error),
      })
    );
  }
};

interface MutableFeedbackRecord {
  version: 1;
  id: string;
  createdAt: string;
  category: FeedbackCategory;
  message: string;
  contact?: string;
  posthogSessionId?: string;
  posthogDistinctId?: string;
  context?: StoredFeedbackRecord["context"];
}

const buildStoredFeedbackRecord = (
  data: ReturnType<typeof FeedbackSubmissionSchema.parse>,
  trimmedMessage: string,
  timestamp: number
) => {
  const rawContact = data.contact?.trim();
  const id = crypto.randomUUID();

  const record: MutableFeedbackRecord = {
    version: 1,
    id,
    createdAt: new Date(timestamp).toISOString(),
    category: data.category,
    message: trimmedMessage,
  };

  if (rawContact !== undefined && rawContact.length > 0) {
    record.contact = rawContact;
  }

  if (data.posthogSessionId !== undefined && data.posthogSessionId.length > 0) {
    record.posthogSessionId = data.posthogSessionId;
  }

  if (
    data.posthogDistinctId !== undefined &&
    data.posthogDistinctId.length > 0
  ) {
    record.posthogDistinctId = data.posthogDistinctId;
  }

  if (data.context !== undefined) {
    record.context = data.context;
  }

  return record satisfies StoredFeedbackRecord;
};

export const handleFeedbackRequest = async (
  request: Request,
  kv: FeedbackKvStore,
  ipLimiter: RateLimiterBinding,
  options: FeedbackHandlerOptions = {}
) => {
  const url = new URL(request.url);

  if (url.pathname !== FEEDBACK_PATH) {
    return jsonResponse({ ok: false, error: "not_found" }, 404);
  }

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405, {
      Allow: "POST",
    });
  }

  if (!isSameOriginWrite(request, url.origin)) {
    return jsonResponse({ ok: false, error: "forbidden_origin" }, 403);
  }

  const ip = clientIp(request);
  const limitResult = await ipLimiter.limit({ key: ip });

  if (!limitResult.success) {
    return rateLimitedResponse();
  }

  const bodyResult = await readBoundedText(request, FEEDBACK_MAX_BYTES);

  if (!bodyResult.ok) {
    return jsonResponse({ ok: false, error: "payload_too_large" }, 413);
  }

  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(bodyResult.text);
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const validated = FeedbackSubmissionSchema.safeParse(parsedJson);

  if (!validated.success) {
    return jsonResponse({ ok: false, error: "invalid_payload" }, 400);
  }

  const trimmedMessage = validated.data.message.trim();

  if (trimmedMessage.length < 2) {
    return jsonResponse({ ok: false, error: "message_too_short" }, 400);
  }

  const timestamp = (options.now ?? Date.now)();

  const record = buildStoredFeedbackRecord(
    validated.data,
    trimmedMessage,
    timestamp
  );

  const kvKey = `${FEEDBACK_KV_PREFIX}${String(timestamp).padStart(13, "0")}:${record.id}`;
  await kv.put(kvKey, JSON.stringify(record), {
    expirationTtl: FEEDBACK_TTL_SECONDS,
  });

  console.info(
    JSON.stringify({
      event: "user_feedback",
      id: record.id,
      category: record.category,
      message: record.message,
      hasContact: record.contact !== undefined,
      posthogSessionId: record.posthogSessionId ?? null,
      context: record.context ?? null,
    })
  );

  const webhookUrl = options.webhookUrl?.trim();

  if (webhookUrl !== undefined && webhookUrl.length > 0) {
    const task = dispatchFeedbackWebhook(
      webhookUrl,
      record,
      options.fetchImpl ?? fetch
    );

    if (options.ctx) {
      options.ctx.waitUntil(task);
    } else {
      await task;
    }
  }

  return jsonResponse({ ok: true, id: record.id }, 200);
};

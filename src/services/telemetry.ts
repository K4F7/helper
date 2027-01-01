import * as z from "zod/mini";

const POSTHOG_UI_HOST = "https://us.posthog.com";
const POSTHOG_PROXY_PATH = "/api/s";
export const QUICK_REVERT_WINDOW_MS = 12_000;
const MAX_QUEUED_EVENTS = 32;

export type TelemetryEventName =
  | "onboarding_completed"
  | "dataset_import_result"
  | "mobile_gate_shown"
  | "mobile_gate_bypassed"
  | "catalog_tab_changed"
  | "catalog_search_zero_results"
  | "course_quick_revert"
  | "undo_triggered"
  | "feature_used"
  | "course_code_copied"
  | "detail_sheet_opened"
  | "teacher_review_source_clicked"
  | "feedback_submitted"
  | "app_render_error";

export type TelemetryFeatureName =
  | "slot_filter"
  | "backup_mode"
  | "prior_progress"
  | "include_overflow"
  | "hide_early_eight"
  | "admin_partner_swap"
  | "cloud_sync_copy"
  | "cloud_sync_restore"
  | "share_dialog"
  | "share_export"
  | "credit_limit_change"
  | "cross_tab_search_jump"
  | "mobile_timetable_jump"
  | "guide_open"
  | "catalog_filter"
  | "card_mark"
  | "class_switch";

export type TelemetryProperties = Record<string, string | number | boolean | null | undefined>;

interface TelemetrySessionMeta {
  sessionId?: string;
  distinctId?: string;
}

interface QueuedEvent {
  readonly event: TelemetryEventName;
  readonly properties?: TelemetryProperties;
}

interface RecentSelection {
  readonly key: string;
  readonly activeTab: string;
  readonly timestamp: number;
}

interface TelemetryClient {
  capture: (event: string, properties?: TelemetryProperties) => void;
  get_session_id?: () => string;
  get_distinct_id?: () => string;
}

type WindowWithIdleCallback = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
};

const SYNC_HASH_SECRET_RE = /(?<prefix>#sync=)[^&\s#]+/giu;
const LONG_DIGIT_RUN_RE = /\d{6,}/gu;
const StringValueSchema = z.string();

let posthogInstance: TelemetryClient | null = null;
let initStarted = false;
const pendingQueue: QueuedEvent[] = [];
let lastSelection: RecentSelection | null = null;

/** Scrub cloud-sync secret tokens (`#sync=<token>`) from any URL or free-form string. */
export const redactSyncHash = (input: string) => {
  if (!input.includes("#sync=")) {
    return input;
  }

  return input.replaceAll(SYNC_HASH_SECRET_RE, "$<prefix>[REDACTED]");
};

/**
 * Mask personal identifiers (explicitly tagged inputs, sync tokens, or 6+ consecutive digits
 * such as student IDs / 10-digit campus cards / QQ / phone numbers) while preserving normal
 * course or major search terms in Session Replay.
 */
export const maskSensitiveInput = (text: string, element?: Pick<HTMLElement, "dataset">) => {
  if (!text) {
    return text;
  }

  if (element?.dataset.phMask === "true") {
    return "*".repeat(text.length);
  }

  const withoutSync = redactSyncHash(text);

  return withoutSync.replaceAll(LONG_DIGIT_RUN_RE, (digits) => "*".repeat(digits.length));
};

/** Sanitize outgoing event properties so `#sync=` tokens and raw IPs never leave the browser. */
export const sanitizeTelemetryProperties = <T extends object>(properties: T) => {
  let mutated = false;
  const copy = { ...properties };

  if ("$ip" in copy) {
    Reflect.deleteProperty(copy, "$ip");
    mutated = true;
  }

  for (const [key, value] of Object.entries(copy)) {
    const parsed = StringValueSchema.safeParse(value);

    if (parsed.success && parsed.data.includes("#sync=")) {
      Reflect.set(copy, key, redactSyncHash(parsed.data));
      mutated = true;
    }
  }

  return mutated ? copy : properties;
};

/** Redact ID-like numbers and sync hashes from zero-result search queries before capture. */
export const sanitizeSearchQueryForEvent = (rawQuery: string) => {
  const trimmed = rawQuery.trim().slice(0, 32);

  return maskSensitiveInput(trimmed);
};

const resolvePosthogApiKey = () => {
  const raw = import.meta.env.VITE_POSTHOG_KEY?.trim();

  if (raw === undefined || raw.length === 0) {
    return null;
  }

  if (import.meta.env.DEV && import.meta.env.VITE_POSTHOG_ENABLE_DEV !== "true") {
    return null;
  }

  return raw;
};

const scheduleAfterPaint = (task: () => void) => {
  if (typeof window === "undefined") {
    return;
  }

  const idleWindow: WindowWithIdleCallback = window;

  if (idleWindow.requestIdleCallback === undefined) {
    window.setTimeout(task, 120);
  } else {
    idleWindow.requestIdleCallback(task, { timeout: 1500 });
  }
};

const loadAndInitPosthog = async (apiKey: string) => {
  try {
    const { default: posthog } = await import("posthog-js");

    posthog.init(apiKey, {
      api_host: `${window.location.origin}${POSTHOG_PROXY_PATH}`,
      ui_host: POSTHOG_UI_HOST,
      persistence: "localStorage",
      person_profiles: "identified_only",
      autocapture: true,
      capture_pageview: true,
      capture_pageleave: true,
      capture_heatmaps: true,
      capture_dead_clicks: true,
      disable_session_recording: false,
      property_denylist: ["$ip"],
      session_recording: {
        maskAllInputs: false,
        maskInputOptions: {
          password: true,
          email: true,
        },
        maskInputFn: (text, element) => maskSensitiveInput(text, element),
      },
      before_send: (event) => ({
        ...event,
        properties: sanitizeTelemetryProperties(event.properties),
      }),
      loaded: (client) => {
        posthogInstance = client;

        while (pendingQueue.length > 0) {
          const item = pendingQueue.shift();

          if (item) {
            client.capture(item.event, item.properties);
          }
        }
      },
    });
  } catch (error) {
    console.debug("telemetry load skipped", error);
  }
};

const ALLOWED_IMPORT_EXTS = new Set(["xls", "xlsx", "csv", "json"]);

export const isAutomatedTelemetryEnvironment = (
  nav?: { readonly webdriver?: boolean },
  win?: { readonly innerWidth?: number; readonly innerHeight?: number }
) => {
  if (nav?.webdriver === true) {
    return true;
  }

  if (win !== undefined) {
    const width = win.innerWidth ?? 1;
    const height = win.innerHeight ?? 1;

    if (width <= 0 || height <= 0) {
      return true;
    }
  }

  return false;
};

export const extractFileExtForTelemetry = (fileName: string) => {
  const trimmed = fileName.trim().toLowerCase();
  const dotIdx = trimmed.lastIndexOf(".");

  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return "none";
  }

  const ext = trimmed.slice(dotIdx + 1);

  return ALLOWED_IMPORT_EXTS.has(ext) ? ext : "other";
};

export const classifyImportErrorForTelemetry = (message: string | null = "") => {
  const text = message ?? "";

  if (text.includes("超过 30 MB")) {
    return "too_large";
  }

  if (text.includes("仅支持导入")) {
    return "unsupported_ext";
  }

  if (text.includes("表头")) {
    return "header_mismatch";
  }

  if (text.includes("没有任何工作表")) {
    return "empty_workbook";
  }

  if (text.includes("未解析出任何有效的排课记录")) {
    return "empty_schedule";
  }

  if (text.includes("JSON 格式无效")) {
    return "invalid_json";
  }

  if (text.includes("Schema")) {
    return "schema_invalid";
  }

  if (text.includes("IndexedDB") || text.includes("本地")) {
    return "storage_error";
  }

  if (text.includes("云端") || text.includes("HTTP") || text.includes("HTML")) {
    return "remote_fetch_error";
  }

  return "parse_error";
};

export const initTelemetry = () => {
  if (initStarted || typeof window === "undefined") {
    return;
  }

  if (isAutomatedTelemetryEnvironment(window.navigator, window)) {
    return;
  }

  const apiKey = resolvePosthogApiKey();

  if (apiKey === null) {
    return;
  }

  initStarted = true;

  scheduleAfterPaint(() => {
    void loadAndInitPosthog(apiKey);
  });
};

export const trackEvent = (event: TelemetryEventName, properties?: TelemetryProperties) => {
  if (typeof window === "undefined") {
    return;
  }

  if (isAutomatedTelemetryEnvironment(window.navigator, window)) {
    return;
  }

  const cleaned = properties ? sanitizeTelemetryProperties(properties) : undefined;

  if (posthogInstance) {
    posthogInstance.capture(event, cleaned);

    return;
  }

  if (resolvePosthogApiKey() === null) {
    return;
  }

  if (pendingQueue.length >= MAX_QUEUED_EVENTS) {
    pendingQueue.shift();
  }

  pendingQueue.push({ event, properties: cleaned });
};

export const trackFeatureUsed = (feature: TelemetryFeatureName, extra?: TelemetryProperties) => {
  trackEvent("feature_used", { feature, ...extra });
};

export const getTelemetrySessionMeta = () => {
  const meta: TelemetrySessionMeta = {};

  if (!posthogInstance) {
    return meta;
  }

  const rawSessionId = posthogInstance.get_session_id?.();
  const rawDistinctId = posthogInstance.get_distinct_id?.();

  if (rawSessionId !== undefined && rawSessionId.length > 0) {
    meta.sessionId = rawSessionId;
  }

  if (rawDistinctId !== undefined && rawDistinctId.length > 0) {
    meta.distinctId = rawDistinctId;
  }

  return meta;
};

export const noteCourseSelection = (key: string, activeTab: string, now = Date.now()) => {
  lastSelection = { key, activeTab, timestamp: now };
};

export const checkCourseQuickRevert = (
  action: "undo" | "remove",
  options: { readonly targetKey?: string; readonly now?: number } = {}
) => {
  if (!lastSelection) {
    return false;
  }

  const now = options.now ?? Date.now();
  const elapsedMs = now - lastSelection.timestamp;

  const matchesTarget =
    action === "undo" ||
    options.targetKey === undefined ||
    options.targetKey.length === 0 ||
    options.targetKey === lastSelection.key;

  if (!matchesTarget || elapsedMs < 0 || elapsedMs > QUICK_REVERT_WINDOW_MS) {
    return false;
  }

  const { activeTab } = lastSelection;
  lastSelection = null;
  trackEvent("course_quick_revert", {
    action,
    elapsed_ms: elapsedMs,
    active_tab: activeTab,
  });

  return true;
};

/** Test-only reset for recent-selection friction state. */
export const resetQuickRevertStateForTest = () => {
  lastSelection = null;
};

export const setTelemetryClientForTest = (client: TelemetryClient | null) => {
  posthogInstance = client;
  pendingQueue.length = 0;
};

import {
  isAutomatedTelemetryEnvironment,
  maskSensitiveInput,
  sanitizeTelemetryProperties,
} from "./telemetryPrivacy";

export {
  classifyImportErrorForTelemetry,
  extractFileExtForTelemetry,
  isAutomatedTelemetryEnvironment,
  maskSensitiveInput,
  redactSyncHash,
  sanitizeSearchQueryForEvent,
  sanitizeTelemetryProperties,
} from "./telemetryPrivacy";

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
  | "course_selected"
  | "course_removed"
  | "backup_changed"
  | "course_quick_revert"
  | "undo_triggered"
  | "feature_used"
  | "course_code_copied"
  | "detail_sheet_opened"
  | "teacher_review_source_clicked"
  | "feedback_submitted"
  | "app_render_error"
  | "preload_recovery_exhausted";

export type TelemetryFeatureName =
  | "slot_filter"
  | "backup_mode"
  | "prior_progress"
  | "include_overflow"
  | "hide_early_eight"
  | "admin_partner_swap"
  | "admin_preset_restore"
  | "overflow_cleared"
  | "timetable_week_change"
  | "cloud_sync_copy"
  | "cloud_sync_restore"
  | "dataset_json_export"
  | "dataset_cleared"
  | "share_dialog"
  | "share_export"
  | "credit_limit_change"
  | "cross_tab_search_jump"
  | "mobile_timetable_jump"
  | "guide_open"
  | "tab_info_open"
  | "feedback_open"
  | "feedback_external_link"
  | "app_update_reload"
  | "catalog_filter"
  | "filter_reset"
  | "catalog_load_more"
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
  register?: (properties: TelemetryProperties) => void;
  get_session_id?: () => string;
  get_distinct_id?: () => string;
}

type WindowWithIdleCallback = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
};

let posthogInstance: TelemetryClient | null = null;
let initStarted = false;
const pendingQueue: QueuedEvent[] = [];
let registeredContext: TelemetryProperties = {};
let lastSelection: RecentSelection | null = null;

const areTelemetryContextsEqual = (a: TelemetryProperties, b: TelemetryProperties) => {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);

  if (keysA.length !== keysB.length) {
    return false;
  }

  return keysA.every((key) => Object.hasOwn(b, key) && a[key] === b[key]);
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
      capture_exceptions: true,
      capture_performance: {
        network_timing: true,
        web_vitals: true,
      },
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

        if (Object.keys(registeredContext).length > 0) {
          client.register?.(registeredContext);
        }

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

export const setTelemetryContext = (context: TelemetryProperties) => {
  const cleaned = sanitizeTelemetryProperties(context);

  if (areTelemetryContextsEqual(registeredContext, cleaned)) {
    return;
  }

  registeredContext = cleaned;

  if (typeof window === "undefined" || isAutomatedTelemetryEnvironment(window.navigator, window)) {
    return;
  }

  if (Object.keys(cleaned).length > 0) {
    posthogInstance?.register?.(cleaned);
  }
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
  registeredContext = {};
};

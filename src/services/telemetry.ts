export const POSTHOG_UI_HOST = "https://us.posthog.com";
export const POSTHOG_PROXY_PATH = "/api/s";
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
  | "feedback_submitted"
  | "app_render_error";

export type TelemetryFeatureName =
  | "slot_filter"
  | "backup_mode"
  | "prior_progress"
  | "include_overflow"
  | "admin_partner_swap"
  | "cloud_sync_copy"
  | "share_dialog"
  | "credit_limit_change";

export type TelemetryProperties = Record<
  string,
  string | number | boolean | null | undefined
>;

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
  capture: (event: string, properties?: Record<string, unknown>) => void;
  get_session_id?: () => string;
  get_distinct_id?: () => string;
}

const SYNC_HASH_SECRET_RE = /(#sync=)[^&\s#]+/gi;
const LONG_DIGIT_RUN_RE = /\d{6,}/g;

let posthogInstance: TelemetryClient | null = null;
let initStarted = false;
const pendingQueue: QueuedEvent[] = [];
let lastSelection: RecentSelection | null = null;

/** Scrub cloud-sync secret tokens (`#sync=<token>`) from any URL or free-form string. */
export function redactSyncHash(input: string): string {
  if (!input.includes("#sync=")) {
    return input;
  }

  return input.replaceAll(SYNC_HASH_SECRET_RE, "$1[REDACTED]");
}

/**
 * Mask personal identifiers (explicitly tagged inputs, sync tokens, or 6+ consecutive digits
 * such as student IDs / 10-digit campus cards / QQ / phone numbers) while preserving normal
 * course or major search terms in Session Replay.
 */
export function maskSensitiveInput(
  text: string,
  element?: Pick<HTMLElement, "dataset">
): string {
  if (!text) {
    return text;
  }

  if (element?.dataset.phMask === "true") {
    return "*".repeat(text.length);
  }

  const withoutSync = redactSyncHash(text);

  return withoutSync.replaceAll(LONG_DIGIT_RUN_RE, (digits) =>
    "*".repeat(digits.length)
  );
}

/** Sanitize outgoing event properties so `#sync=` tokens and raw IPs never leave the browser. */
export function sanitizeTelemetryProperties<T extends Record<string, unknown>>(
  properties: T
): T {
  let mutated = false;
  const copy: Record<string, unknown> = { ...properties };

  if ("$ip" in copy) {
    delete copy.$ip;
    mutated = true;
  }

  for (const [key, value] of Object.entries(copy)) {
    if (typeof value === "string" && value.includes("#sync=")) {
      copy[key] = redactSyncHash(value);
      mutated = true;
    }
  }

  return mutated ? (copy as T) : properties;
}

/** Redact ID-like numbers and sync hashes from zero-result search queries before capture. */
export function sanitizeSearchQueryForEvent(rawQuery: string): string {
  const trimmed = rawQuery.trim().slice(0, 32);

  return maskSensitiveInput(trimmed);
}

function resolvePosthogApiKey(): string | null {
  const raw = import.meta.env.VITE_POSTHOG_KEY?.trim();

  if (!raw) {
    return null;
  }

  if (
    import.meta.env.DEV &&
    import.meta.env.VITE_POSTHOG_ENABLE_DEV !== "true"
  ) {
    return null;
  }

  return raw;
}

function scheduleAfterPaint(task: () => void): void {
  if (typeof window === "undefined") {
    return;
  }

  const ric = (
    window as Window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number }
      ) => number;
    }
  ).requestIdleCallback;

  if (typeof ric === "function") {
    ric(task, { timeout: 1500 });
  } else {
    window.setTimeout(task, 120);
  }
}

export function initTelemetry(): void {
  if (initStarted || typeof window === "undefined") {
    return;
  }

  const apiKey = resolvePosthogApiKey();

  if (!apiKey) {
    return;
  }

  initStarted = true;

  scheduleAfterPaint(() => {
    void import("posthog-js")
      .then(({ default: posthog }) => {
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
          sanitize_properties: (properties) =>
            sanitizeTelemetryProperties(properties),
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
      })
      .catch((error: unknown) => {
        console.debug("telemetry load skipped", error);
      });
  });
}

export function trackEvent(
  event: TelemetryEventName,
  properties?: TelemetryProperties
): void {
  if (typeof window === "undefined") {
    return;
  }

  const cleaned = properties
    ? sanitizeTelemetryProperties(properties)
    : undefined;

  if (posthogInstance) {
    posthogInstance.capture(event, cleaned);

    return;
  }

  if (!resolvePosthogApiKey()) {
    return;
  }

  if (pendingQueue.length >= MAX_QUEUED_EVENTS) {
    pendingQueue.shift();
  }

  pendingQueue.push({ event, properties: cleaned });
}

export function trackFeatureUsed(
  feature: TelemetryFeatureName,
  extra?: TelemetryProperties
): void {
  trackEvent("feature_used", { feature, ...extra });
}

export function getTelemetrySessionMeta(): {
  readonly sessionId?: string;
  readonly distinctId?: string;
} {
  if (!posthogInstance) {
    return {};
  }

  const sessionId = posthogInstance.get_session_id?.() || undefined;
  const distinctId = posthogInstance.get_distinct_id?.() || undefined;

  return {
    ...(sessionId ? { sessionId } : {}),
    ...(distinctId ? { distinctId } : {}),
  };
}

export function noteCourseSelection(
  key: string,
  activeTab: string,
  now = Date.now()
): void {
  lastSelection = { key, activeTab, timestamp: now };
}

export function checkCourseQuickRevert(
  action: "undo" | "remove",
  options: { readonly targetKey?: string; readonly now?: number } = {}
): boolean {
  if (!lastSelection) {
    return false;
  }

  const now = options.now ?? Date.now();
  const elapsedMs = now - lastSelection.timestamp;

  const matchesTarget =
    action === "undo" ||
    !options.targetKey ||
    options.targetKey === lastSelection.key;

  if (!matchesTarget || elapsedMs < 0 || elapsedMs > QUICK_REVERT_WINDOW_MS) {
    return false;
  }

  const activeTab = lastSelection.activeTab;
  lastSelection = null;
  trackEvent("course_quick_revert", {
    action,
    elapsed_ms: elapsedMs,
    active_tab: activeTab,
  });

  return true;
}

/** Test-only reset for recent-selection friction state. */
export function resetQuickRevertStateForTest(): void {
  lastSelection = null;
}

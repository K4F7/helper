import { trackEvent } from "./telemetry";

const PRELOAD_RELOAD_STORAGE_KEY = "course-helper-preload-reload-at";
export const PRELOAD_RELOAD_COOLDOWN_MS = 15_000;

/**
 * Guard against infinite reload loops if an asset is genuinely unreachable:
 * allow automatic reload only when no auto-reload happened within the cooldown window.
 */
export const shouldAutoReloadForPreloadError = (
  lastReloadAtRaw: string | null,
  now = Date.now()
) => {
  if (lastReloadAtRaw === null || lastReloadAtRaw.length === 0) {
    return true;
  }

  const parsed = Number(lastReloadAtRaw);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return true;
  }

  return now - parsed >= PRELOAD_RELOAD_COOLDOWN_MS;
};

let installed = false;

/**
 * Recover transparently when a long-lived tab tries to lazy-load a hashed Vite chunk
 * (`xlsx` or `posthog-js`) that was replaced by a newer Cloudflare Workers deployment.
 */
export const installPreloadErrorRecovery = () => {
  if (installed || typeof window === "undefined") {
    return;
  }

  installed = true;

  window.addEventListener("vite:preloadError", (event) => {
    const now = Date.now();
    let lastRaw: string | null = null;

    try {
      lastRaw = window.sessionStorage.getItem(PRELOAD_RELOAD_STORAGE_KEY);
    } catch {
      lastRaw = null;
    }

    if (!shouldAutoReloadForPreloadError(lastRaw, now)) {
      trackEvent("preload_recovery_exhausted");

      return;
    }

    try {
      window.sessionStorage.setItem(PRELOAD_RELOAD_STORAGE_KEY, String(now));
    } catch {
      // WARNING: Skip auto-reload if sessionStorage cannot persist the cooldown guard to prevent a reload loop.
      return;
    }

    event.preventDefault();
    window.location.reload();
  });
};

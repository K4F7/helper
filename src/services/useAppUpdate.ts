import { useEffect, useState } from "react";

const CHECK_THROTTLE_MS = 60_000;
const POLL_INTERVAL_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 5000;

export function isNewerRemoteVersion(
  currentVersion: string,
  payload: unknown
): boolean {
  if (!currentVersion || !payload || typeof payload !== "object") {
    return false;
  }

  const remote = (payload as { version?: unknown }).version;

  return (
    typeof remote === "string" &&
    remote.trim().length > 0 &&
    remote !== currentVersion
  );
}

/**
 * 生产/本地预览环境静默探测 `/version.json`，发现构建版本变化时返回 `true`（不强制打断刷新）。
 */
export function useAppUpdate(): boolean {
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    const currentVersion =
      typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";

    let cleanup: (() => void) | undefined;

    if (import.meta.env.PROD && currentVersion) {
      let cancelled = false;
      let detected = false;
      let lastCheckedAt = 0;
      let activeController: AbortController | null = null;
      let intervalId: number | null = null;

      const onVisibilityChange = () => {
        if (document.visibilityState === "visible") {
          check(false);
        }
      };

      const stopPolling = () => {
        document.removeEventListener("visibilitychange", onVisibilityChange);

        if (intervalId !== null) {
          window.clearInterval(intervalId);
          intervalId = null;
        }
      };

      const check = (force = false) => {
        if (cancelled || detected) {
          return;
        }

        const now = Date.now();

        if (!force && now - lastCheckedAt < CHECK_THROTTLE_MS) {
          return;
        }

        lastCheckedAt = now;

        activeController?.abort();
        const ctrl = new AbortController();
        activeController = ctrl;
        const timer = window.setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);

        fetch(`/version.json?t=${now}`, {
          cache: "no-store",
          signal: ctrl.signal,
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data: unknown) => {
            if (cancelled || !isNewerRemoteVersion(currentVersion, data)) {
              return;
            }

            detected = true;
            stopPolling();
            setHasUpdate(true);
          })
          .catch((error: unknown) => {
            console.debug("version check skipped", error);
          })
          .finally(() => {
            window.clearTimeout(timer);

            if (activeController === ctrl) {
              activeController = null;
            }
          });
      };

      check(true);
      document.addEventListener("visibilitychange", onVisibilityChange);
      intervalId = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          check(false);
        }
      }, POLL_INTERVAL_MS);

      cleanup = () => {
        cancelled = true;
        activeController?.abort();
        stopPolling();
      };
    }

    return cleanup;
  }, []);

  return hasUpdate;
}

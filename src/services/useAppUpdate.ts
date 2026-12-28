import { useEffect, useState } from "react";
import * as z from "zod/mini";

const CHECK_THROTTLE_MS = 60_000;
const POLL_INTERVAL_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 5000;

const VersionPayloadSchema = z.object({
  version: z.optional(z.string()),
});

export type VersionPayload = z.infer<typeof VersionPayloadSchema> | null;

export const isNewerRemoteVersion = (
  currentVersion: string,
  payload: VersionPayload | undefined
) => {
  if (!currentVersion || payload === null || payload === undefined) {
    return false;
  }

  const remote = payload.version;

  return (
    remote !== undefined &&
    remote.trim().length > 0 &&
    remote !== currentVersion
  );
};

const fetchRemoteVersion = async (signal: AbortSignal) => {
  const response = await fetch(`/version.json?t=${Date.now()}`, {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    return null;
  }

  const parsed = VersionPayloadSchema.safeParse(await response.json());

  return parsed.success ? parsed.data : null;
};

const startVersionPolling = (
  currentVersion: string,
  onUpdateDetected: () => void
) => {
  let cancelled = false;
  let detected = false;
  let lastCheckedAt = 0;
  let activeController: AbortController | null = null;
  let intervalId: number | null = null;

  const stopPolling = () => {
    document.removeEventListener("visibilitychange", handleVisibilityChange);

    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  };

  const check = async (force: boolean) => {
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

    const timer = window.setTimeout(() => {
      ctrl.abort();
    }, FETCH_TIMEOUT_MS);

    try {
      const payload = await fetchRemoteVersion(ctrl.signal);

      if (cancelled || !isNewerRemoteVersion(currentVersion, payload)) {
        return;
      }

      detected = true;
      stopPolling();
      onUpdateDetected();
    } catch (error) {
      console.debug("version check skipped", error);
    } finally {
      window.clearTimeout(timer);

      if (activeController === ctrl) {
        activeController = null;
      }
    }
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      void check(false);
    }
  };

  void check(true);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  intervalId = window.setInterval(() => {
    if (document.visibilityState === "visible") {
      void check(false);
    }
  }, POLL_INTERVAL_MS);

  return () => {
    cancelled = true;
    activeController?.abort();
    stopPolling();
  };
};

/**
 * 生产/本地预览环境静默探测 `/version.json`，发现构建版本变化时返回 `true`（不强制打断刷新）。
 */
export const useAppUpdate = () => {
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    if (import.meta.env.PROD && __APP_VERSION__) {
      cleanup = startVersionPolling(__APP_VERSION__, () => {
        setHasUpdate(true);
      });
    }

    return cleanup;
  }, []);

  return hasUpdate;
};

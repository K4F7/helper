import { toast } from "sonner";

import {
  buildSyncEnvelope,
  buildSyncShareText,
  copyTextToClipboard,
  extractSyncTokenFromHash,
  hasMeaningfulSyncData,
  putRemoteRecord,
  readStoredSyncMeta,
  SYNC_DEBOUNCE_MS,
} from "@/services/cloudSync";
import type { CloudSyncStatus, PushResult } from "@/services/cloudSync";
import type { SyncEnvelope } from "@/services/syncSchema";
import { trackFeatureUsed } from "@/services/telemetry";

import { useCourseZustandStore } from "./useCourseStore";

export type PushOutcome = "ok" | "conflict" | "aborted" | "error";

export interface PushOptions {
  readonly keepalive?: boolean;
  readonly silent?: boolean;
  readonly forceTimestamp?: boolean;
}

const computeSyncUpdatedAt = (localUpdatedAt: number, forceTimestamp: boolean) =>
  localUpdatedAt > 0 && !forceTimestamp ? localUpdatedAt : Math.max(Date.now(), localUpdatedAt + 1);

export const buildStoreSyncEnvelope = (forceTimestamp: boolean) => {
  const store = useCourseZustandStore.getState();
  const updatedAt = computeSyncUpdatedAt(store.localUpdatedAt, forceTimestamp);

  return {
    pushedMutationSeq: store._localMutationSeq,
    envelope: buildSyncEnvelope(store.state, store.includeOverflow, updatedAt),
  };
};

export const applyCloudRecordWithDataset = async (record: SyncEnvelope) => {
  const store = useCourseZustandStore.getState();

  if (store.dataset.schedule.length === 0 && hasMeaningfulSyncData(record.state)) {
    await store.ensureDatasetForSync();
  }

  useCourseZustandStore.getState().applyRemoteSyncSnapshot(record);
};

export const readInitialSyncBoot = () => ({
  hashToken: typeof window === "undefined" ? null : extractSyncTokenFromHash(window.location.hash),
  stored: readStoredSyncMeta(),
});

export const formatEnableError = (result: Exclude<PushResult, { kind: "ok" }>) =>
  result.kind === "error" || result.kind === "rate_limited" ? result.message : "开启云同步失败";

export const notifyPulledApplied = (
  fromLink: boolean,
  pulledUpdatedAt: number,
  prevLocalUpdatedAt: number
) => {
  if (fromLink) {
    trackFeatureUsed("cloud_sync_restore");
    toast.success("已恢复云端课表与已修进度");
  } else if (pulledUpdatedAt > prevLocalUpdatedAt) {
    toast("已同步云端最新进度");
  }
};

export const applySyncError = (
  message: string,
  setStatus: (status: CloudSyncStatus) => void,
  setSyncError: (error: string | null) => void,
  showToast: boolean
) => {
  setStatus("error");
  setSyncError(message);

  if (showToast) {
    toast.error(message);
  }
};

export const executePushPut = async (params: {
  rawToken: string;
  forceTimestamp: boolean;
  expectedUpdatedAt: number;
  keepalive: boolean;
  resolveKeyHash: (rawToken: string) => Promise<string>;
}) => {
  const { rawToken, forceTimestamp, expectedUpdatedAt, keepalive, resolveKeyHash } = params;
  const keyHash = await resolveKeyHash(rawToken);
  const { pushedMutationSeq, envelope } = buildStoreSyncEnvelope(forceTimestamp);
  const result = await putRemoteRecord(keyHash, envelope, expectedUpdatedAt, keepalive);

  return { pushedMutationSeq, result };
};

export const copyShareLink = async (rawToken: string, justEnabled: boolean) => {
  const copied = await copyTextToClipboard(buildSyncShareText(window.location.origin, rawToken));

  if (copied) {
    toast.success("已复制同步链接，存到微信或备忘录，以后点开即可接着看");
  } else if (justEnabled) {
    toast.success("已开启云同步，请再点一次复制链接");
  } else {
    toast.error("复制失败，请检查剪贴板权限");
  }

  return copied;
};

export const applyNonConflictPushResult = (params: {
  rawToken: string;
  result: Exclude<PushResult, { kind: "conflict" }>;
  hadConcurrentEdit: boolean;
  persistMeta: (rawToken: string, syncedAt: number | null) => void;
  schedulePush: (rawToken: string, delayMs: number, silent: boolean) => void;
  clearPendingPush: () => void;
  setStatus: (status: CloudSyncStatus) => void;
  setSyncError: (error: string | null) => void;
}) => {
  const {
    rawToken,
    result,
    hadConcurrentEdit,
    persistMeta,
    schedulePush,
    clearPendingPush,
    setStatus,
    setSyncError,
  } = params;

  if (result.kind === "ok") {
    persistMeta(rawToken, result.updatedAt);

    if (hadConcurrentEdit) {
      schedulePush(rawToken, SYNC_DEBOUNCE_MS, false);
    } else {
      useCourseZustandStore.getState().setLocalUpdatedAt(result.updatedAt);
      clearPendingPush();
      setStatus("synced");
      setSyncError(null);
    }

    return "ok" satisfies PushOutcome;
  }

  if (result.kind === "rate_limited") {
    setStatus("error");
    setSyncError(result.message);
    schedulePush(rawToken, result.retryAfterMs, true);

    return "error" satisfies PushOutcome;
  }

  setStatus("error");
  setSyncError(result.message);

  return "error" satisfies PushOutcome;
};

export const shouldApplyPulledRecord = (
  pulledUpdatedAt: number,
  localUpdatedAt: number,
  localState: Parameters<typeof hasMeaningfulSyncData>[0],
  fromLink: boolean
) => fromLink || pulledUpdatedAt > localUpdatedAt || !hasMeaningfulSyncData(localState);

export const syncMissingCloudRecord = async (params: {
  rawToken: string;
  fromLink: boolean;
  pushCurrentStore: (rawToken: string, options?: PushOptions) => Promise<PushOutcome>;
  persistMeta: (rawToken: string, syncedAt: number | null) => void;
  setStatus: (status: CloudSyncStatus) => void;
}) => {
  const { rawToken, fromLink, pushCurrentStore, persistMeta, setStatus } = params;
  const store = useCourseZustandStore.getState();

  if (hasMeaningfulSyncData(store.state)) {
    const outcome = await pushCurrentStore(rawToken, {
      silent: true,
      forceTimestamp: true,
    });

    if (outcome === "ok" && fromLink) {
      toast.success("已上传本机进度到云端");
    }

    return;
  }

  persistMeta(rawToken, null);
  setStatus("synced");

  if (fromLink) {
    toast("已绑定云同步");
  }
};

export const setupTokenSyncListeners = (
  token: string,
  tokenRef: { readonly current: string | null },
  hashCacheRef: { readonly current: { token: string; hash: string } | null },
  lastSyncedAtRef: { readonly current: number | null },
  pendingPushRef: { current: boolean },
  clearPushTimer: () => void,
  resolveKeyHash: (rawToken: string) => Promise<string>,
  schedulePush: (rawToken: string, delayMs: number, silent: boolean) => void,
  pushCurrentStore: (rawToken: string, options?: PushOptions) => Promise<PushOutcome>
) => {
  void resolveKeyHash(token);
  let lastMutationSeq = useCourseZustandStore.getState()._localMutationSeq;

  const unsubscribe = useCourseZustandStore.subscribe((store) => {
    if (store._localMutationSeq === lastMutationSeq) {
      return;
    }

    lastMutationSeq = store._localMutationSeq;
    const activeToken = tokenRef.current;

    if (activeToken !== null) {
      schedulePush(activeToken, SYNC_DEBOUNCE_MS, false);
    }
  });

  const flushPending = () => {
    const activeToken = tokenRef.current;

    if (!pendingPushRef.current || activeToken === null) {
      return;
    }

    pendingPushRef.current = false;
    clearPushTimer();

    const cachedHash =
      hashCacheRef.current?.token === activeToken ? hashCacheRef.current.hash : null;

    if (cachedHash === null) {
      void pushCurrentStore(activeToken, { keepalive: true, silent: true });
    } else {
      const { envelope } = buildStoreSyncEnvelope(false);

      void putRemoteRecord(cachedHash, envelope, lastSyncedAtRef.current ?? 0, true);
    }
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      flushPending();
    }
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", flushPending);

  return () => {
    unsubscribe();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", flushPending);
    clearPushTimer();
  };
};

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  buildSyncEnvelope,
  buildSyncShareText,
  consumeSyncTokenFromLocationHash,
  copyTextToClipboard,
  extractSyncTokenFromHash,
  fetchRemoteRecord,
  generateSyncToken,
  hashSyncToken,
  hasMeaningfulSyncData,
  putRemoteRecord,
  readStoredSyncMeta,
  SYNC_DEBOUNCE_MS,
  writeStoredSyncMeta,
} from "@/services/cloudSync";
import type {
  CloudSyncController,
  CloudSyncStatus,
  PullResult,
} from "@/services/cloudSync";
import type { SyncEnvelope } from "@/services/syncSchema";

import { useCourseZustandStore } from "./useCourseStore";

type PushOutcome = "ok" | "conflict" | "aborted" | "error";

interface PushOptions {
  readonly keepalive?: boolean;
  readonly silent?: boolean;
  readonly forceTimestamp?: boolean;
}

const computeSyncUpdatedAt = (
  localUpdatedAt: number,
  forceTimestamp: boolean
) =>
  localUpdatedAt > 0 && !forceTimestamp
    ? localUpdatedAt
    : Math.max(Date.now(), localUpdatedAt + 1);

const buildStoreSyncEnvelope = (forceTimestamp: boolean) => {
  const store = useCourseZustandStore.getState();
  const updatedAt = computeSyncUpdatedAt(store.localUpdatedAt, forceTimestamp);

  return {
    pushedMutationSeq: store._localMutationSeq,
    envelope: buildSyncEnvelope(store.state, store.includeOverflow, updatedAt),
  };
};

const setupTokenSyncListeners = (
  token: string,
  tokenRef: { readonly current: string | null },
  hashCacheRef: { readonly current: { token: string; hash: string } | null },
  lastSyncedAtRef: { readonly current: number | null },
  pendingPushRef: { current: boolean },
  clearPushTimer: () => void,
  resolveKeyHash: (rawToken: string) => Promise<string>,
  schedulePush: (rawToken: string, delayMs: number, silent: boolean) => void,
  pushCurrentStore: (
    rawToken: string,
    options?: PushOptions
  ) => Promise<PushOutcome>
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
      hashCacheRef.current?.token === activeToken
        ? hashCacheRef.current.hash
        : null;

    if (cachedHash === null) {
      void pushCurrentStore(activeToken, { keepalive: true, silent: true });
    } else {
      const { envelope } = buildStoreSyncEnvelope(false);

      void putRemoteRecord(
        cachedHash,
        envelope,
        lastSyncedAtRef.current ?? 0,
        true
      );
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

export const useCloudSync = (datasetLoading: boolean) => {
  const initialBoot = useMemo(
    () => ({
      hashToken:
        typeof window === "undefined"
          ? null
          : extractSyncTokenFromHash(window.location.hash),
      stored: readStoredSyncMeta(),
    }),
    []
  );

  const [token, setToken] = useState<string | null>(
    () => initialBoot.hashToken ?? initialBoot.stored?.token ?? null
  );

  const [status, setStatus] = useState<CloudSyncStatus>(() =>
    token === null ? "idle" : "synced"
  );

  const [syncError, setSyncError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(token);
  const pendingHashTokenRef = useRef<string | null>(initialBoot.hashToken);

  const lastSyncedAtRef = useRef<number | null>(
    initialBoot.stored?.lastSyncedAt ?? null
  );

  const hashCacheRef = useRef<{ token: string; hash: string } | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const pendingPushRef = useRef(false);
  const enablingRef = useRef(false);
  const initialSyncedRef = useRef(false);
  const opSeqRef = useRef(0);

  const pushCurrentStoreRef = useRef<
    ((rawToken: string, options?: PushOptions) => Promise<PushOutcome>) | null
  >(null);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const clearPushTimer = useCallback(() => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
  }, []);

  const schedulePush = useCallback(
    (rawToken: string, delayMs: number, silent: boolean) => {
      pendingPushRef.current = true;
      clearPushTimer();
      pushTimerRef.current = window.setTimeout(() => {
        pushTimerRef.current = null;

        if (tokenRef.current === rawToken && pendingPushRef.current) {
          void pushCurrentStoreRef.current?.(rawToken, { silent });
        }
      }, delayMs);
    },
    [clearPushTimer]
  );

  const resolveKeyHash = useCallback(async (rawToken: string) => {
    if (hashCacheRef.current?.token === rawToken) {
      return hashCacheRef.current.hash;
    }

    const hash = await hashSyncToken(rawToken);
    hashCacheRef.current = { token: rawToken, hash };

    return hash;
  }, []);

  const persistMeta = useCallback(
    (rawToken: string, syncedAt: number | null) => {
      lastSyncedAtRef.current = syncedAt;
      writeStoredSyncMeta({ token: rawToken, lastSyncedAt: syncedAt });
    },
    []
  );

  const applyCloudRecordWithDataset = useCallback(
    async (record: SyncEnvelope) => {
      const store = useCourseZustandStore.getState();

      if (
        store.dataset.schedule.length === 0 &&
        hasMeaningfulSyncData(record.state)
      ) {
        await store.ensureDatasetForSync();
      }

      useCourseZustandStore.getState().applyRemoteSyncSnapshot(record);
    },
    []
  );

  const handlePushConflict = useCallback(
    async (
      rawToken: string,
      seq: number,
      record: SyncEnvelope,
      hadConcurrentEdit: boolean,
      silent: boolean
    ) => {
      if (hadConcurrentEdit) {
        persistMeta(rawToken, record.updatedAt);
        pendingPushRef.current = true;

        return "conflict" satisfies PushOutcome;
      }

      pendingPushRef.current = false;
      await applyCloudRecordWithDataset(record);

      if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
        return "aborted" satisfies PushOutcome;
      }

      persistMeta(rawToken, record.updatedAt);
      setStatus("synced");
      setSyncError(null);

      if (!silent) {
        toast("检测到其他设备有更新，已同步最新进度");
      }

      return "conflict" satisfies PushOutcome;
    },
    [applyCloudRecordWithDataset, persistMeta]
  );

  const pushCurrentStore = useCallback(
    async (rawToken: string, options?: PushOptions) => {
      opSeqRef.current += 1;
      const seq = opSeqRef.current;
      const keepalive = options?.keepalive === true;
      const silent = options?.silent === true;
      const forceTimestamp = options?.forceTimestamp === true;

      if (!keepalive) {
        setStatus("syncing");
        setSyncError(null);
      }

      const keyHash = await resolveKeyHash(rawToken);

      const { pushedMutationSeq, envelope } =
        buildStoreSyncEnvelope(forceTimestamp);

      const expectedUpdatedAt = lastSyncedAtRef.current ?? 0;

      const result = await putRemoteRecord(
        keyHash,
        envelope,
        expectedUpdatedAt,
        keepalive
      );

      if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
        return "aborted" satisfies PushOutcome;
      }

      const latestMutationSeq =
        useCourseZustandStore.getState()._localMutationSeq;

      const hadConcurrentEdit = latestMutationSeq > pushedMutationSeq;

      if (result.kind === "ok") {
        persistMeta(rawToken, result.updatedAt);

        if (hadConcurrentEdit) {
          schedulePush(rawToken, SYNC_DEBOUNCE_MS, false);
        } else {
          useCourseZustandStore.getState().setLocalUpdatedAt(result.updatedAt);
          pendingPushRef.current = false;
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

      if (result.kind === "conflict") {
        const outcome = await handlePushConflict(
          rawToken,
          seq,
          result.record,
          hadConcurrentEdit,
          silent
        );

        return outcome;
      }

      setStatus("error");
      setSyncError(result.message);

      return "error" satisfies PushOutcome;
    },
    [handlePushConflict, persistMeta, resolveKeyHash, schedulePush]
  );

  useEffect(() => {
    pushCurrentStoreRef.current = pushCurrentStore;
  }, [pushCurrentStore]);

  const applyPulledRecord = useCallback(
    async (
      rawToken: string,
      seq: number,
      pulled: Extract<PullResult, { kind: "ok" }>,
      fromLink: boolean
    ) => {
      const store = useCourseZustandStore.getState();

      const shouldApply =
        fromLink ||
        pulled.record.updatedAt > store.localUpdatedAt ||
        !hasMeaningfulSyncData(store.state);

      if (shouldApply) {
        await applyCloudRecordWithDataset(pulled.record);

        if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
          return;
        }

        persistMeta(rawToken, pulled.record.updatedAt);
        setStatus("synced");

        if (fromLink) {
          toast.success("已恢复云端课表与已修进度");
        } else if (pulled.record.updatedAt > store.localUpdatedAt) {
          toast("已同步云端最新进度");
        }

        return;
      }

      persistMeta(rawToken, pulled.record.updatedAt);

      if (store.localUpdatedAt > pulled.record.updatedAt) {
        await pushCurrentStore(rawToken, { silent: true });

        return;
      }

      setStatus("synced");
    },
    [applyCloudRecordWithDataset, persistMeta, pushCurrentStore]
  );

  const reconcileWithCloud = useCallback(
    async (rawToken: string, options?: { fromLink?: boolean }) => {
      opSeqRef.current += 1;
      const seq = opSeqRef.current;
      const fromLink = options?.fromLink === true;

      setStatus("syncing");
      setSyncError(null);
      const keyHash = await resolveKeyHash(rawToken);
      const pulled = await fetchRemoteRecord(keyHash);

      if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
        return;
      }

      if (pulled.kind === "error") {
        setStatus("error");
        setSyncError(pulled.message);

        if (fromLink) {
          toast.error(pulled.message);
        }

        return;
      }

      if (pulled.kind === "ok") {
        await applyPulledRecord(rawToken, seq, pulled, fromLink);

        return;
      }

      lastSyncedAtRef.current = 0;
      const store = useCourseZustandStore.getState();

      if (hasMeaningfulSyncData(store.state)) {
        const outcome = await pushCurrentStore(rawToken, {
          silent: true,
          forceTimestamp: true,
        });

        if (outcome === "ok" && fromLink) {
          toast.success("已上传本机进度到云端");
        }
      } else {
        persistMeta(rawToken, null);
        setStatus("synced");

        if (fromLink) {
          toast("已绑定云同步");
        }
      }
    },
    [applyPulledRecord, persistMeta, pushCurrentStore, resolveKeyHash]
  );

  useEffect(() => {
    if (datasetLoading || initialSyncedRef.current) {
      return;
    }

    initialSyncedRef.current = true;

    const hashToken = pendingHashTokenRef.current;
    pendingHashTokenRef.current = null;

    if (hashToken !== null) {
      consumeSyncTokenFromLocationHash();
      writeStoredSyncMeta({ token: hashToken, lastSyncedAt: null });
      tokenRef.current = hashToken;
      setToken(hashToken);
      void reconcileWithCloud(hashToken, { fromLink: true });

      return;
    }

    if (tokenRef.current !== null) {
      void reconcileWithCloud(tokenRef.current);
    }
  }, [datasetLoading, reconcileWithCloud]);

  useEffect(() => {
    const onHashChange = () => {
      const nextToken = consumeSyncTokenFromLocationHash();

      if (nextToken === null) {
        return;
      }

      writeStoredSyncMeta({ token: nextToken, lastSyncedAt: null });
      tokenRef.current = nextToken;
      hashCacheRef.current = null;
      lastSyncedAtRef.current = null;
      setToken(nextToken);

      if (datasetLoading) {
        pendingHashTokenRef.current = nextToken;
      } else {
        void reconcileWithCloud(nextToken, { fromLink: true });
      }
    };

    window.addEventListener("hashchange", onHashChange);

    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [datasetLoading, reconcileWithCloud]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    if (token !== null) {
      cleanup = setupTokenSyncListeners(
        token,
        tokenRef,
        hashCacheRef,
        lastSyncedAtRef,
        pendingPushRef,
        clearPushTimer,
        resolveKeyHash,
        schedulePush,
        pushCurrentStore
      );
    }

    return cleanup;
  }, [clearPushTimer, pushCurrentStore, resolveKeyHash, schedulePush, token]);

  const copyShareLink = useCallback(
    async (rawToken: string, justEnabled: boolean) => {
      const copied = await copyTextToClipboard(
        buildSyncShareText(window.location.origin, rawToken)
      );

      if (copied) {
        toast.success("已复制同步链接，存到微信或备忘录，以后点开即可接着看");
      } else if (justEnabled) {
        toast.success("已开启云同步，请再点一次复制链接");
      } else {
        toast.error("复制失败，请检查剪贴板权限");
      }

      return copied;
    },
    []
  );

  const enableCloudSync = useCallback(async () => {
    opSeqRef.current += 1;
    const seq = opSeqRef.current;
    setStatus("syncing");
    setSyncError(null);

    const newToken = generateSyncToken();
    const keyHash = await resolveKeyHash(newToken);
    const { envelope } = buildStoreSyncEnvelope(true);
    const result = await putRemoteRecord(keyHash, envelope, 0);

    if (seq !== opSeqRef.current) {
      return false;
    }

    if (result.kind !== "ok") {
      setStatus("error");
      setSyncError(
        result.kind === "error" || result.kind === "rate_limited"
          ? result.message
          : "开启云同步失败"
      );
      toast.error("开启云同步失败，请稍后重试");

      return false;
    }

    tokenRef.current = newToken;
    useCourseZustandStore.getState().setLocalUpdatedAt(result.updatedAt);
    persistMeta(newToken, result.updatedAt);
    setToken(newToken);
    setStatus("synced");
    setSyncError(null);

    const copied = await copyShareLink(newToken, true);

    return copied;
  }, [copyShareLink, persistMeta, resolveKeyHash]);

  const copyOrEnableLink = useCallback(async () => {
    const existingToken = tokenRef.current;

    if (existingToken !== null) {
      const copied = await copyShareLink(existingToken, false);

      return copied;
    }

    if (enablingRef.current) {
      return false;
    }

    enablingRef.current = true;

    try {
      const enabled = await enableCloudSync();
      enablingRef.current = false;

      return enabled;
    } catch (error) {
      enablingRef.current = false;
      throw error;
    }
  }, [copyShareLink, enableCloudSync]);

  return {
    linked: token !== null,
    status,
    syncError,
    copyOrEnableLink,
  } satisfies CloudSyncController;
};

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  consumeSyncTokenFromLocationHash,
  fetchRemoteRecord,
  generateSyncToken,
  hashSyncToken,
  putRemoteRecord,
  writeStoredSyncMeta,
} from "@/services/cloudSync";
import type { CloudSyncController, CloudSyncStatus, PullResult } from "@/services/cloudSync";
import type { SyncEnvelope } from "@/services/syncSchema";

import {
  applyCloudRecordWithDataset,
  applyNonConflictPushResult,
  applySyncError,
  buildStoreSyncEnvelope,
  copyShareLink,
  executePushPut,
  formatEnableError,
  notifyPulledApplied,
  readInitialSyncBoot,
  setupTokenSyncListeners,
  shouldApplyPulledRecord,
  syncMissingCloudRecord,
} from "./cloudSyncHelpers";
import type { PushOptions, PushOutcome } from "./cloudSyncHelpers";
import { useCourseZustandStore } from "./useCourseStore";

export const useCloudSync = (datasetLoading: boolean) => {
  const initialBoot = useMemo(() => readInitialSyncBoot(), []);

  const [token, setToken] = useState<string | null>(
    () => initialBoot.hashToken ?? initialBoot.stored?.token ?? null
  );

  const [status, setStatus] = useState<CloudSyncStatus>(() => (token === null ? "idle" : "synced"));

  const [syncError, setSyncError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(token);
  const pendingHashTokenRef = useRef<string | null>(initialBoot.hashToken);

  const lastSyncedAtRef = useRef<number | null>(initialBoot.stored?.lastSyncedAt ?? null);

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

  const clearPendingPush = useCallback(() => {
    pendingPushRef.current = false;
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

  const persistMeta = useCallback((rawToken: string, syncedAt: number | null) => {
    lastSyncedAtRef.current = syncedAt;
    writeStoredSyncMeta({ token: rawToken, lastSyncedAt: syncedAt });
  }, []);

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
    [persistMeta]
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

      const { pushedMutationSeq, result } = await executePushPut({
        rawToken,
        forceTimestamp,
        expectedUpdatedAt: lastSyncedAtRef.current ?? 0,
        keepalive,
        resolveKeyHash,
      });

      if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
        return "aborted" satisfies PushOutcome;
      }

      const latestMutationSeq = useCourseZustandStore.getState()._localMutationSeq;
      const hadConcurrentEdit = latestMutationSeq > pushedMutationSeq;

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

      return applyNonConflictPushResult({
        rawToken,
        result,
        hadConcurrentEdit,
        persistMeta,
        schedulePush,
        clearPendingPush,
        setStatus,
        setSyncError,
      });
    },
    [clearPendingPush, handlePushConflict, persistMeta, resolveKeyHash, schedulePush]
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

      if (
        shouldApplyPulledRecord(
          pulled.record.updatedAt,
          store.localUpdatedAt,
          store.state,
          fromLink
        )
      ) {
        await applyCloudRecordWithDataset(pulled.record);

        if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
          return;
        }

        persistMeta(rawToken, pulled.record.updatedAt);
        setStatus("synced");
        notifyPulledApplied(fromLink, pulled.record.updatedAt, store.localUpdatedAt);

        return;
      }

      persistMeta(rawToken, pulled.record.updatedAt);

      if (store.localUpdatedAt > pulled.record.updatedAt) {
        await pushCurrentStore(rawToken, { silent: true });

        return;
      }

      setStatus("synced");
    },
    [persistMeta, pushCurrentStore]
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
        applySyncError(pulled.message, setStatus, setSyncError, fromLink);

        return;
      }

      if (pulled.kind === "ok") {
        await applyPulledRecord(rawToken, seq, pulled, fromLink);

        return;
      }

      lastSyncedAtRef.current = 0;
      await syncMissingCloudRecord({
        rawToken,
        fromLink,
        pushCurrentStore,
        persistMeta,
        setStatus,
      });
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
      setSyncError(formatEnableError(result));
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
  }, [persistMeta, resolveKeyHash]);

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
  }, [enableCloudSync]);

  return {
    linked: token !== null,
    status,
    syncError,
    copyOrEnableLink,
  } satisfies CloudSyncController;
};

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  buildSyncEnvelope,
  buildSyncShareText,
  consumeSyncTokenFromLocationHash,
  copyTextToClipboard,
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
  StoredSyncMeta,
} from "@/services/cloudSync";
import type { SyncEnvelope } from "@/services/syncSchema";

import { useCourseZustandStore } from "./useCourseStore";

type PushOutcome = "ok" | "conflict" | "aborted" | "error";

export function useCloudSync(datasetLoading: boolean): CloudSyncController {
  const initialStored = useRef<StoredSyncMeta | null | undefined>(undefined);

  if (initialStored.current === undefined) {
    initialStored.current = readStoredSyncMeta();
  }

  const pendingHashTokenRef = useRef<string | null | undefined>(undefined);

  if (pendingHashTokenRef.current === undefined) {
    pendingHashTokenRef.current = consumeSyncTokenFromLocationHash();
  }

  const [token, setToken] = useState<string | null>(
    () => pendingHashTokenRef.current ?? initialStored.current?.token ?? null
  );

  const [status, setStatus] = useState<CloudSyncStatus>(() =>
    token ? "synced" : "idle"
  );

  const [syncError, setSyncError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;

  const lastSyncedAtRef = useRef<number | null>(
    initialStored.current?.lastSyncedAt ?? null
  );

  const hashCacheRef = useRef<{ token: string; hash: string } | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const pendingPushRef = useRef(false);
  const enablingRef = useRef(false);
  const initialSyncedRef = useRef(false);
  const opSeqRef = useRef(0);

  const resolveKeyHash = useCallback(
    async (rawToken: string): Promise<string> => {
      if (hashCacheRef.current?.token === rawToken) {
        return hashCacheRef.current.hash;
      }

      const hash = await hashSyncToken(rawToken);
      hashCacheRef.current = { token: rawToken, hash };

      return hash;
    },
    []
  );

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

  const pushCurrentStore = useCallback(
    async (
      rawToken: string,
      options?: {
        keepalive?: boolean;
        silent?: boolean;
        forceTimestamp?: boolean;
      }
    ): Promise<PushOutcome> => {
      const seq = ++opSeqRef.current;

      if (!options?.keepalive) {
        setStatus("syncing");
        setSyncError(null);
      }

      const keyHash = await resolveKeyHash(rawToken);
      const store = useCourseZustandStore.getState();
      const pushedMutationSeq = store._localMutationSeq;

      const updatedAt =
        store.localUpdatedAt > 0 && !options?.forceTimestamp
          ? store.localUpdatedAt
          : Math.max(Date.now(), store.localUpdatedAt + 1);

      const envelope = buildSyncEnvelope(
        store.state,
        store.includeOverflow,
        updatedAt
      );

      const expectedUpdatedAt = lastSyncedAtRef.current ?? 0;

      const result = await putRemoteRecord(
        keyHash,
        envelope,
        expectedUpdatedAt,
        Boolean(options?.keepalive)
      );

      if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
        return "aborted";
      }

      const latestMutationSeq =
        useCourseZustandStore.getState()._localMutationSeq;

      const hadConcurrentEdit = latestMutationSeq > pushedMutationSeq;

      if (result.kind === "ok") {
        persistMeta(rawToken, result.updatedAt);

        if (hadConcurrentEdit) {
          pendingPushRef.current = true;

          if (pushTimerRef.current !== null) {
            window.clearTimeout(pushTimerRef.current);
          }

          pushTimerRef.current = window.setTimeout(() => {
            pushTimerRef.current = null;

            if (tokenRef.current === rawToken && pendingPushRef.current) {
              void pushCurrentStore(rawToken, { silent: false });
            }
          }, SYNC_DEBOUNCE_MS);
        } else {
          useCourseZustandStore.getState().setLocalUpdatedAt(result.updatedAt);
          pendingPushRef.current = false;
          setStatus("synced");
          setSyncError(null);
        }

        return "ok";
      }

      if (result.kind === "rate_limited") {
        pendingPushRef.current = true;
        setStatus("error");
        setSyncError(result.message);

        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
        }

        pushTimerRef.current = window.setTimeout(() => {
          pushTimerRef.current = null;

          if (tokenRef.current === rawToken && pendingPushRef.current) {
            void pushCurrentStore(rawToken, { silent: true });
          }
        }, result.retryAfterMs);

        return "error";
      }

      if (result.kind === "conflict") {
        if (hadConcurrentEdit) {
          persistMeta(rawToken, result.record.updatedAt);
          pendingPushRef.current = true;

          return "conflict";
        }

        pendingPushRef.current = false;
        await applyCloudRecordWithDataset(result.record);

        if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
          return "aborted";
        }

        persistMeta(rawToken, result.record.updatedAt);
        setStatus("synced");
        setSyncError(null);

        if (!options?.silent) {
          toast("检测到其他设备有更新，已同步最新进度");
        }

        return "conflict";
      }

      setStatus("error");
      setSyncError(result.message);

      return "error";
    },
    [applyCloudRecordWithDataset, persistMeta, resolveKeyHash]
  );

  const reconcileWithCloud = useCallback(
    async (rawToken: string, options?: { fromLink?: boolean }) => {
      const seq = ++opSeqRef.current;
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

        if (options?.fromLink) {
          toast.error(pulled.message);
        }

        return;
      }

      const store = useCourseZustandStore.getState();

      if (pulled.kind === "ok") {
        const shouldApply =
          Boolean(options?.fromLink) ||
          pulled.record.updatedAt > store.localUpdatedAt ||
          !hasMeaningfulSyncData(store.state);

        if (shouldApply) {
          await applyCloudRecordWithDataset(pulled.record);

          if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
            return;
          }

          persistMeta(rawToken, pulled.record.updatedAt);
          setStatus("synced");

          if (options?.fromLink) {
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

        return;
      }

      lastSyncedAtRef.current = 0;

      if (hasMeaningfulSyncData(store.state)) {
        const outcome = await pushCurrentStore(rawToken, {
          silent: true,
          forceTimestamp: true,
        });

        if (outcome === "ok" && options?.fromLink) {
          toast.success("已上传本机进度到云端");
        }
      } else {
        persistMeta(rawToken, null);
        setStatus("synced");

        if (options?.fromLink) {
          toast("已绑定云同步");
        }
      }
    },
    [applyCloudRecordWithDataset, persistMeta, pushCurrentStore, resolveKeyHash]
  );

  useEffect(() => {
    if (datasetLoading || initialSyncedRef.current) {
      return;
    }

    initialSyncedRef.current = true;

    const hashToken = pendingHashTokenRef.current;
    pendingHashTokenRef.current = null;

    if (hashToken) {
      writeStoredSyncMeta({ token: hashToken, lastSyncedAt: null });
      tokenRef.current = hashToken;
      setToken(hashToken);
      void reconcileWithCloud(hashToken, { fromLink: true });

      return;
    }

    if (tokenRef.current) {
      void reconcileWithCloud(tokenRef.current);
    }
  }, [datasetLoading, reconcileWithCloud]);

  useEffect(() => {
    const onHashChange = () => {
      const nextToken = consumeSyncTokenFromLocationHash();

      if (!nextToken) {
        return;
      }

      writeStoredSyncMeta({ token: nextToken, lastSyncedAt: null });
      tokenRef.current = nextToken;
      hashCacheRef.current = null;
      lastSyncedAtRef.current = null;
      setToken(nextToken);

      if (!datasetLoading) {
        void reconcileWithCloud(nextToken, { fromLink: true });
      } else {
        pendingHashTokenRef.current = nextToken;
      }
    };

    window.addEventListener("hashchange", onHashChange);

    return () => window.removeEventListener("hashchange", onHashChange);
  }, [datasetLoading, reconcileWithCloud]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    if (token) {
      void resolveKeyHash(token);
      let lastMutationSeq = useCourseZustandStore.getState()._localMutationSeq;

      const unsubscribe = useCourseZustandStore.subscribe((store) => {
        if (store._localMutationSeq === lastMutationSeq) {
          return;
        }

        lastMutationSeq = store._localMutationSeq;
        pendingPushRef.current = true;

        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
        }

        pushTimerRef.current = window.setTimeout(() => {
          pushTimerRef.current = null;

          if (tokenRef.current && pendingPushRef.current) {
            void pushCurrentStore(tokenRef.current, { silent: false });
          }
        }, SYNC_DEBOUNCE_MS);
      });

      const flushPending = () => {
        const activeToken = tokenRef.current;

        if (!pendingPushRef.current || !activeToken) {
          return;
        }

        pendingPushRef.current = false;

        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }

        const cachedHash =
          hashCacheRef.current?.token === activeToken
            ? hashCacheRef.current.hash
            : null;

        if (cachedHash) {
          const store = useCourseZustandStore.getState();

          const updatedAt =
            store.localUpdatedAt > 0
              ? store.localUpdatedAt
              : Math.max(Date.now(), store.localUpdatedAt + 1);

          const envelope = buildSyncEnvelope(
            store.state,
            store.includeOverflow,
            updatedAt
          );

          void putRemoteRecord(
            cachedHash,
            envelope,
            lastSyncedAtRef.current ?? 0,
            true
          );
        } else {
          void pushCurrentStore(activeToken, { keepalive: true, silent: true });
        }
      };

      const onVisibility = () => {
        if (document.visibilityState === "hidden") {
          flushPending();
        }
      };

      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("pagehide", flushPending);

      cleanup = () => {
        unsubscribe();
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("pagehide", flushPending);

        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
      };
    }

    return cleanup;
  }, [pushCurrentStore, resolveKeyHash, token]);

  const copyShareLink = useCallback(
    async (rawToken: string, justEnabled: boolean): Promise<boolean> => {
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

  const copyOrEnableLink = useCallback(async (): Promise<boolean> => {
    const existingToken = tokenRef.current;

    if (existingToken) {
      return await copyShareLink(existingToken, false);
    }

    if (enablingRef.current) {
      return false;
    }

    enablingRef.current = true;
    const seq = ++opSeqRef.current;
    setStatus("syncing");
    setSyncError(null);

    try {
      const newToken = generateSyncToken();
      const keyHash = await resolveKeyHash(newToken);
      const store = useCourseZustandStore.getState();
      const updatedAt = Math.max(Date.now(), store.localUpdatedAt + 1);

      const envelope = buildSyncEnvelope(
        store.state,
        store.includeOverflow,
        updatedAt
      );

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

      return await copyShareLink(newToken, true);
    } finally {
      enablingRef.current = false;
    }
  }, [copyShareLink, persistMeta, resolveKeyHash]);

  return {
    linked: Boolean(token),
    status,
    syncError,
    copyOrEnableLink,
  };
}

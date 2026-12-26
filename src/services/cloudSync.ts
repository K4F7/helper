import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { UserState } from '@/domain/types';
import { useCourseZustandStore } from '@/store/useCourseStore';
import {
  SYNC_TOKEN_RE,
  type SyncEnvelope,
  SyncEnvelopeSchema,
  type SyncStateSnapshot,
} from './syncSchema';

const CLOUD_SYNC_STORAGE_KEY = 'course-helper-cloud-sync-v1';
const SYNC_HASH_DOMAIN = 'jxufe-course-helper-sync-v1:';
const SYNC_DEBOUNCE_MS = 2000;

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface CloudSyncController {
  readonly linked: boolean;
  readonly status: CloudSyncStatus;
  readonly lastSyncedAt: number | null;
  readonly syncError: string | null;
  readonly enableAndCopyLink: () => Promise<boolean>;
  readonly copyLink: () => Promise<boolean>;
  readonly syncNow: () => Promise<void>;
  readonly disconnect: () => void;
}

interface StoredSyncMeta {
  readonly token: string;
  readonly lastSyncedAt: number | null;
}

export function generateSyncToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashSyncToken(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${SYNC_HASH_DOMAIN}${token}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function extractSyncTokenFromHash(hash: string): string | null {
  const match = hash.match(/^#sync=([^&]+)/);
  if (!match) return null;
  const candidate = match[1];
  return SYNC_TOKEN_RE.test(candidate) ? candidate : null;
}

function consumeSyncTokenFromLocationHash(): string | null {
  if (typeof window === 'undefined') return null;
  const token = extractSyncTokenFromHash(window.location.hash);
  if (!token) return null;
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {
    // Ignore history restrictions
  }
  return token;
}

export function buildSyncUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/#sync=${token}`;
}

export function buildSyncEnvelope(
  state: UserState,
  includeOverflow: boolean,
  updatedAt: number,
): SyncEnvelope {
  const backups: SyncStateSnapshot['backups'] = {};
  for (const [k, list] of Object.entries(state.backups)) {
    if (list.length > 0) {
      backups[k] = list.map((b) => ({ kind: b.kind, key: b.key }));
    }
  }
  return {
    version: 1,
    updatedAt: Math.max(1, Math.floor(updatedAt)),
    includeOverflow,
    state: {
      week: state.week,
      creditLimit: state.creditLimit,
      currentClass: state.currentClass,
      requiredSeededClass: state.requiredSeededClass,
      lockedKeys: [...state.lockedKeys],
      selectedKeys: [...state.selectedKeys],
      selectedRowIds: [...state.selectedRowIds],
      hiddenPendingRowIds: [...state.hiddenPendingRowIds],
      pendingKeys: [...state.pendingKeys],
      selectedMooc: [...state.selectedMooc],
      backups,
      req: { ...state.req },
      priorModuleCredits: { ...state.priorModuleCredits },
      priorExternalOnlineCredits: state.priorExternalOnlineCredits,
      priorSchoolMoocCredits: state.priorSchoolMoocCredits,
      completedModules: [...state.completedModules],
    },
  };
}

function hasMeaningfulSyncData(
  state: Pick<
    UserState,
    | 'currentClass'
    | 'selectedKeys'
    | 'selectedMooc'
    | 'completedModules'
    | 'priorModuleCredits'
    | 'req'
    | 'priorExternalOnlineCredits'
    | 'priorSchoolMoocCredits'
  >,
): boolean {
  return Boolean(
    state.currentClass ||
      state.selectedKeys.length > 0 ||
      state.selectedMooc.length > 0 ||
      state.completedModules.length > 0 ||
      Object.keys(state.priorModuleCredits).length > 0 ||
      Object.keys(state.req).length > 0 ||
      state.priorExternalOnlineCredits > 0 ||
      state.priorSchoolMoocCredits > 0,
  );
}

function readStoredSyncMeta(): StoredSyncMeta | null {
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSyncMeta>;
    if (typeof parsed.token !== 'string' || !SYNC_TOKEN_RE.test(parsed.token)) return null;
    const lastSyncedAt =
      typeof parsed.lastSyncedAt === 'number' && Number.isFinite(parsed.lastSyncedAt)
        ? parsed.lastSyncedAt
        : null;
    return { token: parsed.token, lastSyncedAt };
  } catch {
    return null;
  }
}

function writeStoredSyncMeta(meta: StoredSyncMeta | null) {
  try {
    if (!meta) {
      localStorage.removeItem(CLOUD_SYNC_STORAGE_KEY);
    } else {
      localStorage.setItem(CLOUD_SYNC_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea copy
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

type PullResult =
  | { readonly kind: 'ok'; readonly record: SyncEnvelope }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'error'; readonly message: string };

type PushResult =
  | { readonly kind: 'ok'; readonly updatedAt: number }
  | { readonly kind: 'conflict'; readonly record: SyncEnvelope }
  | { readonly kind: 'rate_limited'; readonly retryAfterMs: number; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };

function parseRetryAfterMs(header: string | null): number {
  const sec = Number(header);
  const clamped = Number.isFinite(sec) && sec > 0 ? Math.max(5, Math.min(120, sec)) : 30;
  return clamped * 1000;
}

type PushOutcome = 'ok' | 'conflict' | 'aborted' | 'error';

async function fetchRemoteRecord(keyHash: string): Promise<PullResult> {
  try {
    const res = await fetch(`/api/sync/${keyHash}`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (res.status === 404) return { kind: 'not_found' };
    if (res.status === 429) return { kind: 'error', message: '请求过于频繁，稍后重试' };
    if (!res.ok) return { kind: 'error', message: `云端读取失败 (${res.status})` };
    const body = (await res.json()) as { ok?: boolean; record?: unknown };
    const parsed = SyncEnvelopeSchema.safeParse(body.record);
    if (!parsed.success) return { kind: 'error', message: '云端数据格式异常' };
    return { kind: 'ok', record: parsed.data };
  } catch {
    return { kind: 'error', message: '网络连接失败' };
  }
}

async function putRemoteRecord(
  keyHash: string,
  envelope: SyncEnvelope,
  expectedUpdatedAt: number | null,
  keepalive = false,
): Promise<PushResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (expectedUpdatedAt !== null) {
      headers['X-Expected-Updated-At'] = String(expectedUpdatedAt);
    }
    const res = await fetch(`/api/sync/${keyHash}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(envelope),
      cache: 'no-store',
      keepalive,
    });
    if (res.status === 409) {
      const body = (await res.json()) as { record?: unknown };
      const parsed = SyncEnvelopeSchema.safeParse(body.record);
      if (parsed.success) {
        return { kind: 'conflict', record: parsed.data };
      }
      return { kind: 'error', message: '云端同步冲突' };
    }
    if (res.status === 429) {
      return {
        kind: 'rate_limited',
        retryAfterMs: parseRetryAfterMs(res.headers.get('Retry-After')),
        message: '同步过于频繁，稍后自动重试',
      };
    }
    if (!res.ok) return { kind: 'error', message: `云端写入失败 (${res.status})` };
    let serverUpdatedAt = envelope.updatedAt;
    try {
      const body = (await res.json()) as { updatedAt?: unknown };
      if (typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt)) {
        serverUpdatedAt = body.updatedAt;
      }
    } catch {
      // Keep local envelope timestamp if response body is empty
    }
    return { kind: 'ok', updatedAt: serverUpdatedAt };
  } catch {
    return { kind: 'error', message: '网络连接失败' };
  }
}

export function useCloudSync(datasetLoading: boolean): CloudSyncController {
  const initialStored = useRef<StoredSyncMeta | null | undefined>(undefined);
  if (initialStored.current === undefined) {
    initialStored.current = readStoredSyncMeta();
  }

  // Strip #sync=<token> synchronously on mount so URL/screenshots never leak it
  const pendingHashTokenRef = useRef<string | null | undefined>(undefined);
  if (pendingHashTokenRef.current === undefined) {
    pendingHashTokenRef.current = consumeSyncTokenFromLocationHash();
  }

  const [token, setToken] = useState<string | null>(
    () => pendingHashTokenRef.current ?? initialStored.current?.token ?? null,
  );
  const [status, setStatus] = useState<CloudSyncStatus>(() => (token ? 'synced' : 'idle'));
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(
    () => initialStored.current?.lastSyncedAt ?? null,
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;
  const lastSyncedAtRef = useRef<number | null>(lastSyncedAt);
  lastSyncedAtRef.current = lastSyncedAt;
  const hashCacheRef = useRef<{ token: string; hash: string } | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const pendingPushRef = useRef(false);
  const initialSyncedRef = useRef(false);
  const opSeqRef = useRef(0);

  const resolveKeyHash = useCallback(async (rawToken: string): Promise<string> => {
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
    setLastSyncedAt(syncedAt);
  }, []);

  const applyCloudRecordWithDataset = useCallback(async (record: SyncEnvelope) => {
    const store = useCourseZustandStore.getState();
    if (store.dataset.schedule.length === 0 && hasMeaningfulSyncData(record.state)) {
      await store.ensureDatasetForSync();
    }
    useCourseZustandStore.getState().applyRemoteSyncSnapshot(record);
  }, []);

  const pushCurrentStore = useCallback(
    async (
      rawToken: string,
      options?: { keepalive?: boolean; silent?: boolean; forceTimestamp?: boolean },
    ): Promise<PushOutcome> => {
      const seq = ++opSeqRef.current;
      if (!options?.keepalive) {
        setStatus('syncing');
        setSyncError(null);
      }
      const keyHash = await resolveKeyHash(rawToken);
      const store = useCourseZustandStore.getState();
      const pushedMutationSeq = store._localMutationSeq;
      const updatedAt =
        store.localUpdatedAt > 0 && !options?.forceTimestamp
          ? store.localUpdatedAt
          : Math.max(Date.now(), store.localUpdatedAt + 1);
      const envelope = buildSyncEnvelope(store.state, store.includeOverflow, updatedAt);
      const expectedUpdatedAt = lastSyncedAtRef.current ?? 0;
      const result = await putRemoteRecord(
        keyHash,
        envelope,
        expectedUpdatedAt,
        Boolean(options?.keepalive),
      );

      if (tokenRef.current !== rawToken || seq !== opSeqRef.current) {
        return 'aborted';
      }

      const latestMutationSeq = useCourseZustandStore.getState()._localMutationSeq;
      const hadConcurrentEdit = latestMutationSeq > pushedMutationSeq;

      if (result.kind === 'ok') {
        persistMeta(rawToken, result.updatedAt);
        if (hadConcurrentEdit) {
          // A newer local edit happened while this PUT was in flight; keep pending and re-push
          pendingPushRef.current = true;
          if (pushTimerRef.current !== null) window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = window.setTimeout(() => {
            pushTimerRef.current = null;
            if (tokenRef.current === rawToken && pendingPushRef.current) {
              void pushCurrentStore(rawToken, { silent: false });
            }
          }, SYNC_DEBOUNCE_MS);
        } else {
          // Align localUpdatedAt directly to server's stored timestamp (including unchanged no-op)
          useCourseZustandStore.getState().setLocalUpdatedAt(result.updatedAt);
          pendingPushRef.current = false;
          setStatus('synced');
          setSyncError(null);
        }
        return 'ok';
      }

      if (result.kind === 'rate_limited') {
        pendingPushRef.current = true;
        setStatus('error');
        setSyncError(result.message);
        if (pushTimerRef.current !== null) window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = window.setTimeout(() => {
          pushTimerRef.current = null;
          if (tokenRef.current === rawToken && pendingPushRef.current) {
            void pushCurrentStore(rawToken, { silent: true });
          }
        }, result.retryAfterMs);
        return 'error';
      }

      if (result.kind === 'conflict') {
        if (hadConcurrentEdit) {
          // Local user kept editing during flight; update observed remote baseline and retry push
          persistMeta(rawToken, result.record.updatedAt);
          pendingPushRef.current = true;
          return 'conflict';
        }
        pendingPushRef.current = false;
        await applyCloudRecordWithDataset(result.record);
        if (tokenRef.current !== rawToken || seq !== opSeqRef.current) return 'aborted';
        persistMeta(rawToken, result.record.updatedAt);
        setStatus('synced');
        setSyncError(null);
        if (!options?.silent) {
          toast('检测到其他设备有更新，已同步最新进度');
        }
        return 'conflict';
      }

      setStatus('error');
      setSyncError(result.message);
      return 'error';
    },
    [applyCloudRecordWithDataset, persistMeta, resolveKeyHash],
  );

  const reconcileWithCloud = useCallback(
    async (rawToken: string, options?: { fromLink?: boolean; notifyManual?: boolean }) => {
      const seq = ++opSeqRef.current;
      setStatus('syncing');
      setSyncError(null);
      const keyHash = await resolveKeyHash(rawToken);
      const pulled = await fetchRemoteRecord(keyHash);

      if (tokenRef.current !== rawToken || seq !== opSeqRef.current) return;

      if (pulled.kind === 'error') {
        setStatus('error');
        setSyncError(pulled.message);
        if (options?.fromLink || options?.notifyManual) {
          toast.error(pulled.message);
        }
        return;
      }

      const store = useCourseZustandStore.getState();
      if (pulled.kind === 'ok') {
        const shouldApply =
          Boolean(options?.fromLink) ||
          pulled.record.updatedAt > store.localUpdatedAt ||
          !hasMeaningfulSyncData(store.state);
        if (shouldApply) {
          await applyCloudRecordWithDataset(pulled.record);
          if (tokenRef.current !== rawToken || seq !== opSeqRef.current) return;
          persistMeta(rawToken, pulled.record.updatedAt);
          setStatus('synced');
          if (options?.fromLink) {
            toast.success('已恢复云端课表与已修进度');
          } else if (options?.notifyManual || pulled.record.updatedAt > store.localUpdatedAt) {
            toast('已同步云端最新进度');
          }
          return;
        }
        persistMeta(rawToken, pulled.record.updatedAt);
        if (store.localUpdatedAt > pulled.record.updatedAt) {
          const outcome = await pushCurrentStore(rawToken, { silent: !options?.notifyManual });
          if (outcome === 'ok' && options?.notifyManual) toast.success('已同步到云端');
          return;
        }
        setStatus('synced');
        if (options?.notifyManual) toast.success('已是最新状态');
        return;
      }

      // Remote record does not exist yet (404)
      lastSyncedAtRef.current = 0;
      if (hasMeaningfulSyncData(store.state)) {
        const outcome = await pushCurrentStore(rawToken, { silent: true, forceTimestamp: true });
        if (outcome === 'ok' && (options?.fromLink || options?.notifyManual)) {
          toast.success('已上传本机进度到云端');
        }
      } else {
        persistMeta(rawToken, null);
        setStatus('synced');
        if (options?.fromLink) {
          toast('已绑定云同步');
        }
      }
    },
    [applyCloudRecordWithDataset, persistMeta, pushCurrentStore, resolveKeyHash],
  );

  // Initial sync once dataset finishes loading
  useEffect(() => {
    if (datasetLoading || initialSyncedRef.current) return;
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

  // Handle pasting #sync=<token> into an already-open tab
  useEffect(() => {
    const onHashChange = () => {
      const nextToken = consumeSyncTokenFromLocationHash();
      if (!nextToken) return;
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
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [datasetLoading, reconcileWithCloud]);

  // Watch local user mutations and debounce-push when linked
  useEffect(() => {
    if (!token) return;
    // Pre-warm keyHash cache so synchronous keepalive flush on pagehide needs zero async delay
    void resolveKeyHash(token);
    let lastMutationSeq = useCourseZustandStore.getState()._localMutationSeq;

    const unsubscribe = useCourseZustandStore.subscribe((store) => {
      if (store._localMutationSeq === lastMutationSeq) return;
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
      if (!pendingPushRef.current || !activeToken) return;
      // Clear synchronously before firing so back-to-back visibilitychange + pagehide only flush once
      pendingPushRef.current = false;
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      const cachedHash =
        hashCacheRef.current?.token === activeToken ? hashCacheRef.current.hash : null;
      if (cachedHash) {
        const store = useCourseZustandStore.getState();
        const updatedAt =
          store.localUpdatedAt > 0
            ? store.localUpdatedAt
            : Math.max(Date.now(), store.localUpdatedAt + 1);
        const envelope = buildSyncEnvelope(store.state, store.includeOverflow, updatedAt);
        void putRemoteRecord(cachedHash, envelope, lastSyncedAtRef.current ?? 0, true);
      } else {
        void pushCurrentStore(activeToken, { keepalive: true, silent: true });
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushPending);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushPending);
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
    };
  }, [pushCurrentStore, resolveKeyHash, token]);

  const enableAndCopyLink = useCallback(async (): Promise<boolean> => {
    const seq = ++opSeqRef.current;
    setStatus('syncing');
    setSyncError(null);

    const newToken = generateSyncToken();
    const keyHash = await resolveKeyHash(newToken);
    const store = useCourseZustandStore.getState();
    const updatedAt = Math.max(Date.now(), store.localUpdatedAt + 1);
    const envelope = buildSyncEnvelope(store.state, store.includeOverflow, updatedAt);
    const result = await putRemoteRecord(keyHash, envelope, 0);

    if (seq !== opSeqRef.current) return false;
    if (result.kind !== 'ok') {
      setStatus('error');
      setSyncError(result.kind === 'error' ? result.message : '开启云同步失败');
      toast.error('开启云同步失败，请稍后重试');
      return false;
    }

    tokenRef.current = newToken;
    useCourseZustandStore.getState().setLocalUpdatedAt(result.updatedAt);
    persistMeta(newToken, result.updatedAt);
    setToken(newToken);
    setStatus('synced');
    setSyncError(null);

    const url = buildSyncUrl(window.location.origin, newToken);
    const copied = await copyTextToClipboard(url);
    toast.success(copied ? '已开启云同步并复制专属链接' : '已开启云同步');
    return true;
  }, [persistMeta, resolveKeyHash]);

  const copyLink = useCallback(async (): Promise<boolean> => {
    if (!tokenRef.current) return false;
    const url = buildSyncUrl(window.location.origin, tokenRef.current);
    const copied = await copyTextToClipboard(url);
    if (copied) {
      toast.success('已复制专属同步链接');
    } else {
      toast.error('复制失败，请检查剪贴板权限');
    }
    return copied;
  }, []);

  const syncNow = useCallback(async () => {
    if (!tokenRef.current) return;
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    if (pendingPushRef.current) {
      const outcome = await pushCurrentStore(tokenRef.current, { silent: false });
      if (outcome === 'ok') toast.success('已同步到云端');
      return;
    }
    await reconcileWithCloud(tokenRef.current, { notifyManual: true });
  }, [pushCurrentStore, reconcileWithCloud]);

  const disconnect = useCallback(() => {
    opSeqRef.current += 1;
    pendingPushRef.current = false;
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    tokenRef.current = null;
    hashCacheRef.current = null;
    lastSyncedAtRef.current = null;
    writeStoredSyncMeta(null);
    setToken(null);
    setLastSyncedAt(null);
    setSyncError(null);
    setStatus('idle');
    toast('已断开本机云同步');
  }, []);

  return {
    linked: Boolean(token),
    status,
    lastSyncedAt,
    syncError,
    enableAndCopyLink,
    copyLink,
    syncNow,
    disconnect,
  };
}

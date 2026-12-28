import * as z from "zod/mini";

import type { UserState } from "@/domain/types";

import { SYNC_TOKEN_RE, SyncEnvelopeSchema } from "./syncSchema";
import type { SyncEnvelope, SyncStateSnapshot } from "./syncSchema";

const CLOUD_SYNC_STORAGE_KEY = "course-helper-cloud-sync-v1";
const SYNC_HASH_DOMAIN = "jxufe-course-helper-sync-v1:";
const HEX_DIGITS = "0123456789abcdef";
const SYNC_HASH_CAPTURE_RE = /^#sync=(?<token>[^&]+)/u;
const TRAILING_EQUALS_RE = /[=]+$/u;
const TRAILING_SLASHES_RE = /\/+$/u;

const StoredSyncMetaRawSchema = z.object({
  token: z.string(),
  lastSyncedAt: z.optional(z.unknown()),
});

const RecordEnvelopeBodySchema = z.object({
  record: z.optional(z.unknown()),
});

const PutOkBodySchema = z.object({
  updatedAt: z.optional(z.unknown()),
});

const FiniteNumberSchema = z.number();

export const SYNC_DEBOUNCE_MS = 2000;

export type CloudSyncStatus = "idle" | "syncing" | "synced" | "error";

export interface CloudSyncController {
  readonly linked: boolean;
  readonly status: CloudSyncStatus;
  readonly syncError: string | null;
  readonly copyOrEnableLink: () => Promise<boolean>;
}

export interface StoredSyncMeta {
  readonly token: string;
  readonly lastSyncedAt: number | null;
}

const bytesToHex = (bytes: Uint8Array) => {
  let out = "";

  for (const byte of bytes) {
    out += `${HEX_DIGITS[Math.floor(byte / 16)]}${HEX_DIGITS[byte % 16]}`;
  }

  return out;
};

export const generateSyncToken = () => {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  let binary = "";

  for (const b of bytes) {
    binary += String.fromCodePoint(b);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(TRAILING_EQUALS_RE, "");
};

export const hashSyncToken = async (token: string) => {
  const bytes = new TextEncoder().encode(`${SYNC_HASH_DOMAIN}${token}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return bytesToHex(new Uint8Array(digest));
};

export const extractSyncTokenFromHash = (hash: string) => {
  const match = SYNC_HASH_CAPTURE_RE.exec(hash);
  const candidate = match?.groups?.token;

  if (candidate === undefined) {
    return null;
  }

  return SYNC_TOKEN_RE.test(candidate) ? candidate : null;
};

export const consumeSyncTokenFromLocationHash = () => {
  if (typeof window === "undefined") {
    return null;
  }

  const token = extractSyncTokenFromHash(window.location.hash);

  if (token === null) {
    return null;
  }

  try {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );
  } catch {
    return token;
  }

  return token;
};

export const buildSyncUrl = (origin: string, token: string) =>
  `${origin.replace(TRAILING_SLASHES_RE, "")}/#sync=${token}`;

export const buildSyncShareText = (origin: string, token: string) =>
  `课表助手 · 专属同步链接（存到微信或备忘录，换设备或下学期点开即可同步）\n${buildSyncUrl(origin, token)}`;

export const buildSyncEnvelope = (
  state: UserState,
  includeOverflow: boolean,
  updatedAt: number
) => {
  const backups: SyncStateSnapshot["backups"] = {};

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
  } satisfies SyncEnvelope;
};

export const hasMeaningfulSyncData = (
  state: Pick<
    UserState,
    | "currentClass"
    | "selectedKeys"
    | "selectedMooc"
    | "completedModules"
    | "priorModuleCredits"
    | "req"
    | "priorExternalOnlineCredits"
    | "priorSchoolMoocCredits"
  >
) =>
  Boolean(
    state.currentClass ||
    state.selectedKeys.length > 0 ||
    state.selectedMooc.length > 0 ||
    state.completedModules.length > 0 ||
    Object.keys(state.priorModuleCredits).length > 0 ||
    Object.keys(state.req).length > 0 ||
    state.priorExternalOnlineCredits > 0 ||
    state.priorSchoolMoocCredits > 0
  );

export const readStoredSyncMeta = () => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(CLOUD_SYNC_STORAGE_KEY);

    if (raw === null || raw.length === 0) {
      return null;
    }

    const parsed = StoredSyncMetaRawSchema.safeParse(JSON.parse(raw));

    if (!parsed.success || !SYNC_TOKEN_RE.test(parsed.data.token)) {
      return null;
    }

    const lastSyncedParsed = FiniteNumberSchema.safeParse(
      parsed.data.lastSyncedAt
    );

    const lastSyncedAt =
      lastSyncedParsed.success && Number.isFinite(lastSyncedParsed.data)
        ? lastSyncedParsed.data
        : null;

    return {
      token: parsed.data.token,
      lastSyncedAt,
    } satisfies StoredSyncMeta;
  } catch {
    return null;
  }
};

export const writeStoredSyncMeta = (meta: StoredSyncMeta) => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(CLOUD_SYNC_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    void 0;
  }
};

export const copyTextToClipboard = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();

      return copied;
    } catch {
      return false;
    }
  }
};

export type PullResult =
  | { readonly kind: "ok"; readonly record: SyncEnvelope }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly message: string };

export type PushResult =
  | { readonly kind: "ok"; readonly updatedAt: number }
  | { readonly kind: "conflict"; readonly record: SyncEnvelope }
  | {
      readonly kind: "rate_limited";
      readonly retryAfterMs: number;
      readonly message: string;
    }
  | { readonly kind: "error"; readonly message: string };

const parseRetryAfterMs = (header: string | null) => {
  const sec = Number(header);

  const clamped =
    Number.isFinite(sec) && sec > 0 ? Math.max(5, Math.min(120, sec)) : 30;

  return clamped * 1000;
};

export const fetchRemoteRecord = async (keyHash: string) => {
  try {
    const res = await fetch(`/api/sync/${keyHash}`, {
      method: "GET",
      cache: "no-store",
    });

    if (res.status === 404) {
      return { kind: "not_found" } satisfies PullResult;
    }

    if (res.status === 429) {
      return {
        kind: "error",
        message: "请求过于频繁，稍后重试",
      } satisfies PullResult;
    }

    if (!res.ok) {
      return {
        kind: "error",
        message: `云端读取失败 (${res.status})`,
      } satisfies PullResult;
    }

    const body = RecordEnvelopeBodySchema.safeParse(await res.json());

    if (!body.success) {
      return {
        kind: "error",
        message: "云端数据格式异常",
      } satisfies PullResult;
    }

    const parsed = SyncEnvelopeSchema.safeParse(body.data.record);

    if (!parsed.success) {
      return {
        kind: "error",
        message: "云端数据格式异常",
      } satisfies PullResult;
    }

    return { kind: "ok", record: parsed.data } satisfies PullResult;
  } catch {
    return { kind: "error", message: "网络连接失败" } satisfies PullResult;
  }
};

export const putRemoteRecord = async (
  keyHash: string,
  envelope: SyncEnvelope,
  expectedUpdatedAt: number | null,
  keepalive = false
) => {
  try {
    const headers = new Headers({
      "Content-Type": "application/json",
    });

    if (expectedUpdatedAt !== null) {
      headers.set("X-Expected-Updated-At", String(expectedUpdatedAt));
    }

    const res = await fetch(`/api/sync/${keyHash}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(envelope),
      cache: "no-store",
      keepalive,
    });

    if (res.status === 409) {
      const body = RecordEnvelopeBodySchema.safeParse(await res.json());

      const parsed = body.success
        ? SyncEnvelopeSchema.safeParse(body.data.record)
        : null;

      if (parsed !== null && parsed.success) {
        return { kind: "conflict", record: parsed.data } satisfies PushResult;
      }

      return { kind: "error", message: "云端同步冲突" } satisfies PushResult;
    }

    if (res.status === 429) {
      return {
        kind: "rate_limited",
        retryAfterMs: parseRetryAfterMs(res.headers.get("Retry-After")),
        message: "同步过于频繁，稍后自动重试",
      } satisfies PushResult;
    }

    if (!res.ok) {
      return {
        kind: "error",
        message: `云端写入失败 (${res.status})`,
      } satisfies PushResult;
    }

    let serverUpdatedAt = envelope.updatedAt;

    try {
      const body = PutOkBodySchema.safeParse(await res.json());

      if (body.success) {
        const parsedTs = FiniteNumberSchema.safeParse(body.data.updatedAt);

        if (parsedTs.success && Number.isFinite(parsedTs.data)) {
          serverUpdatedAt = parsedTs.data;
        }
      }
    } catch {
      return { kind: "ok", updatedAt: serverUpdatedAt } satisfies PushResult;
    }

    return { kind: "ok", updatedAt: serverUpdatedAt } satisfies PushResult;
  } catch {
    return { kind: "error", message: "网络连接失败" } satisfies PushResult;
  }
};

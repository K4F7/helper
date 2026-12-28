import type { UserState } from "@/domain/types";

import { SYNC_TOKEN_RE, SyncEnvelopeSchema } from "./syncSchema";
import type { SyncEnvelope, SyncStateSnapshot } from "./syncSchema";

const CLOUD_SYNC_STORAGE_KEY = "course-helper-cloud-sync-v1";
const SYNC_HASH_DOMAIN = "jxufe-course-helper-sync-v1:";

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

export function generateSyncToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  let binary = "";

  for (const b of bytes) {
    binary += String.fromCodePoint(b);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export async function hashSyncToken(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${SYNC_HASH_DOMAIN}${token}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export function extractSyncTokenFromHash(hash: string): string | null {
  const match = hash.match(/^#sync=([^&]+)/);

  if (!match) {
    return null;
  }

  const candidate = match[1];

  return SYNC_TOKEN_RE.test(candidate) ? candidate : null;
}

export function consumeSyncTokenFromLocationHash(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  const token = extractSyncTokenFromHash(window.location.hash);

  if (!token) {
    return null;
  }

  try {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );
  } catch {
    // Ignore history restrictions
  }

  return token;
}

export function buildSyncUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/#sync=${token}`;
}

export function buildSyncShareText(origin: string, token: string): string {
  return `课表助手 · 专属同步链接（存到微信或备忘录，换设备或下学期点开即可同步）\n${buildSyncUrl(origin, token)}`;
}

export function buildSyncEnvelope(
  state: UserState,
  includeOverflow: boolean,
  updatedAt: number
): SyncEnvelope {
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
  };
}

export function hasMeaningfulSyncData(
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
): boolean {
  return Boolean(
    state.currentClass ||
    state.selectedKeys.length > 0 ||
    state.selectedMooc.length > 0 ||
    state.completedModules.length > 0 ||
    Object.keys(state.priorModuleCredits).length > 0 ||
    Object.keys(state.req).length > 0 ||
    state.priorExternalOnlineCredits > 0 ||
    state.priorSchoolMoocCredits > 0
  );
}

export function readStoredSyncMeta(): StoredSyncMeta | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(CLOUD_SYNC_STORAGE_KEY);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<StoredSyncMeta>;

    if (typeof parsed.token !== "string" || !SYNC_TOKEN_RE.test(parsed.token)) {
      return null;
    }

    const lastSyncedAt =
      typeof parsed.lastSyncedAt === "number" &&
      Number.isFinite(parsed.lastSyncedAt)
        ? parsed.lastSyncedAt
        : null;

    return { token: parsed.token, lastSyncedAt };
  } catch {
    return null;
  }
}

export function writeStoredSyncMeta(meta: StoredSyncMeta): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(CLOUD_SYNC_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);

      return true;
    }
  } catch {
    // Fall through to textarea copy
  }

  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();

    return ok;
  } catch {
    return false;
  }
}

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

function parseRetryAfterMs(header: string | null): number {
  const sec = Number(header);

  const clamped =
    Number.isFinite(sec) && sec > 0 ? Math.max(5, Math.min(120, sec)) : 30;

  return clamped * 1000;
}

export async function fetchRemoteRecord(keyHash: string): Promise<PullResult> {
  try {
    const res = await fetch(`/api/sync/${keyHash}`, {
      method: "GET",
      cache: "no-store",
    });

    if (res.status === 404) {
      return { kind: "not_found" };
    }

    if (res.status === 429) {
      return { kind: "error", message: "请求过于频繁，稍后重试" };
    }

    if (!res.ok) {
      return { kind: "error", message: `云端读取失败 (${res.status})` };
    }

    const body = (await res.json()) as { ok?: boolean; record?: unknown };
    const parsed = SyncEnvelopeSchema.safeParse(body.record);

    if (!parsed.success) {
      return { kind: "error", message: "云端数据格式异常" };
    }

    return { kind: "ok", record: parsed.data };
  } catch {
    return { kind: "error", message: "网络连接失败" };
  }
}

export async function putRemoteRecord(
  keyHash: string,
  envelope: SyncEnvelope,
  expectedUpdatedAt: number | null,
  keepalive = false
): Promise<PushResult> {
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (expectedUpdatedAt !== null) {
      headers["X-Expected-Updated-At"] = String(expectedUpdatedAt);
    }

    const res = await fetch(`/api/sync/${keyHash}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(envelope),
      cache: "no-store",
      keepalive,
    });

    if (res.status === 409) {
      const body = (await res.json()) as { record?: unknown };
      const parsed = SyncEnvelopeSchema.safeParse(body.record);

      if (parsed.success) {
        return { kind: "conflict", record: parsed.data };
      }

      return { kind: "error", message: "云端同步冲突" };
    }

    if (res.status === 429) {
      return {
        kind: "rate_limited",
        retryAfterMs: parseRetryAfterMs(res.headers.get("Retry-After")),
        message: "同步过于频繁，稍后自动重试",
      };
    }

    if (!res.ok) {
      return { kind: "error", message: `云端写入失败 (${res.status})` };
    }

    let serverUpdatedAt = envelope.updatedAt;

    try {
      const body = (await res.json()) as { updatedAt?: unknown };

      if (
        typeof body.updatedAt === "number" &&
        Number.isFinite(body.updatedAt)
      ) {
        serverUpdatedAt = body.updatedAt;
      }
    } catch {
      // Keep local envelope timestamp if response body is empty
    }

    return { kind: "ok", updatedAt: serverUpdatedAt };
  } catch {
    return { kind: "error", message: "网络连接失败" };
  }
}

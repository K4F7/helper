import type { StateStorage } from "zustand/middleware";

import {
  DEFAULT_CREDIT_LIMIT,
  MAX_BACKUPS_PER_COURSE,
  MAX_MODULE_CREDITS,
  MAX_PRIOR_CREDITS,
  STORAGE_KEY,
} from "@/domain/constants";
import { createDefaultState, pruneOrphanBackups } from "@/domain/stateHelpers";
import type {
  BackupTarget,
  PriorProgressPatch,
  UserState,
} from "@/domain/types";

export const LEGACY_CAP26_KEY = `${STORAGE_KEY}:cap26-migrated`;
export const LEGACY_STRICT_SCOPE_KEY = `${STORAGE_KEY}:strict-class-scope-v1`;
export const LEGACY_PRIOR_PROGRESS_KEY = `${STORAGE_KEY}:prior-progress`;
export const STORE_VERSION = 2;

export function clearLegacyStorageKeys() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(LEGACY_CAP26_KEY);
    window.localStorage.removeItem(LEGACY_STRICT_SCOPE_KEY);
    window.localStorage.removeItem(LEGACY_PRIOR_PROGRESS_KEY);
  } catch {
    // Ignore cleanup errors
  }
}

export function clampCredits(value: unknown, max: number): number {
  const num = typeof value === "number" ? value : Number(value);

  return Number.isFinite(num) ? Math.max(0, Math.min(max, num)) : 0;
}

export function parseCreditRecord(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    return {};
  }

  const out: Record<string, number> = {};
  let count = 0;

  for (const [key, rawVal] of Object.entries(v as Record<string, unknown>)) {
    const trimmed = key.trim();

    if (!trimmed || trimmed.length > 64) {
      continue;
    }

    const clamped = clampCredits(rawVal, MAX_MODULE_CREDITS);

    if (clamped <= 0) {
      continue;
    }

    out[trimmed] = clamped;
    count += 1;

    if (count >= 32) {
      break;
    }
  }

  return out;
}

export function applyCreditRecordPatch(
  prev: Readonly<Record<string, number>>,
  patch: Readonly<Record<string, number | null>>
): Record<string, number> {
  const removedKeys = new Set<string>();
  const additions: [string, number][] = [];

  for (const [key, val] of Object.entries(patch)) {
    const trimmed = key.trim();

    if (!trimmed) {
      continue;
    }

    if (val === null || !Number.isFinite(val) || val <= 0) {
      removedKeys.add(trimmed);
    } else {
      additions.push([trimmed, clampCredits(val, MAX_MODULE_CREDITS)]);
    }
  }

  const next: Record<string, number> = {};

  for (const [key, val] of Object.entries(prev)) {
    if (!removedKeys.has(key)) {
      next[key] = val;
    }
  }

  for (const [key, val] of additions) {
    next[key] = val;
  }

  return next;
}

export function strArr(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : [];
}

function parseBackups(v: unknown): Record<string, BackupTarget[]> {
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    return {};
  }

  const out: Record<string, BackupTarget[]> = {};

  for (const [k, rawList] of Object.entries(v as Record<string, unknown>)) {
    if (!Array.isArray(rawList)) {
      continue;
    }

    const items: BackupTarget[] = [];

    for (const entry of rawList) {
      if (
        entry &&
        typeof entry === "object" &&
        ((entry as { kind?: unknown }).kind === "course" ||
          (entry as { kind?: unknown }).kind === "general") &&
        typeof (entry as { key?: unknown }).key === "string" &&
        (entry as { key: string }).key.trim()
      ) {
        items.push({
          kind: (entry as { kind: "course" | "general" }).kind,
          key: (entry as { key: string }).key,
        });

        if (items.length >= MAX_BACKUPS_PER_COURSE) {
          break;
        }
      }
    }

    if (items.length > 0) {
      out[k] = items;
    }
  }

  return out;
}

export function readLegacyPriorProgress(): Pick<
  Partial<UserState>,
  "priorExternalOnlineCredits" | "priorSchoolMoocCredits" | "completedModules"
> {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(LEGACY_PRIOR_PROGRESS_KEY);

    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as PriorProgressPatch;

    return {
      priorExternalOnlineCredits: clampCredits(
        parsed.priorExternalOnlineCredits,
        MAX_PRIOR_CREDITS
      ),
      priorSchoolMoocCredits: clampCredits(
        parsed.priorSchoolMoocCredits,
        MAX_PRIOR_CREDITS
      ),
      completedModules: [...new Set(strArr(parsed.completedModules))],
    };
  } catch {
    return {};
  }
}

export function sanitizeUserState(
  raw: Partial<UserState> | undefined
): UserState {
  if (!raw || typeof raw !== "object") {
    return createDefaultState();
  }

  const safeWeek =
    typeof raw.week === "number" && Number.isFinite(raw.week)
      ? Math.max(1, Math.min(20, Math.round(raw.week)))
      : 1;

  const creditLimit =
    typeof raw.creditLimit === "number" && Number.isFinite(raw.creditLimit)
      ? Math.max(0, Math.min(60, raw.creditLimit))
      : DEFAULT_CREDIT_LIMIT;

  const selectedKeys = strArr(raw.selectedKeys);
  const selectedMooc = strArr(raw.selectedMooc);

  return {
    ...createDefaultState(),
    week: safeWeek,
    creditLimit,
    currentClass: typeof raw.currentClass === "string" ? raw.currentClass : "",
    requiredSeededClass:
      typeof raw.requiredSeededClass === "string"
        ? raw.requiredSeededClass
        : "",
    lockedKeys: strArr(raw.lockedKeys),
    selectedKeys,
    selectedRowIds: strArr(raw.selectedRowIds),
    hiddenPendingRowIds: strArr(raw.hiddenPendingRowIds),
    pendingKeys: strArr(raw.pendingKeys),
    selectedMooc,
    backups: pruneOrphanBackups(
      parseBackups(raw.backups),
      selectedKeys,
      selectedMooc
    ),
    done: Array.isArray(raw.done) ? raw.done : [],
    req: parseCreditRecord(raw.req),
    priorExternalOnlineCredits: clampCredits(
      raw.priorExternalOnlineCredits,
      MAX_PRIOR_CREDITS
    ),
    priorSchoolMoocCredits: clampCredits(
      raw.priorSchoolMoocCredits,
      MAX_PRIOR_CREDITS
    ),
    completedModules: [...new Set(strArr(raw.completedModules))],
    priorModuleCredits: parseCreditRecord(raw.priorModuleCredits),
    history: [],
  };
}

export function resetKeepPrior(prev: UserState): UserState {
  return {
    ...createDefaultState(),
    req: prev.req,
    priorExternalOnlineCredits: prev.priorExternalOnlineCredits,
    priorSchoolMoocCredits: prev.priorSchoolMoocCredits,
    completedModules: prev.completedModules,
    priorModuleCredits: prev.priorModuleCredits,
  };
}

/**
 * 兼容旧版未包 `{ state, version }` 的裸 localStorage 快照，使其平滑进入 Zustand `migrate` 管线。
 */
export const legacyCompatStateStorage: StateStorage = {
  getItem: (name) => {
    if (typeof window === "undefined") {
      return null;
    }

    try {
      const raw = window.localStorage.getItem(name);

      if (!raw) {
        const legacyPrior = readLegacyPriorProgress();

        if (
          legacyPrior.priorExternalOnlineCredits ||
          legacyPrior.priorSchoolMoocCredits ||
          legacyPrior.completedModules?.length
        ) {
          return JSON.stringify({
            state: {
              state: { ...createDefaultState(), ...legacyPrior },
              strictScopePruned: false,
            },
            version: 0,
          });
        }

        return null;
      }

      const parsed = JSON.parse(raw) as Record<string, unknown>;

      if (
        parsed &&
        typeof parsed === "object" &&
        "state" in parsed &&
        "version" in parsed
      ) {
        return raw;
      }

      // Legacy v0 raw UserStateSnapshot
      return JSON.stringify({
        state: {
          legacySnapshot: parsed,
          strictScopePruned: Boolean(
            window.localStorage.getItem(LEGACY_STRICT_SCOPE_KEY)
          ),
        },
        version: 0,
      });
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      window.localStorage.setItem(name, value);
    } catch {
      // Ignore storage quota errors
    }
  },
  removeItem: (name) => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      window.localStorage.removeItem(name);
    } catch {
      // Ignore storage errors
    }
  },
};

export interface PersistedSlice {
  state: UserState;
  includeOverflow: boolean;
  strictScopePruned: boolean;
  localUpdatedAt: number;
  needsLockedHydration?: boolean;
}

import * as z from "zod/mini";
import type { StateStorage } from "zustand/middleware";

import {
  DEFAULT_CREDIT_LIMIT,
  MAX_BACKUPS_PER_COURSE,
  MAX_MODULE_CREDITS,
  MAX_PRIOR_CREDITS,
  STORAGE_KEY,
} from "@/domain/constants";
import { createDefaultState, pruneOrphanBackups } from "@/domain/stateHelpers";
import type { BackupTarget, DoneCourse, UserState } from "@/domain/types";

export const LEGACY_CAP26_KEY = `${STORAGE_KEY}:cap26-migrated`;
export const LEGACY_STRICT_SCOPE_KEY = `${STORAGE_KEY}:strict-class-scope-v1`;
export const LEGACY_PRIOR_PROGRESS_KEY = `${STORAGE_KEY}:prior-progress`;
export const STORE_VERSION = 2;

const NumberSchema = z.number();
const NumberOrStringSchema = z.union([z.number(), z.string()]);
const StringSchema = z.string();
const UnknownArraySchema = z.array(z.unknown());
const UnknownRecordSchema = z.record(z.string(), z.unknown());

const BackupEntrySchema = z.object({
  kind: z.enum(["course", "general"]),
  key: z.string(),
});

const DoneCourseSchema = z.object({
  id: z.string(),
  name: z.string(),
  credit: z.number(),
  block: z.string(),
  note: z.string(),
});

const LegacyPriorProgressSchema = z.object({
  priorExternalOnlineCredits: z.optional(z.unknown()),
  priorSchoolMoocCredits: z.optional(z.unknown()),
  completedModules: z.optional(z.unknown()),
});

const WrappedPersistedSchema = z.object({
  state: z.unknown(),
  version: z.unknown(),
});

export const LooseUserStateSchema = z.object({
  week: z.optional(z.unknown()),
  creditLimit: z.optional(z.unknown()),
  currentClass: z.optional(z.unknown()),
  requiredSeededClass: z.optional(z.unknown()),
  lockedKeys: z.optional(z.unknown()),
  selectedKeys: z.optional(z.unknown()),
  selectedRowIds: z.optional(z.unknown()),
  hiddenPendingRowIds: z.optional(z.unknown()),
  pendingKeys: z.optional(z.unknown()),
  selectedMooc: z.optional(z.unknown()),
  backups: z.optional(z.unknown()),
  done: z.optional(z.unknown()),
  req: z.optional(z.unknown()),
  priorExternalOnlineCredits: z.optional(z.unknown()),
  priorSchoolMoocCredits: z.optional(z.unknown()),
  completedModules: z.optional(z.unknown()),
  priorModuleCredits: z.optional(z.unknown()),
});

export type LooseUserState = z.infer<typeof LooseUserStateSchema>;

export const clearLegacyStorageKeys = () => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(LEGACY_CAP26_KEY);
    window.localStorage.removeItem(LEGACY_STRICT_SCOPE_KEY);
    window.localStorage.removeItem(LEGACY_PRIOR_PROGRESS_KEY);
  } catch {
    void 0;
  }
};

export const clampCredits = (value: number, max: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0;

const clampUnknownCredit = (
  raw: LooseUserState["priorExternalOnlineCredits"],
  max: number
) => {
  const parsed = NumberOrStringSchema.safeParse(raw);

  if (!parsed.success) {
    return 0;
  }

  return clampCredits(Number(parsed.data), max);
};

export const parseCreditRecord = (raw: LooseUserState["req"]) => {
  const out: Record<string, number> = {};
  const parsed = UnknownRecordSchema.safeParse(raw);

  if (!parsed.success) {
    return out;
  }

  let count = 0;

  for (const [key, rawVal] of Object.entries(parsed.data)) {
    const trimmed = key.trim();

    if (!trimmed || trimmed.length > 64) {
      continue;
    }

    const clamped = clampUnknownCredit(rawVal, MAX_MODULE_CREDITS);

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
};

export const applyCreditRecordPatch = (
  prev: Readonly<Record<string, number>>,
  patch: Readonly<Record<string, number | null>>
) => {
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
};

export const strArr = (raw: LooseUserState["lockedKeys"]) => {
  const out: string[] = [];
  const parsed = UnknownArraySchema.safeParse(raw);

  if (!parsed.success) {
    return out;
  }

  for (const item of parsed.data) {
    const itemParsed = StringSchema.safeParse(item);

    if (itemParsed.success) {
      out.push(itemParsed.data);
    }
  }

  return out;
};

const parseDoneCourses = (raw: LooseUserState["done"]) => {
  const out: DoneCourse[] = [];
  const listParsed = UnknownArraySchema.safeParse(raw);

  if (!listParsed.success) {
    return out;
  }

  for (const item of listParsed.data) {
    const parsed = DoneCourseSchema.safeParse(item);

    if (parsed.success) {
      out.push(parsed.data);
    }
  }

  return out;
};

const parseBackups = (raw: LooseUserState["backups"]) => {
  const out: Record<string, BackupTarget[]> = {};
  const parsed = UnknownRecordSchema.safeParse(raw);

  if (!parsed.success) {
    return out;
  }

  for (const [k, rawList] of Object.entries(parsed.data)) {
    const listParsed = UnknownArraySchema.safeParse(rawList);

    if (!listParsed.success) {
      continue;
    }

    const items: BackupTarget[] = [];

    for (const entry of listParsed.data) {
      const entryParsed = BackupEntrySchema.safeParse(entry);

      if (entryParsed.success && entryParsed.data.key.trim().length > 0) {
        items.push({
          kind: entryParsed.data.kind,
          key: entryParsed.data.key,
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
};

type LegacyPriorProgress = Pick<
  Partial<UserState>,
  "priorExternalOnlineCredits" | "priorSchoolMoocCredits" | "completedModules"
>;

export const readLegacyPriorProgress = () => {
  const empty: LegacyPriorProgress = {};

  if (typeof window === "undefined") {
    return empty;
  }

  try {
    const raw = window.localStorage.getItem(LEGACY_PRIOR_PROGRESS_KEY);

    if (raw === null || raw.length === 0) {
      return empty;
    }

    const parsed = LegacyPriorProgressSchema.safeParse(JSON.parse(raw));

    if (!parsed.success) {
      return empty;
    }

    return {
      priorExternalOnlineCredits: clampUnknownCredit(
        parsed.data.priorExternalOnlineCredits,
        MAX_PRIOR_CREDITS
      ),
      priorSchoolMoocCredits: clampUnknownCredit(
        parsed.data.priorSchoolMoocCredits,
        MAX_PRIOR_CREDITS
      ),
      completedModules: [...new Set(strArr(parsed.data.completedModules))],
    } satisfies LegacyPriorProgress;
  } catch {
    return empty;
  }
};

export const sanitizeUserState = (raw: LooseUserState | undefined) => {
  const parsedRaw = LooseUserStateSchema.safeParse(raw);

  if (!parsedRaw.success) {
    return createDefaultState();
  }

  const weekParsed = NumberSchema.safeParse(parsedRaw.data.week);

  const safeWeek =
    weekParsed.success && Number.isFinite(weekParsed.data)
      ? Math.max(1, Math.min(20, Math.round(weekParsed.data)))
      : 1;

  const limitParsed = NumberSchema.safeParse(parsedRaw.data.creditLimit);

  const creditLimit =
    limitParsed.success && Number.isFinite(limitParsed.data)
      ? Math.max(0, Math.min(60, limitParsed.data))
      : DEFAULT_CREDIT_LIMIT;

  const currentClassParsed = StringSchema.safeParse(
    parsedRaw.data.currentClass
  );

  const requiredSeededParsed = StringSchema.safeParse(
    parsedRaw.data.requiredSeededClass
  );

  const selectedKeys = strArr(parsedRaw.data.selectedKeys);
  const selectedMooc = strArr(parsedRaw.data.selectedMooc);

  return {
    ...createDefaultState(),
    week: safeWeek,
    creditLimit,
    currentClass: currentClassParsed.success ? currentClassParsed.data : "",
    requiredSeededClass: requiredSeededParsed.success
      ? requiredSeededParsed.data
      : "",
    lockedKeys: strArr(parsedRaw.data.lockedKeys),
    selectedKeys,
    selectedRowIds: strArr(parsedRaw.data.selectedRowIds),
    hiddenPendingRowIds: strArr(parsedRaw.data.hiddenPendingRowIds),
    pendingKeys: strArr(parsedRaw.data.pendingKeys),
    selectedMooc,
    backups: pruneOrphanBackups(
      parseBackups(parsedRaw.data.backups),
      selectedKeys,
      selectedMooc
    ),
    done: parseDoneCourses(parsedRaw.data.done),
    req: parseCreditRecord(parsedRaw.data.req),
    priorExternalOnlineCredits: clampUnknownCredit(
      parsedRaw.data.priorExternalOnlineCredits,
      MAX_PRIOR_CREDITS
    ),
    priorSchoolMoocCredits: clampUnknownCredit(
      parsedRaw.data.priorSchoolMoocCredits,
      MAX_PRIOR_CREDITS
    ),
    completedModules: [...new Set(strArr(parsedRaw.data.completedModules))],
    priorModuleCredits: parseCreditRecord(parsedRaw.data.priorModuleCredits),
    history: [],
  } satisfies UserState;
};

export const resetKeepPrior = (prev: UserState) =>
  ({
    ...createDefaultState(),
    req: prev.req,
    priorExternalOnlineCredits: prev.priorExternalOnlineCredits,
    priorSchoolMoocCredits: prev.priorSchoolMoocCredits,
    completedModules: prev.completedModules,
    priorModuleCredits: prev.priorModuleCredits,
  }) satisfies UserState;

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

      if (raw === null || raw.length === 0) {
        const legacyPrior = readLegacyPriorProgress();
        const hasExternal = (legacyPrior.priorExternalOnlineCredits ?? 0) > 0;
        const hasSchool = (legacyPrior.priorSchoolMoocCredits ?? 0) > 0;
        const hasModules = (legacyPrior.completedModules?.length ?? 0) > 0;

        if (hasExternal || hasSchool || hasModules) {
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

      const parsedJson: unknown = JSON.parse(raw);

      if (WrappedPersistedSchema.safeParse(parsedJson).success) {
        return raw;
      }

      const recordParsed = UnknownRecordSchema.safeParse(parsedJson);

      if (!recordParsed.success) {
        return null;
      }

      return JSON.stringify({
        state: {
          legacySnapshot: recordParsed.data,
          strictScopePruned:
            window.localStorage.getItem(LEGACY_STRICT_SCOPE_KEY) !== null,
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
      void 0;
    }
  },
  removeItem: (name) => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      window.localStorage.removeItem(name);
    } catch {
      void 0;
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

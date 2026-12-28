import * as z from "zod/mini";
import { createJSONStorage } from "zustand/middleware";
import type { PersistOptions } from "zustand/middleware";

import { DEFAULT_CREDIT_LIMIT, STORAGE_KEY } from "@/domain/constants";
import { createDefaultState, getCohortPolicy, takeSnapshot } from "@/domain/selector";

import type { CourseStore } from "./courseStoreTypes";
import {
  clearLegacyStorageKeys,
  LEGACY_CAP26_KEY,
  legacyCompatStateStorage,
  LooseUserStateSchema,
  readLegacyPriorProgress,
  sanitizeUserState,
  STORE_VERSION,
} from "./storePersistence";
import type { PersistedSlice } from "./storePersistence";

const FiniteNumberSchema = z.number();

const PersistedMigratePayloadSchema = z.object({
  state: z.optional(z.unknown()),
  legacySnapshot: z.optional(z.unknown()),
  includeOverflow: z.optional(z.unknown()),
  strictScopePruned: z.optional(z.unknown()),
  localUpdatedAt: z.optional(z.unknown()),
});

const PersistedMergeSliceSchema = z.object({
  state: z.optional(z.unknown()),
  includeOverflow: z.optional(z.boolean()),
  strictScopePruned: z.optional(z.boolean()),
  localUpdatedAt: z.optional(z.unknown()),
  needsLockedHydration: z.optional(z.boolean()),
});

export const courseStorePersistOptions: PersistOptions<CourseStore, PersistedSlice> = {
  name: STORAGE_KEY,
  version: STORE_VERSION,
  storage: createJSONStorage(() => legacyCompatStateStorage),
  partialize: (store) => ({
    state: {
      ...createDefaultState(),
      ...takeSnapshot(store.state),
      priorExternalOnlineCredits: store.state.priorExternalOnlineCredits,
      priorSchoolMoocCredits: store.state.priorSchoolMoocCredits,
      completedModules: [...store.state.completedModules],
      priorModuleCredits: { ...store.state.priorModuleCredits },
      history: [],
    },
    includeOverflow: store.includeOverflow,
    strictScopePruned: store.strictScopePruned,
    localUpdatedAt: store.localUpdatedAt,
  }),
  migrate: (persisted, version) => {
    const parsed = PersistedMigratePayloadSchema.safeParse(persisted);
    const data = parsed.success ? parsed.data : {};

    if (version === 0 && data.legacySnapshot !== undefined) {
      const legacyParsed = LooseUserStateSchema.safeParse(data.legacySnapshot);

      const legacy = legacyParsed.success ? legacyParsed.data : {};
      const legacyPrior = readLegacyPriorProgress();

      const alreadyCap26 =
        typeof window !== "undefined" && window.localStorage.getItem(LEGACY_CAP26_KEY) !== null;

      const sanitized = sanitizeUserState({ ...legacy, ...legacyPrior });

      const creditLimit =
        !alreadyCap26 && sanitized.creditLimit === 30
          ? DEFAULT_CREDIT_LIMIT
          : sanitized.creditLimit;

      clearLegacyStorageKeys();

      return {
        state: { ...sanitized, creditLimit },
        includeOverflow: false,
        strictScopePruned: Boolean(data.strictScopePruned),
        localUpdatedAt: 0,
        needsLockedHydration: legacy.lockedKeys === undefined,
      } satisfies PersistedSlice;
    }

    if (version < STORE_VERSION) {
      clearLegacyStorageKeys();
    }

    const stateParsed = LooseUserStateSchema.safeParse(data.state);

    const updatedAtParsed = FiniteNumberSchema.safeParse(data.localUpdatedAt);

    return {
      state: sanitizeUserState(stateParsed.success ? stateParsed.data : undefined),
      includeOverflow: false,
      strictScopePruned: false,
      localUpdatedAt:
        updatedAtParsed.success && Number.isFinite(updatedAtParsed.data) ? updatedAtParsed.data : 0,
    } satisfies PersistedSlice;
  },
  merge: (persisted, current) => {
    const parsed = PersistedMergeSliceSchema.safeParse(persisted);
    const slice = parsed.success ? parsed.data : {};
    const sliceStateParsed = LooseUserStateSchema.safeParse(slice.state);

    const nextState = sliceStateParsed.success
      ? sanitizeUserState(sliceStateParsed.data)
      : current.state;

    const rawOverflow = slice.includeOverflow ?? current.includeOverflow;

    const updatedAtParsed = FiniteNumberSchema.safeParse(slice.localUpdatedAt);

    return {
      ...current,
      state: nextState,
      includeOverflow: rawOverflow && getCohortPolicy(nextState.currentClass).allowOverflow,
      strictScopePruned: slice.strictScopePruned ?? current.strictScopePruned,
      localUpdatedAt:
        updatedAtParsed.success && Number.isFinite(updatedAtParsed.data)
          ? updatedAtParsed.data
          : current.localUpdatedAt,
      needsLockedHydration: Boolean(slice.needsLockedHydration),
    };
  },
};

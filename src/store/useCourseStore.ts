import { useEffect } from "react";
import { toast } from "sonner";
import * as z from "zod/mini";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  isFreshmanNationalSecurityCode,
  rowOptionLabel,
} from "@/domain/classification";
import {
  DEFAULT_CREDIT_LIMIT,
  MAX_PRIOR_CREDITS,
  STORAGE_KEY,
} from "@/domain/constants";
import {
  applyAddKeyWithPair,
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  applySelectKeyWithPair,
} from "@/domain/pairing";
import {
  applyAddBackup,
  applyClearMajorOverflowSelections,
  applyLoadClass,
  applyRemoveBackup,
  applyRemoveKey,
  applyRemoveSelectedRow,
  applyUndo,
  backupPrimaryId,
  buildIndexedDataset,
  createDefaultState,
  createEmptyDataset,
  findScheduleRowById,
  getCohortPolicy,
  hasMajorOverflowSelections,
  isFreshmanRegularUndergradClass,
  keysForClass,
  normalizePhantomClassName,
  pruneOrphanBackups,
  pruneStaleMajorElectiveSelections,
  pushUndo,
  reconcileStateForDataset,
  resolveClassInput,
  takeSnapshot,
} from "@/domain/selector";
import type {
  BackupTarget,
  IndexedDataset,
  PriorProgressPatch,
  UserState,
} from "@/domain/types";
import { clearStoredCardMarks } from "@/services/cardMarksStorage";
import { exportDatasetToJsonFile } from "@/services/excelParser";
import {
  REMOTE_DATASET_URL,
  runClearLocalDataset,
  runImportAndSaveFile,
  runLoadInitialDataset,
  runLoadRemoteDataset,
  runSaveLocalDataset,
  shouldRefreshRemoteDataset,
} from "@/services/runtime";
import type { SyncEnvelope } from "@/services/syncSchema";

import {
  applyCreditRecordPatch,
  clampCredits,
  clearLegacyStorageKeys,
  LEGACY_CAP26_KEY,
  legacyCompatStateStorage,
  LooseUserStateSchema,
  readLegacyPriorProgress,
  resetKeepPrior,
  STORE_VERSION,
  sanitizeUserState,
} from "./storePersistence";
import type { PersistedSlice } from "./storePersistence";

interface CourseStore {
  dataset: IndexedDataset;
  datasetLoading: boolean;
  importing: boolean;
  importError: string | null;
  searchQuery: string;
  remoteUrl: string;
  state: UserState;
  includeOverflow: boolean;
  strictScopePruned: boolean;
  needsLockedHydration: boolean;
  localUpdatedAt: number;
  _localMutationSeq: number;
  _initialized: boolean;
  _datasetEpoch: number;
  setImportError: (err: string | null) => void;
  setSearchQuery: (q: string) => void;
  setIncludeOverflow: (enabled: boolean) => void;
  setLocalUpdatedAt: (updatedAt: number) => void;
  ensureDatasetForSync: () => Promise<boolean>;
  applyRemoteSyncSnapshot: (envelope: SyncEnvelope) => void;
  initDataset: () => void;
  importFile: (file: File) => Promise<boolean>;
  loadRemote: (url?: string) => Promise<boolean>;
  clearDataset: () => Promise<void>;
  exportJson: () => void;
  setWeek: (week: number) => void;
  setCreditLimit: (limit: number) => void;
  setPriorProgress: (patch: PriorProgressPatch) => void;
  loadClassByInput: (input: string, append: boolean) => string | null;
  selectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  selectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  restoreAdminPreset: (presetOfferKey: string) => void;
  clearMajorOverflow: () => {
    readonly primary: number;
    readonly backups: number;
  };
  addKey: (offerKey: string, allowCrossScope?: boolean) => void;
  removeKey: (offerKey: string) => void;
  removeSelectedRow: (rowId: string | number) => void;
  addMooc: (gid: string) => void;
  removeMooc: (gid: string) => void;
  addBackup: (primaryId: string, target: BackupTarget) => void;
  removeBackup: (primaryId: string, target: BackupTarget) => void;
  undo: () => void;
}

const EXCEL_EXT_RE = /\.(?<ext>xlsx?|csv)$/iu;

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

const notifySelectionDelta = (
  dataset: IndexedDataset,
  prev: UserState,
  next: UserState,
  primaryOfferKey: string,
  undo: () => void,
  mode: "pick" | "partner"
) => {
  if (next === prev) {
    return;
  }

  const prevSet = new Set(prev.selectedKeys);
  const nextSet = new Set(next.selectedKeys);
  const added = next.selectedKeys.filter((k) => !prevSet.has(k));
  const dropped = prev.selectedKeys.filter((k) => !nextSet.has(k));

  const primary = dataset.offerMap.get(primaryOfferKey);
  const extraPartnerKey = added.find((k) => k !== primaryOfferKey);

  const extraPartner =
    extraPartnerKey === undefined
      ? undefined
      : dataset.offerMap.get(extraPartnerKey);

  if (
    mode === "pick" &&
    primary &&
    isFreshmanRegularUndergradClass(next.currentClass) &&
    !isFreshmanNationalSecurityCode(primary.code) &&
    !prev.lockedKeys.includes(primary.offerKey) &&
    !keysForClass(dataset, next.currentClass).some(
      (k) => dataset.offerMap.get(k)?.code === primary.code
    )
  ) {
    toast.warning(
      "大一普通本科本轮仅开放《国家安全教育》二选一，正选通识/网课暂不开放",
      {
        action: { label: "撤销", onClick: undo },
      }
    );

    return;
  }

  if (extraPartner) {
    toast(
      `已同步${mode === "partner" ? "切换" : "选入"}配套《${extraPartner.name}》`,
      {
        action: { label: "撤销", onClick: undo },
      }
    );

    return;
  }

  if (dropped.length > 0 && primary) {
    const oldOffer = dataset.offerMap.get(dropped[0]);

    if (oldOffer) {
      const opt =
        primary.rows.length > 0 ? rowOptionLabel(primary.rows[0]) : "";

      let targetLabel = primary.teacher;

      if (oldOffer.name !== primary.name) {
        targetLabel = `《${primary.name}》`;
      } else if (opt.length > 0) {
        targetLabel = `${primary.teacher} · ${opt}`;
      }

      toast(`已将《${oldOffer.name}》替换为 ${targetLabel}`, {
        action: { label: "撤销", onClick: undo },
      });
    }
  }
};

const notifyRemovedCourse = (
  name: string,
  backupCount: number,
  undo: () => void
) => {
  toast(
    backupCount > 0
      ? `已退选《${name}》（含 ${backupCount} 个备选）`
      : `已退选《${name}》`,
    {
      action: { label: "撤销", onClick: undo },
    }
  );
};

const countBackupEntries = (backups: UserState["backups"]) => {
  let total = 0;

  for (const list of Object.values(backups)) {
    total += list.length;
  }

  return total;
};

const syncIncludeOverflow = (
  current: boolean,
  dataset: IndexedDataset,
  nextState: UserState
) => {
  if (!getCohortPolicy(nextState.currentClass).allowOverflow) {
    return false;
  }

  return current || hasMajorOverflowSelections(dataset, nextState);
};

const normalizeAndReconcileForDataset = (
  dataset: IndexedDataset,
  state: UserState,
  preserveHistory: boolean
) => {
  if (dataset.schedule.length === 0) {
    return state;
  }

  let next = state;

  if (next.currentClass) {
    const normalizedClass = normalizePhantomClassName(
      dataset,
      next.currentClass
    );

    if (normalizedClass !== next.currentClass) {
      const rehydrated = applyLoadClass(
        dataset,
        next,
        normalizedClass,
        next.selectedKeys.length > 0 || next.selectedMooc.length > 0
      );

      next = { ...rehydrated, history: preserveHistory ? next.history : [] };
    }
  }

  return reconcileStateForDataset(dataset, next);
};

const nextMutationStamp = (prevUpdatedAt: number, prevSeq: number) => ({
  localUpdatedAt: Math.max(Date.now(), prevUpdatedAt + 1),
  _localMutationSeq: prevSeq + 1,
});

const commitStateTransition = (
  store: Pick<
    CourseStore,
    "dataset" | "includeOverflow" | "localUpdatedAt" | "_localMutationSeq"
  >,
  nextState: UserState
) => ({
  state: nextState,
  includeOverflow: syncIncludeOverflow(
    store.includeOverflow,
    store.dataset,
    nextState
  ),
  ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
});

const resetDatasetSlice = (
  prevState: UserState,
  dataset: IndexedDataset,
  prevEpoch: number,
  prevUpdatedAt: number,
  prevSeq: number
) => {
  clearStoredCardMarks();

  return {
    dataset,
    state: resetKeepPrior(prevState),
    searchQuery: "",
    includeOverflow: false,
    strictScopePruned: true,
    _datasetEpoch: prevEpoch + 1,
    ...nextMutationStamp(prevUpdatedAt, prevSeq),
  };
};

export const useCourseZustandStore = create<CourseStore>()(
  persist(
    (set, get) => ({
      dataset: buildIndexedDataset(createEmptyDataset()),
      datasetLoading: true,
      importing: false,
      importError: null,
      searchQuery: "",
      remoteUrl: REMOTE_DATASET_URL,
      state: createDefaultState(),
      includeOverflow: false,
      strictScopePruned: true,
      needsLockedHydration: false,
      localUpdatedAt: 0,
      _localMutationSeq: 0,
      _initialized: false,
      _datasetEpoch: 0,

      setImportError: (importError) => {
        set({ importError });
      },
      setSearchQuery: (searchQuery) => {
        set({ searchQuery });
      },
      setIncludeOverflow: (enabled) => {
        set((store) => {
          const nextOverflow =
            enabled && getCohortPolicy(store.state.currentClass).allowOverflow;

          if (nextOverflow === store.includeOverflow) {
            return store;
          }

          return {
            includeOverflow: nextOverflow,
            ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
          };
        });
      },

      setLocalUpdatedAt: (updatedAt) => {
        set((store) =>
          updatedAt === store.localUpdatedAt
            ? store
            : { localUpdatedAt: updatedAt }
        );
      },

      ensureDatasetForSync: async () => {
        const { dataset, remoteUrl } = get();

        if (dataset.schedule.length > 0) {
          return true;
        }

        if (!remoteUrl) {
          return false;
        }

        const result = await runLoadRemoteDataset(remoteUrl);

        if (!result.ok) {
          return false;
        }

        const indexed = buildIndexedDataset(result.data);
        set((store) =>
          store.dataset.schedule.length > 0 ? store : { dataset: indexed }
        );

        return true;
      },

      applyRemoteSyncSnapshot: (envelope) => {
        set((store) => {
          const sanitized = sanitizeUserState(envelope.state);

          const nextUserState = normalizeAndReconcileForDataset(
            store.dataset,
            sanitized,
            false
          );

          const nextOverflow =
            envelope.includeOverflow &&
            getCohortPolicy(nextUserState.currentClass).allowOverflow;

          return {
            state: nextUserState,
            includeOverflow:
              nextOverflow ||
              hasMajorOverflowSelections(store.dataset, nextUserState),
            localUpdatedAt: envelope.updatedAt,
            strictScopePruned: true,
            needsLockedHydration: false,
          };
        });
      },

      initDataset: () => {
        if (get()._initialized) {
          return;
        }

        set({ _initialized: true });

        const loadAndHydrate = async () => {
          try {
            const loaded = await runLoadInitialDataset();
            const indexed = buildIndexedDataset(loaded);

            set((store) => {
              let nextUserState = store.state;

              if (
                store.needsLockedHydration &&
                nextUserState.currentClass &&
                nextUserState.lockedKeys.length === 0 &&
                indexed.schedule.length > 0
              ) {
                const fixed = keysForClass(indexed, nextUserState.currentClass);

                if (fixed.length > 0) {
                  nextUserState = { ...nextUserState, lockedKeys: fixed };
                }
              }

              nextUserState = normalizeAndReconcileForDataset(
                indexed,
                nextUserState,
                true
              );

              const shouldPrune =
                !store.strictScopePruned && indexed.schedule.length > 0;

              if (shouldPrune) {
                nextUserState = pruneStaleMajorElectiveSelections(
                  indexed,
                  nextUserState
                );
              }

              return {
                dataset: indexed,
                state: nextUserState,
                includeOverflow: syncIncludeOverflow(
                  store.includeOverflow,
                  indexed,
                  nextUserState
                ),
                needsLockedHydration: false,
                strictScopePruned: store.strictScopePruned || shouldPrune,
              };
            });

            if (
              loaded.schedule.length > 0 &&
              loaded.meta?.source === "remote-json" &&
              REMOTE_DATASET_URL
            ) {
              const refreshEpoch = get()._datasetEpoch;

              const result = await runLoadRemoteDataset(REMOTE_DATASET_URL, {
                revalidate: true,
                skipSave: true,
              });

              if (!result.ok) {
                return;
              }

              const remote = result.data;
              let refreshed = false;

              set((store) => {
                if (store._datasetEpoch !== refreshEpoch) {
                  return store;
                }

                if (!shouldRefreshRemoteDataset(store.dataset.raw, remote)) {
                  return store;
                }

                refreshed = true;
                const nextIndexed = buildIndexedDataset(remote);

                const reconciledState = reconcileStateForDataset(
                  nextIndexed,
                  store.state,
                  store.dataset
                );

                return {
                  dataset: nextIndexed,
                  state: reconciledState,
                  includeOverflow: syncIncludeOverflow(
                    store.includeOverflow,
                    nextIndexed,
                    reconciledState
                  ),
                };
              });

              if (refreshed && get()._datasetEpoch === refreshEpoch) {
                await runSaveLocalDataset(remote);
              }
            }
          } finally {
            set({ datasetLoading: false });
          }
        };

        void loadAndHydrate();
      },

      importFile: async (file) => {
        set({ importing: true, importError: null });

        try {
          const result = await runImportAndSaveFile(file);

          if (!result.ok) {
            set({
              importError: result.error.message || "导入失败，请检查文件格式",
            });

            return false;
          }

          set((store) =>
            resetDatasetSlice(
              store.state,
              buildIndexedDataset(result.data),
              store._datasetEpoch,
              store.localUpdatedAt,
              store._localMutationSeq
            )
          );
          const isExcel = EXCEL_EXT_RE.test(file.name);
          toast.success(
            `已导入 ${file.name}（${result.data.schedule.length} 条排课）`,
            isExcel
              ? {
                  description:
                    "原版教务预排表不含通识模块与考核列，如需模块筛选可用内置 JSON",
                }
              : undefined
          );

          return true;
        } finally {
          set({ importing: false });
        }
      },

      loadRemote: async (url = REMOTE_DATASET_URL) => {
        if (!url) {
          return false;
        }

        set({ importing: true, importError: null });

        try {
          const result = await runLoadRemoteDataset(url);

          if (!result.ok) {
            set({ importError: result.error.message || "拉取云端课表失败" });

            return false;
          }

          set((store) =>
            resetDatasetSlice(
              store.state,
              buildIndexedDataset(result.data),
              store._datasetEpoch,
              store.localUpdatedAt,
              store._localMutationSeq
            )
          );
          toast.success(
            `已加载内置预排课表（${result.data.schedule.length} 条排课）`
          );

          return true;
        } finally {
          set({ importing: false });
        }
      },

      clearDataset: async () => {
        await runClearLocalDataset();
        set((store) =>
          resetDatasetSlice(
            store.state,
            buildIndexedDataset(createEmptyDataset()),
            store._datasetEpoch,
            store.localUpdatedAt,
            store._localMutationSeq
          )
        );
      },

      exportJson: () => {
        exportDatasetToJsonFile(get().dataset.raw);
      },

      setWeek: (week) => {
        const clamped = Math.max(1, Math.min(20, week));
        set((store) => ({
          state: { ...store.state, week: clamped },
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        }));
      },

      setCreditLimit: (limit) => {
        const clamped = Math.max(
          0,
          Math.min(60, Number.isFinite(limit) ? limit : DEFAULT_CREDIT_LIMIT)
        );

        set((store) => ({
          state: { ...store.state, creditLimit: clamped },
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        }));
      },

      setPriorProgress: (patch) => {
        set((store) => ({
          state: {
            ...store.state,
            priorExternalOnlineCredits:
              patch.priorExternalOnlineCredits === undefined
                ? store.state.priorExternalOnlineCredits
                : clampCredits(
                    patch.priorExternalOnlineCredits,
                    MAX_PRIOR_CREDITS
                  ),
            priorSchoolMoocCredits:
              patch.priorSchoolMoocCredits === undefined
                ? store.state.priorSchoolMoocCredits
                : clampCredits(patch.priorSchoolMoocCredits, MAX_PRIOR_CREDITS),
            completedModules:
              patch.completedModules === undefined
                ? store.state.completedModules
                : [...new Set(patch.completedModules)],
            priorModuleCredits:
              patch.priorModuleCredits === undefined
                ? store.state.priorModuleCredits
                : applyCreditRecordPatch(
                    store.state.priorModuleCredits,
                    patch.priorModuleCredits
                  ),
            req:
              patch.req === undefined
                ? store.state.req
                : applyCreditRecordPatch(store.state.req, patch.req),
          },
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        }));
      },

      loadClassByInput: (input, append) => {
        const trimmed = input.trim();

        if (!trimmed) {
          return null;
        }

        const { dataset } = get();
        const { resolved, ambiguous } = resolveClassInput(dataset, trimmed);

        if ((ambiguous?.length ?? 0) > 0 || !resolved) {
          return null;
        }

        set((store) => {
          const nextState = applyLoadClass(
            dataset,
            store.state,
            resolved,
            append
          );

          return {
            state: nextState,
            searchQuery: append ? store.searchQuery : "",
            includeOverflow: append
              ? syncIncludeOverflow(store.includeOverflow, dataset, nextState)
              : false,
            ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
          };
        });

        return resolved;
      },

      selectKey: (offerKey, rowId, allowCrossScope = false) => {
        const store = get();

        const next = applySelectKeyWithPair(
          store.dataset,
          store.state,
          offerKey,
          rowId,
          allowCrossScope
        );

        if (next === store.state) {
          return;
        }

        set(commitStateTransition(store, next));
        notifySelectionDelta(
          store.dataset,
          store.state,
          next,
          offerKey,
          () => {
            get().undo();
          },
          "pick"
        );
      },

      selectAdminPartner: (offerKey, rowId) => {
        const store = get();

        const next = applySelectAdminPartner(
          store.dataset,
          store.state,
          offerKey,
          rowId
        );

        if (next === store.state) {
          return;
        }

        set(commitStateTransition(store, next));
        notifySelectionDelta(
          store.dataset,
          store.state,
          next,
          offerKey,
          () => {
            get().undo();
          },
          "partner"
        );
      },

      restoreAdminPreset: (presetOfferKey) => {
        set((store) =>
          commitStateTransition(
            store,
            applyRestoreAdminPreset(store.dataset, store.state, presetOfferKey)
          )
        );
      },

      clearMajorOverflow: () => {
        const store = get();
        const { dataset, state } = store;
        const next = applyClearMajorOverflowSelections(dataset, state);

        if (next === state) {
          if (store.includeOverflow) {
            set({
              includeOverflow: false,
              ...nextMutationStamp(
                store.localUpdatedAt,
                store._localMutationSeq
              ),
            });
          }

          return { primary: 0, backups: 0 };
        }

        const primary = Math.max(
          0,
          state.selectedKeys.length - next.selectedKeys.length
        );

        const backups = Math.max(
          0,
          countBackupEntries(state.backups) - countBackupEntries(next.backups)
        );

        set({
          state: next,
          includeOverflow: false,
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        });

        return { primary, backups };
      },

      addKey: (offerKey, allowCrossScope = false) => {
        const store = get();

        const next = applyAddKeyWithPair(
          store.dataset,
          store.state,
          offerKey,
          allowCrossScope
        );

        if (next === store.state) {
          return;
        }

        set(commitStateTransition(store, next));
        notifySelectionDelta(
          store.dataset,
          store.state,
          next,
          offerKey,
          () => {
            get().undo();
          },
          "pick"
        );
      },

      removeKey: (offerKey) => {
        const store = get();
        const { dataset, state: prev } = store;
        const next = applyRemoveKey(dataset, prev, offerKey);

        if (next === prev) {
          return;
        }

        const offer = dataset.offerMap.get(offerKey);

        const backupCount =
          prev.backups[backupPrimaryId("course", offerKey)]?.length ?? 0;

        set({
          state: next,
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        });

        if (offer) {
          notifyRemovedCourse(offer.name, backupCount, () => {
            get().undo();
          });
        }
      },

      removeSelectedRow: (rowId) => {
        const store = get();
        const { dataset, state: prev } = store;
        const row = findScheduleRowById(dataset, rowId);
        const next = applyRemoveSelectedRow(dataset, prev, rowId);

        if (next === prev) {
          return;
        }

        const offer = row ? dataset.offerMap.get(row.offerKey) : undefined;

        const backupCount = offer
          ? (prev.backups[backupPrimaryId("course", offer.offerKey)]?.length ??
            0)
          : 0;

        set({
          state: next,
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        });

        if (offer) {
          notifyRemovedCourse(offer.name, backupCount, () => {
            get().undo();
          });
        }
      },

      addMooc: (gid) => {
        set((store) => {
          if (!getCohortPolicy(store.state.currentClass).allowOnline) {
            return store;
          }

          if (store.state.selectedMooc.includes(gid)) {
            return store;
          }

          const nextMooc = [...store.state.selectedMooc, gid];

          return {
            state: {
              ...store.state,
              history: pushUndo(store.state),
              selectedMooc: nextMooc,
              backups: pruneOrphanBackups(
                store.state.backups,
                store.state.selectedKeys,
                nextMooc
              ),
            },
            ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
          };
        });
      },

      removeMooc: (gid) => {
        const store = get();
        const { dataset, state: prev } = store;

        if (!prev.selectedMooc.includes(gid)) {
          return;
        }

        const general = dataset.general.find((g) => g.gid === gid);

        const backupCount =
          prev.backups[backupPrimaryId("general", gid)]?.length ?? 0;

        const nextMooc = prev.selectedMooc.filter((x) => x !== gid);
        set({
          state: {
            ...prev,
            history: pushUndo(prev),
            selectedMooc: nextMooc,
            backups: pruneOrphanBackups(
              prev.backups,
              prev.selectedKeys,
              nextMooc
            ),
          },
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        });

        if (general) {
          notifyRemovedCourse(general.name, backupCount, () => {
            get().undo();
          });
        }
      },

      addBackup: (primaryId, target) => {
        set((store) =>
          commitStateTransition(
            store,
            applyAddBackup(store.state, primaryId, target)
          )
        );
      },

      removeBackup: (primaryId, target) => {
        set((store) => ({
          state: applyRemoveBackup(store.state, primaryId, target),
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        }));
      },

      undo: () => {
        set((store) => commitStateTransition(store, applyUndo(store.state)));
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORE_VERSION,
      storage: createJSONStorage(() => legacyCompatStateStorage),
      partialize: (store) =>
        ({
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
        }) satisfies PersistedSlice,
      migrate: (persisted, version) => {
        const parsed = PersistedMigratePayloadSchema.safeParse(persisted);
        const data = parsed.success ? parsed.data : {};

        if (version === 0 && data.legacySnapshot !== undefined) {
          const legacyParsed = LooseUserStateSchema.safeParse(
            data.legacySnapshot
          );

          const legacy = legacyParsed.success ? legacyParsed.data : {};
          const legacyPrior = readLegacyPriorProgress();

          const alreadyCap26 =
            typeof window !== "undefined" &&
            window.localStorage.getItem(LEGACY_CAP26_KEY) !== null;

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

        const updatedAtParsed = FiniteNumberSchema.safeParse(
          data.localUpdatedAt
        );

        return {
          state: sanitizeUserState(
            stateParsed.success ? stateParsed.data : undefined
          ),
          includeOverflow: false,
          strictScopePruned: false,
          localUpdatedAt:
            updatedAtParsed.success && Number.isFinite(updatedAtParsed.data)
              ? updatedAtParsed.data
              : 0,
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

        const updatedAtParsed = FiniteNumberSchema.safeParse(
          slice.localUpdatedAt
        );

        return {
          ...current,
          state: nextState,
          includeOverflow:
            rawOverflow &&
            getCohortPolicy(nextState.currentClass).allowOverflow,
          strictScopePruned:
            slice.strictScopePruned ?? current.strictScopePruned,
          localUpdatedAt:
            updatedAtParsed.success && Number.isFinite(updatedAtParsed.data)
              ? updatedAtParsed.data
              : current.localUpdatedAt,
          needsLockedHydration: Boolean(slice.needsLockedHydration),
        };
      },
    }
  )
);

export const useCourseStore = () => {
  const store = useCourseZustandStore((state) => state);
  const initDataset = useCourseZustandStore((state) => state.initDataset);

  useEffect(() => {
    initDataset();
  }, [initDataset]);

  return store;
};

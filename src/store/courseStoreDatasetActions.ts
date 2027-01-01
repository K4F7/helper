import { toast } from "sonner";

import {
  buildIndexedDataset,
  createEmptyDataset,
  getCohortPolicy,
  hasMajorOverflowSelections,
  keysForClass,
  pruneStaleMajorElectiveSelections,
  reconcileStateForDataset,
} from "@/domain/selector";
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
import {
  classifyImportErrorForTelemetry,
  extractFileExtForTelemetry,
  trackEvent,
  trackFeatureUsed,
} from "@/services/telemetry";

import {
  nextMutationStamp,
  normalizeAndReconcileForDataset,
  resetDatasetSlice,
  syncIncludeOverflow,
} from "./courseStoreHelpers";
import type { CourseStore, CourseStoreGet, CourseStoreSet } from "./courseStoreTypes";
import { sanitizeUserState } from "./storePersistence";

const EXCEL_EXT_RE = /\.(?<ext>xlsx?|csv)$/iu;

export const createDatasetActions = (set: CourseStoreSet, get: CourseStoreGet) =>
  ({
    setImportError: (importError) => {
      set({ importError });
    },
    setSearchQuery: (searchQuery) => {
      set({ searchQuery });
    },
    setIncludeOverflow: (enabled) => {
      set((store) => {
        const nextOverflow = enabled && getCohortPolicy(store.state.currentClass).allowOverflow;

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
      set((store) => (updatedAt === store.localUpdatedAt ? store : { localUpdatedAt: updatedAt }));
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
      set((store) => (store.dataset.schedule.length > 0 ? store : { dataset: indexed }));

      return true;
    },

    applyRemoteSyncSnapshot: (envelope) => {
      set((store) => {
        const sanitized = sanitizeUserState(envelope.state);

        const nextUserState = normalizeAndReconcileForDataset(store.dataset, sanitized, false);

        const nextOverflow =
          envelope.includeOverflow && getCohortPolicy(nextUserState.currentClass).allowOverflow;

        return {
          state: nextUserState,
          includeOverflow: nextOverflow || hasMajorOverflowSelections(store.dataset, nextUserState),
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
          const { dataset: loaded, freshlyFetchedRemote } = await runLoadInitialDataset();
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

            nextUserState = normalizeAndReconcileForDataset(indexed, nextUserState, true);

            const shouldPrune = !store.strictScopePruned && indexed.schedule.length > 0;

            if (shouldPrune) {
              nextUserState = pruneStaleMajorElectiveSelections(indexed, nextUserState);
            }

            return {
              dataset: indexed,
              state: nextUserState,
              includeOverflow: syncIncludeOverflow(store.includeOverflow, indexed, nextUserState),
              needsLockedHydration: false,
              strictScopePruned: store.strictScopePruned || shouldPrune,
            };
          });

          if (
            !freshlyFetchedRemote &&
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
      const entry = get().state.currentClass ? "setup" : "onboarding";
      const fileExt = extractFileExtForTelemetry(file.name);

      try {
        const result = await runImportAndSaveFile(file);

        if (!result.ok) {
          const msg = result.error.message || "导入失败，请检查文件格式";
          set({
            importError: msg,
          });
          trackEvent("dataset_import_result", {
            source: "excel_upload",
            entry,
            success: false,
            file_ext: fileExt,
            error_code: classifyImportErrorForTelemetry(msg),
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
        trackEvent("dataset_import_result", {
          source: "excel_upload",
          entry,
          success: true,
          file_ext: fileExt,
        });
        const isExcel = EXCEL_EXT_RE.test(file.name);
        toast.success(
          `已导入 ${file.name}（${result.data.schedule.length} 条排课）`,
          isExcel
            ? {
                description: "原版教务预排表不含通识模块与考核列，如需模块筛选可用内置 JSON",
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
      const entry = get().state.currentClass ? "setup" : "onboarding";

      try {
        const result = await runLoadRemoteDataset(url);

        if (!result.ok) {
          const msg = result.error.message || "拉取云端课表失败";
          set({ importError: msg });
          trackEvent("dataset_import_result", {
            source: "remote",
            entry,
            success: false,
            error_code: classifyImportErrorForTelemetry(msg),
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
        trackEvent("dataset_import_result", {
          source: "remote",
          entry,
          success: true,
        });
        toast.success(`已加载内置预排课表（${result.data.schedule.length} 条排课）`);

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
      trackFeatureUsed("dataset_cleared");
    },

    exportJson: () => {
      exportDatasetToJsonFile(get().dataset.raw);
      trackFeatureUsed("dataset_json_export");
    },
  }) satisfies Pick<
    CourseStore,
    | "setImportError"
    | "setSearchQuery"
    | "setIncludeOverflow"
    | "setLocalUpdatedAt"
    | "ensureDatasetForSync"
    | "applyRemoteSyncSnapshot"
    | "initDataset"
    | "importFile"
    | "loadRemote"
    | "clearDataset"
    | "exportJson"
  >;

import { useEffect } from 'react';
import { toast } from 'sonner';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  ELECTIVE_DIMENSION_OPTIONS,
  isFreshmanNationalSecurityCode,
  rowOptionLabel,
} from '@/domain/classification';
import {
  DEFAULT_CREDIT_LIMIT,
  MAX_BACKUPS_PER_COURSE,
  MAX_DIMENSION_CREDITS,
  MAX_PRIOR_CREDITS,
  STORAGE_KEY,
} from '@/domain/constants';
import {
  applyAddKeyWithPair,
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  applySelectKeyWithPair,
} from '@/domain/pairing';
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
  resolveClassInput,
  takeSnapshot,
} from '@/domain/selector';
import type { BackupTarget, IndexedDataset, PriorProgressPatch, UserState } from '@/domain/types';
import { clearStoredCardMarks } from '@/services/cardMarksStorage';
import { exportDatasetToJsonFile } from '@/services/excelParser';
import {
  REMOTE_DATASET_URL,
  runClearLocalDataset,
  runImportAndSaveFile,
  runLoadInitialDataset,
  runLoadRemoteDataset,
  runSaveLocalDataset,
  shouldRefreshRemoteDataset,
} from '@/services/runtime';

const LEGACY_CAP26_KEY = `${STORAGE_KEY}:cap26-migrated`;
const LEGACY_STRICT_SCOPE_KEY = `${STORAGE_KEY}:strict-class-scope-v1`;
const LEGACY_PRIOR_PROGRESS_KEY = `${STORAGE_KEY}:prior-progress`;
const STORE_VERSION = 2;

function clearLegacyStorageKeys() {
  try {
    localStorage.removeItem(LEGACY_CAP26_KEY);
    localStorage.removeItem(LEGACY_STRICT_SCOPE_KEY);
    localStorage.removeItem(LEGACY_PRIOR_PROGRESS_KEY);
  } catch {
    // Ignore cleanup errors
  }
}

const VALID_ELECTIVE_BLOCKS = new Set(ELECTIVE_DIMENSION_OPTIONS.map((d) => d.block));

function clampPriorCredits(value: unknown, max = MAX_PRIOR_CREDITS): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.min(max, num)) : 0;
}

function sanitizeDimensionCredits(v: unknown): Record<string, number> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, rawVal] of Object.entries(v as Record<string, unknown>)) {
    if (!VALID_ELECTIVE_BLOCKS.has(k)) continue;
    const clamped = clampPriorCredits(rawVal, MAX_DIMENSION_CREDITS);
    if (clamped > 0) out[k] = clamped;
  }
  return out;
}

function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function parseBackups(v: unknown): Record<string, BackupTarget[]> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, BackupTarget[]> = {};
  for (const [k, rawList] of Object.entries(v as Record<string, unknown>)) {
    if (!Array.isArray(rawList)) continue;
    const items: BackupTarget[] = [];
    for (const entry of rawList) {
      if (
        entry &&
        typeof entry === 'object' &&
        ((entry as { kind?: unknown }).kind === 'course' ||
          (entry as { kind?: unknown }).kind === 'general') &&
        typeof (entry as { key?: unknown }).key === 'string' &&
        (entry as { key: string }).key.trim()
      ) {
        items.push({
          kind: (entry as { kind: 'course' | 'general' }).kind,
          key: (entry as { key: string }).key,
        });
        if (items.length >= MAX_BACKUPS_PER_COURSE) break;
      }
    }
    if (items.length > 0) out[k] = items;
  }
  return out;
}

function readLegacyPriorProgress(): PriorProgressPatch {
  try {
    const raw = localStorage.getItem(LEGACY_PRIOR_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PriorProgressPatch;
    return {
      priorExternalOnlineCredits: clampPriorCredits(parsed.priorExternalOnlineCredits),
      priorSchoolMoocCredits: clampPriorCredits(parsed.priorSchoolMoocCredits),
      completedModules: [...new Set(strArr(parsed.completedModules))],
    };
  } catch {
    return {};
  }
}

function sanitizeUserState(raw: Partial<UserState> | undefined): UserState {
  if (!raw || typeof raw !== 'object') return createDefaultState();
  const safeWeek =
    typeof raw.week === 'number' && Number.isFinite(raw.week)
      ? Math.max(1, Math.min(20, Math.round(raw.week)))
      : 1;
  const creditLimit =
    typeof raw.creditLimit === 'number' && Number.isFinite(raw.creditLimit)
      ? Math.max(0, Math.min(60, raw.creditLimit))
      : DEFAULT_CREDIT_LIMIT;
  const selectedKeys = strArr(raw.selectedKeys);
  const selectedMooc = strArr(raw.selectedMooc);
  return {
    ...createDefaultState(),
    ...raw,
    week: safeWeek,
    creditLimit,
    currentClass: typeof raw.currentClass === 'string' ? raw.currentClass : '',
    requiredSeededClass: typeof raw.requiredSeededClass === 'string' ? raw.requiredSeededClass : '',
    lockedKeys: strArr(raw.lockedKeys),
    selectedKeys,
    selectedRowIds: strArr(raw.selectedRowIds),
    hiddenPendingRowIds: strArr(raw.hiddenPendingRowIds),
    pendingKeys: strArr(raw.pendingKeys),
    selectedMooc,
    backups: pruneOrphanBackups(parseBackups(raw.backups), selectedKeys, selectedMooc),
    priorExternalOnlineCredits: clampPriorCredits(raw.priorExternalOnlineCredits),
    priorSchoolMoocCredits: clampPriorCredits(raw.priorSchoolMoocCredits),
    completedModules: [...new Set(strArr(raw.completedModules))],
    priorDimensionCredits: sanitizeDimensionCredits(raw.priorDimensionCredits),
    targetDimensionCredits: sanitizeDimensionCredits(raw.targetDimensionCredits),
    history: [],
  };
}

function resetKeepPrior(prev: UserState): UserState {
  return {
    ...createDefaultState(),
    priorExternalOnlineCredits: prev.priorExternalOnlineCredits,
    priorSchoolMoocCredits: prev.priorSchoolMoocCredits,
    completedModules: prev.completedModules,
    priorDimensionCredits: prev.priorDimensionCredits,
    targetDimensionCredits: prev.targetDimensionCredits,
  };
}

/**
 * 兼容旧版未包 `{ state, version }` 的裸 localStorage 快照，使其平滑进入 Zustand `migrate` 管线。
 */
const legacyCompatStateStorage: StateStorage = {
  getItem: (name) => {
    try {
      const raw = localStorage.getItem(name);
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
      if (parsed && typeof parsed === 'object' && 'state' in parsed && 'version' in parsed) {
        return raw;
      }
      // Legacy v0 raw UserStateSnapshot
      return JSON.stringify({
        state: {
          legacySnapshot: parsed,
          strictScopePruned: Boolean(localStorage.getItem(LEGACY_STRICT_SCOPE_KEY)),
        },
        version: 0,
      });
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      // Ignore storage quota errors
    }
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {
      // Ignore storage errors
    }
  },
};

interface PersistedSlice {
  state: UserState;
  includeOverflow: boolean;
  strictScopePruned: boolean;
  needsLockedHydration?: boolean;
}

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
  _initialized: boolean;
  _datasetEpoch: number;
  setImportError: (err: string | null) => void;
  setSearchQuery: (q: string) => void;
  setIncludeOverflow: (enabled: boolean) => void;
  initDataset: () => void;
  importFile: (file: File) => Promise<boolean>;
  loadRemote: (url?: string) => Promise<boolean>;
  clearDataset: () => Promise<void>;
  exportJson: () => void;
  setWeek: (week: number) => void;
  setCreditLimit: (limit: number) => void;
  setPriorProgress: (patch: PriorProgressPatch) => void;
  loadClassByInput: (input: string, append: boolean) => string | null;
  selectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  selectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  restoreAdminPreset: (presetOfferKey: string) => void;
  clearMajorOverflow: () => { readonly primary: number; readonly backups: number };
  addKey: (offerKey: string, allowCrossScope?: boolean) => void;
  removeKey: (offerKey: string) => void;
  removeSelectedRow: (rowId: string | number) => void;
  addMooc: (gid: string) => void;
  removeMooc: (gid: string) => void;
  addBackup: (primaryId: string, target: BackupTarget) => void;
  removeBackup: (primaryId: string, target: BackupTarget) => void;
  undo: () => void;
}

function notifySelectionDelta(
  dataset: IndexedDataset,
  prev: UserState,
  next: UserState,
  primaryOfferKey: string,
  undo: () => void,
  mode: 'pick' | 'partner',
) {
  if (next === prev) return;
  const prevSet = new Set(prev.selectedKeys);
  const nextSet = new Set(next.selectedKeys);
  const added = next.selectedKeys.filter((k) => !prevSet.has(k));
  const dropped = prev.selectedKeys.filter((k) => !nextSet.has(k));

  const primary = dataset.offerMap.get(primaryOfferKey);
  const extraPartnerKey = added.find((k) => k !== primaryOfferKey);
  const extraPartner = extraPartnerKey ? dataset.offerMap.get(extraPartnerKey) : undefined;

  if (
    mode === 'pick' &&
    primary &&
    isFreshmanRegularUndergradClass(next.currentClass) &&
    !isFreshmanNationalSecurityCode(primary.code) &&
    !prev.lockedKeys.includes(primary.offerKey) &&
    !keysForClass(dataset, next.currentClass).some(
      (k) => dataset.offerMap.get(k)?.code === primary.code,
    )
  ) {
    toast.warning('大一普通本科本轮仅开放《国家安全教育》二选一，正选通识/网课暂不开放', {
      action: { label: '撤销', onClick: undo },
    });
    return;
  }

  if (extraPartner) {
    toast(`已同步${mode === 'partner' ? '切换' : '选入'}配套《${extraPartner.name}》`, {
      action: { label: '撤销', onClick: undo },
    });
    return;
  }

  if (dropped.length > 0 && primary) {
    const oldOffer = dataset.offerMap.get(dropped[0]);
    if (oldOffer) {
      const opt = primary.rows[0] ? rowOptionLabel(primary.rows[0]) : '';
      const targetLabel =
        oldOffer.name !== primary.name
          ? `《${primary.name}》`
          : opt
            ? `${primary.teacher} · ${opt}`
            : primary.teacher;
      toast(`已将《${oldOffer.name}》替换为 ${targetLabel}`, {
        action: { label: '撤销', onClick: undo },
      });
    }
  }
}

function notifyRemovedCourse(name: string, backupCount: number, undo: () => void) {
  toast(backupCount > 0 ? `已退选《${name}》（含 ${backupCount} 个备选）` : `已退选《${name}》`, {
    action: { label: '撤销', onClick: undo },
  });
}

function countBackupEntries(backups: UserState['backups']): number {
  let total = 0;
  for (const list of Object.values(backups)) total += list.length;
  return total;
}

function syncIncludeOverflow(
  current: boolean,
  dataset: IndexedDataset,
  nextState: UserState,
): boolean {
  if (!getCohortPolicy(nextState.currentClass).allowOverflow) return false;
  return current || hasMajorOverflowSelections(dataset, nextState);
}

function commitStateTransition(
  dataset: IndexedDataset,
  includeOverflow: boolean,
  nextState: UserState,
) {
  return {
    state: nextState,
    includeOverflow: syncIncludeOverflow(includeOverflow, dataset, nextState),
  };
}

function resetDatasetSlice(prevState: UserState, dataset: IndexedDataset, prevEpoch: number) {
  clearStoredCardMarks();
  return {
    dataset,
    state: resetKeepPrior(prevState),
    searchQuery: '',
    includeOverflow: false,
    strictScopePruned: true,
    _datasetEpoch: prevEpoch + 1,
  };
}

const useCourseZustandStore = create<CourseStore>()(
  persist(
    (set, get) => ({
      dataset: buildIndexedDataset(createEmptyDataset()),
      datasetLoading: true,
      importing: false,
      importError: null,
      searchQuery: '',
      remoteUrl: REMOTE_DATASET_URL,
      state: createDefaultState(),
      includeOverflow: false,
      strictScopePruned: true,
      needsLockedHydration: false,
      _initialized: false,
      _datasetEpoch: 0,

      setImportError: (importError) => set({ importError }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setIncludeOverflow: (enabled) =>
        set((store) => ({
          includeOverflow: enabled && getCohortPolicy(store.state.currentClass).allowOverflow,
        })),

      initDataset: () => {
        if (get()._initialized) return;
        set({ _initialized: true });
        runLoadInitialDataset()
          .then((loaded) => {
            const indexed = buildIndexedDataset(loaded);
            set((store) => {
              let nextUserState = store.state;
              if (nextUserState.currentClass && indexed.schedule.length > 0) {
                const normalizedClass = normalizePhantomClassName(
                  indexed,
                  nextUserState.currentClass,
                );
                if (normalizedClass !== nextUserState.currentClass) {
                  const rehydrated = applyLoadClass(
                    indexed,
                    nextUserState,
                    normalizedClass,
                    nextUserState.selectedKeys.length > 0 || nextUserState.selectedMooc.length > 0,
                  );
                  nextUserState = { ...rehydrated, history: nextUserState.history };
                }
              }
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
              loaded.schedule.length > 0 &&
              loaded.meta?.source === 'remote-json' &&
              REMOTE_DATASET_URL
            ) {
              const refreshEpoch = get()._datasetEpoch;
              void runLoadRemoteDataset(REMOTE_DATASET_URL, {
                revalidate: true,
                skipSave: true,
              }).then((result) => {
                if (!result.ok) return;
                const remote = result.data;
                let refreshed = false;
                set((store) => {
                  if (store._datasetEpoch !== refreshEpoch) return store;
                  if (!shouldRefreshRemoteDataset(store.dataset.raw, remote)) return store;
                  refreshed = true;
                  const nextIndexed = buildIndexedDataset(remote);
                  return {
                    dataset: nextIndexed,
                    includeOverflow: syncIncludeOverflow(
                      store.includeOverflow,
                      nextIndexed,
                      store.state,
                    ),
                  };
                });
                if (refreshed && get()._datasetEpoch === refreshEpoch) {
                  void runSaveLocalDataset(remote);
                }
              });
            }
          })
          .finally(() => {
            set({ datasetLoading: false });
          });
      },

      importFile: async (file) => {
        set({ importing: true, importError: null });
        try {
          const result = await runImportAndSaveFile(file);
          if (!result.ok) {
            set({ importError: result.error.message || '导入失败，请检查文件格式' });
            return false;
          }
          set((store) =>
            resetDatasetSlice(store.state, buildIndexedDataset(result.data), store._datasetEpoch),
          );
          const isExcel = /\.(xlsx?|csv)$/i.test(file.name);
          toast.success(
            `已导入 ${file.name}（${result.data.schedule.length} 条排课）`,
            isExcel
              ? { description: '原版教务预排表不含通识模块与考核列，如需模块筛选可用内置 JSON' }
              : undefined,
          );
          return true;
        } finally {
          set({ importing: false });
        }
      },

      loadRemote: async (url = REMOTE_DATASET_URL) => {
        if (!url) return false;
        set({ importing: true, importError: null });
        try {
          const result = await runLoadRemoteDataset(url);
          if (!result.ok) {
            set({ importError: result.error.message || '拉取云端课表失败' });
            return false;
          }
          set((store) =>
            resetDatasetSlice(store.state, buildIndexedDataset(result.data), store._datasetEpoch),
          );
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
          ),
        );
      },

      exportJson: () => {
        exportDatasetToJsonFile(get().dataset.raw);
      },

      setWeek: (week) => {
        const clamped = Math.max(1, Math.min(20, week));
        set((store) => ({ state: { ...store.state, week: clamped } }));
      },

      setCreditLimit: (limit) => {
        const clamped = Math.max(
          0,
          Math.min(60, Number.isFinite(limit) ? limit : DEFAULT_CREDIT_LIMIT),
        );
        set((store) => ({ state: { ...store.state, creditLimit: clamped } }));
      },

      setPriorProgress: (patch) => {
        set((store) => ({
          state: {
            ...store.state,
            priorExternalOnlineCredits:
              patch.priorExternalOnlineCredits !== undefined
                ? clampPriorCredits(patch.priorExternalOnlineCredits)
                : store.state.priorExternalOnlineCredits,
            priorSchoolMoocCredits:
              patch.priorSchoolMoocCredits !== undefined
                ? clampPriorCredits(patch.priorSchoolMoocCredits)
                : store.state.priorSchoolMoocCredits,
            completedModules:
              patch.completedModules !== undefined
                ? [...new Set(patch.completedModules)]
                : store.state.completedModules,
            priorDimensionCredits:
              patch.priorDimensionCredits !== undefined
                ? sanitizeDimensionCredits(patch.priorDimensionCredits)
                : store.state.priorDimensionCredits,
            targetDimensionCredits:
              patch.targetDimensionCredits !== undefined
                ? sanitizeDimensionCredits(patch.targetDimensionCredits)
                : store.state.targetDimensionCredits,
          },
        }));
      },

      loadClassByInput: (input, append) => {
        const trimmed = input.trim();
        if (!trimmed) return null;
        const { dataset } = get();
        const { resolved, ambiguous } = resolveClassInput(dataset, trimmed);
        if (ambiguous?.length || !resolved) return null;
        set((store) => {
          const nextState = applyLoadClass(dataset, store.state, resolved, append);
          return {
            state: nextState,
            searchQuery: append ? store.searchQuery : '',
            includeOverflow: append
              ? syncIncludeOverflow(store.includeOverflow, dataset, nextState)
              : false,
          };
        });
        return resolved;
      },

      selectKey: (offerKey, rowId, allowCrossScope = false) => {
        const { dataset, state: prev, includeOverflow } = get();
        const next = applySelectKeyWithPair(dataset, prev, offerKey, rowId, allowCrossScope);
        if (next === prev) return;
        set(commitStateTransition(dataset, includeOverflow, next));
        notifySelectionDelta(dataset, prev, next, offerKey, () => get().undo(), 'pick');
      },

      selectAdminPartner: (offerKey, rowId) => {
        const { dataset, state: prev, includeOverflow } = get();
        const next = applySelectAdminPartner(dataset, prev, offerKey, rowId);
        if (next === prev) return;
        set(commitStateTransition(dataset, includeOverflow, next));
        notifySelectionDelta(dataset, prev, next, offerKey, () => get().undo(), 'partner');
      },

      restoreAdminPreset: (presetOfferKey) => {
        set((store) =>
          commitStateTransition(
            store.dataset,
            store.includeOverflow,
            applyRestoreAdminPreset(store.dataset, store.state, presetOfferKey),
          ),
        );
      },

      clearMajorOverflow: () => {
        const { dataset, state } = get();
        const next = applyClearMajorOverflowSelections(dataset, state);
        if (next === state) {
          set({ includeOverflow: false });
          return { primary: 0, backups: 0 };
        }
        const primary = Math.max(0, state.selectedKeys.length - next.selectedKeys.length);
        const backups = Math.max(
          0,
          countBackupEntries(state.backups) - countBackupEntries(next.backups),
        );
        set({ state: next, includeOverflow: false });
        return { primary, backups };
      },

      addKey: (offerKey, allowCrossScope = false) => {
        const { dataset, state: prev, includeOverflow } = get();
        const next = applyAddKeyWithPair(dataset, prev, offerKey, allowCrossScope);
        if (next === prev) return;
        set(commitStateTransition(dataset, includeOverflow, next));
        notifySelectionDelta(dataset, prev, next, offerKey, () => get().undo(), 'pick');
      },

      removeKey: (offerKey) => {
        const { dataset, state: prev } = get();
        const next = applyRemoveKey(dataset, prev, offerKey);
        if (next === prev) return;
        const offer = dataset.offerMap.get(offerKey);
        const backupCount = prev.backups[backupPrimaryId('course', offerKey)]?.length ?? 0;
        set({ state: next });
        if (offer) notifyRemovedCourse(offer.name, backupCount, () => get().undo());
      },

      removeSelectedRow: (rowId) => {
        const { dataset, state: prev } = get();
        const row = findScheduleRowById(dataset, rowId);
        const next = applyRemoveSelectedRow(dataset, prev, rowId);
        if (next === prev) return;
        const offer = row ? dataset.offerMap.get(row.offerKey) : undefined;
        const backupCount = offer
          ? (prev.backups[backupPrimaryId('course', offer.offerKey)]?.length ?? 0)
          : 0;
        set({ state: next });
        if (offer) notifyRemovedCourse(offer.name, backupCount, () => get().undo());
      },

      addMooc: (gid) => {
        set((store) => {
          if (!getCohortPolicy(store.state.currentClass).allowOnline) return store;
          if (store.state.selectedMooc.includes(gid)) return store;
          const nextMooc = [...store.state.selectedMooc, gid];
          return {
            state: {
              ...store.state,
              history: pushUndo(store.state),
              selectedMooc: nextMooc,
              backups: pruneOrphanBackups(store.state.backups, store.state.selectedKeys, nextMooc),
            },
          };
        });
      },

      removeMooc: (gid) => {
        const { dataset, state: prev } = get();
        if (!prev.selectedMooc.includes(gid)) return;
        const general = dataset.general.find((g) => g.gid === gid);
        const backupCount = prev.backups[backupPrimaryId('general', gid)]?.length ?? 0;
        const nextMooc = prev.selectedMooc.filter((x) => x !== gid);
        set({
          state: {
            ...prev,
            history: pushUndo(prev),
            selectedMooc: nextMooc,
            backups: pruneOrphanBackups(prev.backups, prev.selectedKeys, nextMooc),
          },
        });
        if (general) notifyRemovedCourse(general.name, backupCount, () => get().undo());
      },

      addBackup: (primaryId, target) => {
        set((store) =>
          commitStateTransition(
            store.dataset,
            store.includeOverflow,
            applyAddBackup(store.state, primaryId, target),
          ),
        );
      },

      removeBackup: (primaryId, target) => {
        set((store) => ({
          state: applyRemoveBackup(store.state, primaryId, target),
        }));
      },

      undo: () => {
        set((store) =>
          commitStateTransition(store.dataset, store.includeOverflow, applyUndo(store.state)),
        );
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORE_VERSION,
      storage: createJSONStorage(() => legacyCompatStateStorage),
      partialize: (store): PersistedSlice => ({
        state: {
          ...createDefaultState(),
          ...takeSnapshot(store.state),
          priorExternalOnlineCredits: store.state.priorExternalOnlineCredits,
          priorSchoolMoocCredits: store.state.priorSchoolMoocCredits,
          completedModules: [...store.state.completedModules],
          priorDimensionCredits: { ...store.state.priorDimensionCredits },
          targetDimensionCredits: { ...store.state.targetDimensionCredits },
          history: [],
        },
        includeOverflow: store.includeOverflow,
        strictScopePruned: store.strictScopePruned,
      }),
      migrate: (persisted, version): PersistedSlice => {
        const data = (persisted ?? {}) as {
          state?: Partial<UserState>;
          legacySnapshot?: Partial<UserState>;
          includeOverflow?: boolean;
          strictScopePruned?: boolean;
        };
        if (version === 0 && data.legacySnapshot) {
          const legacy = data.legacySnapshot;
          const legacyPrior = readLegacyPriorProgress();
          const alreadyCap26 = Boolean(localStorage.getItem(LEGACY_CAP26_KEY));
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
            needsLockedHydration: legacy.lockedKeys === undefined,
          };
        }
        if (version < STORE_VERSION) {
          clearLegacyStorageKeys();
        }
        return {
          state: sanitizeUserState(data.state),
          includeOverflow: false,
          strictScopePruned: false,
        };
      },
      merge: (persisted, current) => {
        const slice = (persisted ?? {}) as Partial<PersistedSlice>;
        const nextState = slice.state ? sanitizeUserState(slice.state) : current.state;
        const rawOverflow =
          slice.includeOverflow !== undefined
            ? Boolean(slice.includeOverflow)
            : current.includeOverflow;
        return {
          ...current,
          state: nextState,
          includeOverflow: rawOverflow && getCohortPolicy(nextState.currentClass).allowOverflow,
          strictScopePruned:
            slice.strictScopePruned !== undefined
              ? Boolean(slice.strictScopePruned)
              : current.strictScopePruned,
          needsLockedHydration: Boolean(slice.needsLockedHydration),
        };
      },
    },
  ),
);

export function useCourseStore() {
  const store = useCourseZustandStore();
  useEffect(() => {
    store.initDataset();
  }, [store.initDataset]);
  return store;
}

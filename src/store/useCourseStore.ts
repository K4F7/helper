import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_CREDIT_LIMIT, MAX_BACKUPS_PER_COURSE, STORAGE_KEY } from '@/domain/constants';
import {
  applyAddKeyWithPair,
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  applySelectKeyWithPair,
} from '@/domain/pairing';
import {
  applyAddBackup,
  applyLoadClass,
  applyRemoveBackup,
  applyRemoveKey,
  applyRemoveSelectedRow,
  applyUndo,
  buildIndexedDataset,
  createDefaultState,
  createEmptyDataset,
  keysForClass,
  pruneOrphanBackups,
  pruneStaleMajorElectiveSelections,
  pushUndo,
  resolveClassInput,
  takeSnapshot,
} from '@/domain/selector';
import type { BackupTarget, IndexedDataset, PriorProgressPatch, UserState } from '@/domain/types';
import { exportDatasetToJsonFile } from '@/services/excelParser';
import {
  REMOTE_DATASET_URL,
  runClearLocalDataset,
  runImportAndSaveFile,
  runLoadInitialDataset,
  runLoadRemoteDataset,
} from '@/services/runtime';

const CAP26_MIGRATED_KEY = `${STORAGE_KEY}:cap26-migrated`;
const STRICT_CLASS_SCOPE_MIGRATED_KEY = `${STORAGE_KEY}:strict-class-scope-v1`;
const PRIOR_PROGRESS_KEY = `${STORAGE_KEY}:prior-progress`;
const MAX_PRIOR_CREDITS = 30;

function clampPriorCredits(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.min(MAX_PRIOR_CREDITS, num)) : 0;
}

function loadPriorProgress(): {
  priorExternalOnlineCredits: number;
  priorSchoolMoocCredits: number;
  completedModules: string[];
} {
  const strArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  try {
    const raw = localStorage.getItem(PRIOR_PROGRESS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PriorProgressPatch;
      return {
        priorExternalOnlineCredits: clampPriorCredits(parsed.priorExternalOnlineCredits),
        priorSchoolMoocCredits: clampPriorCredits(parsed.priorSchoolMoocCredits),
        completedModules: [...new Set(strArr(parsed.completedModules))],
      };
    }
  } catch {
    // Fall back to empty defaults
  }
  return { priorExternalOnlineCredits: 0, priorSchoolMoocCredits: 0, completedModules: [] };
}

function savePriorProgress(state: UserState) {
  try {
    localStorage.setItem(
      PRIOR_PROGRESS_KEY,
      JSON.stringify({
        priorExternalOnlineCredits: state.priorExternalOnlineCredits,
        priorSchoolMoocCredits: state.priorSchoolMoocCredits,
        completedModules: [...state.completedModules],
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function resetKeepPrior(prev: UserState): UserState {
  return {
    ...createDefaultState(),
    priorExternalOnlineCredits: prev.priorExternalOnlineCredits,
    priorSchoolMoocCredits: prev.priorSchoolMoocCredits,
    completedModules: prev.completedModules,
  };
}

function loadPersistedUserState(): { state: UserState; needsLockedHydration: boolean } {
  const prior = loadPriorProgress();
  const fallback = (): { state: UserState; needsLockedHydration: boolean } => ({
    state: {
      ...createDefaultState(),
      ...prior,
    },
    needsLockedHydration: false,
  });
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback();
    const parsed = JSON.parse(raw) as Partial<UserState>;
    const strArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    const parseBackups = (v: unknown): Record<string, BackupTarget[]> => {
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
    };
    const safeWeek =
      typeof parsed.week === 'number' && Number.isFinite(parsed.week)
        ? Math.max(1, Math.min(20, Math.round(parsed.week)))
        : 1;
    let creditLimit =
      typeof parsed.creditLimit === 'number' && Number.isFinite(parsed.creditLimit)
        ? Math.max(0, Math.min(60, parsed.creditLimit))
        : DEFAULT_CREDIT_LIMIT;
    if (!localStorage.getItem(CAP26_MIGRATED_KEY)) {
      if (creditLimit === 30) {
        creditLimit = DEFAULT_CREDIT_LIMIT;
      }
      try {
        localStorage.setItem(CAP26_MIGRATED_KEY, '1');
      } catch {
        // Ignore storage quota errors so persisted state still loads
      }
    }
    return {
      state: {
        ...createDefaultState(),
        ...parsed,
        week: safeWeek,
        creditLimit,
        currentClass: typeof parsed.currentClass === 'string' ? parsed.currentClass : '',
        requiredSeededClass:
          typeof parsed.requiredSeededClass === 'string' ? parsed.requiredSeededClass : '',
        lockedKeys: strArr(parsed.lockedKeys),
        selectedKeys: strArr(parsed.selectedKeys),
        selectedRowIds: strArr(parsed.selectedRowIds),
        hiddenPendingRowIds: strArr(parsed.hiddenPendingRowIds),
        pendingKeys: strArr(parsed.pendingKeys),
        selectedMooc: strArr(parsed.selectedMooc),
        backups: pruneOrphanBackups(
          parseBackups(parsed.backups),
          strArr(parsed.selectedKeys),
          strArr(parsed.selectedMooc),
        ),
        ...prior,
        history: [],
      },
      needsLockedHydration: parsed.lockedKeys === undefined,
    };
  } catch {
    return fallback();
  }
}

function savePersistedUserState(state: UserState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(takeSnapshot(state)));
  } catch {
    // Ignore storage quota errors
  }
}

export function useCourseStore() {
  const [dataset, setDataset] = useState<IndexedDataset>(() =>
    buildIndexedDataset(createEmptyDataset()),
  );
  const [datasetLoading, setDatasetLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const initialLoaded = useRef<ReturnType<typeof loadPersistedUserState> | null>(null);
  if (initialLoaded.current === null) {
    initialLoaded.current = loadPersistedUserState();
  }
  const initialState = initialLoaded.current.state;
  const [state, setState] = useState<UserState>(initialState);
  const [searchQuery, setSearchQuery] = useState('');

  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    savePersistedUserState(state);
    savePriorProgress(state);
  }, [state]);

  useEffect(() => {
    let active = true;
    runLoadInitialDataset()
      .then((loaded) => {
        if (!active) return;
        const indexed = buildIndexedDataset(loaded);
        setDataset(indexed);
        const needsLockedHydration = Boolean(initialLoaded.current?.needsLockedHydration);
        if (needsLockedHydration && initialLoaded.current) {
          initialLoaded.current.needsLockedHydration = false;
        }
        let needsStrictScopeMigration = false;
        try {
          needsStrictScopeMigration =
            indexed.schedule.length > 0 && !localStorage.getItem(STRICT_CLASS_SCOPE_MIGRATED_KEY);
        } catch {
          needsStrictScopeMigration = false;
        }

        if (needsLockedHydration || needsStrictScopeMigration) {
          setState((prev) => {
            let next = prev;
            if (
              needsLockedHydration &&
              next.currentClass &&
              next.lockedKeys.length === 0 &&
              indexed.schedule.length > 0
            ) {
              const fixed = keysForClass(indexed, next.currentClass);
              if (fixed.length > 0) {
                next = { ...next, lockedKeys: fixed };
              }
            }
            if (needsStrictScopeMigration) {
              next = pruneStaleMajorElectiveSelections(indexed, next);
            }
            return next;
          });
          if (needsStrictScopeMigration) {
            try {
              localStorage.setItem(STRICT_CLASS_SCOPE_MIGRATED_KEY, '1');
            } catch {
              // Ignore storage quota errors
            }
          }
        }
      })
      .finally(() => {
        if (active) setDatasetLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const importFile = useCallback(async (file: File): Promise<boolean> => {
    setImporting(true);
    setImportError(null);
    try {
      const result = await runImportAndSaveFile(file);
      if (!result.ok) {
        setImportError(result.error.message || '导入失败，请检查文件格式');
        return false;
      }
      setDataset(buildIndexedDataset(result.data));
      setState((prev) => resetKeepPrior(prev));
      return true;
    } finally {
      setImporting(false);
    }
  }, []);

  const loadRemote = useCallback(async (url = REMOTE_DATASET_URL) => {
    if (!url) return false;
    setImporting(true);
    setImportError(null);
    try {
      const result = await runLoadRemoteDataset(url);
      if (!result.ok) {
        setImportError(result.error.message || '拉取云端课表失败');
        return false;
      }
      setDataset(buildIndexedDataset(result.data));
      setState((prev) => resetKeepPrior(prev));
      return true;
    } finally {
      setImporting(false);
    }
  }, []);

  const clearDataset = useCallback(async () => {
    await runClearLocalDataset();
    setDataset(buildIndexedDataset(createEmptyDataset()));
    setState((prev) => resetKeepPrior(prev));
  }, []);

  const exportJson = useCallback(() => {
    exportDatasetToJsonFile(dataset.raw);
  }, [dataset.raw]);

  const setWeek = useCallback((week: number) => {
    const clamped = Math.max(1, Math.min(20, week));
    setState((prev) => ({ ...prev, week: clamped }));
  }, []);

  const setCreditLimit = useCallback((limit: number) => {
    const clamped = Math.max(
      0,
      Math.min(60, Number.isFinite(limit) ? limit : DEFAULT_CREDIT_LIMIT),
    );
    setState((prev) => ({ ...prev, creditLimit: clamped }));
  }, []);

  const setPriorProgress = useCallback((patch: PriorProgressPatch) => {
    setState((prev) => ({
      ...prev,
      priorExternalOnlineCredits:
        patch.priorExternalOnlineCredits !== undefined
          ? clampPriorCredits(patch.priorExternalOnlineCredits)
          : prev.priorExternalOnlineCredits,
      priorSchoolMoocCredits:
        patch.priorSchoolMoocCredits !== undefined
          ? clampPriorCredits(patch.priorSchoolMoocCredits)
          : prev.priorSchoolMoocCredits,
      completedModules:
        patch.completedModules !== undefined
          ? [...new Set(patch.completedModules)]
          : prev.completedModules,
    }));
  }, []);

  const loadClassByInput = useCallback(
    (input: string, append: boolean): string | null => {
      const trimmed = input.trim();
      if (!trimmed) return null;
      const { resolved, ambiguous } = resolveClassInput(dataset, trimmed);
      if (ambiguous?.length || !resolved) return null;
      setState((prev) => applyLoadClass(dataset, prev, resolved, append));
      return resolved;
    },
    [dataset],
  );

  const selectKey = useCallback(
    (offerKey: string, rowId?: string | number, allowCrossScope = false) =>
      setState((prev) => applySelectKeyWithPair(dataset, prev, offerKey, rowId, allowCrossScope)),
    [dataset],
  );

  const addKey = useCallback(
    (offerKey: string, allowCrossScope = false) =>
      setState((prev) => applyAddKeyWithPair(dataset, prev, offerKey, allowCrossScope)),
    [dataset],
  );

  const removeKey = useCallback(
    (offerKey: string) => setState((prev) => applyRemoveKey(dataset, prev, offerKey)),
    [dataset],
  );

  const removeSelectedRow = useCallback(
    (rowId: string | number) => setState((prev) => applyRemoveSelectedRow(dataset, prev, rowId)),
    [dataset],
  );

  const selectAdminPartner = useCallback(
    (offerKey: string, rowId?: string | number) =>
      setState((prev) => applySelectAdminPartner(dataset, prev, offerKey, rowId)),
    [dataset],
  );

  const restoreAdminPreset = useCallback(
    (presetOfferKey: string) =>
      setState((prev) => applyRestoreAdminPreset(dataset, prev, presetOfferKey)),
    [dataset],
  );

  const addMooc = useCallback((gid: string) => {
    setState((prev) => {
      if (prev.selectedMooc.includes(gid)) return prev;
      return {
        ...prev,
        history: pushUndo(prev),
        selectedMooc: [...prev.selectedMooc, gid],
      };
    });
  }, []);

  const removeMooc = useCallback((gid: string) => {
    setState((prev) => {
      const nextMooc = prev.selectedMooc.filter((x) => x !== gid);
      return {
        ...prev,
        history: pushUndo(prev),
        selectedMooc: nextMooc,
        backups: pruneOrphanBackups(prev.backups, prev.selectedKeys, nextMooc),
      };
    });
  }, []);

  const addBackup = useCallback((primaryId: string, target: BackupTarget) => {
    setState((prev) => applyAddBackup(prev, primaryId, target));
  }, []);

  const removeBackup = useCallback((primaryId: string, target: BackupTarget) => {
    setState((prev) => applyRemoveBackup(prev, primaryId, target));
  }, []);

  const undo = useCallback(() => {
    setState((prev) => applyUndo(prev));
  }, []);

  return {
    dataset,
    datasetLoading,
    importing,
    importError,
    setImportError,
    state,
    searchQuery,
    setSearchQuery,
    remoteUrl: REMOTE_DATASET_URL,
    importFile,
    loadRemote,
    clearDataset,
    exportJson,
    setWeek,
    setCreditLimit,
    setPriorProgress,
    loadClassByInput,
    selectKey,
    selectAdminPartner,
    restoreAdminPreset,
    addKey,
    removeKey,
    removeSelectedRow,
    addMooc,
    removeMooc,
    addBackup,
    removeBackup,
    undo,
  };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_CREDIT_LIMIT, STORAGE_KEY } from '@/domain/constants';
import {
  applyAddKey,
  applyAddPendingCourse,
  applyHidePendingRow,
  applyLoadClass,
  applyRemoveKey,
  applyRemovePendingCourse,
  applyRemoveSelectedRow,
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  applySelectKey,
  applyToggleLockAllAdmin,
  applyToggleLockKey,
  applyUndo,
  buildIndexedDataset,
  createDefaultState,
  createEmptyDataset,
  keysForClass,
  pushUndo,
  requiredPendingKeysForClass,
  resolveClassInput,
  takeSnapshot,
} from '@/domain/selector';
import type { CandidateFilters, CourseDataset, IndexedDataset, UserState } from '@/domain/types';
import { exportDatasetToJsonFile } from '@/services/excelParser';
import {
  REMOTE_DATASET_URL,
  runClearLocalDataset,
  runImportAndSaveFile,
  runLoadInitialDataset,
  runLoadRemoteDataset,
} from '@/services/runtime';

const CAP26_MIGRATED_KEY = `${STORAGE_KEY}:cap26-migrated`;

function loadPersistedUserState(): { state: UserState; needsLockedHydration: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: createDefaultState(), needsLockedHydration: false };
    const parsed = JSON.parse(raw) as Partial<UserState>;
    const strArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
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
        history: [],
      },
      needsLockedHydration: parsed.lockedKeys === undefined,
    };
  } catch {
    return { state: createDefaultState(), needsLockedHydration: false };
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
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const initialLoaded = useRef<ReturnType<typeof loadPersistedUserState> | null>(null);
  if (initialLoaded.current === null) {
    initialLoaded.current = loadPersistedUserState();
  }
  const [state, setState] = useState<UserState>(() => initialLoaded.current!.state);
  const [filters, setFilters] = useState<CandidateFilters>({ campus: '', exam: '' });
  const [searchQuery, setSearchQuery] = useState('');

  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    savePersistedUserState(state);
  }, [state]);

  useEffect(() => {
    let active = true;
    runLoadInitialDataset()
      .then((loaded) => {
        if (!active) return;
        const indexed = buildIndexedDataset(loaded);
        setDataset(indexed);
        if (initialLoaded.current?.needsLockedHydration) {
          initialLoaded.current.needsLockedHydration = false;
          setState((prev) => {
            if (prev.currentClass && prev.lockedKeys.length === 0 && indexed.schedule.length > 0) {
              const fixed = keysForClass(indexed, prev.currentClass);
              if (fixed.length > 0) {
                return { ...prev, lockedKeys: fixed };
              }
            }
            return prev;
          });
        }
      })
      .finally(() => {
        if (active) setDatasetLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const flashNotice = useCallback((msg: string) => {
    setNoticeMessage(msg);
  }, []);

  const importFile = useCallback(async (file: File): Promise<boolean> => {
    setImporting(true);
    setImportError(null);
    try {
      const parsed: CourseDataset = await runImportAndSaveFile(file);
      setDataset(buildIndexedDataset(parsed));
      setState(createDefaultState());
      setNoticeMessage(`已导入「${file.name}」，共 ${parsed.schedule.length} 条排课记录`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入失败，请检查文件格式';
      setImportError(msg);
      return false;
    } finally {
      setImporting(false);
    }
  }, []);

  const loadRemote = useCallback(async (url = REMOTE_DATASET_URL) => {
    if (!url) return false;
    setImporting(true);
    setImportError(null);
    try {
      const loaded = await runLoadRemoteDataset(url);
      setDataset(buildIndexedDataset(loaded));
      setState(createDefaultState());
      setNoticeMessage(`已切换至云端课表「${loaded.meta?.label || '默认学期'}」`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '拉取云端课表失败';
      setImportError(msg);
      return false;
    } finally {
      setImporting(false);
    }
  }, []);

  const clearDataset = useCallback(async () => {
    try {
      await runClearLocalDataset();
    } catch {
      // Proceed to clear in-memory state even when IndexedDB is unavailable
    }
    setDataset(buildIndexedDataset(createEmptyDataset()));
    setState(createDefaultState());
    setNoticeMessage('已清空本地导入的课表数据');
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

  const loadClassByInput = useCallback(
    (input: string, append: boolean): string | null => {
      const trimmed = input.trim();
      if (!trimmed) return null;
      const { resolved, ambiguous } = resolveClassInput(dataset, trimmed);
      if (ambiguous?.length) {
        flashNotice(`匹配到多个班级：${ambiguous.slice(0, 4).map((c) => c.name).join(' / ')}`);
        return null;
      }
      if (!resolved) return null;

      const fixed = keysForClass(dataset, resolved);
      const pending = requiredPendingKeysForClass(dataset, resolved);

      setState((prev) => applyLoadClass(dataset, prev, resolved, append));
      setNoticeMessage(!fixed.length && !pending.length ? `「${resolved}」无固定必修课` : null);
      return resolved;
    },
    [dataset, flashNotice],
  );

  const addPendingCourse = useCallback(
    (offerKey: string) => setState((prev) => applyAddPendingCourse(dataset, prev, offerKey)),
    [dataset],
  );

  const removePendingCourse = useCallback(
    (offerKey: string) => setState((prev) => applyRemovePendingCourse(dataset, prev, offerKey)),
    [dataset],
  );

  const hidePendingRow = useCallback(
    (rowId: string | number) => setState((prev) => applyHidePendingRow(dataset, prev, rowId)),
    [dataset],
  );

  const selectKey = useCallback(
    (offerKey: string, rowId?: string | number, allowCrossScope = false) =>
      setState((prev) => applySelectKey(dataset, prev, offerKey, rowId, allowCrossScope)),
    [dataset],
  );

  const addKey = useCallback(
    (offerKey: string, allowCrossScope = false) =>
      setState((prev) => applyAddKey(dataset, prev, offerKey, allowCrossScope)),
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

  const toggleLockKey = useCallback(
    (offerKey: string) => setState((prev) => applyToggleLockKey(dataset, prev, offerKey)),
    [dataset],
  );

  const toggleLockAllAdmin = useCallback(
    () => setState((prev) => applyToggleLockAllAdmin(dataset, prev)),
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
    setState((prev) => ({
      ...prev,
      history: pushUndo(prev),
      selectedMooc: prev.selectedMooc.filter((x) => x !== gid),
    }));
  }, []);

  const addDone = useCallback((item: { name: string; credit: number; block: string; note: string }) => {
    const cleanName = item.name.trim();
    if (!cleanName || !item.credit) return false;
    setState((prev) => ({
      ...prev,
      history: pushUndo(prev),
      done: [
        ...prev.done,
        {
          id: Date.now().toString(36),
          name: cleanName,
          credit: item.credit,
          block: item.block,
          note: item.note.trim(),
        },
      ],
    }));
    return true;
  }, []);

  const delDone = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      history: pushUndo(prev),
      done: prev.done.filter((x) => x.id !== id),
    }));
  }, []);

  const setBlockReq = useCallback((block: string, reqCredit: number) => {
    setState((prev) => ({
      ...prev,
      req: { ...prev.req, [block]: reqCredit },
    }));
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
    noticeMessage,
    setNoticeMessage,
    state,
    filters,
    setFilters,
    searchQuery,
    setSearchQuery,
    remoteUrl: REMOTE_DATASET_URL,
    importFile,
    loadRemote,
    clearDataset,
    exportJson,
    setWeek,
    setCreditLimit,
    loadClassByInput,
    addPendingCourse,
    removePendingCourse,
    hidePendingRow,
    selectKey,
    selectAdminPartner,
    restoreAdminPreset,
    addKey,
    removeKey,
    toggleLockKey,
    toggleLockAllAdmin,
    removeSelectedRow,
    addMooc,
    removeMooc,
    addDone,
    delDone,
    setBlockReq,
    undo,
  };
}

import { AlertTriangle, Check, Info, Search, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  isCrossScopeSelectedOffering,
  retakeCandidates,
  selectedExternalOnlineCredits,
  selectedSchoolMoocCredits,
  type WorkflowTab,
  workflowCandidates,
} from '@/domain/candidates';
import {
  examLabel,
  externalPlatformOf,
  GENERAL_MODULE_OPTIONS,
  isSchoolMoocCode,
  stripOnlinePlatformSuffix,
} from '@/domain/classification';
import {
  DAYS,
  DEFAULT_CREDIT_LIMIT,
  EQUIVALENT_COURSE_PAIRS,
  MAX_BACKUPS_PER_COURSE,
} from '@/domain/constants';
import { courseIdentity } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import {
  backupPrimaryId,
  EMPTY_FILTERS,
  isFreshmanRegularUndergradClass,
  keysForClass,
  parseBackupPrimaryId,
  primaryCampusForState,
  selectedOfferings,
  selectedRows,
  selectedStats,
} from '@/domain/selector';
import { SEMESTER_CONFIG } from '@/domain/semesterConfig';
import type { BackupTarget, IndexedDataset, PriorProgressPatch, UserState } from '@/domain/types';
import { AdminPresetList } from './catalog/AdminPresetList';
import { CompactSelect } from './catalog/CompactSelect';
import { CourseRow } from './catalog/CourseRow';
import {
  type BackupPickingContext,
  type CreditFilter,
  creditMatchesFilter,
  type ExamFilter,
  formatPeriodRangeLabel,
  type SlotFilter,
  sessionMatchesSlot,
  slotPresetOf,
  TABLE_GRID_COLS,
  type TimetablePreview,
} from './catalog/catalogHelpers';
import { PriorProgressPopover } from './catalog/PriorProgressPopover';
import { useCardMarks } from './catalog/useCardMarks';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Input } from './ui/input';

interface CourseCatalogProps {
  dataset: IndexedDataset;
  state: UserState;
  activeTab: WorkflowTab;
  searchQuery: string;
  slotFilter: SlotFilter | null;
  backupTargetPrimary: string | null;
  onTabChange: (tab: WorkflowTab) => void;
  onSearchChange: (q: string) => void;
  onSlotFilterChange: (slot: SlotFilter | null) => void;
  onSetPriorProgress: (patch: PriorProgressPatch) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onAddBackup: (primaryId: string, target: BackupTarget) => void;
  onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  onCancelPickBackup: () => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

export const CourseCatalog = memo(function CourseCatalog({
  dataset,
  state,
  activeTab,
  searchQuery,
  slotFilter,
  backupTargetPrimary,
  onTabChange,
  onSearchChange,
  onSlotFilterChange,
  onSetPriorProgress,
  onSelectKey,
  onAddKey,
  onRemoveKey,
  onAddMooc,
  onRemoveMooc,
  onAddBackup,
  onRemoveBackup,
  onCancelPickBackup,
  onSelectAdminPartner,
  onRestoreAdminPreset,
  onHoverPreview,
}: CourseCatalogProps) {
  const [hideConflicts, setHideConflicts] = useState(false);
  const [hideEarlyEight, setHideEarlyEight] = useState(false);
  const [includeOverflow, setIncludeOverflow] = useState(false);
  const [overflowDialogOpen, setOverflowDialogOpen] = useState(false);
  const [openTabInfo, setOpenTabInfo] = useState<'round1' | 'round2' | 'online' | 'retake' | null>(
    null,
  );
  const [onlineFilter, setOnlineFilter] = useState<'all' | '15' | 'erya' | 'zhihuishu'>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('');
  const [creditFilter, setCreditFilter] = useState<CreditFilter>('all');
  const [examFilter, setExamFilter] = useState<ExamFilter>('all');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [focusedTeacherKey, setFocusedTeacherKey] = useState<string | null>(null);
  const [sportFilter, setSportFilter] = useState<string>('');
  const [teacherDayFilter, setTeacherDayFilter] = useState<number>(0);
  const [listLimit, setListLimit] = useState(150);

  const cardMarks = useCardMarks();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const slashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!openTabInfo) return;
    const onOutside = (e: MouseEvent) => {
      if (tabBarRef.current && !tabBarRef.current.contains(e.target as Node)) {
        setOpenTabInfo(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenTabInfo(null);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [openTabInfo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const el = document.activeElement as HTMLElement | null;
      const tag = (el?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || el?.isContentEditable) return;
      if (activeTab === 'locked' || !searchInputRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      const input = searchInputRef.current;
      if (slashTimerRef.current !== null) window.clearTimeout(slashTimerRef.current);
      slashTimerRef.current = window.setTimeout(() => {
        input.focus();
        input.select();
      }, 0);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (slashTimerRef.current !== null) window.clearTimeout(slashTimerRef.current);
    };
  }, [activeTab]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const stats = useMemo(
    () => selectedStats(dataset, state),
    [
      dataset,
      state.currentClass,
      state.lockedKeys,
      state.selectedKeys,
      state.selectedRowIds,
      state.selectedMooc,
    ],
  );
  const lockedSet = useMemo(() => new Set(state.lockedKeys), [state.lockedKeys]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const pickedRows = useMemo(
    () => selectedRows(dataset, state),
    [dataset, state.selectedKeys, state.selectedRowIds],
  );
  const selectedKeySet = useMemo(() => new Set(state.selectedKeys), [state.selectedKeys]);
  const selectedMoocSet = useMemo(() => new Set(state.selectedMooc), [state.selectedMooc]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const equivalentDupMap = useMemo(() => {
    const map = new Map<string, string>();
    const pickedOffers = selectedOfferings(dataset, state);
    if (!pickedOffers.length) return map;
    const byCode = new Map<string, string>();
    for (const o of pickedOffers) {
      const c = o.code.trim();
      if (c && !byCode.has(c)) byCode.set(c, o.name);
    }
    for (const [a, b] of EQUIVALENT_COURSE_PAIRS) {
      const nameA = byCode.get(a);
      const nameB = byCode.get(b);
      if (nameA && !map.has(b)) map.set(b, nameA);
      if (nameB && !map.has(a)) map.set(a, nameB);
    }
    return map;
  }, [dataset, state.selectedKeys]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const mainCampus = useMemo(
    () => primaryCampusForState(dataset, state),
    [dataset, state.lockedKeys, state.selectedKeys, state.selectedRowIds],
  );
  const remainingCredits = Math.max(0, (state.creditLimit || DEFAULT_CREDIT_LIMIT) - stats.credits);

  const backupContext = useMemo<{
    ctx: BackupPickingContext;
    count: number;
    primarySlot: SlotFilter | null;
  } | null>(() => {
    if (!backupTargetPrimary) return null;
    const parsed = parseBackupPrimaryId(backupTargetPrimary);
    if (!parsed) return null;
    const offer = parsed.kind === 'course' ? dataset.offerMap.get(parsed.key) : undefined;
    const general =
      parsed.kind === 'general' ? dataset.general.find((g) => g.gid === parsed.key) : undefined;
    if (!offer && !general) return null;

    const existingList = state.backups[backupTargetPrimary] ?? [];
    const existingBackupKeys = new Set(existingList.map((b) => backupPrimaryId(b.kind, b.key)));
    const firstTimedRow = offer?.rows.find((r) => r.weekday > 0 && r.start > 0 && r.end > 0);
    const primarySlot: SlotFilter | null = firstTimedRow
      ? { weekday: firstTimedRow.weekday, start: firstTimedRow.start, end: firstTimedRow.end }
      : null;

    const ctx: BackupPickingContext = {
      primaryId: backupTargetPrimary,
      primaryOfferKey: offer ? offer.offerKey : null,
      primaryName: offer ? offer.name : (general?.name ?? ''),
      primaryCredit: offer ? offer.credit : (general?.credit ?? 0),
      existingBackupKeys,
      isFull: existingList.length >= MAX_BACKUPS_PER_COURSE,
      onToggleBackup: (target) => {
        const targetId = backupPrimaryId(target.kind, target.key);
        if (existingBackupKeys.has(targetId)) {
          onRemoveBackup(backupTargetPrimary, target);
        } else {
          onAddBackup(backupTargetPrimary, target);
        }
      },
    };
    return { ctx, count: existingList.length, primarySlot };
  }, [backupTargetPrimary, dataset, onAddBackup, onRemoveBackup, state.backups]);

  const effectivePickedRows = useMemo(() => {
    const excludeKey = backupContext?.ctx.primaryOfferKey;
    if (!excludeKey) return pickedRows;
    return pickedRows.filter((r) => r.offerKey !== excludeKey);
  }, [backupContext?.ctx.primaryOfferKey, pickedRows]);

  const effectiveRemainingCredits = backupContext
    ? Math.max(
        0,
        (state.creditLimit || DEFAULT_CREDIT_LIMIT) -
          (stats.credits - backupContext.ctx.primaryCredit),
      )
    : remainingCredits;

  useEffect(() => {
    if (!backupTargetPrimary) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) {
        onCancelPickBackup();
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [backupTargetPrimary, onCancelPickBackup]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const extOnlineCredits = useMemo(
    () => selectedExternalOnlineCredits(dataset, state),
    [dataset, state.selectedKeys, state.selectedMooc],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const schoolMoocCredits = useMemo(
    () => selectedSchoolMoocCredits(dataset, state),
    [dataset, state.selectedKeys, state.selectedMooc],
  );
  const isFreshman = isFreshmanRegularUndergradClass(state.currentClass);

  const adminPresetOfferings = useMemo(() => {
    const presetKeys = keysForClass(dataset, state.currentClass);
    const allKeys = [...new Set([...state.lockedKeys, ...presetKeys])];
    const seen = new Set<string>();
    return allKeys
      .map((k) => dataset.offerMap.get(k))
      .filter((o): o is NonNullable<typeof o> => Boolean(o))
      .filter((o) => {
        const id = `${o.code}|${o.name}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
  }, [dataset, state.currentClass, state.lockedKeys]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const staticTabCounts = useMemo(() => {
    const r1 = workflowCandidates(dataset, state, 'round1', '', EMPTY_FILTERS);
    const r2 = workflowCandidates(dataset, state, 'round2', '', EMPTY_FILTERS);
    const on = workflowCandidates(dataset, state, 'online', '', EMPTY_FILTERS);
    const on15 = on.filter((item) => isSchoolMoocCode(item.code)).length;
    const onErya = on.filter((item) => externalPlatformOf(item.code, item.name) === 'erya').length;
    const onZhs = on.filter(
      (item) => externalPlatformOf(item.code, item.name) === 'zhihuishu',
    ).length;
    return {
      round1: r1.length,
      round2: r2.length,
      online: on.length,
      online15: on15,
      onlineErya: onErya,
      onlineZhs: onZhs,
    };
  }, [dataset, state.currentClass, state.lockedKeys]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const retakeCount = useMemo(() => {
    const ids = new Set<string>();
    for (const k of state.selectedKeys) {
      const o = dataset.offerMap.get(k);
      if (o && isCrossScopeSelectedOffering(dataset, state, o)) {
        ids.add(courseIdentity(o));
      }
    }
    return ids.size;
  }, [dataset, state.currentClass, state.lockedKeys, state.selectedKeys]);

  const tabCounts = { ...staticTabCounts, retake: retakeCount };

  const activeSlotFilter = activeTab !== 'online' && activeTab !== 'locked' ? slotFilter : null;
  const activeSlotPreset = slotPresetOf(activeSlotFilter);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const baseTabList = useMemo(() => {
    if (activeTab === 'locked' || activeTab === 'retake') return [];
    const list = workflowCandidates(
      dataset,
      state,
      activeTab,
      searchQuery,
      EMPTY_FILTERS,
      activeTab === 'round1' && includeOverflow,
    );
    if (activeTab === 'online' && onlineFilter !== 'all') {
      return list.filter((item) => {
        if (onlineFilter === '15') return isSchoolMoocCode(item.code);
        return externalPlatformOf(item.code, item.name) === onlineFilter;
      });
    }
    return list;
  }, [
    activeTab,
    dataset,
    includeOverflow,
    onlineFilter,
    searchQuery,
    state.currentClass,
    state.lockedKeys,
    state.selectedKeys,
  ]);

  const moduleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (activeTab !== 'round2' && activeTab !== 'online') return counts;
    for (const item of baseTabList) {
      counts[item.block] = (counts[item.block] || 0) + 1;
    }
    return counts;
  }, [activeTab, baseTabList]);

  const effectiveModuleFilter =
    moduleFilter && (moduleCounts[moduleFilter] || 0) > 0 ? moduleFilter : '';

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const retakeList = useMemo(
    () => (activeTab === 'retake' ? retakeCandidates(dataset, state, searchQuery) : []),
    [activeTab, dataset, searchQuery, state.currentClass, state.lockedKeys, state.selectedKeys],
  );

  const rawTabCandidates = activeTab === 'retake' ? retakeList : baseTabList;
  const hasExamData = useMemo(
    () =>
      rawTabCandidates.some((item) => {
        const label = examLabel(item);
        return label === '考试' || label === '考查';
      }),
    [rawTabCandidates],
  );
  const effectiveExamFilter: ExamFilter = hasExamData ? examFilter : 'all';

  const candidates = useMemo(() => {
    let list = rawTabCandidates;
    if ((activeTab === 'round2' || activeTab === 'online') && effectiveModuleFilter) {
      list = list.filter((item) => item.block === effectiveModuleFilter);
    }
    if (activeSlotFilter) {
      list = list.filter((item) =>
        item.sessions.some((s) => sessionMatchesSlot(s, activeSlotFilter)),
      );
    }
    if (creditFilter !== 'all') {
      list = list.filter((item) =>
        creditMatchesFilter(item.credit, creditFilter, effectiveRemainingCredits),
      );
    }
    if (effectiveExamFilter !== 'all') {
      list = list.filter((item) => examLabel(item) === effectiveExamFilter);
    }
    return list;
  }, [
    activeSlotFilter,
    activeTab,
    creditFilter,
    effectiveExamFilter,
    effectiveModuleFilter,
    effectiveRemainingCredits,
    rawTabCandidates,
  ]);

  const dupOnlineNames = useMemo(() => {
    const dups = new Set<string>();
    if (activeTab !== 'online') return dups;
    const seen = new Set<string>();
    for (const c of candidates) {
      const display = externalPlatformOf(c.code, c.name)
        ? stripOnlinePlatformSuffix(c.name)
        : c.name;
      if (seen.has(display)) dups.add(display);
      else seen.add(display);
    }
    return dups;
  }, [activeTab, candidates]);

  const handleToggleExpand = (key: string) => {
    setExpandedKey((prev) => (prev === key ? null : key));
    setFocusedTeacherKey(null);
    setSportFilter('');
    setTeacherDayFilter(0);
  };

  const tabs: Array<{
    id: WorkflowTab;
    label: string;
    meta: string;
    infoKey?: 'round1' | 'round2' | 'online' | 'retake';
  }> = [
    { id: 'locked', label: '行政预选', meta: `${fmtCredit(stats.lockedCredits)}分` },
    {
      id: 'round1',
      label: isFreshman ? '大一选课 · 国安二选一' : '培养方案课',
      meta: String(tabCounts.round1),
      infoKey: 'round1',
    },
    {
      id: 'round2',
      label: '通识选修课',
      meta: String(tabCounts.round2),
      infoKey: 'round2',
    },
    {
      id: 'online',
      label: '网课 · 慕课/外校',
      meta: String(tabCounts.online),
      infoKey: 'online',
    },
    {
      id: 'retake',
      label: '重修 / 跨专业 / 辅修',
      meta: tabCounts.retake > 0 ? String(tabCounts.retake) : '',
      infoKey: 'retake',
    },
  ];

  const renderCourseItem = (item: (typeof candidates)[number], allowCrossScope = false) => {
    const extPlatform = externalPlatformOf(item.code, item.name);
    const displayName =
      activeTab === 'online' && extPlatform ? stripOnlinePlatformSuffix(item.name) : item.name;
    return (
      <CourseRow
        key={`${item.kind}-${item.key}`}
        item={item}
        activeTab={activeTab}
        allowCrossScope={allowCrossScope}
        pickedRows={effectivePickedRows}
        mainCampus={mainCampus}
        lockedSet={lockedSet}
        selectedKeySet={selectedKeySet}
        selectedMoocSet={selectedMoocSet}
        dupEquivalent={equivalentDupMap.get(item.code.trim()) ?? null}
        isDupOnlineName={dupOnlineNames.has(displayName)}
        hideConflicts={hideConflicts}
        hideEarlyEight={hideEarlyEight}
        slotFilter={activeSlotFilter}
        remainingCredits={effectiveRemainingCredits}
        backupMode={backupContext?.ctx ?? null}
        isExpanded={expandedKey === `${item.kind}-${item.key}`}
        focusedTeacherKey={focusedTeacherKey}
        sportFilter={sportFilter}
        teacherDayFilter={teacherDayFilter}
        cardMarks={cardMarks}
        onToggleExpand={handleToggleExpand}
        onSetFocusedTeacherKey={setFocusedTeacherKey}
        onSetSportFilter={setSportFilter}
        onSetTeacherDayFilter={setTeacherDayFilter}
        onSelectKey={onSelectKey}
        onAddKey={onAddKey}
        onRemoveKey={onRemoveKey}
        onAddMooc={onAddMooc}
        onRemoveMooc={onRemoveMooc}
        onSelectAdminPartner={onSelectAdminPartner}
        onHoverPreview={onHoverPreview}
      />
    );
  };

  const toggleFilterCheckboxes = (
    <>
      <label className="inline-flex items-center gap-1.5 text-ink cursor-pointer select-none">
        <input
          type="checkbox"
          checked={hideConflicts}
          onChange={(e) => setHideConflicts(e.target.checked)}
          className="accent-brand"
        />
        只看无冲突
      </label>
      <label className="inline-flex items-center gap-1.5 text-ink cursor-pointer select-none">
        <input
          type="checkbox"
          checked={hideEarlyEight}
          onChange={(e) => setHideEarlyEight(e.target.checked)}
          className="accent-brand"
        />
        不看早八
      </label>
      {activeTab === 'round1' && !isFreshman ? (
        <label
          title="显示同年级同专业其他行政班的专业选修班次，供第二轮选课捡漏"
          className="inline-flex items-center gap-1.5 text-ink cursor-pointer select-none"
        >
          <input
            type="checkbox"
            checked={includeOverflow}
            onChange={(e) => {
              if (e.target.checked) {
                setOverflowDialogOpen(true);
              } else {
                setIncludeOverflow(false);
              }
            }}
            className="accent-brand"
          />
          捡漏
        </label>
      ) : null}
    </>
  );

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs xl:h-[calc(100vh-64px)]">
      {/* Official Workflow Tabs */}
      <div
        ref={tabBarRef}
        className="relative flex flex-wrap items-center gap-1.5 border-b border-line bg-subtle/60 px-3 py-2"
      >
        {tabs.map((t) => {
          const active = activeTab === t.id;
          const infoOpen = Boolean(t.infoKey && openTabInfo === t.infoKey);
          return (
            <div key={t.id} className="relative flex shrink-0 items-center gap-1.5">
              {t.id === 'retake' ? (
                <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line-strong/80" />
              ) : null}
              <div
                className={`inline-flex shrink-0 items-center rounded-lg border text-xs font-semibold transition ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface text-ink hover:border-brand/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExpandedKey(null);
                    setFocusedTeacherKey(null);
                    setSportFilter('');
                    setModuleFilter('');
                    setTeacherDayFilter(0);
                    setListLimit(150);
                    setOpenTabInfo(null);
                    onHoverPreview(null);
                    if (searchQuery) onSearchChange('');
                    onTabChange(t.id);
                  }}
                  className={`inline-flex items-center gap-1.5 py-1.5 cursor-pointer ${
                    t.infoKey ? 'pl-2.5 pr-1' : 'px-2.5'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.meta ? (
                    <span
                      className={`tabular-nums text-[11px] ${active ? 'opacity-80' : 'text-muted'}`}
                    >
                      {t.meta}
                    </span>
                  ) : null}
                </button>
                {t.infoKey ? (
                  <button
                    type="button"
                    aria-label={`${t.label}说明`}
                    aria-expanded={infoOpen}
                    title={`查看${t.label}选课说明`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenTabInfo((prev) => (prev === t.infoKey ? null : (t.infoKey ?? null)));
                    }}
                    className={`mr-1 grid h-5 w-5 place-items-center rounded transition cursor-pointer ${
                      active
                        ? infoOpen
                          ? 'bg-white/25 text-white'
                          : 'text-white/80 hover:bg-white/15 hover:text-white'
                        : infoOpen
                          ? 'bg-brand-soft text-brand'
                          : 'text-muted hover:bg-subtle hover:text-ink'
                    }`}
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              {infoOpen ? (
                <div className="absolute left-0 top-full z-40 mt-1.5 w-80 rounded-xl border border-line bg-surface p-3 text-xs leading-relaxed text-ink shadow-xl">
                  {t.infoKey === 'round1' ? (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-ink">
                        {isFreshman
                          ? `${SEMESTER_CONFIG.freshman.grade} 级大一选课：《国家安全教育》二选一`
                          : '第一轮：选「培养方案课」'}
                      </div>
                      {isFreshman ? (
                        <>
                          <p className="text-[11px] text-muted">
                            <strong className="text-ink">时间：</strong>
                            {SEMESTER_CONFIG.schedule.freshman}（不分校区）
                          </p>
                          <p className="text-[11px] text-muted">
                            <strong className="text-ink">规则：</strong>
                            仅需在线下《国家安全教育》（
                            {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
                            ）与线上《当代大学生国家安全教育》（
                            {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
                            ）中二选一（互斥单选，点选其一自动替换另一门）；《体育2》已由教务预置分班。
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-[11px] text-muted">
                            <strong className="text-ink">时间：</strong>
                            麦庐 / 枫林 {SEMESTER_CONFIG.schedule.round1.mailuFenglin}（蛟桥{' '}
                            {SEMESTER_CONFIG.schedule.round1.jiaoqiao}）
                          </p>
                          <p className="text-[11px] text-muted">
                            <strong className="text-ink">教务入口：</strong>
                            <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
                          </p>
                          <p className="text-[11px] text-muted">
                            <strong className="text-ink">选什么：</strong>
                            系统会自动列出本班体育、专业方向选修、学科开放选修、公共外语选修及必修课，直接点选对应教学班提交即可。
                          </p>
                        </>
                      )}
                    </div>
                  ) : t.infoKey === 'round2' ? (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-ink">
                        第二轮：选「通识选修 / 外专业课」
                      </div>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">时间：</strong>
                        麦庐 / 枫林 {SEMESTER_CONFIG.schedule.round2.mailuFenglin}（蛟桥{' '}
                        {SEMESTER_CONFIG.schedule.round2.jiaoqiao}）
                      </p>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">教务入口：</strong>
                        <strong className="text-ink">网上选课 → 选课(外年级/专业)</strong>
                      </p>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">怎么搜：</strong>
                        复制右侧清单的课程代码或课程名搜索（
                        <strong className="text-danger">不要选年级/专业下拉框，否则搜不到</strong>
                        ）；四大通识模块（历史政治 / 哲学语言 / 科学技术 / 美育）一般各修满 2
                        分即可。
                      </p>
                    </div>
                  ) : t.infoKey === 'online' ? (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-ink">
                        网课：校级慕课（15）与外校网课（16）
                      </div>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">怎么选：</strong>
                        网课同样在<strong className="text-ink">第二轮</strong>进教务系统「
                        <strong className="text-ink">选课(外年级/专业)</strong>」输入 15/16
                        课程代码选课（<strong className="text-danger">不是</strong>
                        直接在学习通/智慧树里选）。
                      </p>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">开学绑定：</strong>
                        15 校级慕课去「中国大学MOOC」认证进慕课堂（勿用 163 邮箱，≥
                        {SEMESTER_CONFIG.schoolMoocOfflineExamCredit} 分常需线下期末考）；16
                        外校网课用<strong className="text-ink">10 位一卡通号</strong>
                        绑学习通/知到，按期完成线上学习与考试（无补考）。
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-ink">重修 / 跨专业 / 辅修全校搜索</div>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">重修 / 外专业：</strong>
                        重修先试「<strong className="text-ink">网上选课 → 重修选课</strong>
                        」；若搜不到，改用「
                        <strong className="text-ink">选课(外年级/专业)</strong>」
                        <strong className="text-ink">仅输入课程名或课程代码</strong>
                        即可跨年级插班检索。
                      </p>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">辅修选课：</strong>
                        辅修与主修打通，请先在教务「培养方案」查清本学期应修辅修课（含周末「辅修班」及打通插班主修课），把顶栏学分上限调为系统扩分额度后在此搜课排表；正式选课在
                        <strong className="text-ink">第一轮</strong>进「
                        <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
                        」，将上方范围下拉框从「主修」切换为
                        <strong className="text-ink">「辅修」</strong>选定。
                      </p>
                      <p className="text-[11px] text-muted">
                        <strong className="text-ink">注意：</strong>
                        均计入本学期学分上限（常规 {SEMESTER_CONFIG.defaultCreditLimit}{' '}
                        分，辅修由系统自动扩分），且严禁跨校区选线下课。
                      </p>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Backup Picking Mode Banner */}
      {backupContext ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/80 bg-amber-50/85 px-4 py-2 text-xs text-amber-900">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
              备选模式
            </span>
            <span>
              正在为 <strong>《{backupContext.ctx.primaryName}》</strong> 挑选备选（
              <span className="tabular-nums font-semibold">
                {backupContext.count}/{MAX_BACKUPS_PER_COURSE}
              </span>
              ）
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {backupContext.primarySlot && activeTab !== 'online' && activeTab !== 'locked' ? (
              <button
                type="button"
                onClick={() => {
                  const p = backupContext.primarySlot;
                  if (!p) return;
                  const isSame =
                    slotFilter !== null &&
                    slotFilter.weekday === p.weekday &&
                    slotFilter.start === p.start &&
                    slotFilter.end === p.end;
                  onSlotFilterChange(isSame ? null : p);
                }}
                className="h-6 rounded-md border border-amber-400/80 bg-white px-2 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-100/60 cursor-pointer"
              >
                {slotFilter !== null &&
                slotFilter.weekday === backupContext.primarySlot.weekday &&
                slotFilter.start === backupContext.primarySlot.start &&
                slotFilter.end === backupContext.primarySlot.end
                  ? '取消同时段筛选'
                  : '只看同时段'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onCancelPickBackup}
              className="h-6 rounded-md bg-amber-600 px-2.5 text-[11px] font-semibold text-white transition hover:bg-amber-700 cursor-pointer"
            >
              完成
            </button>
          </div>
        </div>
      ) : null}

      {/* Filter Toolbar */}
      {activeTab === 'locked' ? (
        <div className="flex flex-wrap items-center justify-end gap-3 border-b border-line px-4 py-2 text-xs">
          {toggleFilterCheckboxes}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <div className="relative w-44 max-w-full sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={
                  activeTab === 'retake'
                    ? '搜全校课程名 / 代码 / 老师（/）'
                    : '搜课程 / 老师（按 / 聚焦）'
                }
                className={searchQuery ? 'pl-8 pr-7' : 'pl-8'}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="清空搜索"
                  className="absolute right-2 top-1.5 grid h-5 w-5 place-items-center rounded text-muted hover:bg-subtle hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {activeTab !== 'online' ? (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <CompactSelect
                  ariaLabel="按星期筛选"
                  value={String(activeSlotFilter?.weekday ?? 0)}
                  active={(activeSlotFilter?.weekday ?? 0) > 0}
                  options={[
                    { value: '0', label: '全部星期', displayLabel: '星期' },
                    ...[1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: String(d), label: DAYS[d] })),
                  ]}
                  onChange={(raw) => {
                    const day = Number(raw);
                    if (day === 0 && (!activeSlotFilter || activeSlotFilter.start === 0)) {
                      onSlotFilterChange(null);
                    } else {
                      onSlotFilterChange({
                        weekday: day,
                        start: activeSlotFilter?.start ?? 0,
                        end: activeSlotFilter?.end ?? 0,
                      });
                    }
                  }}
                />
                <CompactSelect
                  ariaLabel="按时段筛选"
                  value={activeSlotPreset}
                  active={activeSlotPreset !== 'all'}
                  options={[
                    { value: 'all', label: '全部时段', displayLabel: '时段' },
                    { value: 'am', label: '上午 (1-5节)', displayLabel: '上午' },
                    { value: 'pm', label: '下午 (6-9节)', displayLabel: '下午' },
                    { value: 'eve', label: '晚上 (10-13节)', displayLabel: '晚上' },
                    ...(activeSlotFilter && activeSlotPreset === 'custom'
                      ? [
                          {
                            value: 'custom' as const,
                            label: formatPeriodRangeLabel(
                              activeSlotFilter.start,
                              activeSlotFilter.end,
                            ),
                          },
                        ]
                      : []),
                  ]}
                  onChange={(val) => {
                    const day = activeSlotFilter?.weekday ?? 0;
                    if (val === 'all') {
                      onSlotFilterChange(day > 0 ? { weekday: day, start: 0, end: 0 } : null);
                    } else if (val === 'am') {
                      onSlotFilterChange({ weekday: day, start: 1, end: 5 });
                    } else if (val === 'pm') {
                      onSlotFilterChange({ weekday: day, start: 6, end: 9 });
                    } else if (val === 'eve') {
                      onSlotFilterChange({ weekday: day, start: 10, end: 13 });
                    }
                  }}
                />
                {activeSlotFilter ? (
                  <button
                    type="button"
                    onClick={() => onSlotFilterChange(null)}
                    title="清除时段筛选"
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-brand-border bg-brand-soft px-2 text-[11px] font-semibold text-brand transition hover:brightness-95 cursor-pointer"
                  >
                    <span>
                      {activeSlotFilter.weekday > 0 ? DAYS[activeSlotFilter.weekday] : ''}
                      {activeSlotFilter.start > 0
                        ? `${activeSlotFilter.weekday > 0 ? ' ' : ''}${formatPeriodRangeLabel(
                            activeSlotFilter.start,
                            activeSlotFilter.end,
                          )}`
                        : ''}
                    </span>
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            ) : null}

            <CompactSelect
              ariaLabel="按学分筛选"
              value={creditFilter}
              active={creditFilter !== 'all'}
              options={[
                { value: 'all', label: '全部学分', displayLabel: '学分' },
                {
                  value: 'fit',
                  label: `≤ 余分 (${fmtCredit(effectiveRemainingCredits)}分)`,
                  displayLabel: `≤${fmtCredit(effectiveRemainingCredits)}分`,
                },
                { value: 'le1', label: '≤ 1 分', displayLabel: '≤1分' },
                { value: '2', label: '2 分', displayLabel: '2分' },
                { value: 'ge3', label: '≥ 3 分', displayLabel: '≥3分' },
              ]}
              onChange={(val) => setCreditFilter(val as CreditFilter)}
            />

            {hasExamData ? (
              <CompactSelect
                ariaLabel="按考核方式筛选"
                value={effectiveExamFilter}
                active={effectiveExamFilter !== 'all'}
                options={[
                  { value: 'all', label: '全部考核', displayLabel: '考核' },
                  { value: '考查', label: '只看考查', displayLabel: '考查' },
                  { value: '考试', label: '只看考试', displayLabel: '考试' },
                ]}
                onChange={(val) => setExamFilter(val as ExamFilter)}
              />
            ) : null}
          </div>

          {activeTab === 'online' ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex rounded-lg border border-line bg-subtle p-0.5">
                {(
                  [
                    ['all', `全部 ${tabCounts.online}`],
                    ['15', `校级慕课 ${tabCounts.online15}`],
                    ['erya', `尔雅 ${tabCounts.onlineErya}`],
                    ['zhihuishu', `智慧树 ${tabCounts.onlineZhs}`],
                  ] as const
                ).map(([val, text]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setOnlineFilter(val);
                      setModuleFilter('');
                    }}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                      onlineFilter === val
                        ? val === 'erya'
                          ? 'bg-emerald-50 font-semibold text-emerald-700 shadow-2xs'
                          : val === 'zhihuishu'
                            ? 'bg-warn-soft font-semibold text-warn shadow-2xs'
                            : val === '15'
                              ? 'bg-brand-soft font-semibold text-brand shadow-2xs'
                              : 'bg-surface font-semibold text-ink shadow-2xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <PriorProgressPopover
                priorExternalOnlineCredits={state.priorExternalOnlineCredits}
                priorSchoolMoocCredits={state.priorSchoolMoocCredits}
                currentExternalOnlineCredits={extOnlineCredits}
                currentSchoolMoocCredits={schoolMoocCredits}
                showOnlineQuotas
                completedModules={state.completedModules}
                onChange={onSetPriorProgress}
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {toggleFilterCheckboxes}
              {activeTab === 'round2' ? (
                <PriorProgressPopover
                  priorExternalOnlineCredits={state.priorExternalOnlineCredits}
                  priorSchoolMoocCredits={state.priorSchoolMoocCredits}
                  completedModules={state.completedModules}
                  onChange={onSetPriorProgress}
                />
              ) : null}
            </div>
          )}
        </div>
      )}

      {/* Compact General-Education Module Filter Bar (round2 & online) */}
      {(activeTab === 'round2' || activeTab === 'online') &&
      GENERAL_MODULE_OPTIONS.some((opt) => (moduleCounts[opt.block] || 0) > 0) ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line/70 bg-subtle/30 px-4 py-1.5 text-[11px]">
          <span className="mr-0.5 text-muted">模块</span>
          <button
            type="button"
            onClick={() => setModuleFilter('')}
            className={`rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
              effectiveModuleFilter === ''
                ? 'bg-brand text-white'
                : 'border border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            全部 ({baseTabList.length})
          </button>
          {GENERAL_MODULE_OPTIONS.map((opt) => {
            const count = moduleCounts[opt.block] || 0;
            if (count === 0) return null;
            const active = effectiveModuleFilter === opt.block;
            const done = state.completedModules.includes(opt.block);
            return (
              <button
                key={opt.block}
                type="button"
                title={done ? '已标记为此前已修模块' : undefined}
                onClick={() => setModuleFilter(active ? '' : opt.block)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
                  active
                    ? 'bg-brand text-white'
                    : done
                      ? 'border border-brand/40 bg-brand-soft/60 text-brand hover:border-brand'
                      : 'border border-line bg-surface text-ink hover:border-brand/60'
                }`}
              >
                {done ? <Check className="h-3 w-3 shrink-0" /> : null}
                <span>{opt.short}</span>
                <span className={active ? 'opacity-80' : 'text-muted'}>{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Freshman 26-grade notice when browsing non-freshman tabs */}
      {isFreshman && (activeTab === 'round2' || activeTab === 'online') ? (
        <div className="flex items-start gap-2 border-b border-warn-border bg-warn-soft px-4 py-2 text-xs text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {SEMESTER_CONFIG.freshman.grade} 级大一本轮仅于 {SEMESTER_CONFIG.schedule.freshman}{' '}
            在《国家安全教育》（线下/线上）中二选一，正选一二轮通识选修不对大一开放。
          </span>
        </div>
      ) : null}

      {/* Column Header */}
      <div
        className={`grid ${TABLE_GRID_COLS} items-center gap-3 border-b border-line bg-subtle/40 px-4 py-1.5 text-[11px] font-medium text-muted`}
      >
        <span className="pl-5">课程</span>
        <span>教师</span>
        <span>{activeTab === 'online' ? '类型' : '时间'}</span>
        <span className="text-right">状态</span>
      </div>

      {/* Scrollable List */}
      <div className="flex-1 divide-y divide-line/70 overflow-y-auto">
        {activeTab === 'locked' ? (
          <AdminPresetList
            dataset={dataset}
            state={state}
            adminPresetOfferings={adminPresetOfferings}
            pickedRows={pickedRows}
            mainCampus={mainCampus}
            lockedSet={lockedSet}
            selectedKeySet={selectedKeySet}
            hideConflicts={hideConflicts}
            hideEarlyEight={hideEarlyEight}
            expandedKey={expandedKey}
            focusedTeacherKey={focusedTeacherKey}
            sportFilter={sportFilter}
            teacherDayFilter={teacherDayFilter}
            cardMarks={cardMarks}
            onToggleExpand={handleToggleExpand}
            onSetFocusedTeacherKey={setFocusedTeacherKey}
            onSetSportFilter={setSportFilter}
            onSetTeacherDayFilter={setTeacherDayFilter}
            onSelectKey={onSelectKey}
            onRemoveKey={onRemoveKey}
            onSelectAdminPartner={onSelectAdminPartner}
            onRestoreAdminPreset={onRestoreAdminPreset}
            onHoverPreview={onHoverPreview}
          />
        ) : candidates.length > 0 ? (
          <>
            {candidates.slice(0, listLimit).map((item) => renderCourseItem(item))}
            {candidates.length > listLimit ? (
              <div className="px-4 py-2.5 text-center">
                <button
                  type="button"
                  onClick={() => setListLimit((n) => n + 100)}
                  className="rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink transition hover:border-brand hover:text-brand cursor-pointer"
                >
                  加载更多（剩余 {candidates.length - listLimit} 门）
                </button>
              </div>
            ) : null}
          </>
        ) : activeTab === 'retake' && !searchQuery.trim() ? (
          <div className="py-12 text-center text-xs text-muted">
            输入课程名、代码或「辅修」搜索全校重修 / 外专业 / 辅修课程
          </div>
        ) : (
          <div className="py-12 text-center text-xs text-muted">本阶段无匹配课程</div>
        )}
      </div>

      {/* Round 2 捡漏 Mode Confirmation Dialog */}
      <Dialog
        open={overflowDialogOpen}
        onOpenChange={setOverflowDialogOpen}
        title="开启「捡漏」模式（第二轮选专业课）"
        className="w-[min(460px,calc(100vw-24px))]"
      >
        <div className="space-y-3 p-4 text-xs leading-relaxed text-ink">
          <p>
            该模式用于<strong>第二轮选课（外专业课阶段）</strong>
            选专业课：开启后会同时显示同年级同专业
            <strong>其他行政班</strong>的专业选修班次。
          </p>
          <p className="text-muted">
            这些外班班次在第一轮不对本班开放，仅在第一轮未选满且第二轮开放给外班时才能捡漏；页面中会用
            <span className="mx-1 inline-flex rounded border border-orange-400 bg-orange-50 px-1.5 py-px font-semibold text-orange-800">
              捡漏
            </span>
            橙色按钮单独区分。
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="default" size="sm" onClick={() => setOverflowDialogOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              className="border-orange-500 bg-orange-500 text-white hover:bg-orange-600"
              onClick={() => {
                setIncludeOverflow(true);
                setOverflowDialogOpen(false);
              }}
            >
              确认开启捡漏
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
});

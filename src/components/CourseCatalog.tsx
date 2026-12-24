import { AlertTriangle, Search, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  isCrossScopeSelectedOffering,
  retakeCandidates,
  round2ExtraCandidates,
  selectedExternalOnlineCredits,
  type WorkflowTab,
  workflowCandidates,
} from '@/domain/candidates';
import {
  externalPlatformOf,
  GENERAL_MODULE_OPTIONS,
  isSchoolMoocCode,
  stripOnlinePlatformSuffix,
} from '@/domain/classification';
import {
  DEFAULT_CREDIT_LIMIT,
  EQUIVALENT_COURSE_PAIRS,
  EXTERNAL_ONLINE_CREDIT_LIMIT,
} from '@/domain/constants';
import { courseIdentity } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import {
  EMPTY_FILTERS,
  keysForClass,
  primaryCampusForState,
  selectedOfferings,
  selectedRows,
  selectedStats,
} from '@/domain/selector';
import type { IndexedDataset, UserState } from '@/domain/types';
import { AdminPresetList } from './catalog/AdminPresetList';
import { CourseRow } from './catalog/CourseRow';
import { TABLE_GRID_COLS, type TimetablePreview } from './catalog/catalogHelpers';
import { useCardMarks } from './catalog/useCardMarks';
import { Input } from './ui/input';

interface CourseCatalogProps {
  dataset: IndexedDataset;
  state: UserState;
  activeTab: WorkflowTab;
  searchQuery: string;
  onTabChange: (tab: WorkflowTab) => void;
  onSearchChange: (q: string) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

export const CourseCatalog = memo(function CourseCatalog({
  dataset,
  state,
  activeTab,
  searchQuery,
  onTabChange,
  onSearchChange,
  onSelectKey,
  onAddKey,
  onRemoveKey,
  onAddMooc,
  onRemoveMooc,
  onSelectAdminPartner,
  onRestoreAdminPreset,
  onHoverPreview,
}: CourseCatalogProps) {
  const [hideConflicts, setHideConflicts] = useState(false);
  const [sameCampusOnly, setSameCampusOnly] = useState(true);
  const [onlineFilter, setOnlineFilter] = useState<'all' | '15' | 'erya' | 'zhihuishu'>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [focusedTeacherKey, setFocusedTeacherKey] = useState<string | null>(null);
  const [sportFilter, setSportFilter] = useState<string>('');
  const [teacherDayFilter, setTeacherDayFilter] = useState<number>(0);
  const [round2ExtraLimit, setRound2ExtraLimit] = useState(80);
  const [listLimit, setListLimit] = useState(150);

  const cardMarks = useCardMarks();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const slashTimerRef = useRef<number | null>(null);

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
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const extOnlineCredits = useMemo(
    () => selectedExternalOnlineCredits(dataset, state),
    [dataset, state.selectedKeys, state.selectedMooc],
  );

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
    const op = round2ExtraCandidates(dataset, state, '');
    return {
      round1: r1.length,
      round2: r2.length,
      online: on.length,
      online15: on15,
      onlineErya: onErya,
      onlineZhs: onZhs,
      open: op.length,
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const baseTabList = useMemo(() => {
    if (activeTab === 'locked' || activeTab === 'retake') return [];
    if (activeTab === 'open') {
      return round2ExtraCandidates(dataset, state, searchQuery);
    }
    const list = workflowCandidates(dataset, state, activeTab, searchQuery, EMPTY_FILTERS);
    if (activeTab === 'online' && onlineFilter !== 'all') {
      return list.filter((item) => {
        if (onlineFilter === '15') return isSchoolMoocCode(item.code);
        return externalPlatformOf(item.code, item.name) === onlineFilter;
      });
    }
    return list;
  }, [activeTab, dataset, onlineFilter, searchQuery, state.currentClass, state.lockedKeys]);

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

  const staticCandidates = useMemo(() => {
    if ((activeTab === 'round2' || activeTab === 'online') && effectiveModuleFilter) {
      return baseTabList.filter((item) => item.block === effectiveModuleFilter);
    }
    return baseTabList;
  }, [activeTab, baseTabList, effectiveModuleFilter]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const retakeList = useMemo(
    () => (activeTab === 'retake' ? retakeCandidates(dataset, state, searchQuery) : []),
    [activeTab, dataset, searchQuery, state.currentClass, state.lockedKeys, state.selectedKeys],
  );

  const candidates = activeTab === 'retake' ? retakeList : staticCandidates;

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

  const tabs: Array<{ id: WorkflowTab; label: string; meta: string }> = [
    { id: 'locked', label: '行政预选', meta: `${fmtCredit(stats.lockedCredits)}分` },
    { id: 'round1', label: '第一轮 · 专业/体育', meta: String(tabCounts.round1) },
    { id: 'round2', label: '第二轮 · 线下公选', meta: String(tabCounts.round2) },
    { id: 'online', label: '网课 · 慕课/外校', meta: String(tabCounts.online) },
    { id: 'retake', label: '重修选课', meta: tabCounts.retake > 0 ? String(tabCounts.retake) : '' },
    { id: 'open', label: '其他开放', meta: String(tabCounts.open) },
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
        pickedRows={pickedRows}
        mainCampus={mainCampus}
        lockedSet={lockedSet}
        selectedKeySet={selectedKeySet}
        selectedMoocSet={selectedMoocSet}
        dupEquivalent={equivalentDupMap.get(item.code.trim()) ?? null}
        isDupOnlineName={dupOnlineNames.has(displayName)}
        hideConflicts={hideConflicts}
        sameCampusOnly={sameCampusOnly}
        remainingCredits={remainingCredits}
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

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs xl:h-[calc(100vh-64px)]">
      {/* Official Workflow Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-subtle/60 px-3 py-2">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <div key={t.id} className="flex shrink-0 items-center gap-1.5">
              {t.id === 'retake' ? (
                <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line-strong/80" />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setExpandedKey(null);
                  setFocusedTeacherKey(null);
                  setSportFilter('');
                  setModuleFilter('');
                  setTeacherDayFilter(0);
                  setRound2ExtraLimit(80);
                  setListLimit(150);
                  onHoverPreview(null);
                  if (searchQuery) onSearchChange('');
                  onTabChange(t.id);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface text-ink hover:border-brand/60'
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
            </div>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      {activeTab !== 'locked' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
            <Input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={
                activeTab === 'retake'
                  ? '搜课程名 / 代码 / 老师（按 / 聚焦）'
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
              <span
                title="毕业学分不设上限；四年最高按 2 学分计入课程与推免加权"
                className="tabular-nums text-[11px] text-muted"
              >
                外校加权 {fmtCredit(Math.min(extOnlineCredits, EXTERNAL_ONLINE_CREDIT_LIMIT))}/
                {EXTERNAL_ONLINE_CREDIT_LIMIT}分
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-ink cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hideConflicts}
                  onChange={(e) => setHideConflicts(e.target.checked)}
                  className="accent-brand"
                />
                只看无冲突
              </label>
              {mainCampus ? (
                <label className="inline-flex items-center gap-1.5 text-ink cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sameCampusOnly}
                    onChange={(e) => setSameCampusOnly(e.target.checked)}
                    className="accent-brand"
                  />
                  {mainCampus}
                </label>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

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
            return (
              <button
                key={opt.block}
                type="button"
                onClick={() => setModuleFilter(active ? '' : opt.block)}
                className={`rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
                  active
                    ? 'bg-brand text-white'
                    : 'border border-line bg-surface text-ink hover:border-brand/60'
                }`}
              >
                {opt.short} <span className={active ? 'opacity-80' : 'text-muted'}>{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Top Warning Banner for Open Cross-Class Courses */}
      {activeTab === 'open' ? (
        <div className="flex items-start gap-2 border-b border-warn-border bg-warn-soft px-4 py-2 text-xs text-warn">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            当前导入的是预排课表，无法计算实时余位；以下为全校跨班/外专业线下课，请于第二轮选课系统确认有剩余名额后再选。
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
            sameCampusOnly={sameCampusOnly}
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
        ) : activeTab === 'open' ? (
          candidates.length > 0 ? (
            <>
              {candidates.slice(0, round2ExtraLimit).map((item) => renderCourseItem(item, true))}
              {candidates.length > round2ExtraLimit ? (
                <div className="px-4 py-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => setRound2ExtraLimit((n) => n + 80)}
                    className="rounded-lg border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink transition hover:border-brand hover:text-brand cursor-pointer"
                  >
                    加载更多（剩余 {candidates.length - round2ExtraLimit} 门）
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="py-12 text-center text-xs text-muted">无匹配的其他开放课程</div>
          )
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
            输入课程名或代码搜索全校开课（不限年级/专业）
          </div>
        ) : (
          <div className="py-12 text-center text-xs text-muted">本阶段无匹配课程</div>
        )}
      </div>
    </section>
  );
});

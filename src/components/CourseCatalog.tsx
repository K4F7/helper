import { AlertTriangle, Check, ChevronDown, ChevronRight, RotateCcw, Search, Star, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  examLabel,
  externalPlatformOf,
  GENERAL_MODULE_OPTIONS,
  generalModuleShortLabel,
  isExternalOnlineCode,
  isOnlineRows,
  isSchoolMoocCode,
  stripOnlinePlatformSuffix,
} from '@/domain/classification';
import { DEFAULT_CREDIT_LIMIT, EQUIVALENT_COURSE_PAIRS, EXTERNAL_ONLINE_CREDIT_LIMIT } from '@/domain/constants';
import { compactRows, courseIdentity, formatPeriod, sessionParts } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import {
  adminCourseCandidate,
  directSelectCandidate,
  EMPTY_FILTERS,
  findMatchingPartnerOffering,
  findPairedAdminCourse,
  findSessionConflicts,
  isCrossScopeSelectedOffering,
  keysForClass,
  primaryCampusForState,
  retakeCandidates,
  round2ExtraCandidates,
  selectedExternalOnlineCredits,
  selectedOfferings,
  selectedRows,
  selectedStats,
  workflowCandidates,
  type WorkflowTab,
} from '@/domain/selector';
import type { CandidateItem, IndexedDataset, SessionPart, UserState } from '@/domain/types';
import { Input } from './ui/input';

export interface TimetablePreview {
  readonly code: string;
  readonly courseName: string;
  readonly block: string;
  readonly name: string;
  readonly teacher: string;
  readonly sessions: readonly SessionPart[];
  readonly excludeOfferKeys?: readonly string[];
}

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

interface GroupedOfferRow {
  readonly offerKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly campus: string;
  readonly sessions: SessionPart[];
  readonly conflicts: string[];
  readonly isCrossCampus: boolean;
  readonly partnerConflicts?: string[];
  readonly partnerLabel?: string;
  readonly partnerTime?: string;
}

function groupByOffer(
  item: Pick<CandidateItem, 'code' | 'name' | 'block' | 'sessions'>,
  pickedRows: ReturnType<typeof selectedRows>,
  mainCampus: string,
  lockedSet: ReadonlySet<string>,
): GroupedOfferRow[] {
  const map = new Map<
    string,
    { offerKey: string; teacher: string; option: string; campus: string; sessions: SessionPart[] }
  >();
  for (const s of item.sessions) {
    const key = s.offerKey || `${s.teacher}|${s.option}`;
    const existing = map.get(key);
    if (existing) {
      existing.sessions.push(s);
    } else {
      map.set(key, {
        offerKey: s.offerKey,
        teacher: s.teacher,
        option: s.option,
        campus: s.campus,
        sessions: [s],
      });
    }
  }

  return [...map.values()].map((g) => ({
    ...g,
    conflicts: findSessionConflicts(pickedRows, g.sessions, {
      offerKey: g.offerKey,
      code: item.code,
      name: item.name,
      block: item.block,
      lockedKeys: lockedSet,
    }),
    isCrossCampus: Boolean(mainCampus && g.campus && g.campus !== mainCampus),
  }));
}

function compactPeriodText(sessions: readonly SessionPart[]): string {
  return [...new Set(sessions.map((s) => s.period).filter(Boolean))].join(' / ');
}

interface TeacherBucket {
  readonly bucketKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly offers: GroupedOfferRow[];
  readonly freeCount: number;
  readonly pickedOffer: GroupedOfferRow | null;
}

function groupOffersByTeacher(
  groups: readonly GroupedOfferRow[],
  selectedKeys: readonly string[],
): TeacherBucket[] {
  const map = new Map<string, { teacher: string; option: string; offers: GroupedOfferRow[] }>();

  for (const g of groups) {
    const key = g.option ? `${g.option}|${g.teacher}` : g.teacher;
    const existing = map.get(key);
    if (existing) {
      existing.offers.push(g);
    } else {
      map.set(key, {
        teacher: g.teacher,
        option: g.option,
        offers: [g],
      });
    }
  }

  return [...map.entries()]
    .map(([bucketKey, b]) => {
      const sortedOffers = [...b.offers].sort((a, c) => {
        const as = a.sessions[0];
        const cs = c.sessions[0];
        return (as?.weekday || 9) - (cs?.weekday || 9) || (as?.start || 99) - (cs?.start || 99);
      });
      const pickedOffer = sortedOffers.find((o) => selectedKeys.includes(o.offerKey)) ?? null;
      const freeCount = sortedOffers.filter(
        (o) => o.conflicts.length === 0 && !(o.partnerConflicts?.length),
      ).length;
      return {
        bucketKey,
        teacher: b.teacher,
        option: b.option,
        offers: sortedOffers,
        freeCount,
        pickedOffer,
      };
    })
    .sort(
      (a, b) =>
        String(a.option || '').localeCompare(String(b.option || ''), 'zh-Hans-CN') ||
        a.teacher.localeCompare(b.teacher, 'zh-Hans-CN'),
    );
}

function sharedTimeLabelOf(groups: readonly GroupedOfferRow[]): string | null {
  if (groups.length < 2) return null;
  const first = groups[0].sessions.some((s) => s.weekday > 0)
    ? compactPeriodText(groups[0].sessions)
    : '';
  if (!first) return null;
  const allSame = groups.every(
    (g) => g.sessions.some((s) => s.weekday > 0) && compactPeriodText(g.sessions) === first,
  );
  return allSame ? first : null;
}

function shortPlace(sessions: readonly SessionPart[]): string {
  const first = sessions[0]?.place || '';
  return first
    .replace(/^[^·]+·\s*/, '')
    .replace(/\(\d+\)$/, '')
    .trim();
}

function renderExamTag(exam: string) {
  if (exam === '考试') {
    return (
      <span className="shrink-0 rounded bg-warn-soft px-1.5 py-0.5 text-[10px] font-semibold text-warn">
        考试
      </span>
    );
  }
  if (exam === '考查') {
    return (
      <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
        考查
      </span>
    );
  }
  return null;
}

const TABLE_GRID_COLS =
  'grid-cols-[minmax(180px,1.35fr)_132px_minmax(120px,0.85fr)_236px]';
const ROW_ACTION_BTN =
  'inline-flex h-7 w-[64px] shrink-0 items-center justify-center rounded-lg border text-xs font-semibold transition';
const DISMISSED_CARDS_KEY = 'course-helper-v4:dismissed-cards';
const STARRED_CARDS_KEY = 'course-helper-v4:starred-cards';

function loadStringSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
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
  const [dismissedCards, setDismissedCards] = useState<Set<string>>(() =>
    loadStringSet(DISMISSED_CARDS_KEY),
  );
  const [starredCards, setStarredCards] = useState<Set<string>>(() =>
    loadStringSet(STARRED_CARDS_KEY),
  );
  const searchInputRef = useRef<HTMLInputElement>(null);
  const slashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DISMISSED_CARDS_KEY, JSON.stringify([...dismissedCards]));
    } catch {
      // Ignore storage quota errors
    }
  }, [dismissedCards]);

  useEffect(() => {
    try {
      localStorage.setItem(STARRED_CARDS_KEY, JSON.stringify([...starredCards]));
    } catch {
      // Ignore storage quota errors
    }
  }, [starredCards]);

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

  const toggleDismissCard = (cardKey: string) => {
    const removing = dismissedCards.has(cardKey);
    setDismissedCards((prev) => {
      const next = new Set(prev);
      if (removing) next.delete(cardKey);
      else next.add(cardKey);
      return next;
    });
    if (!removing && starredCards.has(cardKey)) {
      setStarredCards((prev) => {
        if (!prev.has(cardKey)) return prev;
        const next = new Set(prev);
        next.delete(cardKey);
        return next;
      });
    }
  };

  const toggleStarCard = (cardKey: string) => {
    const removing = starredCards.has(cardKey);
    setStarredCards((prev) => {
      const next = new Set(prev);
      if (removing) next.delete(cardKey);
      else next.add(cardKey);
      return next;
    });
    if (!removing && dismissedCards.has(cardKey)) {
      setDismissedCards((prev) => {
        if (!prev.has(cardKey)) return prev;
        const next = new Set(prev);
        next.delete(cardKey);
        return next;
      });
    }
  };

  const clearDismissCard = (cardKey: string) => {
    setDismissedCards((prev) => {
      if (!prev.has(cardKey)) return prev;
      const next = new Set(prev);
      next.delete(cardKey);
      return next;
    });
  };

  const restoreAllDismissedInCourse = (coursePrefix: string) => {
    setDismissedCards((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (k.startsWith(coursePrefix)) {
          changed = true;
        } else {
          next.add(k);
        }
      }
      return changed ? next : prev;
    });
  };

  const stats = useMemo(
    () => selectedStats(dataset, state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const pickedRows = useMemo(
    () => selectedRows(dataset, state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataset, state.selectedKeys, state.selectedRowIds],
  );
  const selectedKeySet = useMemo(() => new Set(state.selectedKeys), [state.selectedKeys]);
  const selectedMoocSet = useMemo(() => new Set(state.selectedMooc), [state.selectedMooc]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, state.selectedKeys]);
  const mainCampus = useMemo(
    () => primaryCampusForState(dataset, state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataset, state.lockedKeys, state.selectedKeys, state.selectedRowIds],
  );
  const remainingCredits = Math.max(0, (state.creditLimit || DEFAULT_CREDIT_LIMIT) - stats.credits);
  const extOnlineCredits = useMemo(
    () => selectedExternalOnlineCredits(dataset, state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const staticTabCounts = useMemo(
    () => {
      const r1 = workflowCandidates(dataset, state, 'round1', '', EMPTY_FILTERS);
      const r2 = workflowCandidates(dataset, state, 'round2', '', EMPTY_FILTERS);
      const on = workflowCandidates(dataset, state, 'online', '', EMPTY_FILTERS);
      const on15 = on.filter((item) => isSchoolMoocCode(item.code)).length;
      const onErya = on.filter((item) => externalPlatformOf(item.code, item.name) === 'erya').length;
      const onZhs = on.filter((item) => externalPlatformOf(item.code, item.name) === 'zhihuishu').length;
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
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataset, state.currentClass, state.lockedKeys],
  );

  const retakeCount = useMemo(() => {
    const ids = new Set<string>();
    for (const k of state.selectedKeys) {
      const o = dataset.offerMap.get(k);
      if (o && isCrossScopeSelectedOffering(dataset, state, o)) {
        ids.add(courseIdentity(o));
      }
    }
    return ids.size;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, state.currentClass, state.lockedKeys, state.selectedKeys]);

  const tabCounts = { ...staticTabCounts, retake: retakeCount };

  const baseTabList = useMemo(
    () => {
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
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTab, dataset, onlineFilter, searchQuery, state.currentClass, state.lockedKeys],
  );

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

  const retakeList = useMemo(
    () => (activeTab === 'retake' ? retakeCandidates(dataset, state, searchQuery) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const renderExpandedPicker = (
    item: CandidateItem,
    visibleGroups: GroupedOfferRow[],
    options?: { swapOnly?: boolean; allowCrossScope?: boolean; excludeOfferKeys?: readonly string[] },
  ) => {
    const swapOnly = Boolean(options?.swapOnly);
    const excludeOfferKeys = options?.excludeOfferKeys;
    const allowCross = Boolean(
      options?.allowCrossScope || activeTab === 'retake' || activeTab === 'open',
    );
    const teacherBuckets = groupOffersByTeacher(visibleGroups, state.selectedKeys);
    const distinctOptions = [
      ...new Set(visibleGroups.map((g) => g.option).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));

    const effectiveTeacherBucket =
      teacherBuckets.length === 1 && teacherBuckets[0].offers.length > 1
        ? teacherBuckets[0]
        : focusedTeacherKey
          ? teacherBuckets.find((b) => b.bucketKey === focusedTeacherKey && b.offers.length > 1) ?? null
          : null;

    const itemId = courseIdentity(item);
    const coursePrefix = `${itemId}|`;
    const baseBuckets =
      sportFilter && distinctOptions.length > 0
        ? teacherBuckets.filter((b) => b.option === sportFilter)
        : teacherBuckets;
    const cardRank = (key: string, picked: boolean) => {
      if (starredCards.has(key)) return -1;
      if (!picked && dismissedCards.has(key)) return 1;
      return 0;
    };
    const displayedBuckets = [...baseBuckets].sort((a, b) => {
      const aRank = cardRank(`${itemId}|${a.bucketKey}`, Boolean(a.pickedOffer));
      const bRank = cardRank(`${itemId}|${b.bucketKey}`, Boolean(b.pickedOffer));
      return aRank - bRank;
    });
    const dismissedInCourseCount = [...dismissedCards].filter((k) =>
      k.startsWith(coursePrefix),
    ).length;

    if (teacherBuckets.length === 0) {
      return (
        <div className="border-t border-line/60 bg-subtle/45 px-4 py-3 text-xs text-muted">
          当前筛选条件下无可选同类班（可取消勾选“只看无冲突”或校区限制查看全部）
        </div>
      );
    }

    return (
      <div className="space-y-2.5 border-t border-line/60 bg-subtle/45 px-4 py-3">
        {/* Inline quick-filter bar: Sport filter pills (for PE) + Restore all dismissed */}
        {distinctOptions.length > 1 || dismissedInCourseCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1">
              {distinctOptions.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSportFilter('')}
                    className={`rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
                      sportFilter === ''
                        ? 'bg-brand text-white'
                        : 'border border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    全部 ({teacherBuckets.length})
                  </button>
                  {distinctOptions.map((optName) => (
                    <button
                      key={optName}
                      type="button"
                      onClick={() => setSportFilter(sportFilter === optName ? '' : optName)}
                      className={`rounded-md px-2 py-0.5 font-medium transition cursor-pointer ${
                        sportFilter === optName
                          ? 'bg-brand text-white'
                          : 'border border-line bg-surface text-ink hover:border-brand/60'
                      }`}
                    >
                      {optName}
                    </button>
                  ))}
                </>
              ) : null}
            </div>

            {dismissedInCourseCount > 0 ? (
              <button
                type="button"
                onClick={() => restoreAllDismissedInCourse(coursePrefix)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-muted transition hover:border-brand hover:text-brand cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>已排除 {dismissedInCourseCount} · 全部恢复</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Level 2: Teacher Tiles (hidden only if single-teacher multi-slot already auto-expanded below) */}
        {!(teacherBuckets.length === 1 && effectiveTeacherBucket) ? (
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
            {displayedBuckets.map((bucket) => {
              const isSingleOffer = bucket.offers.length === 1;
              const singleOffer = isSingleOffer ? bucket.offers[0] : null;
              const activeOffer = bucket.pickedOffer ?? singleOffer;
              const isPicked = Boolean(bucket.pickedOffer);
              const isFocused = effectiveTeacherBucket?.bucketKey === bucket.bucketKey;
              const isLocked = !swapOnly && Boolean(singleOffer && lockedSet.has(singleOffer.offerKey));
              const allConflict = !isPicked && bucket.freeCount === 0;
              const cardKey = `${itemId}|${bucket.bucketKey}`;
              const isDismissed = !isPicked && !isLocked && dismissedCards.has(cardKey);
              const isStarred = !isPicked && !isLocked && starredCards.has(cardKey);
              const showCardActions = !isPicked && !isLocked;

              const dayLabels = ['', '一', '二', '三', '四', '五', '六', '日'];
              const bucketDays = [
                ...new Set(
                  bucket.offers
                    .flatMap((o) => o.sessions.map((s) => s.weekday))
                    .filter((d) => d >= 1 && d <= 7),
                ),
              ].sort((a, b) => a - b);

              const hasTimedActive = Boolean(
                activeOffer && activeOffer.sessions.some((s) => s.weekday > 0),
              );
              const timeText = activeOffer
                ? hasTimedActive
                  ? compactPeriodText(activeOffer.sessions)
                  : '线上'
                : `${
                    bucketDays.length > 0 && bucketDays.length <= 3
                      ? `周${bucketDays.map((d) => dayLabels[d]).join('/')} · `
                      : ''
                  }${bucket.offers.length}个时间${
                    bucket.freeCount < bucket.offers.length ? `(${bucket.freeCount}空)` : ''
                  }`;

              const placeText =
                activeOffer && timeText.length <= 16 ? shortPlace(activeOffer.sessions) : '';

              const tooltipText = activeOffer
                ? [
                    ...[...new Set(activeOffer.sessions.map((s) => s.place).filter(Boolean))],
                    activeOffer.partnerTime
                      ? `配套${activeOffer.partnerLabel || ''}：${activeOffer.partnerTime}`
                      : '',
                    activeOffer.partnerConflicts?.length
                      ? `配套${activeOffer.partnerLabel || ''}冲突：${activeOffer.partnerConflicts.join('、')}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join('；')
                : `${bucket.teacher} 共 ${bucket.offers.length} 个时间段，点击筛选`;

              return (
                <div
                  key={bucket.bucketKey}
                  className={`relative rounded-lg transition ${
                    isDismissed ? 'opacity-45 hover:opacity-80' : ''
                  }`}
                >
                  <button
                    type="button"
                    disabled={isLocked}
                    title={tooltipText || undefined}
                    onMouseEnter={() => {
                      const previewSessions = bucket.offers.flatMap((o) => o.sessions);
                      if (previewSessions.some((s) => s.weekday > 0)) {
                        onHoverPreview({
                          code: item.code,
                          courseName: item.name,
                          block: item.block,
                          name: bucket.option ? `${item.name} · ${bucket.option}` : item.name,
                          teacher: bucket.teacher,
                          sessions: previewSessions,
                          excludeOfferKeys,
                        });
                      }
                    }}
                    onMouseLeave={() => onHoverPreview(null)}
                    onClick={() => {
                      if (isLocked) return;
                      if (isSingleOffer && singleOffer) {
                        if (swapOnly) {
                          if (!isPicked) {
                            clearDismissCard(cardKey);
                            onSelectAdminPartner(singleOffer.offerKey, singleOffer.sessions[0]?.rowId);
                          }
                        } else if (isPicked) {
                          onRemoveKey(singleOffer.offerKey);
                        } else {
                          clearDismissCard(cardKey);
                          onSelectKey(singleOffer.offerKey, singleOffer.sessions[0]?.rowId, allowCross);
                        }
                      } else {
                        setFocusedTeacherKey(isFocused ? null : bucket.bucketKey);
                        setTeacherDayFilter(0);
                      }
                    }}
                    className={`flex h-full w-full flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors duration-75 ${
                      isLocked ? 'cursor-default opacity-70' : 'cursor-pointer'
                    } ${
                      isPicked
                        ? 'border-brand bg-brand text-white shadow-2xs'
                        : isDismissed
                          ? 'border-line/70 bg-subtle/40 text-muted hover:border-line-strong'
                          : isFocused
                            ? 'border-brand bg-brand-soft/80 text-ink ring-1 ring-brand'
                            : isStarred
                              ? 'border-amber-300/90 bg-amber-50/45 text-ink hover:border-amber-400'
                              : allConflict
                                ? 'border-danger-border/80 bg-danger-soft/30 text-ink hover:border-danger hover:bg-danger-soft/55'
                                : 'border-line bg-surface text-ink hover:border-brand hover:bg-brand-soft/45'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-1.5 ${
                        showCardActions ? 'pr-9' : ''
                      }`}
                    >
                      {bucket.option ? (
                        <div className="flex min-w-0 items-baseline gap-1.5">
                          <span className="truncate font-bold leading-tight">{bucket.option}</span>
                          <span
                            className={`shrink-0 text-[11px] font-medium leading-tight ${
                              isPicked ? 'text-white/85' : 'text-muted'
                            }`}
                          >
                            {bucket.teacher}
                          </span>
                        </div>
                      ) : (
                        <span className="truncate font-bold leading-tight">{bucket.teacher}</span>
                      )}
                      {isPicked ? (
                        <Check className="h-3.5 w-3.5 shrink-0" />
                      ) : !isSingleOffer ? (
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-muted transition ${
                            isFocused ? 'rotate-180 text-brand' : ''
                          }`}
                        />
                      ) : allConflict ? (
                        <span
                          className="shrink-0 text-[10px] font-semibold text-danger"
                          title={
                            singleOffer?.partnerConflicts?.length
                              ? `配套${singleOffer.partnerLabel || ''}与 ${singleOffer.partnerConflicts.join('、')} 冲突`
                              : singleOffer?.conflicts.length
                                ? `与 ${singleOffer.conflicts.join('、')} 冲突`
                                : undefined
                          }
                        >
                          {singleOffer && singleOffer.conflicts.length === 0 && singleOffer.partnerConflicts?.length
                            ? `${singleOffer.partnerLabel || '配套'}撞`
                            : '撞课'}
                        </span>
                      ) : singleOffer?.isCrossCampus && activeTab !== 'online' ? (
                        <span className="shrink-0 text-[10px] font-medium text-warn">跨区</span>
                      ) : null}
                    </div>

                    <div
                      className={`tabular-nums flex items-center justify-between gap-1.5 text-[11px] leading-tight ${
                        isPicked
                          ? 'text-white/95'
                          : isDismissed
                            ? 'text-muted'
                            : allConflict
                              ? 'text-danger/90'
                              : hasTimedActive || !isSingleOffer
                                ? 'font-medium text-brand'
                                : 'text-muted'
                      }`}
                    >
                      <span className={placeText ? 'shrink-0' : 'truncate'}>{timeText}</span>
                      {placeText ? (
                        <span
                          className={`truncate text-right text-[10px] font-normal ${
                            isPicked ? 'text-white/75' : 'text-muted'
                          }`}
                        >
                          {placeText}
                        </span>
                      ) : null}
                    </div>
                  </button>

                  {showCardActions ? (
                    <div className="absolute right-1.5 top-1.5 z-10 flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onHoverPreview(null);
                          toggleStarCard(cardKey);
                        }}
                        title={isStarred ? '取消备选收藏' : '收藏备选（置顶）'}
                        aria-label={isStarred ? '取消备选收藏' : '收藏备选（置顶）'}
                        className={`grid h-4 w-4 place-items-center rounded transition cursor-pointer ${
                          isStarred
                            ? 'text-amber-500 hover:bg-amber-100/70'
                            : 'text-muted/35 hover:bg-subtle hover:text-amber-500'
                        }`}
                      >
                        <Star className={`h-3 w-3 ${isStarred ? 'fill-amber-400' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onHoverPreview(null);
                          if (!isDismissed && focusedTeacherKey === bucket.bucketKey) {
                            setFocusedTeacherKey(null);
                          }
                          toggleDismissCard(cardKey);
                        }}
                        title={isDismissed ? '恢复显示' : '排除（移到末尾）'}
                        aria-label={isDismissed ? '恢复显示' : '排除（移到末尾）'}
                        className={`grid h-4 w-4 place-items-center rounded transition cursor-pointer ${
                          isDismissed
                            ? 'text-muted hover:bg-surface hover:text-ink'
                            : 'text-muted/45 hover:bg-subtle hover:text-danger'
                        }`}
                      >
                        {isDismissed ? (
                          <RotateCcw className="h-3 w-3" />
                        ) : (
                          <X className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Level 3: Inline Time-Slot Filter for Same-Course Same-Teacher Multi-Slot Classes */}
        {effectiveTeacherBucket ? (() => {
          const daysInBucket = [
            ...new Set(
              effectiveTeacherBucket.offers
                .flatMap((o) => o.sessions.map((s) => s.weekday))
                .filter((d) => d >= 1 && d <= 7),
            ),
          ].sort((a, b) => a - b);
          const dayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
          const baseFilteredOffers = teacherDayFilter
            ? effectiveTeacherBucket.offers.filter((o) =>
                o.sessions.some((s) => s.weekday === teacherDayFilter),
              )
            : effectiveTeacherBucket.offers;
          const filteredOffers = [...baseFilteredOffers].sort((a, b) => {
            const aRank = cardRank(
              `${itemId}|offer|${a.offerKey}`,
              state.selectedKeys.includes(a.offerKey),
            );
            const bRank = cardRank(
              `${itemId}|offer|${b.offerKey}`,
              state.selectedKeys.includes(b.offerKey),
            );
            return aRank - bRank;
          });

          return (
            <div className="space-y-2 rounded-xl border border-brand-border bg-surface p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <span>{effectiveTeacherBucket.teacher}</span>
                  {effectiveTeacherBucket.option ? (
                    <span className="rounded bg-brand-soft px-1.5 py-px text-[11px] text-brand">
                      {effectiveTeacherBucket.option}
                    </span>
                  ) : null}
                  <span className="tabular-nums font-normal text-muted">
                    · {filteredOffers.length} 个时间段
                  </span>
                </div>

                {daysInBucket.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTeacherDayFilter(0)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                        teacherDayFilter === 0
                          ? 'bg-brand text-white'
                          : 'bg-subtle text-muted hover:text-ink'
                      }`}
                    >
                      全部
                    </button>
                    {daysInBucket.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setTeacherDayFilter(d)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                          teacherDayFilter === d
                            ? 'bg-brand text-white'
                            : 'bg-subtle text-muted hover:text-ink'
                        }`}
                      >
                        {dayNames[d]}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {filteredOffers.map((g) => {
                  const isPicked = state.selectedKeys.includes(g.offerKey);
                  const hasSelfConflict = g.conflicts.length > 0;
                  const hasPartnerConflict = Boolean(g.partnerConflicts?.length);
                  const hasConflict = !isPicked && (hasSelfConflict || hasPartnerConflict);
                  const placeShort = shortPlace(g.sessions);
                  const fullPlace = [
                    ...[...new Set(g.sessions.map((s) => s.place).filter(Boolean))],
                    g.partnerTime ? `配套${g.partnerLabel || ''}：${g.partnerTime}` : '',
                    hasPartnerConflict
                      ? `配套${g.partnerLabel || ''}与 ${g.partnerConflicts!.join('、')} 冲突`
                      : '',
                  ]
                    .filter(Boolean)
                    .join('；');

                  const offerCardKey = `${itemId}|offer|${g.offerKey}`;
                  const isDismissed = !isPicked && dismissedCards.has(offerCardKey);
                  const isStarred = !isPicked && starredCards.has(offerCardKey);

                  return (
                    <div
                      key={g.offerKey}
                      className={`relative rounded-lg transition ${
                        isDismissed ? 'opacity-45 hover:opacity-80' : ''
                      }`}
                    >
                      <button
                        type="button"
                        title={fullPlace || undefined}
                        onMouseEnter={() => {
                          if (g.sessions.some((s) => s.weekday > 0)) {
                            onHoverPreview({
                              code: item.code,
                              courseName: item.name,
                              block: item.block,
                              name: g.option ? `${item.name} · ${g.option}` : item.name,
                              teacher: g.teacher,
                              sessions: g.sessions,
                              excludeOfferKeys,
                            });
                          }
                        }}
                        onMouseLeave={() => onHoverPreview(null)}
                        onClick={() => {
                          if (swapOnly) {
                            if (!isPicked) {
                              clearDismissCard(offerCardKey);
                              onSelectAdminPartner(g.offerKey, g.sessions[0]?.rowId);
                            }
                          } else if (isPicked) {
                            onRemoveKey(g.offerKey);
                          } else {
                            clearDismissCard(offerCardKey);
                            onSelectKey(g.offerKey, g.sessions[0]?.rowId, allowCross);
                          }
                        }}
                        className={`flex h-full w-full flex-col justify-between gap-0.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors duration-75 cursor-pointer ${
                          isPicked
                            ? 'border-brand bg-brand text-white'
                            : isDismissed
                              ? 'border-line/70 bg-subtle/40 text-muted hover:border-line-strong'
                              : isStarred
                                ? 'border-amber-300/90 bg-amber-50/45 text-ink hover:border-amber-400'
                                : hasConflict
                                  ? 'border-danger-border bg-danger-soft/35 text-ink hover:border-danger'
                                  : 'border-line bg-subtle/50 text-ink hover:border-brand hover:bg-brand-soft/45'
                        }`}
                      >
                        <div
                          className={`flex items-center justify-between gap-1 ${
                            !isPicked ? 'pr-9' : ''
                          }`}
                        >
                          <span
                            className={`tabular-nums truncate font-semibold ${
                              isPicked ? 'text-white' : isDismissed ? 'text-muted' : 'text-brand'
                            }`}
                          >
                            {compactPeriodText(g.sessions)}
                          </span>
                          {isPicked ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : hasConflict ? (
                            <span
                              title={
                                hasSelfConflict
                                  ? `与 ${g.conflicts.join('、')} 冲突`
                                  : `配套${g.partnerLabel || ''}与 ${g.partnerConflicts!.join('、')} 冲突`
                              }
                              className="shrink-0 text-[10px] font-semibold text-danger"
                            >
                              {!hasSelfConflict && hasPartnerConflict
                                ? `${g.partnerLabel || '配套'}撞`
                                : '撞课'}
                            </span>
                          ) : null}
                        </div>
                        <div
                          className={`truncate text-[10px] ${
                            isPicked ? 'text-white/85' : 'text-muted'
                          }`}
                        >
                          {placeShort || g.campus || '—'}
                        </div>
                      </button>

                      {!isPicked ? (
                        <div className="absolute right-1.5 top-1 z-10 flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onHoverPreview(null);
                              toggleStarCard(offerCardKey);
                            }}
                            title={isStarred ? '取消备选收藏' : '收藏备选（置顶）'}
                            aria-label={isStarred ? '取消备选收藏' : '收藏备选（置顶）'}
                            className={`grid h-4 w-4 place-items-center rounded transition cursor-pointer ${
                              isStarred
                                ? 'text-amber-500 hover:bg-amber-100/70'
                                : 'text-muted/35 hover:bg-surface/80 hover:text-amber-500'
                            }`}
                          >
                            <Star className={`h-3 w-3 ${isStarred ? 'fill-amber-400' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onHoverPreview(null);
                              toggleDismissCard(offerCardKey);
                            }}
                            title={isDismissed ? '恢复显示' : '排除（移到末尾）'}
                            aria-label={isDismissed ? '恢复显示' : '排除（移到末尾）'}
                            className={`grid h-4 w-4 place-items-center rounded transition cursor-pointer ${
                              isDismissed
                                ? 'text-muted hover:bg-surface hover:text-ink'
                                : 'text-muted/45 hover:bg-surface/80 hover:text-danger'
                            }`}
                          >
                            {isDismissed ? (
                              <RotateCcw className="h-3 w-3" />
                            ) : (
                              <X className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })() : null}
      </div>
    );
  };

  const renderCourseRow = (item: CandidateItem, allowCrossScope = false) => {
    const allowCross = allowCrossScope || activeTab === 'retake' || activeTab === 'open';
    const rowIdKey = `${item.kind}-${item.key}`;
    const isDirect = directSelectCandidate(item);
    const exam = examLabel(item);
    const isExt = isExternalOnlineCode(item.code);
    const isMooc = isSchoolMoocCode(item.code);
    const extPlatform = externalPlatformOf(item.code, item.name);
    const displayName = activeTab === 'online' && extPlatform ? stripOnlinePlatformSuffix(item.name) : item.name;
    const moduleShort =
      activeTab === 'round2' || activeTab === 'online' ? generalModuleShortLabel(item.block) : '';
    const dupEquivalent = equivalentDupMap.get(item.code.trim()) ?? null;

    const allGroups = groupByOffer(item, pickedRows, mainCampus, lockedSet);
    const visibleGroups = allGroups.filter((g) => {
      const isPicked = selectedKeySet.has(g.offerKey);
      if (isPicked) return true;
      if (hideConflicts && g.conflicts.length > 0) return false;
      if (sameCampusOnly && activeTab !== 'online' && g.isCrossCampus) return false;
      return true;
    });

    if (allGroups.length > 0 && visibleGroups.length === 0) return null;

    const pickedGroup = visibleGroups.find((g) => selectedKeySet.has(g.offerKey));
    const isDirectSelected = isDirect && selectedKeySet.has(item.key);
    const isGeneralAdded = item.kind === 'general' && selectedMoocSet.has(item.key);
    const alreadySelected = Boolean(pickedGroup || isDirectSelected || isGeneralAdded);
    const exceedsCap = !alreadySelected && item.credit > remainingCredits;

    // Case A: Single class or online direct course -> 1-line direct selection
    if (item.kind === 'general' || isDirect || visibleGroups.length <= 1) {
      const single = visibleGroups[0];
      const hasConflict = Boolean(single && !alreadySelected && single.conflicts.length > 0);
      const isLocked = Boolean(single && lockedSet.has(single.offerKey));
      const teacherText = single
        ? single.option
          ? `${single.teacher} · ${single.option}`
          : single.teacher
        : item.teacher;
      const timeText =
        single && single.sessions.some((s) => s.weekday > 0)
          ? compactPeriodText(single.sessions)
          : isExt
            ? '外校网课'
            : isMooc
              ? '校级慕课'
              : '线上';
      const placeTooltip = single
        ? [...new Set(single.sessions.map((s) => s.place).filter(Boolean))].join('；')
        : '';

      return (
        <div
          key={rowIdKey}
          title={placeTooltip || undefined}
          onMouseEnter={() => {
            if (single && single.sessions.some((s) => s.weekday > 0)) {
              onHoverPreview({
                code: item.code,
                courseName: item.name,
                block: item.block,
                name: single.option ? `${item.name} · ${single.option}` : item.name,
                teacher: single.teacher,
                sessions: single.sessions,
              });
            }
          }}
          onMouseLeave={() => onHoverPreview(null)}
          className={`grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-xs transition ${
            alreadySelected
              ? 'bg-brand-soft/45'
              : dupEquivalent || hasConflict
                ? 'bg-danger-soft/15 hover:bg-danger-soft/25'
                : 'hover:bg-subtle/60'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate text-[13px] font-semibold text-ink" title={item.name}>
              {displayName}
            </span>
            {moduleShort ? (
              <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted">
                {moduleShort}
              </span>
            ) : null}
            {activeTab !== 'online' && isMooc ? (
              <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                校级
              </span>
            ) : activeTab !== 'online' && isExt ? (
              <span className="shrink-0 rounded bg-warn-soft px-1.5 py-0.5 text-[10px] font-semibold text-warn">
                {extPlatform === 'erya' ? '尔雅' : extPlatform === 'zhihuishu' ? '智慧树' : '外校'}
              </span>
            ) : null}
            <span className="tabular-nums shrink-0 text-[11px] text-muted">
              {fmtCredit(item.credit)}分
            </span>
            {renderExamTag(exam)}
          </div>

          <div className="truncate font-medium text-ink" title={item.code || undefined}>
            {activeTab === 'online' && dupOnlineNames.has(displayName) && item.code ? (
              <span>
                {teacherText}
                <span className="ml-1 font-mono text-[10px] font-normal text-muted">
                  {item.code.slice(-4)}
                </span>
              </span>
            ) : (
              teacherText
            )}
          </div>

          <div className="tabular-nums truncate">
            {activeTab === 'online' ? (
              extPlatform === 'erya' ? (
                <span className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  尔雅
                </span>
              ) : extPlatform === 'zhihuishu' ? (
                <span className="inline-flex rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-semibold text-warn">
                  智慧树
                </span>
              ) : isExt ? (
                <span className="inline-flex rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-semibold text-warn">
                  外校网课
                </span>
              ) : isMooc ? (
                <span className="inline-flex rounded bg-brand-soft px-1.5 py-0.5 text-[11px] font-semibold text-brand">
                  校级慕课
                </span>
              ) : (
                <span className="text-muted">线上</span>
              )
            ) : (
              <span className="text-brand">{timeText}</span>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            {dupEquivalent ? (
              <span
                title={`与已选《${dupEquivalent}》互斥，不可重复选修`}
                className="text-[11px] font-semibold text-danger"
              >
                重复课
              </span>
            ) : null}
            {single?.isCrossCampus && activeTab !== 'online' ? (
              <span className="text-[11px] font-medium text-warn">跨校区</span>
            ) : null}
            {hasConflict ? (
              <span
                title={`与 ${single?.conflicts.join('、')} 冲突`}
                className="text-[11px] font-semibold text-danger"
              >
                撞课
              </span>
            ) : null}
            {exceedsCap ? (
              <span className="text-[11px] font-medium text-danger">超限</span>
            ) : null}

            {isLocked ? (
              <span className={`${ROW_ACTION_BTN} border-line bg-subtle font-medium text-muted`}>
                已预选
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (item.kind === 'general') {
                    if (isGeneralAdded) onRemoveMooc(item.key);
                    else onAddMooc(item.key);
                  } else if (isDirect) {
                    if (isDirectSelected) onRemoveKey(item.key);
                    else onAddKey(item.key, allowCross);
                  } else if (single) {
                    if (alreadySelected) onRemoveKey(single.offerKey);
                    else onSelectKey(single.offerKey, single.sessions[0]?.rowId, allowCross);
                  }
                }}
                className={`${ROW_ACTION_BTN} cursor-pointer ${
                  alreadySelected
                    ? 'border-brand bg-brand text-white hover:bg-brand-hover'
                    : dupEquivalent || hasConflict
                      ? 'border-danger-border bg-surface text-danger hover:bg-danger-soft'
                      : 'border-line-strong bg-surface text-ink hover:border-brand hover:text-brand'
                }`}
              >
                {alreadySelected ? '已选' : '选课'}
              </button>
            )}
          </div>
        </div>
      );
    }

    // Case B: Multiple teaching classes -> 1-line collapsed accordion, expands by Teacher
    const isExpanded = expandedKey === rowIdKey;
    const teacherBuckets = groupOffersByTeacher(visibleGroups, state.selectedKeys);
    const freeCount = visibleGroups.filter((g) => g.conflicts.length === 0).length;
    const sharedTime = sharedTimeLabelOf(visibleGroups);

    return (
      <div key={rowIdKey} className={alreadySelected ? 'bg-brand-soft/35' : ''}>
        <button
          type="button"
          onClick={() => {
            if (isExpanded) {
              setExpandedKey(null);
              setFocusedTeacherKey(null);
              setSportFilter('');
              setTeacherDayFilter(0);
            } else {
              setExpandedKey(rowIdKey);
              setFocusedTeacherKey(null);
              setSportFilter('');
              setTeacherDayFilter(0);
            }
          }}
          className={`grid min-h-[48px] w-full ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-left text-xs transition hover:bg-subtle/60 cursor-pointer`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
            )}
            <span className="truncate text-[13px] font-semibold text-ink" title={item.name}>
              {displayName}
            </span>
            {moduleShort ? (
              <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted">
                {moduleShort}
              </span>
            ) : null}
            <span className="tabular-nums shrink-0 text-[11px] text-muted">
              {fmtCredit(item.credit)}分
            </span>
            {renderExamTag(exam)}
          </div>

          <div className="truncate text-ink">
            {pickedGroup ? (
              <span className="font-semibold text-brand">
                {pickedGroup.option
                  ? `${pickedGroup.teacher}·${pickedGroup.option}`
                  : pickedGroup.teacher}
              </span>
            ) : teacherBuckets.length === 1 ? (
              <span className="font-medium text-ink">
                {teacherBuckets[0].teacher}
                <span className="ml-1 font-normal text-muted">({visibleGroups.length}班)</span>
              </span>
            ) : (
              <span className="text-muted">{teacherBuckets.length} 位老师</span>
            )}
          </div>

          <div className="tabular-nums truncate">
            {pickedGroup ? (
              <span className="font-medium text-brand">
                {compactPeriodText(pickedGroup.sessions)}
              </span>
            ) : sharedTime ? (
              <span className={freeCount > 0 ? 'text-brand' : 'text-danger'}>
                {freeCount > 0 ? sharedTime : `${sharedTime} · 冲突`}
              </span>
            ) : freeCount > 0 ? (
              <span className="text-muted">{freeCount} 个无冲突</span>
            ) : (
              <span className="text-danger">均冲突</span>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            {dupEquivalent ? (
              <span
                title={`与已选《${dupEquivalent}》互斥`}
                className="text-[11px] font-semibold text-danger"
              >
                重复课
              </span>
            ) : null}
            {exceedsCap ? <span className="text-[11px] font-medium text-danger">超限</span> : null}
            {pickedGroup ? (
              <span className={`${ROW_ACTION_BTN} gap-1 border-brand bg-brand text-white`}>
                <Check className="h-3 w-3" />
                已选
              </span>
            ) : null}
          </div>
        </button>

        {isExpanded ? renderExpandedPicker(item, visibleGroups, { allowCrossScope: allowCross }) : null}
      </div>
    );
  };

  const tabs: Array<{ id: WorkflowTab; label: string; meta: string }> = [
    { id: 'locked', label: '行政预选', meta: `${fmtCredit(stats.lockedCredits)}分` },
    { id: 'round1', label: '第一轮 · 专业/体育', meta: String(tabCounts.round1) },
    { id: 'round2', label: '第二轮 · 线下公选', meta: String(tabCounts.round2) },
    { id: 'online', label: '网课 · 慕课/外校', meta: String(tabCounts.online) },
    { id: 'retake', label: '重修选课', meta: tabCounts.retake > 0 ? String(tabCounts.retake) : '' },
    { id: 'open', label: '其他开放', meta: String(tabCounts.open) },
  ];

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
                  <span className={`tabular-nums text-[11px] ${active ? 'opacity-80' : 'text-muted'}`}>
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
                外校加权 {fmtCredit(Math.min(extOnlineCredits, EXTERNAL_ONLINE_CREDIT_LIMIT))}/{EXTERNAL_ONLINE_CREDIT_LIMIT}分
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
      <div className={`grid ${TABLE_GRID_COLS} items-center gap-3 border-b border-line bg-subtle/40 px-4 py-1.5 text-[11px] font-medium text-muted`}>
        <span className="pl-5">课程</span>
        <span>教师</span>
        <span>{activeTab === 'online' ? '类型' : '时间'}</span>
        <span className="text-right">状态</span>
      </div>

      {/* Scrollable List */}
      <div className="flex-1 divide-y divide-line/70 overflow-y-auto">
        {activeTab === 'locked' ? (
          adminPresetOfferings.length > 0 ? (
            adminPresetOfferings.map((o) => {
              const id = courseIdentity(o);
              const adminRowKey = `admin-${id}`;
              const currentPickedKey = state.selectedKeys.find((k) => {
                const off = dataset.offerMap.get(k);
                return Boolean(off && courseIdentity(off) === id);
              });
              const currentOffer = currentPickedKey ? dataset.offerMap.get(currentPickedKey) ?? o : null;
              const isSwapped = Boolean(currentPickedKey && currentPickedKey !== o.offerKey);

              const paired = findPairedAdminCourse(dataset, state, o, currentOffer);
              const partnerCurrent = paired?.partnerCurrentOffering ?? null;
              const partnerIsSwapped = Boolean(
                paired && partnerCurrent && partnerCurrent.offerKey !== paired.partnerPreset.offerKey,
              );
              const selfIdx = currentPickedKey ? state.selectedKeys.indexOf(currentPickedKey) : -1;
              const partnerIdx = partnerCurrent
                ? state.selectedKeys.indexOf(partnerCurrent.offerKey)
                : -1;
              const selfShouldFollow = Boolean(
                paired &&
                  !paired.isMatched &&
                  partnerCurrent &&
                  ((!isSwapped && partnerIsSwapped) ||
                    (isSwapped && partnerIsSwapped && partnerIdx > selfIdx) ||
                    !currentOffer),
              );
              const syncTargetOffer =
                selfShouldFollow && partnerCurrent
                  ? findMatchingPartnerOffering(dataset, partnerCurrent, o)
                  : null;
              const syncRows = syncTargetOffer ? compactRows(syncTargetOffer.rows) : [];
              const syncSessions = syncRows.map(sessionParts);
              const syncConflicts =
                syncTargetOffer
                  ? findSessionConflicts(
                      pickedRows.filter((r) => r.offerKey !== currentOffer?.offerKey),
                      syncSessions,
                      {
                        offerKey: syncTargetOffer.offerKey,
                        code: syncTargetOffer.code,
                        name: syncTargetOffer.name,
                        block: syncTargetOffer.block,
                      },
                    )
                  : [];
              const syncTimeStr = syncRows.length
                ? [...new Set(syncRows.map((r) => formatPeriod(r)))].join(' / ')
                : '无固定';
              const syncClassCode = String(syncTargetOffer?.rows[0]?.classCode || '').trim();
              const selfKindLabel = paired && !paired.partnerIsPractice ? '实践' : '理论';
              const partnerClassCode = String(partnerCurrent?.rows[0]?.classCode || '').trim();
              const needsPartnerSync = Boolean(selfShouldFollow && syncTargetOffer);

              const siblingItem = adminCourseCandidate(dataset, state, o);
              const swapBasePicked = pickedRows.filter(
                (r) =>
                  r.offerKey !== currentOffer?.offerKey &&
                  r.offerKey !== paired?.partnerCurrentOffering?.offerKey,
              );
              const baseSiblingGroups = groupByOffer(
                siblingItem,
                swapBasePicked,
                mainCampus,
                lockedSet,
              );
              const enrichedSiblingGroups = paired
                ? baseSiblingGroups.map((g) => {
                    const candOffer = dataset.offerMap.get(g.offerKey);
                    const matched = candOffer
                      ? findMatchingPartnerOffering(dataset, candOffer, paired.partnerPreset)
                      : null;
                    if (!matched) return g;
                    const mRows = compactRows(matched.rows);
                    const mSessions = mRows.map(sessionParts);
                    const mLabel = paired.partnerIsPractice ? '实践' : '理论';
                    const pConflicts = findSessionConflicts(swapBasePicked, mSessions, {
                      offerKey: matched.offerKey,
                      code: matched.code,
                      name: matched.name,
                      block: matched.block,
                    });
                    return {
                      ...g,
                      partnerConflicts: pConflicts,
                      partnerLabel: mLabel,
                      partnerTime: compactPeriodText(mSessions),
                    };
                  })
                : baseSiblingGroups;
              const siblingGroups = enrichedSiblingGroups.filter((g) => {
                if (state.selectedKeys.includes(g.offerKey)) return true;
                if (hideConflicts && (g.conflicts.length > 0 || (g.partnerConflicts?.length ?? 0) > 0)) {
                  return false;
                }
                if (sameCampusOnly && g.isCrossCampus) return false;
                return true;
              });
              const canSwap = siblingGroups.length > 1;
              const isExpanded = expandedKey === adminRowKey;

              const displayOffer = currentOffer ?? o;
              const rows = compactRows(displayOffer.rows);
              const online = isOnlineRows(displayOffer.rows);
              const exam = examLabel({
                exam: displayOffer.exam,
                category: displayOffer.category,
                online,
              });
              const timeStr = currentOffer
                ? rows.length
                  ? [...new Set(rows.map((r) => formatPeriod(r)))].join(' / ')
                  : online
                    ? '线上'
                    : '无固定'
                : `${siblingGroups.length} 个同类班可选`;

              return (
                <div
                  key={o.offerKey}
                  className={isSwapped ? 'bg-brand-soft/30' : ''}
                >
                  <div className={`grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-xs`}>
                    <div
                      onClick={() => {
                        if (!canSwap) return;
                        setExpandedKey(isExpanded ? null : adminRowKey);
                        setFocusedTeacherKey(null);
                        setSportFilter('');
                        setTeacherDayFilter(0);
                      }}
                      className={`flex min-w-0 items-center gap-1.5 ${
                        canSwap ? 'cursor-pointer' : ''
                      }`}
                    >
                      {canSwap ? (
                        isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                        )
                      ) : (
                        <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate text-[13px] font-semibold text-ink">{o.name}</span>
                      <span className="tabular-nums shrink-0 text-[11px] text-muted">
                        {fmtCredit(o.credit)}分
                      </span>
                      {renderExamTag(exam)}
                    </div>

                    <div className="truncate font-medium text-ink">
                      {currentOffer ? (
                        currentOffer.teacher || '—'
                      ) : (
                        <span className="text-muted">已退选</span>
                      )}
                    </div>

                    <div className="tabular-nums truncate">
                      <span className={currentOffer ? 'text-brand' : 'text-muted'}>{timeStr}</span>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1.5">
                      {isSwapped ? (
                        <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                          已换班
                        </span>
                      ) : null}
                      {paired ? (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            needsPartnerSync
                              ? 'bg-warn-soft text-warn'
                              : 'bg-subtle text-muted'
                          }`}
                        >
                          {needsPartnerSync ? '待配对' : '配套'}
                        </span>
                      ) : null}
                      {currentOffer ? (
                        <>
                          {isSwapped ? (
                            <button
                              type="button"
                              onClick={() => onRestoreAdminPreset(o.offerKey)}
                              className="h-7 shrink-0 rounded-lg border border-line bg-surface px-2 text-xs font-medium text-muted transition hover:border-ink hover:text-ink cursor-pointer"
                            >
                              恢复原班
                            </button>
                          ) : null}
                          {canSwap ? (
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedKey(isExpanded ? null : adminRowKey);
                                setFocusedTeacherKey(null);
                                setSportFilter('');
                                setTeacherDayFilter(0);
                              }}
                              className={`${ROW_ACTION_BTN} cursor-pointer ${
                                isExpanded
                                  ? 'border-brand bg-brand-soft text-brand'
                                  : 'border-line bg-subtle text-ink hover:border-brand hover:text-brand'
                              }`}
                            >
                              {isExpanded ? '收起' : '换班'}
                            </button>
                          ) : null}
                        </>
                      ) : (
                        <>
                          {canSwap ? (
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedKey(isExpanded ? null : adminRowKey);
                                setFocusedTeacherKey(null);
                                setSportFilter('');
                                setTeacherDayFilter(0);
                              }}
                              className={`${ROW_ACTION_BTN} cursor-pointer ${
                                isExpanded
                                  ? 'border-brand bg-brand text-white'
                                  : 'border-brand bg-brand-soft text-brand hover:bg-brand hover:text-white'
                              }`}
                            >
                              {isExpanded ? '收起' : '换班'}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onRestoreAdminPreset(o.offerKey)}
                            className="h-7 shrink-0 rounded-lg border border-line bg-surface px-2 text-xs font-medium text-muted transition hover:border-ink hover:text-ink cursor-pointer"
                          >
                            恢复原班
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {needsPartnerSync && paired && syncTargetOffer ? (
                    <div
                      onMouseEnter={() => {
                        if (syncSessions.some((s) => s.weekday > 0)) {
                          onHoverPreview({
                            code: syncTargetOffer.code,
                            courseName: syncTargetOffer.name,
                            block: syncTargetOffer.block,
                            name: syncTargetOffer.name,
                            teacher: syncTargetOffer.teacher,
                            sessions: syncSessions,
                            excludeOfferKeys: currentOffer ? [currentOffer.offerKey] : undefined,
                          });
                        }
                      }}
                      onMouseLeave={() => onHoverPreview(null)}
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/50 bg-brand-soft/45 px-4 py-2 text-xs"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-brand">同班{selfKindLabel}</span>
                        <span className="font-medium text-ink">
                          {syncTargetOffer.teacher || '—'}
                          {syncClassCode ? `（${syncClassCode}）` : ''}
                        </span>
                        <span className="tabular-nums text-brand">{syncTimeStr}</span>
                        {syncConflicts.length > 0 ? (
                          <span
                            title={`与 ${syncConflicts.join('、')} 冲突`}
                            className="rounded bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger"
                          >
                            撞课
                          </span>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onSelectAdminPartner(syncTargetOffer.offerKey, syncTargetOffer.rows[0]?.id)
                        }
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover cursor-pointer"
                      >
                        {currentOffer ? '切换同班' : '选同班'}
                      </button>
                    </div>
                  ) : null}

                  {isExpanded && paired && paired.isMatched && paired.partnerCurrentOffering ? (
                    <div className="flex items-center gap-1.5 border-t border-line/60 bg-subtle/35 px-4 py-1.5 text-[11px] text-muted">
                      <Check className="h-3 w-3 text-brand" />
                      <span>
                        已与《{paired.partnerCurrentOffering.name}》同班
                        {partnerClassCode ? `（${partnerClassCode} · ${paired.partnerCurrentOffering.teacher}）` : ''}
                      </span>
                    </div>
                  ) : null}

                  {isExpanded && canSwap && siblingItem
                    ? renderExpandedPicker(siblingItem, siblingGroups, {
                        swapOnly: true,
                        excludeOfferKeys: [
                          ...(currentOffer ? [currentOffer.offerKey] : []),
                          ...(paired?.partnerCurrentOffering
                            ? [paired.partnerCurrentOffering.offerKey]
                            : []),
                        ],
                      })
                    : null}
                </div>
              );
            })
          ) : (
            <div className="py-12 text-center text-xs text-muted">无行政预选课</div>
          )
        ) : activeTab === 'open' ? (
          candidates.length > 0 ? (
            <>
              {candidates.slice(0, round2ExtraLimit).map((item) => renderCourseRow(item, true))}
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
            {candidates.slice(0, listLimit).map((item) => renderCourseRow(item))}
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

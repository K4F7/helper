import { Check, ChevronDown, ChevronRight, Lock, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { blockTitle, examLabel, isOnlineRows } from '@/domain/classification';
import { compactRows, formatPeriod } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import {
  blockCandidates,
  directSelectCandidate,
  EMPTY_FILTERS,
  findSessionConflicts,
  primaryCampusForState,
  selectedOfferings,
  selectedRows,
  selectedStats,
} from '@/domain/selector';
import type { CandidateItem, IndexedDataset, SessionPart, UserState } from '@/domain/types';
import { Input } from './ui/input';

export interface TimetablePreview {
  readonly name: string;
  readonly teacher: string;
  readonly sessions: readonly SessionPart[];
}

interface CourseCatalogProps {
  dataset: IndexedDataset;
  state: UserState;
  activeTab: string;
  searchQuery: string;
  onTabChange: (tab: string) => void;
  onSearchChange: (q: string) => void;
  onSelectKey: (offerKey: string, rowId?: string | number) => void;
  onAddKey: (offerKey: string) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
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
}

const LOCKED_TAB = '__locked__';

function groupByOffer(
  sessions: readonly SessionPart[],
  pickedRows: ReturnType<typeof selectedRows>,
  mainCampus: string,
): GroupedOfferRow[] {
  const map = new Map<
    string,
    { offerKey: string; teacher: string; option: string; campus: string; sessions: SessionPart[] }
  >();
  for (const s of sessions) {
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
    conflicts: findSessionConflicts(pickedRows, g.sessions, g.offerKey),
    isCrossCampus: Boolean(mainCampus && g.campus && g.campus !== mainCampus),
  }));
}

function compactPeriodText(sessions: readonly SessionPart[]): string {
  return sessions
    .map((s) => `${s.period.replace(/节\]$/, ']')} ${s.weeks.replace(/周$/, 'w')}`)
    .join(' / ');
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

export function CourseCatalog({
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
  onHoverPreview,
}: CourseCatalogProps) {
  const [hideConflicts, setHideConflicts] = useState(false);
  const [sameCampusOnly, setSameCampusOnly] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const lockedSet = useMemo(() => new Set(state.lockedKeys), [state.lockedKeys]);
  const pickedRows = useMemo(() => selectedRows(dataset, state), [dataset, state]);
  const mainCampus = useMemo(() => primaryCampusForState(dataset, state), [dataset, state]);
  const remainingCredits = Math.max(0, (state.creditLimit || 30) - stats.credits);

  const lockedOfferings = useMemo(() => {
    const off = selectedOfferings(dataset, state).filter((o) => lockedSet.has(o.offerKey));
    const seen = new Set<string>();
    return off.filter((o) => {
      const id = `${o.code}|${o.name}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [dataset, lockedSet, state]);

  const categoryTabs = useMemo(() => {
    const off = selectedOfferings(dataset, state);
    return dataset.blocks
      .filter((b) => b !== '必修课')
      .map((block) => {
        const candidates = blockCandidates(dataset, state, block, '', EMPTY_FILTERS);
        const pickedInBlock = off.filter((o) => o.block === block && !lockedSet.has(o.offerKey));
        const seen = new Set<string>();
        let credits = 0;
        for (const o of pickedInBlock) {
          const id = `${o.code}|${o.name}`;
          if (seen.has(id)) continue;
          seen.add(id);
          credits += o.credit;
        }
        return { block, count: candidates.length, pickedCredits: credits };
      })
      .filter((t) => t.count > 0 || t.pickedCredits > 0);
  }, [dataset, lockedSet, state]);

  const resolvedTab = useMemo(() => {
    if (activeTab === LOCKED_TAB) return LOCKED_TAB;
    if (categoryTabs.some((t) => t.block === activeTab)) return activeTab;
    return categoryTabs[0]?.block ?? LOCKED_TAB;
  }, [activeTab, categoryTabs]);

  const candidates = useMemo(() => {
    if (resolvedTab === LOCKED_TAB) return [];
    return blockCandidates(dataset, state, resolvedTab, searchQuery, EMPTY_FILTERS);
  }, [dataset, resolvedTab, searchQuery, state]);

  const renderCourseRow = (item: CandidateItem) => {
    const rowIdKey = `${item.kind}-${item.key}`;
    const isDirect = directSelectCandidate(item);
    const exam = examLabel(item);
    const allGroups = groupByOffer(item.sessions, pickedRows, mainCampus);
    const visibleGroups = allGroups.filter((g) => {
      const isPicked = state.selectedKeys.includes(g.offerKey);
      if (isPicked) return true;
      if (hideConflicts && g.conflicts.length > 0) return false;
      if (sameCampusOnly && g.isCrossCampus) return false;
      return true;
    });

    if (allGroups.length > 0 && visibleGroups.length === 0) return null;

    const pickedGroup = visibleGroups.find((g) => state.selectedKeys.includes(g.offerKey));
    const alreadySelected = Boolean(pickedGroup || item.selected || item.added);
    const exceedsCap = !alreadySelected && item.credit > remainingCredits;

    // Case A: Single teaching class or direct online course -> clean 1-line direct selection!
    if (item.kind === 'general' || isDirect || visibleGroups.length <= 1) {
      const single = visibleGroups[0];
      const hasConflict = Boolean(single && !alreadySelected && single.conflicts.length > 0);
      const isLocked = Boolean(single && lockedSet.has(single.offerKey));
      const teacherText = single
        ? single.option
          ? `${single.teacher} · ${single.option}`
          : single.teacher
        : item.teacher;
      const timeText = single ? compactPeriodText(single.sessions) : '线上';
      const placeTooltip = single
        ? [...new Set(single.sessions.map((s) => s.place).filter(Boolean))].join('；')
        : '';

      return (
        <div
          key={rowIdKey}
          title={placeTooltip || undefined}
          onMouseEnter={() => {
            if (single) {
              onHoverPreview({
                name: single.option ? `${item.name} · ${single.option}` : item.name,
                teacher: single.teacher,
                sessions: single.sessions,
              });
            }
          }}
          onMouseLeave={() => onHoverPreview(null)}
          className={`grid grid-cols-[minmax(160px,1.2fr)_110px_minmax(130px,1fr)_auto] items-center gap-3 px-4 py-2.5 text-xs transition ${
            alreadySelected
              ? 'bg-brand-soft/45'
              : hasConflict
                ? 'bg-danger-soft/15 hover:bg-danger-soft/25'
                : 'hover:bg-subtle/60'
          }`}
        >
          {/* Course + Credit + Exam */}
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-semibold text-ink">{item.name}</span>
            <span className="tabular-nums shrink-0 text-[11px] text-muted">
              {fmtCredit(item.credit)}分
            </span>
            {renderExamTag(exam)}
          </div>

          {/* Teacher */}
          <div className="truncate font-medium text-ink">{teacherText}</div>

          {/* Time */}
          <div className="tabular-nums truncate text-brand">{timeText}</div>

          {/* Status + Action */}
          <div className="flex shrink-0 items-center justify-end gap-2">
            {single?.isCrossCampus ? (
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
              <Lock className="h-3.5 w-3.5 text-muted" />
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (item.kind === 'general') {
                    if (item.added) onRemoveMooc(item.key);
                    else onAddMooc(item.key);
                  } else if (isDirect) {
                    if (item.selected) onRemoveKey(item.key);
                    else onAddKey(item.key);
                  } else if (single) {
                    if (alreadySelected) onRemoveKey(single.offerKey);
                    else onSelectKey(single.offerKey, single.sessions[0]?.rowId);
                  }
                }}
                className={`h-7 min-w-[52px] rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer ${
                  alreadySelected
                    ? 'border-brand bg-brand text-white hover:bg-brand-hover'
                    : hasConflict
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

    // Case B: Multiple teaching classes -> collapsed 1-line summary, click to expand!
    const isExpanded = expandedKey === rowIdKey;
    const freeCount = visibleGroups.filter((g) => g.conflicts.length === 0).length;

    return (
      <div key={rowIdKey} className={alreadySelected ? 'bg-brand-soft/35' : ''}>
        <button
          type="button"
          onClick={() => setExpandedKey(isExpanded ? null : rowIdKey)}
          className="grid w-full grid-cols-[minmax(160px,1.2fr)_110px_minmax(130px,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left text-xs transition hover:bg-subtle/60 cursor-pointer"
        >
          {/* Course + Credit + Exam */}
          <div className="flex min-w-0 items-center gap-1.5">
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
            )}
            <span className="truncate text-[13px] font-semibold text-ink">{item.name}</span>
            <span className="tabular-nums shrink-0 text-[11px] text-muted">
              {fmtCredit(item.credit)}分
            </span>
            {renderExamTag(exam)}
          </div>

          {/* Summary teacher or picked teacher */}
          <div className="truncate text-ink">
            {pickedGroup ? (
              <span className="font-semibold text-brand">{pickedGroup.teacher}</span>
            ) : (
              <span className="text-muted">{visibleGroups.length} 个班</span>
            )}
          </div>

          {/* Summary time or availability */}
          <div className="tabular-nums truncate">
            {pickedGroup ? (
              <span className="font-medium text-brand">{compactPeriodText(pickedGroup.sessions)}</span>
            ) : freeCount > 0 ? (
              <span className="text-muted">{freeCount} 个无冲突</span>
            ) : (
              <span className="text-danger">均冲突</span>
            )}
          </div>

          {/* Right status */}
          <div className="flex shrink-0 items-center justify-end gap-2">
            {exceedsCap ? <span className="text-[11px] font-medium text-danger">超限</span> : null}
            {pickedGroup ? (
              <span className="inline-flex h-7 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-semibold text-white">
                <Check className="h-3 w-3" />
                已选
              </span>
            ) : (
              <span className="inline-flex h-7 items-center rounded-lg border border-line bg-subtle px-2.5 text-xs font-medium text-muted">
                {isExpanded ? '收起' : '展开'}
              </span>
            )}
          </div>
        </button>

        {/* Expanded teaching classes (clean compact sub-rows) */}
        {isExpanded ? (
          <div className="border-t border-line/60 bg-subtle/40 px-4 py-1.5">
            <div className="divide-y divide-line/50 rounded-lg border border-line/80 bg-surface">
              {visibleGroups.map((g) => {
                const isPicked = state.selectedKeys.includes(g.offerKey);
                const isLocked = lockedSet.has(g.offerKey);
                const hasConflict = !isPicked && g.conflicts.length > 0;
                const placeTooltip = [...new Set(g.sessions.map((s) => s.place).filter(Boolean))].join('；');

                return (
                  <div
                    key={g.offerKey}
                    title={placeTooltip || undefined}
                    onMouseEnter={() =>
                      onHoverPreview({
                        name: g.option ? `${item.name} · ${g.option}` : item.name,
                        teacher: g.teacher,
                        sessions: g.sessions,
                      })
                    }
                    onMouseLeave={() => onHoverPreview(null)}
                    className={`grid grid-cols-[140px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-xs transition ${
                      isPicked
                        ? 'bg-brand-soft/60'
                        : hasConflict
                          ? 'bg-danger-soft/15 hover:bg-danger-soft/30'
                          : 'hover:bg-subtle/60'
                    }`}
                  >
                    {/* Teacher (+ PE option) */}
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-semibold text-ink">{g.teacher}</span>
                      {g.option ? (
                        <span className="shrink-0 rounded bg-brand-soft px-1 py-px text-[10px] font-semibold text-brand">
                          {g.option}
                        </span>
                      ) : null}
                    </div>

                    {/* Time */}
                    <div className="tabular-nums truncate font-medium text-brand">
                      {compactPeriodText(g.sessions)}
                    </div>

                    {/* Conflict + Pick */}
                    <div className="flex shrink-0 items-center gap-2">
                      {g.isCrossCampus ? (
                        <span className="text-[11px] font-medium text-warn">跨校区</span>
                      ) : null}
                      {hasConflict ? (
                        <span
                          title={`与 ${g.conflicts.join('、')} 冲突`}
                          className="text-[11px] font-semibold text-danger"
                        >
                          撞课
                        </span>
                      ) : null}
                      {isLocked ? (
                        <Lock className="h-3.5 w-3.5 text-muted" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (isPicked) onRemoveKey(g.offerKey);
                            else onSelectKey(g.offerKey, g.sessions[0]?.rowId);
                          }}
                          className={`h-6 rounded-md border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                            isPicked
                              ? 'border-brand bg-brand text-white hover:bg-brand-hover'
                              : hasConflict
                                ? 'border-danger-border bg-surface text-danger hover:bg-danger-soft'
                                : 'border-brand/50 bg-surface text-brand hover:bg-brand hover:text-white'
                          }`}
                        >
                          {isPicked ? '已选' : '选定'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs lg:h-[calc(100vh-64px)]">
      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-line bg-subtle/60 px-3 py-2">
        <button
          type="button"
          onClick={() => {
            setExpandedKey(null);
            onTabChange(LOCKED_TAB);
          }}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
            resolvedTab === LOCKED_TAB
              ? 'border-ink bg-ink text-white'
              : 'border-line bg-surface text-ink hover:border-line-strong'
          }`}
        >
          <Lock className="h-3 w-3" />
          行政预选
          <span className="tabular-nums opacity-75">{fmtCredit(stats.lockedCredits)}分</span>
        </button>

        <span className="mx-0.5 h-4 w-px shrink-0 bg-line-strong" />

        {categoryTabs.map((t) => {
          const active = resolvedTab === t.block;
          return (
            <button
              key={t.block}
              type="button"
              onClick={() => {
                setExpandedKey(null);
                onTabChange(t.block);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                active
                  ? 'border-brand bg-brand text-white'
                  : 'border-line bg-surface text-ink hover:border-brand/60'
              }`}
            >
              <span>{blockTitle(t.block)}</span>
              {t.pickedCredits > 0 ? (
                <span
                  className={`tabular-nums rounded-full px-1.5 py-px text-[10px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-brand-soft text-brand'
                  }`}
                >
                  +{fmtCredit(t.pickedCredits)}
                </span>
              ) : (
                <span className={`tabular-nums text-[11px] ${active ? 'text-white/75' : 'text-muted'}`}>
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      {resolvedTab !== LOCKED_TAB ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
            <Input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="搜课程 / 老师"
              className="pl-8"
            />
          </div>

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
        </div>
      ) : null}

      {/* Clean column header for quick visual anchoring */}
      <div className="grid grid-cols-[minmax(160px,1.2fr)_110px_minmax(130px,1fr)_auto] items-center gap-3 border-b border-line bg-subtle/40 px-4 py-1.5 text-[11px] font-medium text-muted">
        <span>课程</span>
        <span>教师</span>
        <span>时间</span>
        <span className="min-w-[52px] text-right">状态</span>
      </div>

      {/* Scrollable Clean 1-line List */}
      <div className="flex-1 divide-y divide-line/70 overflow-y-auto">
        {resolvedTab === LOCKED_TAB ? (
          lockedOfferings.length > 0 ? (
            lockedOfferings.map((o) => {
              const rows = compactRows(pickedRows.filter((r) => r.offerKey === o.offerKey));
              const online = isOnlineRows(o.rows);
              const exam = examLabel({ exam: o.exam, category: o.category, online });
              const timeStr = rows.length
                ? rows
                    .map((r) => `${formatPeriod(r).replace(/节\]$/, ']')} ${r.weeksRaw ? `${r.weeksRaw}w` : ''}`)
                    .join(' / ')
                : online
                  ? '线上'
                  : '无固定';
              return (
                <div
                  key={o.offerKey}
                  className="grid grid-cols-[minmax(160px,1.2fr)_110px_minmax(130px,1fr)_auto] items-center gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[13px] font-semibold text-ink">{o.name}</span>
                    <span className="tabular-nums shrink-0 text-[11px] text-muted">
                      {fmtCredit(o.credit)}分
                    </span>
                    {renderExamTag(exam)}
                  </div>
                  <div className="truncate font-medium text-ink">{o.teacher || '—'}</div>
                  <div className="tabular-nums truncate text-brand">{timeStr}</div>
                  <div className="flex min-w-[52px] justify-end">
                    <Lock className="h-3.5 w-3.5 text-muted" />
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-12 text-center text-xs text-muted">无行政预选课</div>
          )
        ) : candidates.length > 0 ? (
          candidates.slice(0, 150).map(renderCourseRow)
        ) : (
          <div className="py-12 text-center text-xs text-muted">无匹配课程</div>
        )}
      </div>
    </section>
  );
}

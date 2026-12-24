import { Lock, Search } from 'lucide-react';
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
import { Badge } from './ui/badge';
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
  const map = new Map<string, { offerKey: string; teacher: string; option: string; campus: string; sessions: SessionPart[] }>();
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

  return [...map.values()].map((g) => {
    const conflicts = findSessionConflicts(pickedRows, g.sessions, g.offerKey);
    const isCrossCampus = Boolean(mainCampus && g.campus && g.campus !== mainCampus);
    return {
      ...g,
      conflicts,
      isCrossCampus,
    };
  });
}

function renderExamBadge(exam: string) {
  if (exam === '考试') {
    return (
      <span className="shrink-0 rounded border border-warn-border bg-warn-soft px-1.5 py-0.5 text-[11px] font-semibold text-warn">
        考试
      </span>
    );
  }
  if (exam === '考查') {
    return (
      <span className="shrink-0 rounded border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[11px] font-semibold text-brand">
        考查
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded border border-line bg-subtle px-1.5 py-0.5 text-[11px] text-muted">
      考核未标
    </span>
  );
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

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const lockedSet = useMemo(() => new Set(state.lockedKeys), [state.lockedKeys]);
  const pickedRows = useMemo(() => selectedRows(dataset, state), [dataset, state]);
  const mainCampus = useMemo(() => primaryCampusForState(dataset, state), [dataset, state]);

  const remainingCredits = Math.max(0, (state.creditLimit || 30) - stats.credits);

  // Locked admin preset courses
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

  // Elective / selectable category tabs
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
        return {
          block,
          count: candidates.length,
          pickedCredits: credits,
        };
      })
      .filter((t) => t.count > 0 || t.pickedCredits > 0);
  }, [dataset, lockedSet, state]);

  // Resolve effective active tab
  const resolvedTab = useMemo(() => {
    if (activeTab === LOCKED_TAB) return LOCKED_TAB;
    if (categoryTabs.some((t) => t.block === activeTab)) return activeTab;
    return categoryTabs[0]?.block ?? LOCKED_TAB;
  }, [activeTab, categoryTabs]);

  const candidates = useMemo(() => {
    if (resolvedTab === LOCKED_TAB) return [];
    return blockCandidates(dataset, state, resolvedTab, searchQuery, EMPTY_FILTERS);
  }, [dataset, resolvedTab, searchQuery, state]);

  const renderCandidateCourse = (item: CandidateItem) => {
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

    const alreadySelectedCourse = Boolean(item.selected || item.added);
    const exceedsCap = !alreadySelectedCourse && item.credit > remainingCredits;

    return (
      <article
        key={`${item.kind}-${item.key}`}
        className={`overflow-hidden rounded-xl border bg-surface transition ${
          alreadySelectedCourse ? 'border-brand-border' : 'border-line'
        }`}
      >
        {/* Course header: Course Name + Credit + Exam Type */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-subtle/50 px-3.5 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-ink">{item.name}</h3>
            <span className="tabular-nums rounded bg-surface px-1.5 py-0.5 text-xs font-semibold text-brand border border-line">
              {fmtCredit(item.credit)} 学分
            </span>
            {renderExamBadge(exam)}
            {exceedsCap ? (
              <Badge variant="danger">选后超上限</Badge>
            ) : null}
          </div>

          {item.kind === 'general' || isDirect ? (
            <button
              type="button"
              onClick={() => {
                if (item.kind === 'general') {
                  if (item.added) onRemoveMooc(item.key);
                  else onAddMooc(item.key);
                } else if (item.selected) {
                  onRemoveKey(item.key);
                } else {
                  onAddKey(item.key);
                }
              }}
              className={`rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer ${
                alreadySelectedCourse
                  ? 'border-danger-border bg-surface text-danger hover:bg-danger-soft'
                  : 'border-brand bg-brand text-white hover:bg-brand-hover'
              }`}
            >
              {alreadySelectedCourse ? '退选' : '选课'}
            </button>
          ) : null}
        </div>

        {/* Teaching-class rows: Teacher | Time | Conflict Status | Action */}
        {visibleGroups.length > 0 ? (
          <div className="divide-y divide-line/60">
            {visibleGroups.map((g) => {
              const isPicked = state.selectedKeys.includes(g.offerKey);
              const isLocked = lockedSet.has(g.offerKey);
              const hasConflict = !isPicked && g.conflicts.length > 0;

              return (
                <div
                  key={g.offerKey}
                  onMouseEnter={() =>
                    onHoverPreview({
                      name: g.option ? `${item.name} · ${g.option}` : item.name,
                      teacher: g.teacher,
                      sessions: g.sessions,
                    })
                  }
                  onMouseLeave={() => onHoverPreview(null)}
                  className={`grid grid-cols-1 items-center gap-2 px-3.5 py-2 text-xs transition sm:grid-cols-[150px_minmax(0,1fr)_auto] ${
                    isPicked
                      ? 'bg-brand-soft/60'
                      : hasConflict
                        ? 'bg-danger-soft/20 hover:bg-danger-soft/35'
                        : 'hover:bg-subtle/60'
                  }`}
                >
                  {/* Column 1: Teacher (+ PE option) */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate text-[13px] font-bold text-ink">{g.teacher}</span>
                    {g.option ? (
                      <span className="shrink-0 rounded bg-brand-soft px-1.5 py-px text-[11px] font-semibold text-brand">
                        {g.option}
                      </span>
                    ) : null}
                  </div>

                  {/* Column 2: Time (+ subtle campus/place) */}
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {g.sessions.map((s, idx) => (
                        <span key={`${s.period}-${idx}`} className="tabular-nums text-xs">
                          <strong className="font-semibold text-brand">{s.period}</strong>
                          <span className="ml-1 text-ink">{s.weeks}</span>
                          {s.place ? (
                            <span className="ml-1.5 text-[11px] text-muted">{s.place}</span>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Column 3: Conflict status + Action */}
                  <div className="flex shrink-0 items-center justify-end gap-2">
                    {g.isCrossCampus ? <Badge variant="warn">跨校区</Badge> : null}
                    {hasConflict ? (
                      <Badge variant="danger" title={`与 ${g.conflicts.join('、')} 冲突`}>
                        撞 · {g.conflicts[0]}
                      </Badge>
                    ) : null}

                    {isLocked ? (
                      <Badge variant="neutral">
                        <Lock className="h-3 w-3" />
                        预选
                      </Badge>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (isPicked) onRemoveKey(g.offerKey);
                          else onSelectKey(g.offerKey, g.sessions[0]?.rowId);
                        }}
                        className={`rounded-lg border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                          isPicked
                            ? 'border-brand bg-brand text-white hover:bg-brand-hover'
                            : hasConflict
                              ? 'border-danger-border bg-surface text-danger hover:bg-danger-soft'
                              : 'border-brand/50 bg-surface text-brand hover:bg-brand hover:text-white'
                        }`}
                      >
                        {isPicked ? '已选' : '选课'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <span className="font-semibold text-ink">{item.teacher}</span>
            <span className="text-muted">线上 / 无固定节次</span>
          </div>
        )}
      </article>
    );
  };

  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs lg:h-[calc(100vh-64px)]">
      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-line bg-subtle/60 px-3 py-2">
        <button
          type="button"
          onClick={() => onTabChange(LOCKED_TAB)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            resolvedTab === LOCKED_TAB
              ? 'border-ink bg-ink text-white'
              : 'border-line bg-surface text-ink hover:border-line-strong'
          }`}
        >
          <Lock className="h-3 w-3" />
          行政预选
          <span className="tabular-nums opacity-80">{fmtCredit(stats.lockedCredits)}分</span>
        </button>

        <span className="mx-0.5 h-4 w-px shrink-0 bg-line-strong" />

        {categoryTabs.map((t) => {
          const active = resolvedTab === t.block;
          return (
            <button
              key={t.block}
              type="button"
              onClick={() => onTabChange(t.block)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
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
                  +{fmtCredit(t.pickedCredits)}分
                </span>
              ) : (
                <span className={`tabular-nums text-[11px] ${active ? 'text-white/80' : 'text-muted'}`}>
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar (only for selectable tabs) */}
      {resolvedTab !== LOCKED_TAB ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2">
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
                只看{mainCampus}
              </label>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Main Scrollable Course List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {resolvedTab === LOCKED_TAB ? (
          lockedOfferings.length > 0 ? (
            <div className="space-y-2">
              {lockedOfferings.map((o) => {
                const rows = compactRows(
                  pickedRows.filter((r) => r.offerKey === o.offerKey),
                );
                const online = isOnlineRows(o.rows);
                const exam = examLabel({ exam: o.exam, category: o.category, online });
                return (
                  <div
                    key={o.offerKey}
                    className="grid grid-cols-1 items-center gap-2 rounded-xl border border-line bg-subtle/40 px-3.5 py-2.5 text-xs sm:grid-cols-[minmax(180px,1.2fr)_110px_70px_minmax(180px,1.2fr)_auto]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-bold text-ink">{o.name}</div>
                      <div className="tabular-nums text-[11px] text-muted">
                        {fmtCredit(o.credit)} 学分
                      </div>
                    </div>

                    <div className="truncate font-semibold text-ink">{o.teacher || '—'}</div>

                    <div>{renderExamBadge(exam)}</div>

                    <div className="space-y-0.5">
                      {rows.length ? (
                        rows.map((r) => (
                          <div key={r.id} className="tabular-nums text-xs">
                            <span className="font-semibold text-brand">{formatPeriod(r)}</span>
                            <span className="ml-1 text-muted">{r.weeksRaw ? `${r.weeksRaw}周` : ''}</span>
                          </div>
                        ))
                      ) : (
                        <span className="text-muted">{online ? '线上' : '无固定节次'}</span>
                      )}
                    </div>

                    <Badge variant="neutral" className="justify-self-end">
                      <Lock className="h-3 w-3" />
                      已锁定
                    </Badge>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-muted">无行政预选课</div>
          )
        ) : candidates.length > 0 ? (
          candidates.slice(0, 120).map(renderCandidateCourse)
        ) : (
          <div className="py-10 text-center text-xs text-muted">无匹配课程</div>
        )}
      </div>
    </section>
  );
}

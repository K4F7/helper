import { ArrowLeft, Check, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { blockTitle, deliveryLabel, generalBlock } from '@/domain/classification';
import { fmtCredit, uniq } from '@/domain/format';
import {
  blockCandidates,
  directSelectCandidate,
  pendingCourseGroups,
  selectedGeneral,
  selectedOfferings,
  selectedStats,
} from '@/domain/selector';
import type {
  CandidateFilters,
  CandidateItem,
  IndexedDataset,
  SessionPart,
  UserState,
} from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';

export interface TimetablePreview {
  readonly name: string;
  readonly teacher: string;
  readonly sessions: readonly SessionPart[];
}

interface SidebarProps {
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  searchQuery: string;
  activeBlock: string;
  activeBlockQuery: string;
  onSelectBlock: (block: string, query?: string) => void;
  onFiltersChange: (next: CandidateFilters) => void;
  onSetCreditLimit: (limit: number) => void;
  onSetBlockReq: (block: string, req: number) => void;
  onAddKey: (offerKey: string) => void;
  onSelectKey: (offerKey: string, rowId?: string | number) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddPendingCourse: (offerKey: string) => void;
  onRemovePendingCourse: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onDelDone: (id: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

interface GroupedTeacherClass {
  readonly offerKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly sessions: SessionPart[];
}

function groupSessionsByTeacher(sessions: readonly SessionPart[]): GroupedTeacherClass[] {
  const map = new Map<string, GroupedTeacherClass>();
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
        sessions: [s],
      });
    }
  }
  return [...map.values()];
}

export function Sidebar({
  dataset,
  state,
  filters,
  searchQuery,
  activeBlock,
  activeBlockQuery,
  onSelectBlock,
  onFiltersChange,
  onSetCreditLimit,
  onSetBlockReq,
  onAddKey,
  onSelectKey,
  onRemoveKey,
  onAddPendingCourse,
  onRemovePendingCourse,
  onAddMooc,
  onRemoveMooc,
  onDelDone,
  onHoverPreview,
}: SidebarProps) {
  const [dayFilter, setDayFilter] = useState(0);
  const [periodFilter, setPeriodFilter] = useState(0);
  const [localQuery, setLocalQuery] = useState(activeBlockQuery);

  const [prevKey, setPrevKey] = useState(`${activeBlock}|${activeBlockQuery}`);
  const currentKey = `${activeBlock}|${activeBlockQuery}`;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    setLocalQuery(activeBlockQuery);
    setDayFilter(0);
    setPeriodFilter(0);
  }

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const off = useMemo(() => selectedOfferings(dataset, state), [dataset, state]);
  const mo = useMemo(() => selectedGeneral(dataset, state), [dataset, state]);
  const pendingGroups = useMemo(() => pendingCourseGroups(dataset, state), [dataset, state]);

  const blockSummaries = useMemo(() => {
    const pendingByBlock = new Map<string, number>();
    for (const g of pendingGroups) {
      pendingByBlock.set(g.block, (pendingByBlock.get(g.block) ?? 0) + 1);
    }

    return dataset.blocks
      .map((block) => {
        const candidates = blockCandidates(dataset, state, block, searchQuery, filters);
        const done = state.done.filter((x) => x.block === block);
        const doneCredit = done.reduce((sum, x) => sum + Number(x.credit || 0), 0);

        const picked = [
          ...off
            .filter((o) => o.block === block)
            .map((o) => ({
              kind: 'course' as const,
              key: o.offerKey,
              code: o.code,
              name: o.name,
              credit: o.credit,
              teacher: o.teacher || '—',
              times: uniq(o.times).slice(0, 2).join(' / '),
            })),
          ...mo
            .filter((g) => generalBlock(g) === block)
            .map((g) => ({
              kind: 'general' as const,
              key: g.gid,
              code: g.code,
              name: g.name,
              credit: g.credit,
              teacher: g.owner || '网课',
              times: '线上',
            })),
        ];

        const seen = new Set<string>();
        let pickedCredit = 0;
        for (const p of picked) {
          const id = `${p.kind}|${p.code || p.key}|${p.name}`;
          if (seen.has(id)) continue;
          seen.add(id);
          pickedCredit += Number(p.credit) || 0;
        }

        const req = Number(state.req[block] || 0);
        const total = doneCredit + pickedCredit;
        const miss = Math.max(0, req - total);
        const pct = req ? Math.min(100, Math.round((total / req) * 100)) : 0;
        const pendingCount = pendingByBlock.get(block) ?? 0;

        return {
          block,
          candidatesCount: candidates.length,
          done,
          doneCredit,
          picked,
          pickedCredit,
          req,
          total,
          miss,
          pct,
          pendingCount,
          satisfied: req > 0 && miss === 0,
        };
      })
      .filter((b) => b.candidatesCount > 0 || b.done.length > 0 || b.picked.length > 0 || b.req > 0)
      .sort((a, b) => {
        // Put blocks needing action first: credit deficit -> pending choices -> has picked/req -> rest
        const score = (x: { miss: number; pendingCount: number; req: number; picked: unknown[] }) => {
          if (x.miss > 0) return 0;
          if (x.pendingCount > 0) return 1;
          if (x.req > 0 || x.picked.length > 0) return 2;
          return 3;
        };
        return score(a) - score(b);
      });
  }, [dataset, filters, mo, off, pendingGroups, searchQuery, state]);

  const deficitBlocks = useMemo(
    () => blockSummaries.filter((b) => b.miss > 0 || b.pendingCount > 0),
    [blockSummaries],
  );

  const activeBlockSummary = useMemo(
    () => blockSummaries.find((b) => b.block === activeBlock) ?? null,
    [activeBlock, blockSummaries],
  );

  const activeCandidates = useMemo(() => {
    if (!activeBlock) return [];
    const list = blockCandidates(dataset, state, activeBlock, localQuery || searchQuery, filters);
    if (!dayFilter && !periodFilter) return list;
    return list.filter((item) =>
      item.sessions.some(
        (s) =>
          (!dayFilter || s.weekday === dayFilter) &&
          (!periodFilter ||
            (s.start > 0 && s.end > 0 && periodFilter >= s.start && periodFilter <= s.end)),
      ),
    );
  }, [activeBlock, dataset, dayFilter, filters, localQuery, periodFilter, searchQuery, state]);

  const limit = state.creditLimit || 30;
  const overLimit = limit > 0 && stats.credits > limit;
  const remaining = Math.max(0, limit - stats.credits);
  const limitPct = limit > 0 ? Math.min(100, Math.round((stats.credits / limit) * 100)) : 0;

  const renderCandidateCard = (item: CandidateItem) => {
    const isDirect = directSelectCandidate(item);
    const teacherGroups = groupSessionsByTeacher(item.sessions);

    let actionLabel = '全铺待排';
    let actionVariant: 'primary' | 'danger' | 'default' = 'default';
    let onAction = () => onAddPendingCourse(item.key);

    if (item.kind === 'course') {
      if (isDirect) {
        if (item.selected) {
          actionLabel = '移除';
          actionVariant = 'danger';
          onAction = () => onRemoveKey(item.key);
        } else {
          actionLabel = '加入';
          actionVariant = 'primary';
          onAction = () => onAddKey(item.key);
        }
      } else if (item.pending) {
        actionLabel = '取消待排';
        actionVariant = 'danger';
        onAction = () => onRemovePendingCourse(item.key);
      } else if (item.selected) {
        actionLabel = '换时间';
        actionVariant = 'default';
        onAction = () => onAddPendingCourse(item.key);
      }
    } else if (item.added) {
      actionLabel = '移除';
      actionVariant = 'danger';
      onAction = () => onRemoveMooc(item.key);
    } else {
      actionLabel = '加入';
      actionVariant = 'primary';
      onAction = () => onAddMooc(item.key);
    }

    const highlighted = item.added || item.pending || item.selected;

    return (
      <article
        key={`${item.kind}-${item.key}`}
        onMouseEnter={() => {
          if (item.kind === 'course') {
            onHoverPreview({
              name: item.name,
              teacher: item.teacher,
              sessions: item.sessions,
            });
          }
        }}
        onMouseLeave={() => onHoverPreview(null)}
        className={`rounded-lg border border-l-[3px] p-2.5 text-xs transition ${
          highlighted
            ? 'border-brand-border bg-brand-soft/40'
            : 'border-line bg-surface hover:border-line-strong'
        } ${item.online ? 'border-l-indigo-500' : 'border-l-brand'}`}
      >
        {/* Level 1: Course Name + Credit + Action */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-bold leading-snug text-ink">{item.name}</span>
              <span className="tabular-nums rounded bg-subtle px-1.5 py-px text-[11px] font-semibold text-brand">
                {fmtCredit(item.credit)}分
              </span>
              {item.pending ? <Badge variant="pending">待排</Badge> : null}
              {item.selected || item.added ? <Badge variant="brand">已选</Badge> : null}
            </div>
          </div>

          <Button size="sm" variant={actionVariant} className="h-6 shrink-0 px-2 text-[11px]" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>

        {/* Level 2: Teacher + Time rows (highest decision priority) */}
        {teacherGroups.length > 0 ? (
          <div className="mt-2 space-y-1.5">
            {teacherGroups.slice(0, 6).map((tg) => {
              const isPickedThisOffer = state.selectedKeys.includes(tg.offerKey);
              return (
                <div
                  key={tg.offerKey}
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    onHoverPreview({
                      name: tg.option ? `${item.name} · ${tg.option}` : item.name,
                      teacher: tg.teacher,
                      sessions: tg.sessions,
                    });
                  }}
                  className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 transition ${
                    isPickedThisOffer
                      ? 'border-brand bg-brand-soft/80'
                      : 'border-line/80 bg-subtle/60 hover:border-brand/60 hover:bg-brand-soft/35'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-ink">{tg.teacher}</span>
                      {tg.option ? (
                        <span className="rounded bg-surface px-1 py-px text-[10px] font-medium text-brand">
                          {tg.option}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-medium text-brand">
                      {tg.sessions.map((s, idx) => (
                        <span key={`${s.period}-${idx}`} className="tabular-nums">
                          {s.period}
                          <span className="ml-1 font-normal text-muted">{s.weeks}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  {item.kind === 'course' && !isDirect ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectKey(tg.offerKey, tg.sessions[0]?.rowId);
                      }}
                      className={`shrink-0 rounded-md border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        isPickedThisOffer
                          ? 'border-brand bg-brand text-white'
                          : 'border-brand/40 bg-surface text-brand hover:bg-brand hover:text-white'
                      }`}
                    >
                      {isPickedThisOffer ? '已定' : '选定'}
                    </button>
                  ) : null}
                </div>
              );
            })}
            {teacherGroups.length > 6 ? (
              <div className="text-center text-[11px] text-muted">
                另有 {teacherGroups.length - 6} 个班（点「全铺待排」在课表比对）
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-ink">{item.teacher}</span>
            <span className="text-muted">
              {item.online ? deliveryLabel(item) : '无固定节次'}
            </span>
          </div>
        )}
      </article>
    );
  };

  return (
    <aside className="no-print flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs lg:h-[calc(100vh-68px)]">
      {/* Semester Credit Budget Panel */}
      <div className="space-y-2 border-b border-line bg-subtle/80 px-3 py-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span className="tabular-nums text-lg font-bold leading-none text-ink">
              {fmtCredit(stats.credits)}
            </span>
            <span className="text-[11px] text-muted">/</span>
            <label className="inline-flex items-center gap-1 text-[11px] text-muted">
              <span>上限</span>
              <input
                type="number"
                min="1"
                max="60"
                step="0.5"
                value={limit}
                onChange={(e) => onSetCreditLimit(Number(e.target.value || 0))}
                className="tabular-nums h-5 w-12 rounded border border-line bg-surface px-1 text-center text-xs font-semibold text-ink outline-none focus:border-brand"
              />
              <span>分</span>
            </label>
          </div>

          <span
            className={`tabular-nums text-[11px] font-semibold ${
              overLimit ? 'text-danger' : 'text-brand'
            }`}
          >
            {overLimit
              ? `超 ${fmtCredit(stats.credits - limit)} 分`
              : `余 ${fmtCredit(remaining)} 分`}
          </span>
        </div>

        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className={`h-full rounded-full transition-all ${overLimit ? 'bg-danger' : 'bg-brand'}`}
            style={{ width: `${limitPct}%` }}
          />
        </div>

        {/* Actionable "What do I still need to pick this semester?" pills */}
        {deficitBlocks.length > 0 ? (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {deficitBlocks.map((b) => (
              <button
                key={b.block}
                type="button"
                onClick={() => onSelectBlock(b.block, '')}
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                  b.miss > 0
                    ? 'border-warn-border bg-warn-soft text-warn hover:brightness-95'
                    : 'border-pending-border bg-pending-soft text-pending hover:brightness-95'
                }`}
              >
                <span>{blockTitle(b.block)}</span>
                <span className="tabular-nums font-bold">
                  {b.miss > 0 ? `差${fmtCredit(b.miss)}分` : `待选${b.pendingCount}`}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="tabular-nums flex items-center justify-between text-[11px] text-muted">
            <span>{stats.count} 门（线下 {stats.offline} · 网课 {stats.online}）</span>
          </div>
        )}
      </div>

      {/* Mode 2: Inline block candidate browser */}
      {activeBlock ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-2 border-b border-line px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onHoverPreview(null);
                  onSelectBlock('');
                }}
                className="inline-flex min-w-0 items-center gap-1 text-xs font-bold text-ink hover:text-brand cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{blockTitle(activeBlock)}</span>
              </button>

              {activeBlockSummary ? (
                <div className="tabular-nums flex shrink-0 items-center gap-1 text-[11px]">
                  <span className="font-semibold text-brand">
                    {fmtCredit(activeBlockSummary.total)}
                    {activeBlockSummary.req ? `/${fmtCredit(activeBlockSummary.req)}` : ''}分
                  </span>
                  {activeBlockSummary.miss > 0 ? (
                    <Badge variant="warn">差{fmtCredit(activeBlockSummary.miss)}</Badge>
                  ) : activeBlockSummary.satisfied ? (
                    <Badge variant="brand">已凑齐</Badge>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
              <Input
                value={localQuery}
                onChange={(e) => setLocalQuery(e.target.value)}
                placeholder="搜课程 / 老师 / 项目"
                className="pl-8"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={dayFilter}
                onChange={(e) => setDayFilter(Number(e.target.value))}
                className="h-7 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
              >
                <option value={0}>全部星期</option>
                <option value={1}>周一</option>
                <option value={2}>周二</option>
                <option value={3}>周三</option>
                <option value={4}>周四</option>
                <option value={5}>周五</option>
              </select>
              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(Number(e.target.value))}
                className="h-7 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
              >
                <option value={0}>全部节次</option>
                {Array.from({ length: 13 }, (_, idx) => idx + 1).map((p) => (
                  <option key={p} value={p}>
                    第 {p} 节
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {activeCandidates.length ? (
              <>
                {activeCandidates.slice(0, 80).map(renderCandidateCard)}
                {activeCandidates.length > 80 ? (
                  <div className="rounded-lg border border-dashed border-line bg-subtle px-2.5 py-2 text-center text-[11px] text-muted">
                    另有 {activeCandidates.length - 80} 门，请缩小筛选
                  </div>
                ) : null}
              </>
            ) : (
              <div className="py-8 text-center text-xs text-muted">无匹配课程</div>
            )}
          </div>
        </div>
      ) : (
        /* Mode 1: Block credit plan list */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="grid grid-cols-2 gap-1.5 border-b border-line px-3 py-2">
            <select
              value={filters.campus}
              onChange={(e) => onFiltersChange({ ...filters, campus: e.target.value })}
              className="h-7 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
            >
              <option value="">全部校区</option>
              {dataset.campuses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={filters.exam}
              onChange={(e) => onFiltersChange({ ...filters, exam: e.target.value })}
              className="h-7 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
            >
              <option value="">全部考核</option>
              {dataset.exams.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
            {blockSummaries.map((b) => (
              <div
                key={b.block}
                className={`overflow-hidden rounded-lg border transition ${
                  b.miss > 0
                    ? 'border-warn-border bg-warn-soft/25'
                    : b.satisfied
                      ? 'border-brand-border/80 bg-brand-soft/20'
                      : 'border-line bg-surface hover:border-line-strong'
                }`}
              >
                <div
                  onClick={() => onSelectBlock(b.block, '')}
                  className="cursor-pointer px-2.5 py-2 hover:bg-subtle/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-ink">
                        {blockTitle(b.block)}
                      </span>
                      {b.miss > 0 ? (
                        <Badge variant="warn" className="tabular-nums shrink-0">
                          差 {fmtCredit(b.miss)} 分
                        </Badge>
                      ) : b.satisfied ? (
                        <Badge variant="brand" className="shrink-0">
                          <Check className="h-2.5 w-2.5" />
                          齐
                        </Badge>
                      ) : b.pendingCount > 0 ? (
                        <Badge variant="pending" className="shrink-0">
                          待选 {b.pendingCount}
                        </Badge>
                      ) : null}
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="tabular-nums text-muted">
                      已选 <strong className="text-ink">{fmtCredit(b.pickedCredit)}</strong>
                      {b.doneCredit > 0 ? ` · 已修 ${fmtCredit(b.doneCredit)}` : ''}
                      <span className="ml-1.5 text-[10px]">({b.candidatesCount}门可选)</span>
                    </span>

                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-[10px] text-muted"
                    >
                      <span>需凑</span>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={b.req || ''}
                        placeholder="0"
                        onChange={(e) => onSetBlockReq(b.block, Number(e.target.value || 0))}
                        className="tabular-nums h-5 w-11 rounded border border-line bg-surface px-1 text-right text-[11px] font-semibold text-ink outline-none focus:border-brand"
                      />
                      <span>分</span>
                    </label>
                  </div>

                  {b.req > 0 ? (
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                      <div
                        className={`h-full rounded-full transition-all ${
                          b.satisfied ? 'bg-brand' : 'bg-warn'
                        }`}
                        style={{ width: `${b.pct}%` }}
                      />
                    </div>
                  ) : null}
                </div>

                {b.picked.length > 0 || b.done.length > 0 ? (
                  <div className="space-y-1 border-t border-line/70 bg-surface/80 px-2.5 py-1.5">
                    {b.picked.map((p) => (
                      <div
                        key={`${p.kind}-${p.key}`}
                        className="flex items-start justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-ink">
                            {p.name}{' '}
                            <span className="font-normal text-muted">· {p.teacher}</span>
                          </div>
                          {p.times ? (
                            <div className="tabular-nums truncate text-[10px] text-brand">
                              {p.times}
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            p.kind === 'general' ? onRemoveMooc(p.key) : onRemoveKey(p.key)
                          }
                          className="shrink-0 px-1 text-muted hover:text-danger cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    {b.done.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 text-[11px] text-muted"
                      >
                        <span className="truncate">
                          [已修] {d.name} · {fmtCredit(d.credit)}分
                        </span>
                        <button
                          type="button"
                          onClick={() => onDelDone(d.id)}
                          className="shrink-0 px-1 hover:text-danger cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

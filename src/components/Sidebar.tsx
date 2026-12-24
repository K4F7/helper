import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { blockTitle, deliveryLabel, examLabel, generalBlock } from '@/domain/classification';
import { fmtCredit } from '@/domain/format';
import {
  blockCandidates,
  directSelectCandidate,
  selectedGeneral,
  selectedOfferings,
  selectedStats,
} from '@/domain/selector';
import type { CandidateFilters, CandidateItem, IndexedDataset, UserState } from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface SidebarProps {
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  searchQuery: string;
  activeBlock: string;
  activeBlockQuery: string;
  onSelectBlock: (block: string, query?: string) => void;
  onFiltersChange: (next: CandidateFilters) => void;
  onSetBlockReq: (block: string, req: number) => void;
  onAddKey: (offerKey: string) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddPendingCourse: (offerKey: string) => void;
  onRemovePendingCourse: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onDelDone: (id: string) => void;
  onHoverCandidate: (item: CandidateItem | null) => void;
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
  onSetBlockReq,
  onAddKey,
  onRemoveKey,
  onAddPendingCourse,
  onRemovePendingCourse,
  onAddMooc,
  onRemoveMooc,
  onDelDone,
  onHoverCandidate,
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

  const blockSummaries = useMemo(() => {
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
        const pct = req ? Math.min(100, Math.round((total / req) * 100)) : 0;

        return {
          block,
          candidatesCount: candidates.length,
          done,
          doneCredit,
          picked,
          pickedCredit,
          req,
          total,
          pct,
        };
      })
      .filter((b) => b.candidatesCount > 0 || b.done.length > 0 || b.picked.length > 0 || b.req > 0);
  }, [dataset, filters, mo, off, searchQuery, state]);

  const activeCandidates = useMemo(() => {
    if (!activeBlock) return [];
    const list = blockCandidates(dataset, state, activeBlock, localQuery || searchQuery, filters);
    if (!dayFilter && !periodFilter) return list;
    return list.filter((item) =>
      item.sessions.some(
        (s) =>
          (!dayFilter || s.weekday === dayFilter) &&
          (!periodFilter || (s.start > 0 && s.end > 0 && periodFilter >= s.start && periodFilter <= s.end)),
      ),
    );
  }, [activeBlock, dataset, dayFilter, filters, localQuery, periodFilter, searchQuery, state]);

  const renderCandidateCard = (item: CandidateItem) => {
    const isDirect = directSelectCandidate(item);
    const exam = examLabel(item);
    let actionLabel = '待排';
    let actionVariant: 'primary' | 'danger' = 'primary';
    let onAction = () => onAddPendingCourse(item.key);

    if (item.kind === 'course') {
      if (isDirect) {
        if (item.selected) {
          actionLabel = '移除';
          actionVariant = 'danger';
          onAction = () => onRemoveKey(item.key);
        } else {
          actionLabel = '加入';
          onAction = () => onAddKey(item.key);
        }
      } else if (item.pending) {
        actionLabel = '取消';
        actionVariant = 'danger';
        onAction = () => onRemovePendingCourse(item.key);
      } else if (item.selected) {
        actionLabel = '重选';
        onAction = () => onAddPendingCourse(item.key);
      }
    } else if (item.added) {
      actionLabel = '移除';
      actionVariant = 'danger';
      onAction = () => onRemoveMooc(item.key);
    } else {
      actionLabel = '加入';
      onAction = () => onAddMooc(item.key);
    }

    const highlighted = item.added || item.pending || item.selected;

    return (
      <article
        key={`${item.kind}-${item.key}`}
        onMouseEnter={() => onHoverCandidate(item)}
        onMouseLeave={() => onHoverCandidate(null)}
        className={`rounded-lg border border-l-[3px] p-2.5 text-xs transition ${
          highlighted
            ? 'border-brand-border bg-brand-soft/45'
            : 'border-line bg-surface hover:border-line-strong'
        } ${item.online ? 'border-l-indigo-500' : 'border-l-brand'}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1">
              <span className="font-semibold text-ink leading-snug">{item.name}</span>
              <span className="tabular-nums rounded bg-subtle px-1 py-px text-[10px] font-medium text-muted">
                {fmtCredit(item.credit)}分
              </span>
              {item.pending ? <Badge variant="pending">待排</Badge> : null}
              {item.selected || item.added ? <Badge variant="brand">已选</Badge> : null}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-muted">
              {item.teacher}
              {item.option ? ` · ${item.option}` : ''}
              {exam ? ` · ${exam}` : ''}
              {item.online ? ` · ${deliveryLabel(item)}` : ''}
            </div>
          </div>

          <Button size="sm" variant={actionVariant} className="h-6 px-2 text-[11px]" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>

        {item.sessions.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {item.sessions.slice(0, 4).map((s, idx) => (
              <span
                key={`${s.period}-${idx}`}
                className="rounded border border-line/80 bg-subtle px-1.5 py-0.5 text-[10px] text-ink"
              >
                <strong className="text-brand">{s.period}</strong> {s.weeks}
              </span>
            ))}
            {item.sessions.length > 4 ? (
              <span className="rounded border border-dashed border-line px-1.5 py-0.5 text-[10px] text-muted">
                +{item.sessions.length - 4}
              </span>
            ) : null}
          </div>
        ) : null}
      </article>
    );
  };

  return (
    <aside className="no-print flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs lg:h-[calc(100vh-68px)]">
      {/* Compact single-line KPI strip */}
      <div className="flex items-center justify-between border-b border-line bg-subtle/80 px-3 py-2 text-xs">
        <div className="tabular-nums flex items-center gap-2 font-semibold text-ink">
          <span className="text-brand">{fmtCredit(stats.credits)} 学分</span>
          <span className="text-line-strong">·</span>
          <span>{stats.count} 门</span>
        </div>
        <div className="tabular-nums text-[11px] text-muted">
          线下 {stats.offline} · 网课 {stats.online}
        </div>
      </div>

      {/* Mode 2: Inline block candidate browser (timetable stays live on right!) */}
      {activeBlock ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-2 border-b border-line px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onHoverCandidate(null);
                  onSelectBlock('');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-brand cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="truncate">{blockTitle(activeBlock)}</span>
              </button>
              <span className="tabular-nums shrink-0 text-[11px] text-muted">
                {activeCandidates.length} 门
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
              <Input
                value={localQuery}
                onChange={(e) => setLocalQuery(e.target.value)}
                placeholder="筛选课程 / 老师 / 项目"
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
        /* Mode 1: Block overview list */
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
                className="overflow-hidden rounded-lg border border-line bg-surface transition hover:border-line-strong"
              >
                <div
                  onClick={() => onSelectBlock(b.block, '')}
                  className="cursor-pointer px-2.5 py-2 hover:bg-subtle/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-ink">
                      {blockTitle(b.block)}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="tabular-nums text-[11px] font-semibold text-brand">
                        {fmtCredit(b.total)}
                        {b.req ? `/${fmtCredit(b.req)}` : ''} 分
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-muted" />
                    </div>
                  </div>

                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                    <span className="tabular-nums">
                      已选 {b.picked.length} · 候选 {b.candidatesCount}
                    </span>
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-[10px]"
                    >
                      <span>要求</span>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={b.req || ''}
                        placeholder="—"
                        onChange={(e) => onSetBlockReq(b.block, Number(e.target.value || 0))}
                        className="tabular-nums h-5 w-11 rounded border border-line bg-subtle px-1 text-right text-[11px] text-ink outline-none focus:border-brand"
                      />
                    </label>
                  </div>

                  {b.req > 0 ? (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-brand transition-all"
                        style={{ width: `${b.pct}%` }}
                      />
                    </div>
                  ) : null}
                </div>

                {b.picked.length > 0 || b.done.length > 0 ? (
                  <div className="space-y-1 border-t border-line/70 bg-subtle/35 px-2.5 py-1.5">
                    {b.picked.map((p) => (
                      <div
                        key={`${p.kind}-${p.key}`}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate text-ink">
                          {p.name}{' '}
                          <span className="tabular-nums text-muted">{fmtCredit(p.credit)}分</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            p.kind === 'general' ? onRemoveMooc(p.key) : onRemoveKey(p.key)
                          }
                          className="shrink-0 text-muted hover:text-danger cursor-pointer"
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
                          className="shrink-0 hover:text-danger cursor-pointer"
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

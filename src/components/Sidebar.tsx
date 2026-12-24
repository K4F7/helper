import { ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { blockTitle, generalBlock } from '@/domain/classification';
import { fmtCredit } from '@/domain/format';
import {
  blockCandidates,
  selectedGeneral,
  selectedOfferings,
  selectedStats,
} from '@/domain/selector';
import type { CandidateFilters, IndexedDataset, UserState } from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

interface SidebarProps {
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  searchQuery: string;
  activePickerBlock: string;
  onFiltersChange: (next: CandidateFilters) => void;
  onOpenBlock: (block: string) => void;
  onSetBlockReq: (block: string, req: number) => void;
  onRemoveKey: (offerKey: string) => void;
  onRemoveMooc: (gid: string) => void;
  onDelDone: (id: string) => void;
}

export function Sidebar({
  dataset,
  state,
  filters,
  searchQuery,
  activePickerBlock,
  onFiltersChange,
  onOpenBlock,
  onSetBlockReq,
  onRemoveKey,
  onRemoveMooc,
  onDelDone,
}: SidebarProps) {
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
              teacher: o.teacher || '未列教师',
              time: o.times.join('；'),
            })),
          ...mo
            .filter((g) => generalBlock(g) === block)
            .map((g) => ({
              kind: 'general' as const,
              key: g.gid,
              code: g.code,
              name: g.name,
              credit: g.credit,
              teacher: g.owner || '校外网课',
              time: g.online ? '线上网课' : '校内通识',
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
        const onlineCount = candidates.filter((x) => x.online).length;
        const offlineCount = candidates.length - onlineCount;

        return {
          block,
          candidatesCount: candidates.length,
          offlineCount,
          onlineCount,
          done,
          doneCredit,
          picked,
          pickedCredit,
          req,
          total,
          miss: Math.max(0, req - total),
          pct,
        };
      })
      .filter((b) => b.candidatesCount > 0 || b.done.length > 0 || b.picked.length > 0 || b.req > 0);
  }, [dataset, filters, mo, off, searchQuery, state]);

  return (
    <aside className="no-print flex flex-col gap-3 lg:max-h-[calc(100vh-84px)] lg:overflow-y-auto lg:pr-0.5">
      {/* KPI strip */}
      <section className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-ink">当前已选概览</span>
          <Badge variant="brand" className="tabular-nums">
            共 {fmtCredit(stats.credits)} 学分
          </Badge>
        </div>
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-lg border border-line bg-subtle py-1.5">
            <div className="tabular-nums text-base font-bold text-ink">{fmtCredit(stats.credits)}</div>
            <div className="text-[11px] text-muted">学分</div>
          </div>
          <div className="rounded-lg border border-line bg-subtle py-1.5">
            <div className="tabular-nums text-base font-bold text-ink">{stats.count}</div>
            <div className="text-[11px] text-muted">课程</div>
          </div>
          <div className="rounded-lg border border-line bg-subtle py-1.5">
            <div className="tabular-nums text-base font-bold text-ink">{stats.offline}</div>
            <div className="text-[11px] text-muted">线下</div>
          </div>
          <div className="rounded-lg border border-line bg-subtle py-1.5">
            <div className="tabular-nums text-base font-bold text-ink">{stats.online}</div>
            <div className="text-[11px] text-muted">网课</div>
          </div>
        </div>
      </section>

      {/* Block selector + filters */}
      <section className="rounded-xl border border-line bg-surface p-3 shadow-2xs">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">板块选课与学分进度</span>
          <span className="text-[11px] text-muted">点“选课”打开候选弹窗</span>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-[11px] text-muted">
            候选校区
            <select
              value={filters.campus}
              onChange={(e) => onFiltersChange({ ...filters, campus: e.target.value })}
              className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
            >
              <option value="">全部校区</option>
              {dataset.campuses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-[11px] text-muted">
            候选考核
            <select
              value={filters.exam}
              onChange={(e) => onFiltersChange({ ...filters, exam: e.target.value })}
              className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
            >
              <option value="">全部考核</option>
              {dataset.exams.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-2">
          {blockSummaries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-line bg-subtle p-4 text-center text-xs text-muted">
              {dataset.schedule.length
                ? '当前筛选条件下没有可显示的板块'
                : '导入排课表后，这里会按板块汇总候选课程与学分进度'}
            </div>
          ) : (
            blockSummaries.map((b) => {
              const isActive = activePickerBlock === b.block;
              const defaultOpen = Boolean(searchQuery || isActive || b.picked.length || b.done.length || b.req);

              return (
                <details
                  key={b.block}
                  open={defaultOpen}
                  className="overflow-hidden rounded-lg border border-line bg-surface"
                >
                  <summary className="cursor-pointer list-none bg-subtle/80 px-2.5 py-2 hover:bg-subtle">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-ink">
                          {blockTitle(b.block)}
                        </div>
                        <div className="tabular-nums mt-0.5 text-[11px] text-muted">
                          已选 {fmtCredit(b.pickedCredit)} · 已修 {fmtCredit(b.doneCredit)}
                          {b.req ? ` / 要求 ${fmtCredit(b.req)}（差 ${fmtCredit(b.miss)}）` : ''}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={isActive ? 'primary' : 'default'}
                        className="h-6 px-2 text-[11px]"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenBlock(b.block);
                        }}
                      >
                        选课
                        <ChevronRight className="h-3 w-3" />
                      </Button>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                      <span>
                        候选 {b.candidatesCount} 门（线下 {b.offlineCount} · 网课 {b.onlineCount}）
                      </span>
                      {b.req ? <span className="tabular-nums font-medium text-brand">{b.pct}%</span> : null}
                    </div>
                    {b.req > 0 ? (
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${b.pct}%` }}
                        />
                      </div>
                    ) : null}
                  </summary>

                  <div className="space-y-2 border-t border-line px-2.5 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted">板块要求学分</span>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={b.req || ''}
                        placeholder="可空"
                        onChange={(e) => onSetBlockReq(b.block, Number(e.target.value || 0))}
                        className="tabular-nums h-6 w-20 rounded border border-line bg-surface px-2 text-right text-xs outline-none focus:border-brand"
                      />
                    </div>

                    {b.picked.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-muted">当前已选</div>
                        {b.picked.map((p) => (
                          <div
                            key={`${p.kind}-${p.key}`}
                            className="flex items-center justify-between gap-2 rounded-md border border-line/70 bg-subtle/50 px-2 py-1"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-ink">{p.name}</div>
                              <div className="truncate text-[11px] text-muted">
                                {p.teacher} · {fmtCredit(p.credit)}分
                                {p.time ? ` · ${p.time}` : ''}
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="danger"
                              className="h-6 px-2 text-[11px]"
                              onClick={() =>
                                p.kind === 'general' ? onRemoveMooc(p.key) : onRemoveKey(p.key)
                              }
                            >
                              取消
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {b.done.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-muted">已修记录</div>
                        {b.done.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between gap-2 rounded-md border border-line/70 bg-subtle/50 px-2 py-1"
                          >
                            <span className="truncate text-[11px] text-ink">
                              {d.name} · {fmtCredit(d.credit)}分{d.note ? ` · ${d.note}` : ''}
                            </span>
                            <Button
                              size="sm"
                              variant="danger"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => onDelDone(d.id)}
                            >
                              删除
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </details>
              );
            })
          )}
        </div>
      </section>
    </aside>
  );
}

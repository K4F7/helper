import { useMemo } from 'react';
import { blockTitle, generalBlock, hasTimedRows, isOnlineRows } from '@/domain/classification';
import { compactRows, formatPeriod } from '@/domain/courseMeta';
import { fmtCredit, uniq } from '@/domain/format';
import { currentConflictKeys } from '@/domain/risks';
import {
  rowsForOfferingScoped,
  selectedGeneral,
  selectedOfferings,
  selectedRows,
  visibleRows,
} from '@/domain/selector';
import type { IndexedDataset, UserState } from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

interface SelectedListProps {
  dataset: IndexedDataset;
  state: UserState;
  onRemoveKey: (offerKey: string) => void;
  onRemoveMooc: (gid: string) => void;
}

export function SelectedList({ dataset, state, onRemoveKey, onRemoveMooc }: SelectedListProps) {
  const conflictKeys = useMemo(
    () => currentConflictKeys(visibleRows(dataset, state)),
    [dataset, state],
  );

  const items = useMemo(() => {
    const pickedRows = selectedRows(dataset, state);
    const out: Array<{
      kind: 'course' | 'general';
      key: string;
      code: string;
      name: string;
      credit: number;
      teacher: string;
      block: string;
      campus: string;
      online: boolean;
      conflict: boolean;
      sessions: Array<{ period: string; weeks: string; place: string }>;
    }> = [];

    for (const o of selectedOfferings(dataset, state)) {
      const allRows = rowsForOfferingScoped(o, state);
      const timed = hasTimedRows(allRows);
      const rows = timed ? compactRows(pickedRows.filter((r) => r.offerKey === o.offerKey)) : [];
      const online = isOnlineRows(allRows);

      out.push({
        kind: 'course',
        key: o.offerKey,
        code: o.code,
        name: o.name,
        credit: o.credit,
        teacher: o.teacher || '—',
        block: o.block,
        campus: online ? '线上' : uniq(rows.map((r) => r.campus)).join('/') || '',
        online,
        conflict: conflictKeys.has(o.offerKey),
        sessions: rows.map((r) => ({
          period: formatPeriod(r),
          weeks: r.weeksRaw ? `${r.weeksRaw}周` : '周次待定',
          place: [r.campus, r.place || ''].filter(Boolean).join(' · '),
        })),
      });
    }

    for (const g of selectedGeneral(dataset, state)) {
      out.push({
        kind: 'general',
        key: g.gid,
        code: g.code,
        name: g.name,
        credit: g.credit,
        teacher: g.owner || '校外网课',
        block: generalBlock(g),
        campus: g.online ? '线上' : '',
        online: g.online,
        conflict: false,
        sessions: [],
      });
    }

    return out;
  }, [conflictKeys, dataset, state]);

  return (
    <section className="no-print overflow-hidden rounded-xl border border-line bg-surface shadow-2xs">
      <div className="flex items-center justify-between border-b border-line bg-subtle px-3.5 py-2">
        <h2 className="text-xs font-bold text-ink">已选课程</h2>
        <Badge variant="neutral" className="tabular-nums">
          {items.length} 门
        </Badge>
      </div>

      {items.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-muted">暂无已选课程</div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 p-3 xl:grid-cols-2">
          {items.map((item) => (
            <article
              key={`${item.kind}-${item.key}`}
              className={`rounded-lg border p-3 text-xs ${
                item.conflict
                  ? 'border-danger-border bg-danger-soft/40'
                  : 'border-line bg-surface'
              }`}
            >
              {/* Priority 1: Course Name + Teacher */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-sm font-bold text-ink">{item.name}</span>
                    <span className="text-xs font-semibold text-ink/85">{item.teacher}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <span>{blockTitle(item.block)}</span>
                    <span>·</span>
                    <span className="tabular-nums font-medium text-ink">
                      {fmtCredit(item.credit)} 学分
                    </span>
                    {item.code ? <span className="font-mono text-[10px]">· {item.code}</span> : null}
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="danger"
                  className="h-6 shrink-0 px-2 text-[11px]"
                  onClick={() =>
                    item.kind === 'general' ? onRemoveMooc(item.key) : onRemoveKey(item.key)
                  }
                >
                  取消
                </Button>
              </div>

              {/* Priority 2: Course Time */}
              <div className="mt-2 space-y-1 border-t border-line/70 pt-2">
                {item.sessions.length ? (
                  item.sessions.map((s, idx) => (
                    <div
                      key={`${s.period}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="tabular-nums flex items-center gap-2">
                        <span className="font-bold text-brand">{s.period}</span>
                        <span className="font-medium text-ink">{s.weeks}</span>
                      </div>
                      <span className="truncate text-[11px] text-muted">{s.place}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-[11px] text-muted">
                    {item.online ? '线上网课 · 自主安排' : '无固定上课节次'}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

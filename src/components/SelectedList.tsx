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
        teacher: o.teacher || '未列教师',
        block: o.block,
        campus: online ? '线上' : uniq(rows.map((r) => r.campus)).join('/') || '不限定',
        online,
        conflict: conflictKeys.has(o.offerKey),
        sessions: rows.map((r) => ({
          period: formatPeriod(r),
          weeks: r.weeksRaw ? `${r.weeksRaw}周` : '周次待定',
          place: [r.campus, r.place || '地点待定'].filter(Boolean).join(' · '),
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
        campus: g.online ? '线上' : '不限定',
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
        <h2 className="text-xs font-bold text-ink">已选课程核对</h2>
        <Badge variant="neutral" className="tabular-nums">
          {items.length} 门
        </Badge>
      </div>

      {items.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-muted">
          还没有已选课程；选择班级或从左侧板块打开候选课程加入后，会在这里展示完整上课信息。
        </div>
      ) : (
        <div className="grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto p-3 xl:grid-cols-2">
          {items.map((item) => (
            <article
              key={`${item.kind}-${item.key}`}
              className={`rounded-lg border p-2.5 text-xs ${
                item.conflict
                  ? 'border-danger-border bg-danger-soft/40'
                  : 'border-line bg-surface'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] text-muted">{item.code}</div>
                  <div className="truncate text-sm font-semibold text-ink">{item.name}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge variant={item.conflict ? 'danger' : 'brand'} className="tabular-nums">
                    {blockTitle(item.block)} · {fmtCredit(item.credit)}分
                  </Badge>
                  <Button
                    size="sm"
                    variant="danger"
                    className="h-6 px-2 text-[11px]"
                    onClick={() =>
                      item.kind === 'general' ? onRemoveMooc(item.key) : onRemoveKey(item.key)
                    }
                  >
                    取消
                  </Button>
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted">
                <span>教师：{item.teacher}</span>
                <span>校区：{item.campus}</span>
              </div>

              <div className="mt-2 space-y-1 border-t border-line/70 pt-1.5">
                {item.sessions.length ? (
                  item.sessions.map((s, idx) => (
                    <div
                      key={`${s.period}-${idx}`}
                      className="grid grid-cols-[96px_68px_minmax(0,1fr)] gap-2 text-[11px]"
                    >
                      <span className="font-semibold text-brand">{s.period}</span>
                      <span className="tabular-nums text-muted">{s.weeks}</span>
                      <span className="truncate text-ink">{s.place}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-[11px] text-muted">
                    {item.online ? '网课 / 自主安排时间' : '无固定上课节次'}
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

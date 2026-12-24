import { useMemo } from 'react';
import {
  blockTitle,
  generalBlock,
  hasTimedRows,
  isMinorTextRow,
  isOnlineRows,
  rowOptionLabel,
} from '@/domain/classification';
import {
  CONFLICT_PALETTE,
  DAYS,
  PENDING_PALETTE,
  SCHEME_B_TYPE_PALETTES,
} from '@/domain/constants';
import { assignBlockStacks, groupPendingBlocks } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import { currentConflictKeys } from '@/domain/risks';
import {
  gridRows,
  rowsForOfferingScoped,
  selectedGeneral,
  selectedOfferings,
  teachingClassLabel,
  visibleRows,
  weekOK,
} from '@/domain/selector';
import type { GridScheduleRow, IndexedDataset, UserState } from '@/domain/types';

interface TimetableGridProps {
  dataset: IndexedDataset;
  state: UserState;
  onOpenRow: (rowId: string | number) => void;
  onSelectPending: (offerKey: string, rowId: string | number) => void;
  onOpenPendingGroup: (ids: string) => void;
  onHidePendingRow: (rowId: string | number) => void;
}

export function TimetableGrid({
  dataset,
  state,
  onOpenRow,
  onSelectPending,
  onOpenPendingGroup,
  onHidePendingRow,
}: TimetableGridProps) {
  const conflictKeys = useMemo(
    () => currentConflictKeys(visibleRows(dataset, state)),
    [dataset, state],
  );

  const blocks = useMemo(() => {
    const raw = gridRows(dataset, state).filter(
      (r) =>
        weekOK(r, state.week) &&
        !isMinorTextRow(r) &&
        r.weekday >= 1 &&
        r.weekday <= 5 &&
        r.start > 0 &&
        r.end > 0,
    );

    const seen = new Set<string>();
    const deduped: GridScheduleRow[] = [];
    for (const r of raw) {
      const key = [
        r._pending ? 'pending' : 'selected',
        r.offerKey,
        r.weekday,
        r.start,
        r.end,
        r.place,
        r.periodRaw,
      ].join('|');
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(r);
      }
    }

    return assignBlockStacks(groupPendingBlocks(deduped));
  }, [dataset, state]);

  const onlineItems = useMemo(() => {
    const list: Array<{ key: string; name: string; block: string; credit: number; teacher: string }> =
      [];
    for (const o of selectedOfferings(dataset, state)) {
      const rows = rowsForOfferingScoped(o, state);
      if (isOnlineRows(rows) && !hasTimedRows(rows)) {
        list.push({
          key: o.offerKey,
          name: o.name,
          block: o.block,
          credit: o.credit,
          teacher: o.teacher || '未列教师',
        });
      }
    }
    for (const g of selectedGeneral(dataset, state)) {
      if (g.online) {
        list.push({
          key: g.gid,
          name: g.name,
          block: generalBlock(g),
          credit: g.credit,
          teacher: g.owner || '校外网课',
        });
      }
    }
    return list;
  }, [dataset, state]);

  const periods = Array.from({ length: 13 }, (_, idx) => idx + 1);
  const weekdays = [1, 2, 3, 4, 5];

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-2xs">
      <div className="no-print flex items-center justify-between gap-2 border-b border-line bg-subtle px-3.5 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold text-ink">主课表（周一至周五）</h2>
          <span className="tabular-nums rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] text-muted">
            第 {state.week} 周
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-brand" />
            实线：已定
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-pending" />
            虚线：待选（点击确认）
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-danger" />
            红色：冲突
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="timetable-grid">
          {/* Header row */}
          <div
            className="grid place-items-center border-b border-r border-line bg-subtle text-[11px] font-semibold text-muted"
            style={{ gridColumn: 1, gridRow: 1 }}
          >
            节次
          </div>
          {weekdays.map((day) => (
            <div
              key={day}
              className="grid place-items-center border-b border-r border-line bg-subtle text-xs font-semibold text-ink last:border-r-0"
              style={{ gridColumn: day + 1, gridRow: 1 }}
            >
              {DAYS[day]}
            </div>
          ))}

          {/* Period cells */}
          {periods.map((period) => (
            <div
              key={`p-${period}`}
              className="tabular-nums grid place-items-center border-b border-r border-line bg-subtle/50 text-[11px] font-medium text-muted"
              style={{ gridColumn: 1, gridRow: period + 1 }}
            >
              {period}
            </div>
          ))}

          {periods.flatMap((period) =>
            weekdays.map((day) => (
              <div
                key={`cell-${day}-${period}`}
                className="border-b border-r border-line/80"
                style={{ gridColumn: day + 1, gridRow: period + 1 }}
              />
            )),
          )}

          {/* Course blocks */}
          {blocks.map((row) => {
            const isPending = row._pending;
            const isGroup = Boolean(row._pendingGroup);
            const isConflict = !isPending && conflictKeys.has(row.offerKey);
            const palette = isConflict
              ? CONFLICT_PALETTE
              : isPending
                ? PENDING_PALETTE
                : SCHEME_B_TYPE_PALETTES[row.type] || SCHEME_B_TYPE_PALETTES.other;

            const opt = rowOptionLabel(row);
            const title = isGroup
              ? `${row.name} · ${row._groupCount} 个候选班`
              : opt
                ? `${row.name} · ${opt}`
                : row.name;
            const classBadge = isGroup ? '' : teachingClassLabel(dataset, state, row);

            const total = Math.min(row._stackTotal || 1, 5);
            const idx = Math.min(row._stack || 0, total - 1);
            const stackStyle =
              total > 1
                ? {
                    width: `calc(${100 / total}% - 4px)`,
                    justifySelf: 'start' as const,
                    margin: `2px 0 2px calc(${(idx * 100) / total}% + 2px)`,
                  }
                : { margin: '2px' };

            return (
              <article
                key={`${isPending ? 'p' : 's'}-${row.id}-${row.weekday}-${row.start}`}
                title={`${title} · ${row.teacher || '未列教师'} · ${row.place || '地点待定'}`}
                onClick={() => {
                  if (isGroup) {
                    onOpenPendingGroup(String(row.id));
                  } else if (isPending) {
                    onSelectPending(row.offerKey, row.id);
                  } else {
                    onOpenRow(row.id);
                  }
                }}
                style={{
                  gridColumn: row.weekday + 1,
                  gridRow: `${row.start + 1} / ${row.end + 2}`,
                  backgroundColor: palette.bg,
                  color: palette.text,
                  borderColor: palette.border,
                  borderLeftColor: palette.bar,
                  borderStyle: isPending ? 'dashed' : 'solid',
                  ...stackStyle,
                }}
                className="group relative z-10 flex cursor-pointer flex-col justify-between overflow-hidden rounded-lg border border-l-[3px] px-1.5 py-1 transition hover:brightness-[0.98]"
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0 truncate text-[11px] font-semibold leading-tight">
                    {classBadge ? (
                      <span className="mr-1 rounded bg-surface/80 px-1 py-px font-mono text-[10px] font-bold">
                        {classBadge}
                      </span>
                    ) : null}
                    {title}
                  </div>
                  {isConflict ? (
                    <span className="shrink-0 rounded-full bg-danger px-1.5 py-px text-[9px] font-bold text-white">
                      冲突
                    </span>
                  ) : isPending ? (
                    <span className="shrink-0 rounded-full bg-pending px-1.5 py-px text-[9px] font-bold text-white">
                      待选
                    </span>
                  ) : null}
                </div>

                <div
                  className="mt-0.5 flex items-center justify-between gap-1 text-[10px] leading-tight"
                  style={{ color: palette.sub }}
                >
                  <span className="truncate">
                    {isGroup ? '点选具体项目/班组' : row.teacher || '未列教师'}
                    {row.place ? ` · ${row.place}` : ''}
                  </span>
                  <span className="tabular-nums shrink-0 font-semibold">
                    {fmtCredit(row.credit)}分
                  </span>
                </div>

                {isPending && !isGroup ? (
                  <button
                    type="button"
                    title="隐藏这个候选时间段"
                    onClick={(e) => {
                      e.stopPropagation();
                      onHidePendingRow(row.id);
                    }}
                    className="no-print absolute bottom-1 right-1 hidden h-4 w-4 items-center justify-center rounded-full border border-pending-border bg-surface text-[11px] font-bold leading-none text-pending hover:bg-pending-soft group-hover:flex cursor-pointer"
                  >
                    ×
                  </button>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>

      {/* Untimed online courses footer */}
      {onlineItems.length > 0 ? (
        <div className="border-t border-line bg-subtle/60 px-3.5 py-2.5">
          <div className="mb-1.5 text-xs font-semibold text-ink">已选无固定时间网课 / MOOC</div>
          <div className="flex flex-wrap gap-2">
            {onlineItems.map((item) => (
              <div
                key={item.key}
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
              >
                <div className="font-semibold text-ink">{item.name}</div>
                <div className="text-[11px] text-muted">
                  {blockTitle(item.block)} · {fmtCredit(item.credit)}学分 · {item.teacher}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

import { useMemo, useState } from 'react';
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
import { assignBlockStacks, groupPendingBlocks, teachingClassKey } from '@/domain/courseMeta';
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
import type { CandidateItem, GridScheduleRow, IndexedDataset, UserState } from '@/domain/types';

interface TimetableGridProps {
  dataset: IndexedDataset;
  state: UserState;
  hoveredCandidate: CandidateItem | null;
  onOpenRow: (rowId: string | number) => void;
  onSelectPending: (offerKey: string, rowId: string | number) => void;
  onOpenPendingGroup: (ids: string) => void;
  onHidePendingRow: (rowId: string | number) => void;
}

export function TimetableGrid({
  dataset,
  state,
  hoveredCandidate,
  onOpenRow,
  onSelectPending,
  onOpenPendingGroup,
  onHidePendingRow,
}: TimetableGridProps) {
  const [hoveredPendingGroupKey, setHoveredPendingGroupKey] = useState<string | null>(null);

  const visible = useMemo(() => visibleRows(dataset, state), [dataset, state]);
  const conflictKeys = useMemo(() => currentConflictKeys(visible), [visible]);

  // Occupied cells of confirmed courses for live hover preview conflict check
  const occupiedCells = useMemo(() => {
    const cells = new Set<string>();
    for (const r of visible) {
      if (!r.weekday || !r.start || !r.end) continue;
      for (let p = r.start; p <= r.end; p += 1) {
        cells.add(`${r.weekday}-${p}`);
      }
    }
    return cells;
  }, [visible]);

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

  // Live preview sessions when hovering a candidate in the sidebar
  const previewSessions = useMemo(() => {
    if (!hoveredCandidate || hoveredCandidate.kind !== 'course') return [];
    const seen = new Set<string>();
    const list: Array<{
      weekday: number;
      start: number;
      end: number;
      name: string;
      place: string;
      collides: boolean;
    }> = [];

    for (const s of hoveredCandidate.sessions) {
      if (s.weekday < 1 || s.weekday > 5 || !s.start || !s.end) continue;
      const key = `${s.weekday}-${s.start}-${s.end}`;
      if (seen.has(key)) continue;
      seen.add(key);

      let collides = false;
      for (let p = s.start; p <= s.end; p += 1) {
        if (occupiedCells.has(`${s.weekday}-${p}`)) {
          collides = true;
          break;
        }
      }

      list.push({
        weekday: s.weekday,
        start: s.start,
        end: s.end,
        name: hoveredCandidate.name,
        place: s.place,
        collides,
      });
    }
    return list;
  }, [hoveredCandidate, occupiedCells]);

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
          teacher: o.teacher || '—',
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
          teacher: g.owner || '网课',
        });
      }
    }
    return list;
  }, [dataset, state]);

  const periods = Array.from({ length: 13 }, (_, idx) => idx + 1);
  const weekdays = [1, 2, 3, 4, 5];

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-2xs">
      <div className="overflow-x-auto">
        <div className="timetable-grid">
          {/* Header row */}
          <div
            className="grid place-items-center border-b border-r border-line bg-subtle text-[11px] font-medium text-muted"
            style={{ gridColumn: 1, gridRow: 1 }}
          >
            {state.week}周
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

          {/* Period numbers + cells with subtle morning/afternoon/evening dividers after periods 5 & 9 */}
          {periods.map((period) => {
            const isSectionBoundary = period === 5 || period === 9;
            return (
              <div
                key={`p-${period}`}
                className={`tabular-nums grid place-items-center border-r border-line bg-subtle/45 text-[11px] font-medium text-muted ${
                  isSectionBoundary ? 'border-b-2 border-b-line-strong' : 'border-b border-b-line/80'
                }`}
                style={{ gridColumn: 1, gridRow: period + 1 }}
              >
                {period}
              </div>
            );
          })}

          {periods.flatMap((period) => {
            const isSectionBoundary = period === 5 || period === 9;
            return weekdays.map((day) => (
              <div
                key={`cell-${day}-${period}`}
                className={`border-r border-line/70 ${
                  isSectionBoundary ? 'border-b-2 border-b-line-strong/80' : 'border-b border-b-line/65'
                }`}
                style={{ gridColumn: day + 1, gridRow: period + 1 }}
              />
            ));
          })}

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

            const span = Math.max(1, row.end - row.start + 1);
            const opt = rowOptionLabel(row);
            const title = isGroup
              ? `${row.name} · ${row._groupCount}班`
              : opt
                ? `${row.name} · ${opt}`
                : row.name;
            const classBadge = isGroup ? '' : teachingClassLabel(dataset, state, row);

            const tcKey = isPending && !isGroup ? teachingClassKey(row) : null;
            const isLinkedHighlight = Boolean(tcKey && hoveredPendingGroupKey === tcKey);
            const isDimmedPending = Boolean(
              isPending && hoveredPendingGroupKey && tcKey !== hoveredPendingGroupKey,
            );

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
                title={`${title} · ${row.teacher || '—'} · ${row.place || ''}`}
                onMouseEnter={() => {
                  if (tcKey) setHoveredPendingGroupKey(tcKey);
                }}
                onMouseLeave={() => {
                  if (tcKey) setHoveredPendingGroupKey(null);
                }}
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
                className={`group relative z-10 flex cursor-pointer flex-col justify-between overflow-hidden rounded-md border border-l-[3px] px-1.5 py-1 transition ${
                  isLinkedHighlight ? 'ring-2 ring-pending shadow-sm' : ''
                } ${isDimmedPending ? 'opacity-40' : 'hover:brightness-[0.98]'}`}
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0 truncate text-[11px] font-semibold leading-tight">
                    {classBadge ? (
                      <span className="mr-1 rounded bg-surface/85 px-1 py-px font-mono text-[9px] font-bold">
                        {classBadge}
                      </span>
                    ) : null}
                    {title}
                  </div>
                  {isConflict ? (
                    <span className="shrink-0 rounded-full bg-danger px-1 py-px text-[9px] font-bold text-white">
                      冲突
                    </span>
                  ) : isPending ? (
                    <span className="shrink-0 rounded-full bg-pending px-1 py-px text-[9px] font-bold text-white">
                      待选
                    </span>
                  ) : null}
                </div>

                {span >= 3 && row.weeksRaw ? (
                  <div
                    className="tabular-nums truncate text-[10px] opacity-80"
                    style={{ color: palette.sub }}
                  >
                    {row.weeksRaw}周
                  </div>
                ) : null}

                <div
                  className="flex items-center justify-between gap-1 text-[10px] leading-tight"
                  style={{ color: palette.sub }}
                >
                  <span className="truncate">
                    {isGroup ? '多班组' : row.teacher || '—'}
                    {row.place ? ` · ${row.place}` : ''}
                  </span>
                  <span className="tabular-nums shrink-0 font-semibold">
                    {fmtCredit(row.credit)}
                  </span>
                </div>

                {isPending && !isGroup ? (
                  <button
                    type="button"
                    title="隐藏"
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

          {/* Live hover preview blocks from sidebar candidate hover */}
          {previewSessions.map((p) => (
            <div
              key={`preview-${p.weekday}-${p.start}-${p.end}`}
              style={{
                gridColumn: p.weekday + 1,
                gridRow: `${p.start + 1} / ${p.end + 2}`,
              }}
              className={`pointer-events-none z-20 m-0.5 flex flex-col justify-between rounded-md border-2 border-dashed px-1.5 py-1 backdrop-blur-[1px] ${
                p.collides
                  ? 'border-danger bg-danger-soft/85 text-danger'
                  : 'border-brand bg-brand-soft/85 text-brand'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                <span className="truncate">{p.name}</span>
                <span className="shrink-0 text-[9px]">{p.collides ? '冲突' : '空闲'}</span>
              </div>
              <div className="truncate text-[10px] opacity-85">{p.place}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Untimed online courses footer */}
      {onlineItems.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-subtle/50 px-3 py-2 text-xs">
          <span className="font-semibold text-muted">网课</span>
          {onlineItems.map((item) => (
            <span
              key={item.key}
              className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-ink"
            >
              {item.name} · {fmtCredit(item.credit)}分 ·{' '}
              <span className="text-muted">{blockTitle(item.block)}</span>
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}

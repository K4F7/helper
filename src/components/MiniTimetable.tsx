import { AlertCircle, AlertTriangle, Lock, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { isMinorTextRow, rowOptionLabel } from '@/domain/classification';
import { DAYS } from '@/domain/constants';
import { assignBlockStacks, formatPeriod } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import { conflictWarnings, crossCampusWarnings, currentConflictKeys } from '@/domain/risks';
import {
  isSameExclusiveCourse,
  selectedGeneral,
  selectedOfferings,
  selectedRows,
  selectedStats,
  visibleRows,
  weekOK,
} from '@/domain/selector';
import type { GridScheduleRow, IndexedDataset, UserState } from '@/domain/types';
import type { TimetablePreview } from './CourseCatalog';
import { ShareDialog } from './ShareDialog';

interface MiniTimetableProps {
  dataset: IndexedDataset;
  state: UserState;
  preview: TimetablePreview | null;
  onOpenRow: (rowId: string | number) => void;
  onRemoveKey: (offerKey: string) => void;
  onRemoveMooc: (gid: string) => void;
}

export function MiniTimetable({
  dataset,
  state,
  preview,
  onOpenRow,
  onRemoveKey,
  onRemoveMooc,
}: MiniTimetableProps) {
  const [shareOpen, setShareOpen] = useState(false);
  const lockedSet = useMemo(() => new Set(state.lockedKeys), [state.lockedKeys]);
  const visible = useMemo(() => visibleRows(dataset, state), [dataset, state]);
  const conflictKeys = useMemo(() => currentConflictKeys(visible), [visible]);
  const conflicts = useMemo(() => conflictWarnings(visible), [visible]);
  const cross = useMemo(() => crossCampusWarnings(visible), [visible]);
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
  const overLimit = state.creditLimit > 0 && stats.credits > state.creditLimit;

  const blocks = useMemo(() => {
    const raw = selectedRows(dataset, state)
      .filter(
        (r) =>
          weekOK(r, state.week) &&
          !isMinorTextRow(r) &&
          r.weekday >= 1 &&
          r.weekday <= 5 &&
          r.start > 0 &&
          r.end > 0,
      )
      .map((r): GridScheduleRow => ({ ...r, _pending: false }));

    const seen = new Set<string>();
    const deduped: GridScheduleRow[] = [];
    for (const r of raw) {
      const key = `${r.offerKey}|${r.weekday}|${r.start}|${r.end}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(r);
      }
    }
    return assignBlockStacks(deduped);
  }, [dataset, state]);

  const previewBlocks = useMemo(() => {
    if (!preview) return [];

    // Ignore unlocked rows that belong to the same mutually-exclusive course (selecting replaces them)
    const previewOccupied = new Set<string>();
    const previewTarget = {
      code: preview.code,
      name: preview.courseName,
      block: preview.block,
    };
    for (const r of visible) {
      if (!r.weekday || !r.start || !r.end) continue;
      if (!lockedSet.has(r.offerKey) && isSameExclusiveCourse(r, previewTarget)) continue;
      for (let p = r.start; p <= r.end; p += 1) {
        previewOccupied.add(`${r.weekday}-${p}`);
      }
    }

    const seen = new Set<string>();
    const out: Array<{
      weekday: number;
      start: number;
      end: number;
      name: string;
      collides: boolean;
    }> = [];

    for (const s of preview.sessions) {
      if (s.weekday < 1 || s.weekday > 5 || !s.start || !s.end) continue;
      const key = `${s.weekday}-${s.start}-${s.end}`;
      if (seen.has(key)) continue;
      seen.add(key);

      let collides = false;
      for (let p = s.start; p <= s.end; p += 1) {
        if (previewOccupied.has(`${s.weekday}-${p}`)) {
          collides = true;
          break;
        }
      }
      out.push({
        weekday: s.weekday,
        start: s.start,
        end: s.end,
        name: preview.name,
        collides,
      });
    }
    return out;
  }, [lockedSet, preview, visible]);

  // Newly picked (non-locked) courses for quick review & cancel
  const selfPicked = useMemo(() => {
    const off = selectedOfferings(dataset, state).filter((o) => !lockedSet.has(o.offerKey));
    const mo = selectedGeneral(dataset, state);
    const seen = new Set<string>();
    const items: Array<{
      kind: 'course' | 'general';
      key: string;
      code: string;
      classCode: string;
      name: string;
      teacher: string;
      credit: number;
    }> = [];

    for (const o of off) {
      const id = `${o.code}|${o.name}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        kind: 'course',
        key: o.offerKey,
        code: o.code || '',
        classCode: String(o.rows[0]?.classCode || '').trim(),
        name: o.name,
        teacher: o.teacher || '—',
        credit: o.credit,
      });
    }
    for (const g of mo) {
      items.push({
        kind: 'general',
        key: g.gid,
        code: g.code || '',
        classCode: '',
        name: g.name,
        teacher: g.owner || '网课',
        credit: g.credit,
      });
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, lockedSet, state.selectedKeys, state.selectedMooc, state.selectedRowIds]);

  const periods = Array.from({ length: 13 }, (_, idx) => idx + 1);
  const weekdays = [1, 2, 3, 4, 5];

  return (
    <aside className="flex flex-col gap-2.5 lg:h-[calc(100vh-64px)] lg:overflow-y-auto">
      {/* Alerts (only rendered if conflict / over-cap / cross-campus) */}
      {overLimit || conflicts.length > 0 || cross.length > 0 ? (
        <div className="space-y-1.5">
          {overLimit ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1.5 text-xs text-danger">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="font-semibold">
                超上限 {fmtCredit(stats.credits - state.creditLimit)} 分（多余不计入）
              </span>
            </div>
          ) : null}
          {conflicts.length > 0 ? (
            <div className="flex items-start gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1.5 text-xs text-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>时间冲突：</strong>
                {conflicts.join('；')}
              </span>
            </div>
          ) : null}
          {cross.length > 0 ? (
            <div className="flex items-start gap-1.5 rounded-lg border border-warn-border bg-warn-soft px-2.5 py-1.5 text-xs text-warn">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>跨校区：</strong>
                {cross.join('；')}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Compact Mini Timetable (conflict visualizer) */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-2xs">
        <div className="flex items-center justify-between border-b border-line bg-subtle/70 px-3 py-1.5 text-[11px]">
          <span className="font-semibold text-ink">冲突预览 · 第 {state.week} 周</span>
          <div className="flex items-center gap-2 text-muted">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-stone-400" />
              预选
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-brand" />
              自选
            </span>
          </div>
        </div>

        <div className="mini-timetable-grid">
          <div
            className="grid place-items-center border-b border-r border-line bg-subtle/50 text-[10px] text-muted"
            style={{ gridColumn: 1, gridRow: 1 }}
          />
          {weekdays.map((day) => (
            <div
              key={day}
              className="grid place-items-center border-b border-r border-line bg-subtle/50 text-[11px] font-semibold text-ink last:border-r-0"
              style={{ gridColumn: day + 1, gridRow: 1 }}
            >
              {DAYS[day].replace('周', '')}
            </div>
          ))}

          {periods.map((period) => {
            const sep = period === 5 || period === 9;
            return (
              <div
                key={`mp-${period}`}
                className={`tabular-nums grid place-items-center border-r border-line bg-subtle/35 text-[10px] text-muted ${
                  sep ? 'border-b-2 border-b-line-strong/80' : 'border-b border-b-line/60'
                }`}
                style={{ gridColumn: 1, gridRow: period + 1 }}
              >
                {period}
              </div>
            );
          })}

          {periods.flatMap((period) => {
            const sep = period === 5 || period === 9;
            return weekdays.map((day) => (
              <div
                key={`mc-${day}-${period}`}
                className={`border-r border-line/50 ${
                  sep ? 'border-b-2 border-b-line-strong/70' : 'border-b border-b-line/45'
                }`}
                style={{ gridColumn: day + 1, gridRow: period + 1 }}
              />
            ));
          })}

          {blocks.map((row) => {
            const isLocked = lockedSet.has(row.offerKey);
            const isConflict = conflictKeys.has(row.offerKey);
            const opt = rowOptionLabel(row);
            const label = opt ? `${row.name}·${opt}` : row.name;

            const total = Math.min(row._stackTotal || 1, 4);
            const idx = Math.min(row._stack || 0, total - 1);
            const stackStyle =
              total > 1
                ? {
                    width: `calc(${100 / total}% - 2px)`,
                    justifySelf: 'start' as const,
                    margin: `1px 0 1px calc(${(idx * 100) / total}% + 1px)`,
                  }
                : { margin: '1px' };

            return (
              <button
                key={`mb-${row.id}-${row.weekday}-${row.start}`}
                type="button"
                onClick={() => onOpenRow(row.id)}
                title={`${label} · ${row.teacher || '—'} · ${formatPeriod(row)}`}
                style={{
                  gridColumn: row.weekday + 1,
                  gridRow: `${row.start + 1} / ${row.end + 2}`,
                  ...stackStyle,
                }}
                className={`z-10 flex flex-col justify-center overflow-hidden rounded px-1 py-0.5 text-left transition cursor-pointer ${
                  isConflict
                    ? 'border border-danger bg-danger-soft text-danger'
                    : isLocked
                      ? 'border border-stone-300 bg-stone-200/75 text-stone-700 hover:bg-stone-200'
                      : 'border border-brand-border bg-brand-soft text-brand hover:brightness-95'
                }`}
              >
                <div className="flex items-center gap-0.5 truncate text-[10px] font-semibold leading-tight">
                  {isLocked ? <Lock className="h-2.5 w-2.5 shrink-0 opacity-60" /> : null}
                  <span className="truncate">{label}</span>
                </div>
                {row.end - row.start >= 1 ? (
                  <div className="truncate text-[9px] opacity-80">{row.teacher || ''}</div>
                ) : null}
              </button>
            );
          })}

          {/* Hover preview overlay */}
          {previewBlocks.map((p) => (
            <div
              key={`mpv-${p.weekday}-${p.start}-${p.end}`}
              style={{
                gridColumn: p.weekday + 1,
                gridRow: `${p.start + 1} / ${p.end + 2}`,
              }}
              className={`pointer-events-none z-20 m-px flex items-center justify-center overflow-hidden rounded border-2 border-dashed px-1 text-[10px] font-bold ${
                p.collides
                  ? 'border-danger bg-danger-soft/90 text-danger'
                  : 'border-brand bg-brand-soft/90 text-brand'
              }`}
            >
              <span className="truncate">{p.collides ? `撞 · ${p.name}` : p.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Self-selected electives list */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-subtle/70 px-3 py-1.5 text-[11px]">
          <span className="font-semibold text-ink">本次自选</span>
          <div className="flex items-center gap-2">
            <span className="tabular-nums font-semibold text-brand">
              {selfPicked.length} 门 · {fmtCredit(stats.electiveCredits)} 分
            </span>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-line bg-surface px-2 text-[11px] font-semibold text-ink transition hover:border-brand hover:text-brand cursor-pointer"
            >
              <Share2 className="h-3 w-3" />
              导出
            </button>
          </div>
        </div>

        <div className="flex-1 divide-y divide-line/60 overflow-y-auto">
          {selfPicked.length > 0 ? (
            selfPicked.map((item) => (
              <div
                key={`${item.kind}-${item.key}`}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-ink">
                    {item.name} <span className="font-normal text-muted">· {item.teacher}</span>
                  </div>
                  {item.code ? (
                    <div className="font-mono tabular-nums truncate text-[10px] leading-tight text-muted">
                      {item.code}
                      {item.classCode ? `-${item.classCode}` : ''}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums text-[11px] font-semibold text-brand">
                    {fmtCredit(item.credit)}分
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      item.kind === 'general' ? onRemoveMooc(item.key) : onRemoveKey(item.key)
                    }
                    className="text-muted hover:text-danger cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="px-3 py-5 text-center text-xs text-muted">尚未自选课程</div>
          )}
        </div>
      </div>

      <ShareDialog
        open={shareOpen}
        dataset={dataset}
        state={state}
        onClose={() => setShareOpen(false)}
      />
    </aside>
  );
}

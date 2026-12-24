import { AlertCircle, AlertTriangle, Clock3, X } from 'lucide-react';
import { useMemo } from 'react';
import { isOnlineRows, isUnavailableGeneral } from '@/domain/classification';
import { fmtCredit } from '@/domain/format';
import { conflictWarnings, crossCampusWarnings } from '@/domain/risks';
import {
  ambiguousRequiredGroups,
  pendingCourseGroups,
  selectedGeneral,
  selectedRows,
  selectedStats,
  visibleRows,
} from '@/domain/selector';
import type { IndexedDataset, UserState } from '@/domain/types';

interface RiskStripProps {
  dataset: IndexedDataset;
  state: UserState;
  noticeMessage: string | null;
  onDismissNotice: () => void;
  onRemovePendingCourse: (offerKey: string) => void;
  onOpenCourseChoice: (block: string, name: string) => void;
}

export function RiskStrip({
  dataset,
  state,
  noticeMessage,
  onDismissNotice,
  onRemovePendingCourse,
  onOpenCourseChoice,
}: RiskStripProps) {
  const visible = useMemo(() => visibleRows(dataset, state), [dataset, state]);
  const conflicts = useMemo(() => conflictWarnings(visible), [visible]);
  const cross = useMemo(() => crossCampusWarnings(visible), [visible]);
  const plannedPending = useMemo(() => pendingCourseGroups(dataset, state), [dataset, state]);
  const ambiguousReq = useMemo(() => ambiguousRequiredGroups(dataset, state), [dataset, state]);
  const unavailable = useMemo(
    () => selectedGeneral(dataset, state).filter(isUnavailableGeneral),
    [dataset, state],
  );
  const untimedOffline = useMemo(
    () =>
      selectedRows(dataset, state).filter(
        (r) => (!r.weekday || !r.start || !r.end) && !isOnlineRows([r]),
      ),
    [dataset, state],
  );

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const overLimit = state.creditLimit > 0 && stats.credits > state.creditLimit;

  const allPending = [...plannedPending, ...ambiguousReq];
  const hasAnySignal =
    Boolean(noticeMessage) ||
    overLimit ||
    conflicts.length > 0 ||
    cross.length > 0 ||
    allPending.length > 0 ||
    unavailable.length > 0 ||
    untimedOffline.length > 0;

  if (!hasAnySignal) return null;

  return (
    <div className="no-print flex flex-wrap items-center gap-1.5">
      {noticeMessage ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-2.5 py-1 text-xs text-brand">
          <span>{noticeMessage}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            className="rounded p-0.5 hover:bg-brand/10 cursor-pointer"
            aria-label="关闭"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ) : null}

      {overLimit ? (
        <div className="tabular-nums inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs text-danger">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <strong>超学分上限</strong>
          <span>
            {fmtCredit(stats.credits)} / {fmtCredit(state.creditLimit)} 分
          </span>
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs text-danger">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <strong className="shrink-0">{conflicts.length} 冲突</strong>
          <span className="max-w-[380px] truncate">{conflicts.slice(0, 2).join('；')}</span>
        </div>
      ) : null}

      {cross.length > 0 ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-warn-border bg-warn-soft px-2.5 py-1 text-xs text-warn">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <strong className="shrink-0">{cross.length} 跨校区</strong>
          <span className="max-w-[340px] truncate">{cross.slice(0, 2).join('；')}</span>
        </div>
      ) : null}

      {allPending.length > 0 ? (
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-pending-border bg-pending-soft px-2.5 py-1 text-xs text-pending">
          <Clock3 className="h-3.5 w-3.5 shrink-0" />
          <strong>待选 {allPending.length}</strong>
          {allPending.slice(0, 4).map((g) => (
            <span
              key={g.id}
              className="inline-flex items-center gap-1 rounded border border-pending-border/80 bg-surface px-1.5 py-px text-[11px] text-ink"
            >
              {g.name}
              {g.kind === 'planned' ? (
                <button
                  type="button"
                  onClick={() => onRemovePendingCourse(g.keys[0])}
                  className="text-danger hover:underline cursor-pointer"
                >
                  ×
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenCourseChoice(g.block, g.name)}
                  className="text-brand hover:underline cursor-pointer"
                >
                  选班
                </button>
              )}
            </span>
          ))}
        </div>
      ) : null}

      {unavailable.length > 0 ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs text-danger">
          <strong>{unavailable.length} 门不可选</strong>
          <span>{unavailable.map((g) => g.name).join('、')}</span>
        </div>
      ) : null}

      {untimedOffline.length > 0 ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-subtle px-2.5 py-1 text-xs text-muted">
          <span>{untimedOffline.length} 条无固定节次</span>
        </div>
      ) : null}
    </div>
  );
}

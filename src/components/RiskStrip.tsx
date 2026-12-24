import { AlertCircle, AlertTriangle } from 'lucide-react';
import { useMemo } from 'react';
import { fmtCredit } from '@/domain/format';
import { conflictWarnings, crossCampusWarnings } from '@/domain/risks';
import { selectedStats, visibleRows } from '@/domain/selector';
import type { IndexedDataset, UserState } from '@/domain/types';

interface RiskStripProps {
  dataset: IndexedDataset;
  state: UserState;
}

export function RiskStrip({ dataset, state }: RiskStripProps) {
  const visible = useMemo(() => visibleRows(dataset, state), [dataset, state]);
  const conflicts = useMemo(() => conflictWarnings(visible), [visible]);
  const cross = useMemo(() => crossCampusWarnings(visible), [visible]);
  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const overLimit = state.creditLimit > 0 && stats.credits > state.creditLimit;

  if (!overLimit && !conflicts.length && !cross.length) return null;

  return (
    <div className="no-print flex flex-wrap items-center gap-1.5">
      {overLimit ? (
        <div className="tabular-nums inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs text-danger">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <strong>
            超上限 {fmtCredit(stats.credits)}/{fmtCredit(state.creditLimit)}分
          </strong>
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs text-danger">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <strong className="shrink-0">{conflicts.length} 冲突</strong>
          <span className="max-w-[400px] truncate">{conflicts.slice(0, 2).join('；')}</span>
        </div>
      ) : null}

      {cross.length > 0 ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-warn-border bg-warn-soft px-2.5 py-1 text-xs text-warn">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <strong className="shrink-0">{cross.length} 跨校区</strong>
          <span className="max-w-[360px] truncate">{cross.slice(0, 2).join('；')}</span>
        </div>
      ) : null}
    </div>
  );
}

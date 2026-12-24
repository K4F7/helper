import { ChevronDown, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { useMemo } from 'react';
import { fmtCredit } from '@/domain/format';
import { selectedStats } from '@/domain/selector';
import type { IndexedDataset, UserState } from '@/domain/types';
import { Button } from './ui/button';

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  onOpenSetup: () => void;
  onSetWeek: (week: number) => void;
  onSetCreditLimit: (limit: number) => void;
}

export function TopBar({
  dataset,
  state,
  onOpenSetup,
  onSetWeek,
  onSetCreditLimit,
}: TopBarProps) {
  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const limit = state.creditLimit || 30;
  const overLimit = limit > 0 && stats.credits > limit;
  const remaining = Math.max(0, limit - stats.credits);

  const lockedPct = limit > 0 ? Math.min(100, (stats.lockedCredits / limit) * 100) : 0;
  const electivePct =
    limit > 0 ? Math.min(100 - lockedPct, (stats.electiveCredits / limit) * 100) : 0;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-2">
        {/* Class Switcher */}
        <button
          type="button"
          onClick={onOpenSetup}
          className="inline-flex h-8 max-w-[240px] shrink-0 items-center gap-1.5 rounded-lg border border-line bg-subtle px-2.5 text-xs font-semibold text-ink transition hover:border-brand cursor-pointer"
        >
          <span className="truncate">{state.currentClass}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
        </button>

        {/* Center: 3-part Semester Credit Budget (Locked Presets + Self-Selected vs Limit) */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-3 text-xs">
          <div className="tabular-nums flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-muted">
              <Lock className="h-3 w-3" />
              预选 <strong className="text-ink">{fmtCredit(stats.lockedCredits)}</strong>
            </span>
            <span className="text-line-strong">+</span>
            <span className="text-muted">
              自选 <strong className="text-brand">{fmtCredit(stats.electiveCredits)}</strong>
            </span>
            <span className="text-line-strong">=</span>
            <span className={`font-bold ${overLimit ? 'text-danger' : 'text-ink'}`}>
              {fmtCredit(stats.credits)}
            </span>
            <span className="text-muted">/</span>
            <label className="inline-flex items-center gap-1 text-muted">
              上限
              <input
                type="number"
                min="1"
                max="60"
                step="0.5"
                value={limit}
                onChange={(e) => onSetCreditLimit(Number(e.target.value || 0))}
                className="tabular-nums h-6 w-12 rounded border border-line bg-subtle px-1 text-center text-xs font-bold text-ink outline-none focus:border-brand focus:bg-surface"
              />
              分
            </label>
          </div>

          <div className="hidden h-2 w-36 overflow-hidden rounded-full bg-line sm:flex">
            <div className="h-full bg-stone-500 transition-all" style={{ width: `${lockedPct}%` }} />
            <div
              className={`h-full transition-all ${overLimit ? 'bg-danger' : 'bg-brand'}`}
              style={{ width: `${electivePct}%` }}
            />
          </div>

          <span
            className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              overLimit
                ? 'bg-danger-soft text-danger'
                : 'bg-brand-soft text-brand'
            }`}
          >
            {overLimit
              ? `超 ${fmtCredit(stats.credits - limit)} 分（多余不计）`
              : `还可自选 ${fmtCredit(remaining)} 分`}
          </span>
        </div>

        {/* Week Stepper */}
        <div className="flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-line bg-subtle px-1">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => onSetWeek(state.week - 1)}
            aria-label="上一周"
            className="h-6 w-6"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="tabular-nums min-w-[44px] text-center text-xs font-semibold text-ink">
            第 {state.week} 周
          </span>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => onSetWeek(state.week + 1)}
            aria-label="下一周"
            className="h-6 w-6"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </header>
  );
}

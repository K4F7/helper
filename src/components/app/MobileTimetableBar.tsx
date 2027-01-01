import { CalendarDays } from "lucide-react";
import { useMemo } from "react";

import { fmtCredit } from "@/domain/format";
import { conflictWarnings } from "@/domain/risks";
import { buildSelectionSummary } from "@/domain/selectionSummary";
import { selectedRows, selectedStats } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";
import { trackFeatureUsed } from "@/services/telemetry";

interface MobileTimetableBarProps {
  readonly dataset: IndexedDataset;
  readonly state: UserState;
}

export const MobileTimetableBar = ({ dataset, state }: MobileTimetableBarProps) => {
  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);

  const allSelectedRows = useMemo(() => selectedRows(dataset, state), [dataset, state]);

  const conflicts = useMemo(
    () => conflictWarnings(allSelectedRows, state.week),
    [allSelectedRows, state.week]
  );

  const { selfPicked } = useMemo(() => buildSelectionSummary(dataset, state), [dataset, state]);

  return (
    <div className="border-line bg-surface/95 sticky bottom-0 z-30 flex items-center justify-between gap-3 border-t px-4 py-2 shadow-sm backdrop-blur-xs lg:hidden">
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <span className="text-ink truncate font-semibold tabular-nums">
          {fmtCredit(stats.credits)} / {fmtCredit(state.creditLimit)} 分
        </span>
        <span className="text-muted shrink-0 tabular-nums">自选 {selfPicked.length} 门</span>
        {conflicts.length > 0 ? (
          <span className="text-danger shrink-0 text-[11px] font-semibold">有撞课</span>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => {
          trackFeatureUsed("mobile_timetable_jump", {
            selected_count: selfPicked.length,
            has_conflict: conflicts.length > 0,
          });
          document.querySelector("#workspace-timetable")?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }}
        className="border-brand bg-brand hover:bg-brand-hover inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold text-white shadow-2xs transition"
      >
        <CalendarDays className="h-3.5 w-3.5" />
        课表与清单 ↓
      </button>
    </div>
  );
};

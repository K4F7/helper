import { AlertCircle, AlertTriangle } from "lucide-react";

import { fmtCredit } from "@/domain/format";
import type { buildSelectionSummary } from "@/domain/selectionSummary";

interface TimetableAlertsProps {
  readonly overLimit: boolean;
  readonly overCredits: number;
  readonly conflicts: readonly string[];
  readonly cross: readonly string[];
  readonly droppedAdmin: ReturnType<typeof buildSelectionSummary>["droppedAdmin"];
}

export const TimetableAlerts = ({
  overLimit,
  overCredits,
  conflicts,
  cross,
  droppedAdmin,
}: TimetableAlertsProps) => {
  if (!overLimit && conflicts.length === 0 && cross.length === 0 && droppedAdmin.length === 0) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {droppedAdmin.length > 0 ? (
        <div className="border-warn-border bg-warn-soft text-warn flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>行政课未选回：</strong>
            {droppedAdmin.map((d) => d.name).join("、")}
          </span>
        </div>
      ) : null}
      {overLimit ? (
        <div className="border-danger-border bg-danger-soft text-danger flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="font-semibold">超上限 {fmtCredit(overCredits)} 分（多余不计入）</span>
        </div>
      ) : null}
      {conflicts.length > 0 ? (
        <div className="border-danger-border bg-danger-soft text-danger flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>时间冲突：</strong>
            {conflicts.join("；")}
          </span>
        </div>
      ) : null}
      {cross.length > 0 ? (
        <div className="border-warn-border bg-warn-soft text-warn flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>跨校区：</strong>
            {cross.join("；")}
          </span>
        </div>
      ) : null}
    </div>
  );
};

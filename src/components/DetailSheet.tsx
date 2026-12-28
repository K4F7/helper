import {
  blockTitle,
  examLabel,
  isOnlineRows,
  rowBlock,
  rowOptionLabel,
} from "@/domain/classification";
import { formatPeriod } from "@/domain/courseMeta";
import { fmtCredit } from "@/domain/format";
import { formatCourseCode } from "@/domain/selectionSummary";
import { findScheduleRowById } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";

import { CopyCodeChip } from "./CopyCodeChip";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

export type DetailDrawerState =
  | { readonly kind: "closed" }
  | { readonly kind: "row"; readonly rowId: string | number };

interface DetailSheetProps {
  drawer: DetailDrawerState;
  dataset: IndexedDataset;
  state: UserState;
  onClose: () => void;
  onRemoveSelectedRow: (rowId: string | number) => void;
}

export const DetailSheet = ({
  drawer,
  dataset,
  state,
  onClose,
  onRemoveSelectedRow,
}: DetailSheetProps) => {
  if (drawer.kind === "closed") {
    return null;
  }

  const row = findScheduleRowById(dataset, drawer.rowId);

  if (!row) {
    return null;
  }

  const isSelected = state.selectedKeys.includes(row.offerKey);
  const isLocked = state.lockedKeys.includes(row.offerKey);
  const opt = rowOptionLabel(row);

  const exam = examLabel({
    exam: row.exam ?? "",
    category: row.category,
    online: isOnlineRows([row]),
  });

  const codeStr = formatCourseCode(row.code, (row.classCode ?? "").trim());

  let actionFooter = null;

  if (isLocked) {
    actionFooter = (
      <div className="border-line text-muted mt-5 border-t pt-4 text-xs">
        行政预选课
      </div>
    );
  } else if (isSelected) {
    actionFooter = (
      <div className="border-line mt-5 border-t pt-4">
        <Button
          variant="danger"
          onClick={() => {
            onRemoveSelectedRow(row.id);
            onClose();
          }}
        >
          退选
        </Button>
      </div>
    );
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => {
        if (!o) {
          onClose();
        }
      }}
      title={opt ? `${row.name} · ${opt}` : row.name}
      subtitle={`${row.teacher || "—"} · ${fmtCredit(row.credit)}学分`}
    >
      <dl className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-xs">
        <dt className="text-muted">编号</dt>
        <dd className="m-0">
          {codeStr ? (
            <CopyCodeChip code={codeStr} copyValue={row.code} />
          ) : (
            <span className="text-muted">—</span>
          )}
        </dd>

        <dt className="text-muted">教师</dt>
        <dd className="text-ink m-0 font-semibold">{row.teacher || "—"}</dd>

        <dt className="text-muted">考核</dt>
        <dd className="text-ink m-0 font-semibold">{exam || "未标明"}</dd>

        <dt className="text-muted">时间</dt>
        <dd className="text-brand m-0 font-semibold tabular-nums">
          {formatPeriod(row)}
        </dd>

        <dt className="text-muted">周次</dt>
        <dd className="text-ink m-0 tabular-nums">
          {row.weeksRaw ? `${row.weeksRaw}周` : "未标明"}
        </dd>

        <dt className="text-muted">地点</dt>
        <dd className="text-ink m-0">
          {[row.campus, row.place].filter(Boolean).join(" · ") || "—"}
        </dd>

        <dt className="text-muted">板块</dt>
        <dd className="text-ink m-0">{blockTitle(rowBlock(row))}</dd>
      </dl>

      {actionFooter}
    </Sheet>
  );
};

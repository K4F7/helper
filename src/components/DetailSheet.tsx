import type { IndexedDataset, UserState } from "@/domain/types";

import { CopyCodeChip } from "./CopyCodeChip";
import { resolveDetailSheetViewModel } from "./detailSheetHelpers";
import type { DetailDrawerState } from "./detailSheetHelpers";
import { Button } from "./ui/button";
import { Sheet } from "./ui/sheet";

export type { DetailDrawerState } from "./detailSheetHelpers";

interface DetailSheetProps {
  drawer: DetailDrawerState;
  dataset: IndexedDataset;
  state: UserState;
  onClose: () => void;
  onRemoveSelectedRow: (rowId: string | number) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
}

export const DetailSheet = ({
  drawer,
  dataset,
  state,
  onClose,
  onRemoveSelectedRow,
  onSelectKey,
  onRemoveKey,
  onAddMooc,
  onRemoveMooc,
}: DetailSheetProps) => {
  const vm = resolveDetailSheetViewModel(drawer, dataset, state);

  if (!vm) {
    return null;
  }

  let actionFooter = null;

  if (vm.action.kind === "locked") {
    actionFooter = (
      <div className="border-line text-muted mt-5 border-t pt-4 text-xs">行政预选课</div>
    );
  } else if (vm.action.kind === "selected_row") {
    const { rowId } = vm.action;
    actionFooter = (
      <div className="border-line mt-5 border-t pt-4">
        <Button
          variant="danger"
          onClick={() => {
            onRemoveSelectedRow(rowId);
            onClose();
          }}
        >
          退选
        </Button>
      </div>
    );
  } else if (vm.action.kind === "selected_offer") {
    const { offerKey } = vm.action;
    actionFooter = (
      <div className="border-line mt-5 border-t pt-4">
        <Button
          variant="danger"
          onClick={() => {
            onRemoveKey(offerKey);
            onClose();
          }}
        >
          退选
        </Button>
      </div>
    );
  } else if (vm.action.kind === "unselected_offer") {
    const { offerKey, rowId, allowCrossScope } = vm.action;
    actionFooter = (
      <div className="border-line mt-5 border-t pt-4">
        <Button
          variant="primary"
          onClick={() => {
            onSelectKey(offerKey, rowId, allowCrossScope);
            onClose();
          }}
        >
          选课
        </Button>
      </div>
    );
  } else if (vm.action.kind === "selected_general") {
    const { key } = vm.action;
    actionFooter = (
      <div className="border-line mt-5 border-t pt-4">
        <Button
          variant="danger"
          onClick={() => {
            onRemoveMooc(key);
            onClose();
          }}
        >
          退选
        </Button>
      </div>
    );
  } else {
    const { key } = vm.action;
    actionFooter = (
      <div className="border-line mt-5 border-t pt-4">
        <Button
          variant="primary"
          onClick={() => {
            onAddMooc(key);
            onClose();
          }}
        >
          选课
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
      title={vm.title}
      subtitle={vm.subtitle}
    >
      <dl className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-xs">
        <dt className="text-muted">编号</dt>
        <dd className="m-0">
          {vm.codeStr ? (
            <CopyCodeChip code={vm.codeStr} copyValue={vm.rawCode} />
          ) : (
            <span className="text-muted">—</span>
          )}
        </dd>

        <dt className="text-muted">教师</dt>
        <dd className="text-ink m-0 font-semibold">{vm.teacher}</dd>

        <dt className="text-muted">考核</dt>
        <dd className="text-ink m-0 font-semibold">{vm.exam}</dd>

        <dt className="text-muted">时间</dt>
        <dd className="text-brand m-0 font-semibold tabular-nums">{vm.timeText}</dd>

        <dt className="text-muted">周次</dt>
        <dd className="text-ink m-0 tabular-nums">{vm.weeksText}</dd>

        <dt className="text-muted">地点</dt>
        <dd className="text-ink m-0">{vm.placeText}</dd>

        <dt className="text-muted">板块</dt>
        <dd className="text-ink m-0">{vm.blockText}</dd>
      </dl>

      {actionFooter}
    </Sheet>
  );
};

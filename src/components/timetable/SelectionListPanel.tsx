import { Share2, Undo2 } from "lucide-react";

import { fmtCredit } from "@/domain/format";
import { formatCourseCode } from "@/domain/selectionSummary";
import type { buildSelectionSummary } from "@/domain/selectionSummary";
import type { BackupTarget, IndexedDataset, IndexedScheduleRow } from "@/domain/types";

import type { TimetablePreview } from "../catalog/catalogHelpers";
import { CopyCodeChip } from "../CopyCodeChip";
import { QuickTip } from "../ui/tooltip";
import { SelectionEmptyGuide } from "./SelectionEmptyGuide";
import { SelfPickedItemCard } from "./SelfPickedItemCard";

interface SelectionListPanelProps {
  readonly dataset: IndexedDataset;
  readonly currentClass: string;
  readonly allSelectedRows: readonly IndexedScheduleRow[];
  readonly selfPicked: ReturnType<typeof buildSelectionSummary>["selfPicked"];
  readonly swappedAdmin: ReturnType<typeof buildSelectionSummary>["swappedAdmin"];
  readonly droppedAdmin: ReturnType<typeof buildSelectionSummary>["droppedAdmin"];
  readonly selfPickedCredits: number;
  readonly historyLength: number;
  readonly backupTargetPrimary: string | null;
  readonly onUndo: () => void;
  readonly onOpenShare: () => void;
  readonly onRemoveKey: (offerKey: string) => void;
  readonly onRemoveMooc: (gid: string) => void;
  readonly onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  readonly onTogglePickBackup: (primaryId: string) => void;
  readonly onRestoreAdminPreset: (presetOfferKey: string) => void;
  readonly onHoverPreview: (preview: TimetablePreview | null) => void;
}

export const SelectionListPanel = ({
  dataset,
  currentClass,
  allSelectedRows,
  selfPicked,
  swappedAdmin,
  droppedAdmin,
  selfPickedCredits,
  historyLength,
  backupTargetPrimary,
  onUndo,
  onOpenShare,
  onRemoveKey,
  onRemoveMooc,
  onRemoveBackup,
  onTogglePickBackup,
  onRestoreAdminPreset,
  onHoverPreview,
}: SelectionListPanelProps) => {
  const hasAdminChanges = swappedAdmin.length > 0 || droppedAdmin.length > 0;

  let selfPickedContent = null;

  if (selfPicked.length > 0) {
    selfPickedContent = (
      <div>
        {hasAdminChanges ? <div className="border-line/60 mx-3 border-t" /> : null}
        <div className="divide-line/45 divide-y">
          {selfPicked.map((item) => (
            <SelfPickedItemCard
              key={`${item.kind}-${item.key}`}
              dataset={dataset}
              allSelectedRows={allSelectedRows}
              item={item}
              backupTargetPrimary={backupTargetPrimary}
              onRemoveKey={onRemoveKey}
              onRemoveMooc={onRemoveMooc}
              onRemoveBackup={onRemoveBackup}
              onTogglePickBackup={onTogglePickBackup}
              onHoverPreview={onHoverPreview}
            />
          ))}
        </div>
      </div>
    );
  } else if (!hasAdminChanges) {
    selfPickedContent = <SelectionEmptyGuide currentClass={currentClass} />;
  }

  return (
    <div className="border-line bg-surface flex min-h-[120px] flex-1 flex-col overflow-hidden rounded-xl border shadow-2xs">
      <div className="border-line bg-subtle/70 flex items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px]">
        <span className="text-ink font-semibold">{hasAdminChanges ? "选课清单" : "本次自选"}</span>
        <div className="flex items-center gap-2">
          {hasAdminChanges ? (
            <span className="text-muted font-semibold tabular-nums">
              {droppedAdmin.length > 0 ? (
                <>
                  未补 <span className="text-warn">{droppedAdmin.length}</span>
                  {swappedAdmin.length > 0 || selfPicked.length > 0 ? (
                    <span className="text-line-strong mx-1">·</span>
                  ) : null}
                </>
              ) : null}
              {swappedAdmin.length > 0 ? (
                <>
                  换班 <span className="text-ink">{swappedAdmin.length}</span>
                  {selfPicked.length > 0 ? <span className="text-line-strong mx-1">·</span> : null}
                </>
              ) : null}
              {selfPicked.length > 0 ? (
                <>
                  自选 <span className="text-brand">{selfPicked.length}</span>
                </>
              ) : null}
            </span>
          ) : (
            <span className="text-brand font-semibold tabular-nums">
              {selfPicked.length} 门 · {fmtCredit(selfPickedCredits)} 分
            </span>
          )}
          <QuickTip
            content={
              historyLength > 0 ? "撤销上一步 (⌘Z / Ctrl+Z)" : "暂无可撤销操作 (⌘Z / Ctrl+Z)"
            }
          >
            <span className="inline-flex">
              <button
                type="button"
                disabled={historyLength === 0}
                onClick={onUndo}
                aria-label="撤销上一步"
                className="border-line bg-surface text-ink hover:border-brand hover:text-brand inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3 w-3" />
              </button>
            </span>
          </QuickTip>
          <button
            type="button"
            onClick={onOpenShare}
            className="border-line bg-surface text-ink hover:border-brand hover:text-brand inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition"
          >
            <Share2 className="h-3 w-3" />
            导出
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {droppedAdmin.length > 0 ? (
          <div className="divide-line/45 bg-warn-soft/30 divide-y">
            {droppedAdmin.map((item) => (
              <div
                key={`drop-${item.key}`}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="bg-warn-soft text-warn inline-flex h-[18px] shrink-0 items-center justify-center rounded px-1 text-[10px] font-bold">
                      未补
                    </span>
                    <span className="text-ink truncate font-semibold">{item.name}</span>
                  </div>
                  <div className="text-muted mt-0.5 truncate text-[11px]">
                    原：{item.teacher} · {item.time}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreAdminPreset(item.key);
                  }}
                  className="border-warn-border bg-surface text-warn hover:bg-warn-soft h-6 shrink-0 cursor-pointer rounded-md border px-2 text-[11px] font-semibold transition"
                >
                  恢复原班
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {swappedAdmin.length > 0 ? (
          <div className="divide-line/45 divide-y">
            {droppedAdmin.length > 0 ? <div className="border-line/60 mx-3 border-t" /> : null}
            {swappedAdmin.map((item) => {
              const oldCodeStr = formatCourseCode(item.oldCode, item.oldClassCode);

              const newCodeStr = formatCourseCode(item.code, item.classCode);

              return (
                <div key={`swap-${item.key}`} className="px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink truncate font-semibold">{item.name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-muted text-[11px] tabular-nums">
                        {fmtCredit(item.credit)}分
                      </span>
                      <QuickTip content="移除此换班（可在行政预选恢复原班）">
                        <button
                          type="button"
                          aria-label={`移除 ${item.name} 换班`}
                          onClick={() => {
                            onRemoveKey(item.key);
                          }}
                          className="text-muted hover:bg-danger-soft hover:text-danger grid h-5 w-5 cursor-pointer place-items-center rounded transition"
                        >
                          ×
                        </button>
                      </QuickTip>
                    </div>
                  </div>

                  <div className="mt-1.5 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] leading-snug">
                      <span className="bg-danger-soft text-danger inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded text-[10px] font-bold">
                        退
                      </span>
                      <span className="text-muted decoration-danger/40 min-w-0 flex-1 truncate line-through">
                        {item.oldTeacher} · {item.oldTime}
                      </span>
                      {oldCodeStr ? (
                        <span className="text-muted decoration-danger/40 shrink-0 font-mono text-[11.5px] tabular-nums line-through">
                          {oldCodeStr}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] leading-snug">
                      <span className="bg-brand-soft text-brand inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded text-[10px] font-bold">
                        选
                      </span>
                      <span className="text-ink min-w-0 flex-1 truncate">
                        <span className="font-semibold">{item.teacher}</span>
                        <span className="text-brand font-medium tabular-nums"> · {item.time}</span>
                      </span>
                      {newCodeStr ? (
                        <CopyCodeChip
                          code={newCodeStr}
                          copyValue={item.code}
                          telemetrySource="swapped_admin"
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {selfPickedContent}
      </div>
    </div>
  );
};

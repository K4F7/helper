import { Check } from "lucide-react";

import type { WorkflowTab } from "@/domain/candidates";
import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";

import { Button } from "../../ui/button";
import { Dialog } from "../../ui/dialog";
import type { SlotFilter } from "../catalogHelpers";
import { resolveDimensionPillClass } from "./catalogTypes";
import type { BackupContextState } from "./catalogTypes";

interface BackupModeBannerProps {
  readonly backupContext: BackupContextState;
  readonly activeTab: WorkflowTab;
  readonly slotFilter: SlotFilter | null;
  readonly onSlotFilterChange: (slot: SlotFilter | null) => void;
  readonly onCancelPickBackup: () => void;
}

export const BackupModeBanner = ({
  backupContext,
  activeTab,
  slotFilter,
  onSlotFilterChange,
  onCancelPickBackup,
}: BackupModeBannerProps) => {
  const { primarySlot } = backupContext;

  const canFilterSameSlot =
    primarySlot !== null && activeTab !== "online" && activeTab !== "locked";

  const isSameSlot =
    primarySlot !== null &&
    slotFilter !== null &&
    slotFilter.weekday === primarySlot.weekday &&
    slotFilter.start === primarySlot.start &&
    slotFilter.end === primarySlot.end;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/80 bg-amber-50/85 px-4 py-2 text-xs text-amber-900">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
          备选模式
        </span>
        <span>
          正在为 <strong>《{backupContext.ctx.primaryName}》</strong> 挑选备选（
          <span className="font-semibold tabular-nums">
            {backupContext.count}/{MAX_BACKUPS_PER_COURSE}
          </span>
          ）
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        {canFilterSameSlot ? (
          <button
            type="button"
            onClick={() => {
              onSlotFilterChange(isSameSlot ? null : primarySlot);
            }}
            className="h-6 cursor-pointer rounded-md border border-amber-400/80 bg-white px-2 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-100/60"
          >
            {isSameSlot ? "取消同时段筛选" : "只看同时段"}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onCancelPickBackup}
          className="h-6 cursor-pointer rounded-md bg-amber-600 px-2.5 text-[11px] font-semibold text-white transition hover:bg-amber-700"
        >
          完成
        </button>
      </div>
    </div>
  );
};

interface DimensionFilterBarProps {
  readonly activeTab: WorkflowTab;
  readonly options: readonly {
    readonly block: string;
    readonly short: string;
  }[];
  readonly totalCount: number;
  readonly moduleCounts: Readonly<Record<string, number>>;
  readonly effectiveModuleFilter: string;
  readonly satisfiedBlockSet: ReadonlySet<string>;
  readonly onSelectModule: (block: string) => void;
}

export const DimensionFilterBar = ({
  activeTab,
  options,
  totalCount,
  moduleCounts,
  effectiveModuleFilter,
  satisfiedBlockSet,
  onSelectModule,
}: DimensionFilterBarProps) => {
  if (options.length === 0) {
    return null;
  }

  return (
    <div className="border-line/70 bg-subtle/30 flex flex-wrap items-center gap-1.5 border-b px-4 py-1.5 text-[11px]">
      <span className="text-muted mr-0.5">{activeTab === "round1" ? "维度" : "模块"}</span>
      <button
        type="button"
        onClick={() => {
          onSelectModule("");
        }}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition ${
          effectiveModuleFilter === ""
            ? "border-brand bg-brand text-white"
            : "border-line bg-surface text-muted hover:border-brand/60 hover:text-ink"
        }`}
      >
        <span>全部</span>
        <span className={effectiveModuleFilter === "" ? "opacity-80" : "text-muted"}>
          {totalCount}
        </span>
      </button>
      {options.map((opt) => {
        const count = moduleCounts[opt.block] || 0;
        const active = effectiveModuleFilter === opt.block;
        const done = satisfiedBlockSet.has(opt.block);

        return (
          <button
            key={opt.block}
            type="button"
            title={done ? "该维度已满足/已修" : undefined}
            onClick={() => {
              onSelectModule(active ? "" : opt.block);
            }}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition ${resolveDimensionPillClass(
              active,
              done
            )}`}
          >
            {done ? <Check className="h-3 w-3 shrink-0" /> : null}
            <span>{opt.short}</span>
            <span className={active ? "opacity-80" : "text-muted"}>{count}</span>
          </button>
        );
      })}
    </div>
  );
};

interface OverflowConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
}

export const OverflowConfirmDialog = ({
  open,
  onOpenChange,
  onConfirm,
}: OverflowConfirmDialogProps) => (
  <Dialog
    open={open}
    onOpenChange={onOpenChange}
    title="开启「捡漏」模式（第二轮选专业课）"
    className="w-[min(460px,calc(100vw-24px))]"
  >
    <div className="text-ink space-y-3 p-4 text-xs leading-relaxed">
      <p>
        该模式用于<strong>第二轮选课（外专业课阶段）</strong>
        选专业课：开启后会同时显示同年级同专业
        <strong>其他行政班</strong>的专业选修班次。
      </p>
      <p className="text-muted">
        这些外班班次在第一轮不对本班开放，仅在第一轮未选满且第二轮开放给外班时才能捡漏；页面中会用
        <span className="mx-1 inline-flex rounded border border-orange-400 bg-orange-50 px-1.5 py-px font-semibold text-orange-800">
          捡漏
        </span>
        橙色标签单独区分。
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <Button
          variant="default"
          size="sm"
          onClick={() => {
            onOpenChange(false);
          }}
        >
          取消
        </Button>
        <Button
          size="sm"
          className="border-orange-500 bg-orange-500 text-white hover:bg-orange-600"
          onClick={onConfirm}
        >
          确认开启捡漏
        </Button>
      </div>
    </div>
  </Dialog>
);

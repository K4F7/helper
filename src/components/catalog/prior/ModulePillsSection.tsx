import { Check } from "lucide-react";

import { MAX_MODULE_CREDITS, OPEN_ELECTIVE_BLOCK } from "@/domain/constants";
import type { MAJOR_ELECTIVE_BLOCK } from "@/domain/constants";
import type { CreditDimensionRow } from "@/domain/creditDimensions";

import {
  getModuleButtonClass,
  getModuleButtonTitle,
  getModuleStatusText,
} from "./priorProgressState";

interface ModulePillsSectionProps {
  planLabel: string | null;
  toggleableRows: readonly CreditDimensionRow[];
  openRow: CreditDimensionRow | undefined;
  editingOpenTarget: boolean;
  openReqDraft: string;
  hasCustomReq: boolean;
  onToggleOpenTarget: () => void;
  onToggleModule: (block: string) => void;
  onUpdateTargetDraft: (
    block: typeof MAJOR_ELECTIVE_BLOCK | typeof OPEN_ELECTIVE_BLOCK,
    raw: string,
    presetRequired: number | null,
    formatOnBlur: boolean,
    badInput?: boolean
  ) => void;
  onResetCustomReq: () => void;
}

export const ModulePillsSection = ({
  planLabel,
  toggleableRows,
  openRow,
  editingOpenTarget,
  openReqDraft,
  hasCustomReq,
  onToggleOpenTarget,
  onToggleModule,
  onUpdateTargetDraft,
  onResetCustomReq,
}: ModulePillsSectionProps) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="text-ink font-semibold">已修模块</span>
        {planLabel !== null && planLabel !== "" ? (
          <span className="bg-subtle text-muted truncate rounded px-1.5 py-px text-[10px]">
            {planLabel}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onToggleOpenTarget}
        className="text-muted hover:text-brand focus-visible:ring-brand/40 shrink-0 cursor-pointer rounded text-[10px] transition outline-none focus-visible:ring-2"
      >
        {editingOpenTarget ? "收起" : "改要求"}
      </button>
    </div>

    <div className="grid grid-cols-2 gap-1.5">
      {toggleableRows.map((row) => {
        const lockedByCurrent = row.autoSatisfied && !row.manualDone;

        return (
          <button
            key={row.block}
            type="button"
            disabled={lockedByCurrent}
            onClick={() => {
              onToggleModule(row.block);
            }}
            title={getModuleButtonTitle(lockedByCurrent, row.required, row.manualDone)}
            className={`inline-flex h-7 items-center justify-between gap-1 rounded-md border px-2 text-[11px] font-medium transition ${getModuleButtonClass(
              lockedByCurrent,
              row.satisfied
            )}`}
          >
            <span className="inline-flex min-w-0 items-center gap-1">
              {row.satisfied ? <Check className="h-3 w-3 shrink-0" /> : null}
              <span className="truncate">{row.short}</span>
            </span>
            <span
              className={`shrink-0 text-[10px] tabular-nums ${
                row.satisfied ? "text-brand font-semibold" : "text-muted"
              }`}
            >
              {getModuleStatusText(row)}
            </span>
          </button>
        );
      })}
    </div>

    {editingOpenTarget && openRow !== undefined ? (
      <div className="border-line/80 bg-subtle/40 flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-[11px]">
        <label className="text-muted inline-flex items-center gap-1.5">
          <span>学科开放要求</span>
          <input
            type="number"
            min="0"
            max={MAX_MODULE_CREDITS}
            step="0.5"
            placeholder={openRow.presetRequired === null ? "未设" : String(openRow.presetRequired)}
            value={openReqDraft}
            onChange={(e) => {
              onUpdateTargetDraft(
                OPEN_ELECTIVE_BLOCK,
                e.target.value,
                openRow.presetRequired,
                false,
                e.target.validity.badInput
              );
            }}
            onBlur={(e) => {
              onUpdateTargetDraft(
                OPEN_ELECTIVE_BLOCK,
                e.target.value,
                openRow.presetRequired,
                true
              );
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="border-line bg-surface text-ink focus:border-brand h-6 w-12 rounded border px-1.5 text-center text-[11px] font-semibold tabular-nums outline-none"
          />
          <span>分</span>
        </label>
        {hasCustomReq ? (
          <button
            type="button"
            onClick={onResetCustomReq}
            className="text-muted hover:text-brand cursor-pointer text-[10px] transition"
          >
            恢复默认
          </button>
        ) : null}
      </div>
    ) : null}
  </div>
);

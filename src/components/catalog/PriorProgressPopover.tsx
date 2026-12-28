import { SlidersHorizontal } from "lucide-react";

import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  MAJOR_ELECTIVE_BLOCK,
  OPEN_ELECTIVE_BLOCK,
  SCHOOL_MOOC_CREDIT_LIMIT,
  SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT,
} from "@/domain/constants";
import type { CreditDimensionLedger } from "@/domain/creditDimensions";
import type { PriorProgressPatch } from "@/domain/types";

import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { ModulePillsSection } from "./prior/ModulePillsSection";
import {
  MajorElectiveSection,
  OnlineQuotasSection,
  TriggerSummary,
} from "./prior/PriorCreditSections";
import { getTriggerToneClass, getTriggerTooltip } from "./prior/priorProgressState";
import { usePriorProgressDrafts } from "./prior/usePriorProgressDrafts";

interface PriorProgressPopoverProps {
  ledger: CreditDimensionLedger;
  priorExternalOnlineCredits: number;
  priorSchoolMoocCredits: number;
  currentExternalOnlineCredits?: number;
  currentSchoolMoocCredits?: number;
  showOnlineQuotas?: boolean;
  completedModules: readonly string[];
  priorModuleCredits: Readonly<Record<string, number>>;
  req: Readonly<Record<string, number>>;
  onChange: (patch: PriorProgressPatch) => void;
}

export const PriorProgressPopover = ({
  ledger,
  priorExternalOnlineCredits,
  priorSchoolMoocCredits,
  currentExternalOnlineCredits = 0,
  currentSchoolMoocCredits = 0,
  showOnlineQuotas = false,
  completedModules,
  priorModuleCredits,
  req,
  onChange,
}: PriorProgressPopoverProps) => {
  const toggleableRows = ledger.rows.filter((r) => r.toggleable);
  const majorRow = ledger.rows.find((r) => r.block === MAJOR_ELECTIVE_BLOCK);
  const openRow = ledger.rows.find((r) => r.block === OPEN_ELECTIVE_BLOCK);
  const satisfiedToggleCount = toggleableRows.filter((r) => r.satisfied).length;
  const currentMajorPrior = priorModuleCredits[MAJOR_ELECTIVE_BLOCK] ?? 0;

  const {
    ui,
    handleOpenChange,
    updateOnlineDraft,
    updateMajorPriorDraft,
    updateTargetDraft,
    toggleModule,
    handleToggleOpenTarget,
    handleResetCustomReq,
    handleClearPrior,
  } = usePriorProgressDrafts({
    priorExternalOnlineCredits,
    priorSchoolMoocCredits,
    currentMajorPrior,
    majorRow,
    openRow,
    completedModules,
    priorModuleCredits,
    req,
    showOnlineQuotas,
    onChange,
  });

  const hasModulePrior = completedModules.length > 0 || currentMajorPrior > 0;

  const hasVisiblePrior = showOnlineQuotas
    ? priorExternalOnlineCredits > 0 || priorSchoolMoocCredits > 0 || hasModulePrior
    : hasModulePrior;

  const hasCustomReq = Object.keys(req).length > 0;
  const totalExt = priorExternalOnlineCredits + currentExternalOnlineCredits;
  const totalMooc = priorSchoolMoocCredits + currentSchoolMoocCredits;

  const quotaExceeded =
    showOnlineQuotas &&
    (totalExt > EXTERNAL_ONLINE_CREDIT_LIMIT || totalMooc > SCHOOL_MOOC_CREDIT_LIMIT);

  const postgradWarn =
    showOnlineQuotas && !quotaExceeded && totalMooc > SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT;

  const triggerTooltip = getTriggerTooltip({
    showOnlineQuotas,
    totalExt,
    totalMooc,
    majorRow,
    satisfiedToggleCount,
    totalToggleCount: toggleableRows.length,
  });

  return (
    <Popover open={ui.open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={triggerTooltip}
          className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap transition ${getTriggerToneClass(
            quotaExceeded || postgradWarn,
            ui.open || hasVisiblePrior || satisfiedToggleCount > 0
          )}`}
        >
          <SlidersHorizontal className="h-3 w-3 shrink-0" />
          <span>已修</span>
          <TriggerSummary
            showOnlineQuotas={showOnlineQuotas}
            totalExt={totalExt}
            totalMooc={totalMooc}
            satisfiedToggleCount={satisfiedToggleCount}
            totalToggleCount={toggleableRows.length}
          />
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" aria-label="已修进度" className="w-80 space-y-2.5 p-3">
        <ModulePillsSection
          planLabel={ledger.planLabel}
          toggleableRows={toggleableRows}
          openRow={openRow}
          editingOpenTarget={ui.editingOpenTarget}
          openReqDraft={ui.openReqDraft}
          hasCustomReq={hasCustomReq}
          onToggleOpenTarget={handleToggleOpenTarget}
          onToggleModule={toggleModule}
          onUpdateTargetDraft={updateTargetDraft}
          onResetCustomReq={handleResetCustomReq}
        />

        {majorRow === undefined ? null : (
          <MajorElectiveSection
            majorRow={majorRow}
            majorPriorDraft={ui.majorPriorDraft}
            majorReqDraft={ui.majorReqDraft}
            onUpdateMajorPriorDraft={updateMajorPriorDraft}
            onUpdateTargetDraft={updateTargetDraft}
          />
        )}

        {showOnlineQuotas ? (
          <OnlineQuotasSection
            totalExt={totalExt}
            totalMooc={totalMooc}
            extDraft={ui.extDraft}
            moocDraft={ui.moocDraft}
            onUpdateOnlineDraft={updateOnlineDraft}
          />
        ) : null}

        {hasVisiblePrior ? (
          <div className="border-line/60 flex justify-end border-t pt-1.5">
            <button
              type="button"
              onClick={handleClearPrior}
              className="text-muted hover:text-danger cursor-pointer text-[11px] transition"
            >
              清空已修
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
};

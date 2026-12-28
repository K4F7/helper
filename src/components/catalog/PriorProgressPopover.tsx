import { Check, SlidersHorizontal } from "lucide-react";
import { useReducer, useRef } from "react";

import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  MAJOR_ELECTIVE_BLOCK,
  MAX_MODULE_CREDITS,
  MAX_PRIOR_CREDITS,
  OPEN_ELECTIVE_BLOCK,
  SCHOOL_MOOC_CREDIT_LIMIT,
  SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT,
} from "@/domain/constants";
import type {
  CreditDimensionLedger,
  CreditDimensionRow,
} from "@/domain/creditDimensions";
import { fmtCredit } from "@/domain/format";
import type { PriorProgressPatch } from "@/domain/types";

import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";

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

interface PopoverState {
  open: boolean;
  editingOpenTarget: boolean;
  extDraft: string;
  moocDraft: string;
  majorPriorDraft: string;
  majorReqDraft: string;
  openReqDraft: string;
}

type PopoverAction =
  | {
      type: "open_with_drafts";
      extDraft: string;
      moocDraft: string;
      majorPriorDraft: string;
      majorReqDraft: string;
      openReqDraft: string;
    }
  | { type: "close" }
  | { type: "toggle_open_target"; openReqDraft?: string }
  | {
      type: "set_draft";
      field:
        | "extDraft"
        | "moocDraft"
        | "majorPriorDraft"
        | "majorReqDraft"
        | "openReqDraft";
      value: string;
    }
  | { type: "reset_req_drafts"; majorReqDraft: string; openReqDraft: string }
  | { type: "clear_prior_drafts"; clearOnline: boolean };

const INITIAL_STATE: PopoverState = {
  open: false,
  editingOpenTarget: false,
  extDraft: "",
  moocDraft: "",
  majorPriorDraft: "",
  majorReqDraft: "",
  openReqDraft: "",
};

const popoverReducer = (state: PopoverState, action: PopoverAction) => {
  switch (action.type) {
    case "open_with_drafts": {
      return {
        open: true,
        editingOpenTarget: false,
        extDraft: action.extDraft,
        moocDraft: action.moocDraft,
        majorPriorDraft: action.majorPriorDraft,
        majorReqDraft: action.majorReqDraft,
        openReqDraft: action.openReqDraft,
      };
    }

    case "close": {
      return { ...state, open: false };
    }

    case "toggle_open_target": {
      return {
        ...state,
        editingOpenTarget: !state.editingOpenTarget,
        openReqDraft: action.openReqDraft ?? state.openReqDraft,
      };
    }

    case "set_draft": {
      return { ...state, [action.field]: action.value };
    }

    case "reset_req_drafts": {
      return {
        ...state,
        majorReqDraft: action.majorReqDraft,
        openReqDraft: action.openReqDraft,
      };
    }

    case "clear_prior_drafts": {
      return action.clearOnline
        ? { ...state, majorPriorDraft: "", extDraft: "", moocDraft: "" }
        : { ...state, majorPriorDraft: "" };
    }

    default: {
      return state;
    }
  }
};

const parseClampedCredits = (raw: string, max: number) => {
  const trimmed = raw.trim();

  if (trimmed === "") {
    return 0;
  }

  const val = Number(trimmed);

  return Number.isFinite(val) ? Math.max(0, Math.min(max, val)) : 0;
};

const formatNumInput = (value: number | null | undefined) =>
  value !== null && value !== undefined && value > 0 ? String(value) : "";

const computeTargetReqValue = (raw: string, presetRequired: number | null) => {
  const val = parseClampedCredits(raw, MAX_MODULE_CREDITS);

  if (
    val <= 0 ||
    (presetRequired !== null && Math.abs(val - presetRequired) < 1e-6)
  ) {
    return null;
  }

  return val;
};

const TriggerSummary = ({
  showOnlineQuotas,
  totalExt,
  totalMooc,
  satisfiedToggleCount,
  totalToggleCount,
}: {
  showOnlineQuotas: boolean;
  totalExt: number;
  totalMooc: number;
  satisfiedToggleCount: number;
  totalToggleCount: number;
}) => {
  if (showOnlineQuotas) {
    return (
      <span className="text-[10px] font-semibold tabular-nums">
        · 外{fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT} 校
        {fmtCredit(totalMooc)}/{SCHOOL_MOOC_CREDIT_LIMIT}
      </span>
    );
  }

  if (satisfiedToggleCount > 0) {
    return (
      <span className="text-[10px] font-semibold tabular-nums">
        · {satisfiedToggleCount}/{totalToggleCount}
      </span>
    );
  }

  return null;
};

const computeClosePatch = (params: {
  drafts: {
    extDraft: string;
    moocDraft: string;
    majorPriorDraft: string;
    majorReqDraft: string;
    openReqDraft: string;
  };
  editingOpenTarget: boolean;
  priorExternalOnlineCredits: number;
  priorSchoolMoocCredits: number;
  currentMajorPrior: number;
  majorRow: CreditDimensionRow | undefined;
  openRow: CreditDimensionRow | undefined;
  req: Readonly<Record<string, number>>;
}) => {
  const {
    drafts,
    editingOpenTarget,
    priorExternalOnlineCredits,
    priorSchoolMoocCredits,
    currentMajorPrior,
    majorRow,
    openRow,
    req,
  } = params;

  let patch: PriorProgressPatch = {};
  let hasChanges = false;

  const nextExt = parseClampedCredits(drafts.extDraft, MAX_PRIOR_CREDITS);
  const nextMooc = parseClampedCredits(drafts.moocDraft, MAX_PRIOR_CREDITS);

  if (nextExt !== priorExternalOnlineCredits) {
    patch = { ...patch, priorExternalOnlineCredits: nextExt };
    hasChanges = true;
  }

  if (nextMooc !== priorSchoolMoocCredits) {
    patch = { ...patch, priorSchoolMoocCredits: nextMooc };
    hasChanges = true;
  }

  const nextMajorPrior = parseClampedCredits(
    drafts.majorPriorDraft,
    MAX_MODULE_CREDITS
  );

  if (nextMajorPrior !== currentMajorPrior) {
    patch = {
      ...patch,
      priorModuleCredits: {
        [MAJOR_ELECTIVE_BLOCK]: nextMajorPrior > 0 ? nextMajorPrior : null,
      },
    };
    hasChanges = true;
  }

  const reqEntries: [string, number | null][] = [];

  const nextMajorTarget = computeTargetReqValue(
    drafts.majorReqDraft,
    majorRow?.presetRequired ?? null
  );

  if (nextMajorTarget !== (req[MAJOR_ELECTIVE_BLOCK] ?? null)) {
    reqEntries.push([MAJOR_ELECTIVE_BLOCK, nextMajorTarget]);
  }

  if (editingOpenTarget) {
    const nextOpenTarget = computeTargetReqValue(
      drafts.openReqDraft,
      openRow?.presetRequired ?? null
    );

    if (nextOpenTarget !== (req[OPEN_ELECTIVE_BLOCK] ?? null)) {
      reqEntries.push([OPEN_ELECTIVE_BLOCK, nextOpenTarget]);
    }
  }

  if (reqEntries.length > 0) {
    patch = { ...patch, req: Object.fromEntries(reqEntries) };
    hasChanges = true;
  }

  return hasChanges ? patch : null;
};

const getTriggerToneClass = (hasWarning: boolean, isActive: boolean) => {
  if (hasWarning) {
    return "border-warn-border bg-warn-soft text-warn";
  }

  if (isActive) {
    return "border-brand/60 bg-brand-soft text-brand";
  }

  return "border-line bg-surface text-muted hover:border-line-strong hover:text-ink";
};

const getTriggerTooltip = (params: {
  showOnlineQuotas: boolean;
  totalExt: number;
  totalMooc: number;
  majorRow: CreditDimensionRow | undefined;
  satisfiedToggleCount: number;
  totalToggleCount: number;
}) => {
  const {
    showOnlineQuotas,
    totalExt,
    totalMooc,
    majorRow,
    satisfiedToggleCount,
    totalToggleCount,
  } = params;

  if (showOnlineQuotas) {
    return `外校网课累计 ${fmtCredit(totalExt)} 分（加权折 ${EXTERNAL_ONLINE_CREDIT_LIMIT} 分）；校级慕课累计 ${fmtCredit(totalMooc)} 分（课程加权折 ${SCHOOL_MOOC_CREDIT_LIMIT} 分、推免折 ${SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT} 分）`;
  }

  if (majorRow !== undefined && majorRow.required !== null) {
    const status = majorRow.satisfied
      ? "已满"
      : `差 ${fmtCredit(majorRow.remaining ?? 0)} 分`;

    return `已修模块 ${satisfiedToggleCount}/${totalToggleCount} · 专业选修 ${fmtCredit(majorRow.earned)}/${fmtCredit(majorRow.required)} 分（${status}）`;
  }

  return "标记已修模块与配置培养方案学分要求";
};

const getModuleButtonClass = (lockedByCurrent: boolean, satisfied: boolean) => {
  if (lockedByCurrent) {
    return "border-brand bg-brand-soft text-brand cursor-default";
  }

  if (satisfied) {
    return "border-brand bg-brand-soft text-brand hover:border-brand-hover cursor-pointer";
  }

  return "border-line bg-subtle/50 text-ink hover:border-line-strong cursor-pointer";
};

const getModuleButtonTitle = (
  lockedByCurrent: boolean,
  target: number | null,
  manualDone: boolean
) => {
  if (lockedByCurrent && target !== null) {
    return `本学期已选满 ${fmtCredit(target)} 分`;
  }

  return manualDone ? "取消标记已修满" : "标记为已修满";
};

const getModuleStatusText = (row: CreditDimensionRow) => {
  if (row.manualDone && row.current === 0) {
    return "已修";
  }

  if (row.required !== null) {
    return `${fmtCredit(row.current)}/${fmtCredit(row.required)}`;
  }

  return `${fmtCredit(row.current)}分`;
};

const MajorStatusLabel = ({ majorRow }: { majorRow: CreditDimensionRow }) => {
  if (majorRow.required === null) {
    return <span className="text-muted text-[10px]">按本专业培养方案填写</span>;
  }

  if (majorRow.satisfied) {
    return (
      <span className="text-brand font-semibold">
        已满 · {fmtCredit(majorRow.earned)}/{fmtCredit(majorRow.required)}分
      </span>
    );
  }

  return (
    <span className="text-muted">
      差{" "}
      <strong className="text-ink">{fmtCredit(majorRow.remaining ?? 0)}</strong>{" "}
      分
    </span>
  );
};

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

const ModulePillsSection = ({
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
            title={getModuleButtonTitle(
              lockedByCurrent,
              row.required,
              row.manualDone
            )}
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
            placeholder={
              openRow.presetRequired === null
                ? "未设"
                : String(openRow.presetRequired)
            }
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

interface MajorElectiveSectionProps {
  majorRow: CreditDimensionRow;
  majorPriorDraft: string;
  majorReqDraft: string;
  onUpdateMajorPriorDraft: (
    raw: string,
    formatOnBlur: boolean,
    badInput?: boolean
  ) => void;
  onUpdateTargetDraft: (
    block: typeof MAJOR_ELECTIVE_BLOCK | typeof OPEN_ELECTIVE_BLOCK,
    raw: string,
    presetRequired: number | null,
    formatOnBlur: boolean,
    badInput?: boolean
  ) => void;
}

const MajorElectiveSection = ({
  majorRow,
  majorPriorDraft,
  majorReqDraft,
  onUpdateMajorPriorDraft,
  onUpdateTargetDraft,
}: MajorElectiveSectionProps) => {
  const hasPositiveTarget = majorRow.required !== null && majorRow.required > 0;

  const majorPriorPct = hasPositiveTarget
    ? Math.min(100, (majorRow.prior / (majorRow.required ?? 1)) * 100)
    : 0;

  const majorCurrentPct = hasPositiveTarget
    ? Math.min(
        100 - majorPriorPct,
        (majorRow.current / (majorRow.required ?? 1)) * 100
      )
    : 0;

  return (
    <div className="border-line/70 space-y-1.5 border-t pt-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-ink font-semibold">{majorRow.short}</span>
        <span className="text-[11px] tabular-nums">
          <MajorStatusLabel majorRow={majorRow} />
        </span>
      </div>

      {majorRow.required === null ? null : (
        <div className="bg-line flex h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="h-full bg-stone-500 transition-[width]"
            style={{ width: `${majorPriorPct}%` }}
          />
          <div
            className="bg-brand h-full transition-[width]"
            style={{ width: `${majorCurrentPct}%` }}
          />
        </div>
      )}

      <div className="text-muted flex items-center justify-between gap-1 text-[11px] tabular-nums">
        <div className="flex items-center gap-1">
          <span>已修</span>
          <input
            type="number"
            aria-label="专业选修已修学分"
            min="0"
            max={MAX_MODULE_CREDITS}
            step="0.5"
            placeholder="0"
            value={majorPriorDraft}
            onChange={(e) => {
              onUpdateMajorPriorDraft(
                e.target.value,
                false,
                e.target.validity.badInput
              );
            }}
            onBlur={(e) => {
              onUpdateMajorPriorDraft(e.target.value, true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-11 rounded border px-1 text-center text-[11px] font-semibold tabular-nums outline-none"
          />
          <span>+ 本选</span>
          <strong className={majorRow.current > 0 ? "text-brand" : "text-ink"}>
            {fmtCredit(majorRow.current)}
          </strong>
        </div>
        <div className="flex items-center gap-1">
          <span>/ 要求</span>
          <input
            type="number"
            aria-label="专业选修培养方案要求学分"
            min="0"
            max={MAX_MODULE_CREDITS}
            step="0.5"
            placeholder={
              majorRow.presetRequired === null
                ? "未设"
                : String(majorRow.presetRequired)
            }
            value={majorReqDraft}
            onChange={(e) => {
              onUpdateTargetDraft(
                MAJOR_ELECTIVE_BLOCK,
                e.target.value,
                majorRow.presetRequired,
                false,
                e.target.validity.badInput
              );
            }}
            onBlur={(e) => {
              onUpdateTargetDraft(
                MAJOR_ELECTIVE_BLOCK,
                e.target.value,
                majorRow.presetRequired,
                true
              );
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-11 rounded border px-1 text-center text-[11px] font-semibold tabular-nums outline-none"
          />
          <span>分</span>
        </div>
      </div>
    </div>
  );
};

interface OnlineQuotasSectionProps {
  totalExt: number;
  totalMooc: number;
  extDraft: string;
  moocDraft: string;
  onUpdateOnlineDraft: (
    kind: "ext" | "mooc",
    raw: string,
    formatOnBlur: boolean,
    badInput?: boolean
  ) => void;
}

const OnlineQuotasSection = ({
  totalExt,
  totalMooc,
  extDraft,
  moocDraft,
  onUpdateOnlineDraft,
}: OnlineQuotasSectionProps) => (
  <div className="border-line/70 grid grid-cols-2 gap-2 border-t pt-2">
    <label className="text-muted space-y-1 text-[10px]">
      <span className="tabular-nums">
        外校已修 ({fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT})
      </span>
      <input
        type="number"
        min="0"
        max={MAX_PRIOR_CREDITS}
        step="0.5"
        placeholder="0"
        value={extDraft}
        onChange={(e) => {
          onUpdateOnlineDraft(
            "ext",
            e.target.value,
            false,
            e.target.validity.badInput
          );
        }}
        onBlur={(e) => {
          onUpdateOnlineDraft("ext", e.target.value, true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
        className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-full rounded border px-1.5 text-[11px] font-semibold tabular-nums outline-none"
      />
    </label>
    <label className="text-muted space-y-1 text-[10px]">
      <span className="tabular-nums">
        慕课已修 ({fmtCredit(totalMooc)}/{SCHOOL_MOOC_CREDIT_LIMIT})
      </span>
      <input
        type="number"
        min="0"
        max={MAX_PRIOR_CREDITS}
        step="0.5"
        placeholder="0"
        value={moocDraft}
        onChange={(e) => {
          onUpdateOnlineDraft(
            "mooc",
            e.target.value,
            false,
            e.target.validity.badInput
          );
        }}
        onBlur={(e) => {
          onUpdateOnlineDraft("mooc", e.target.value, true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
        className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-full rounded border px-1.5 text-[11px] font-semibold tabular-nums outline-none"
      />
    </label>
  </div>
);

const usePriorProgressDrafts = (params: {
  priorExternalOnlineCredits: number;
  priorSchoolMoocCredits: number;
  currentMajorPrior: number;
  majorRow: CreditDimensionRow | undefined;
  openRow: CreditDimensionRow | undefined;
  completedModules: readonly string[];
  priorModuleCredits: Readonly<Record<string, number>>;
  req: Readonly<Record<string, number>>;
  showOnlineQuotas: boolean;
  onChange: (patch: PriorProgressPatch) => void;
}) => {
  const {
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
  } = params;

  const [ui, dispatch] = useReducer(popoverReducer, INITIAL_STATE);

  const draftsRef = useRef({
    extDraft: "",
    moocDraft: "",
    majorPriorDraft: "",
    majorReqDraft: "",
    openReqDraft: "",
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && !ui.open) {
      const nextDrafts = {
        extDraft: formatNumInput(priorExternalOnlineCredits),
        moocDraft: formatNumInput(priorSchoolMoocCredits),
        majorPriorDraft: formatNumInput(currentMajorPrior),
        majorReqDraft: formatNumInput(majorRow?.required),
        openReqDraft: formatNumInput(openRow?.required),
      };

      draftsRef.current = nextDrafts;
      dispatch({ type: "open_with_drafts", ...nextDrafts });

      return;
    }

    if (!nextOpen && ui.open) {
      const patch = computeClosePatch({
        drafts: draftsRef.current,
        editingOpenTarget: ui.editingOpenTarget,
        priorExternalOnlineCredits,
        priorSchoolMoocCredits,
        currentMajorPrior,
        majorRow,
        openRow,
        req,
      });

      if (patch !== null) {
        onChange(patch);
      }

      dispatch({ type: "close" });
    }
  };

  const updateOnlineDraft = (
    kind: "ext" | "mooc",
    raw: string,
    formatOnBlur: boolean,
    badInput = false
  ) => {
    if (!formatOnBlur && badInput) {
      return;
    }

    const clamped = parseClampedCredits(raw, MAX_PRIOR_CREDITS);
    const nextValue = formatOnBlur ? formatNumInput(clamped) : raw;

    const shouldEmit =
      formatOnBlur || raw.trim() === "" || Number.isFinite(Number(raw));

    if (kind === "ext") {
      draftsRef.current.extDraft = nextValue;
      dispatch({ type: "set_draft", field: "extDraft", value: nextValue });

      if (shouldEmit) {
        onChange({ priorExternalOnlineCredits: clamped });
      }

      return;
    }

    draftsRef.current.moocDraft = nextValue;
    dispatch({ type: "set_draft", field: "moocDraft", value: nextValue });

    if (shouldEmit) {
      onChange({ priorSchoolMoocCredits: clamped });
    }
  };

  const updateMajorPriorDraft = (
    raw: string,
    formatOnBlur: boolean,
    badInput = false
  ) => {
    if (!formatOnBlur && badInput) {
      return;
    }

    const clamped = parseClampedCredits(raw, MAX_MODULE_CREDITS);
    const nextValue = formatOnBlur ? formatNumInput(clamped) : raw;
    draftsRef.current.majorPriorDraft = nextValue;
    dispatch({ type: "set_draft", field: "majorPriorDraft", value: nextValue });

    if (formatOnBlur || raw.trim() === "" || Number.isFinite(Number(raw))) {
      onChange({
        priorModuleCredits: {
          [MAJOR_ELECTIVE_BLOCK]: clamped > 0 ? clamped : null,
        },
      });
    }
  };

  const updateTargetDraft = (
    block: typeof MAJOR_ELECTIVE_BLOCK | typeof OPEN_ELECTIVE_BLOCK,
    raw: string,
    presetRequired: number | null,
    formatOnBlur: boolean,
    badInput = false
  ) => {
    if (!formatOnBlur && badInput) {
      return;
    }

    const trimmed = raw.trim();
    const val = parseClampedCredits(raw, MAX_MODULE_CREDITS);

    const formatted = formatOnBlur
      ? formatNumInput(val > 0 ? val : presetRequired)
      : raw;

    const field =
      block === MAJOR_ELECTIVE_BLOCK ? "majorReqDraft" : "openReqDraft";

    draftsRef.current[field] = formatted;
    dispatch({ type: "set_draft", field, value: formatted });

    if (formatOnBlur || trimmed === "" || Number.isFinite(Number(trimmed))) {
      onChange({
        req: { [block]: computeTargetReqValue(raw, presetRequired) },
      });
    }
  };

  const toggleModule = (block: string) => {
    const next = completedModules.includes(block)
      ? completedModules.filter((b) => b !== block)
      : [...completedModules, block];

    onChange({ completedModules: next });
  };

  const handleToggleOpenTarget = () => {
    if (!ui.editingOpenTarget) {
      const nextOpenReq = formatNumInput(openRow?.required);
      draftsRef.current.openReqDraft = nextOpenReq;
      dispatch({ type: "toggle_open_target", openReqDraft: nextOpenReq });

      return;
    }

    dispatch({ type: "toggle_open_target" });
  };

  const handleResetCustomReq = () => {
    const clearPatch = Object.fromEntries(
      Object.keys(req).map((k) => [k, null])
    );

    onChange({ req: clearPatch });
    const resetMajor = formatNumInput(majorRow?.presetRequired);
    const resetOpen = formatNumInput(openRow?.presetRequired);
    draftsRef.current.majorReqDraft = resetMajor;
    draftsRef.current.openReqDraft = resetOpen;
    dispatch({
      type: "reset_req_drafts",
      majorReqDraft: resetMajor,
      openReqDraft: resetOpen,
    });
  };

  const handleClearPrior = () => {
    draftsRef.current.majorPriorDraft = "";

    const clearModulePrior = Object.fromEntries(
      [MAJOR_ELECTIVE_BLOCK, ...Object.keys(priorModuleCredits)].map((k) => [
        k,
        null,
      ])
    );

    dispatch({ type: "clear_prior_drafts", clearOnline: showOnlineQuotas });

    if (showOnlineQuotas) {
      draftsRef.current.extDraft = "";
      draftsRef.current.moocDraft = "";
      onChange({
        priorExternalOnlineCredits: 0,
        priorSchoolMoocCredits: 0,
        completedModules: [],
        priorModuleCredits: clearModulePrior,
      });

      return;
    }

    onChange({
      completedModules: [],
      priorModuleCredits: clearModulePrior,
    });
  };

  return {
    ui,
    handleOpenChange,
    updateOnlineDraft,
    updateMajorPriorDraft,
    updateTargetDraft,
    toggleModule,
    handleToggleOpenTarget,
    handleResetCustomReq,
    handleClearPrior,
  };
};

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
    ? priorExternalOnlineCredits > 0 ||
      priorSchoolMoocCredits > 0 ||
      hasModulePrior
    : hasModulePrior;

  const hasCustomReq = Object.keys(req).length > 0;
  const totalExt = priorExternalOnlineCredits + currentExternalOnlineCredits;
  const totalMooc = priorSchoolMoocCredits + currentSchoolMoocCredits;

  const quotaExceeded =
    showOnlineQuotas &&
    (totalExt > EXTERNAL_ONLINE_CREDIT_LIMIT ||
      totalMooc > SCHOOL_MOOC_CREDIT_LIMIT);

  const postgradWarn =
    showOnlineQuotas &&
    !quotaExceeded &&
    totalMooc > SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT;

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

      <PopoverContent
        align="end"
        aria-label="已修进度"
        className="w-80 space-y-2.5 p-3"
      >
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

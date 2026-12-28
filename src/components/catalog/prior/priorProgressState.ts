import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  MAJOR_ELECTIVE_BLOCK,
  MAX_MODULE_CREDITS,
  OPEN_ELECTIVE_BLOCK,
  SCHOOL_MOOC_CREDIT_LIMIT,
  SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT,
} from "@/domain/constants";
import type { CreditDimensionRow } from "@/domain/creditDimensions";
import { fmtCredit } from "@/domain/format";
import type { PriorProgressPatch } from "@/domain/types";

export interface PopoverState {
  open: boolean;
  editingOpenTarget: boolean;
  extDraft: string;
  moocDraft: string;
  majorPriorDraft: string;
  majorReqDraft: string;
  openReqDraft: string;
}

export type PopoverAction =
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
      field: "extDraft" | "moocDraft" | "majorPriorDraft" | "majorReqDraft" | "openReqDraft";
      value: string;
    }
  | { type: "reset_req_drafts"; majorReqDraft: string; openReqDraft: string }
  | { type: "clear_prior_drafts"; clearOnline: boolean };

export const INITIAL_STATE: PopoverState = {
  open: false,
  editingOpenTarget: false,
  extDraft: "",
  moocDraft: "",
  majorPriorDraft: "",
  majorReqDraft: "",
  openReqDraft: "",
};

export const popoverReducer = (state: PopoverState, action: PopoverAction) => {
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

export const parseClampedCredits = (raw: string, max: number) => {
  const trimmed = raw.trim();

  if (trimmed === "") {
    return 0;
  }

  const val = Number(trimmed);

  return Number.isFinite(val) ? Math.max(0, Math.min(max, val)) : 0;
};

export const formatNumInput = (value: number | null | undefined) =>
  value !== null && value !== undefined && value > 0 ? String(value) : "";

export const computeTargetReqValue = (raw: string, presetRequired: number | null) => {
  const val = parseClampedCredits(raw, MAX_MODULE_CREDITS);

  if (val <= 0 || (presetRequired !== null && Math.abs(val - presetRequired) < 1e-6)) {
    return null;
  }

  return val;
};

export const computeClosePatch = (params: {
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
  maxPriorCredits: number;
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
    maxPriorCredits,
    currentMajorPrior,
    majorRow,
    openRow,
    req,
  } = params;

  let patch: PriorProgressPatch = {};
  let hasChanges = false;

  const nextExt = parseClampedCredits(drafts.extDraft, maxPriorCredits);
  const nextMooc = parseClampedCredits(drafts.moocDraft, maxPriorCredits);

  if (nextExt !== priorExternalOnlineCredits) {
    patch = { ...patch, priorExternalOnlineCredits: nextExt };
    hasChanges = true;
  }

  if (nextMooc !== priorSchoolMoocCredits) {
    patch = { ...patch, priorSchoolMoocCredits: nextMooc };
    hasChanges = true;
  }

  const nextMajorPrior = parseClampedCredits(drafts.majorPriorDraft, MAX_MODULE_CREDITS);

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

export const getTriggerToneClass = (hasWarning: boolean, isActive: boolean) => {
  if (hasWarning) {
    return "border-warn-border bg-warn-soft text-warn";
  }

  if (isActive) {
    return "border-brand/60 bg-brand-soft text-brand";
  }

  return "border-line bg-surface text-muted hover:border-line-strong hover:text-ink";
};

export const getTriggerTooltip = (params: {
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
    const status = majorRow.satisfied ? "已满" : `差 ${fmtCredit(majorRow.remaining ?? 0)} 分`;

    return `已修模块 ${satisfiedToggleCount}/${totalToggleCount} · 专业选修 ${fmtCredit(majorRow.earned)}/${fmtCredit(majorRow.required)} 分（${status}）`;
  }

  return "标记已修模块与配置培养方案学分要求";
};

export const getModuleButtonClass = (lockedByCurrent: boolean, satisfied: boolean) => {
  if (lockedByCurrent) {
    return "border-brand bg-brand-soft text-brand cursor-default";
  }

  if (satisfied) {
    return "border-brand bg-brand-soft text-brand hover:border-brand-hover cursor-pointer";
  }

  return "border-line bg-subtle/50 text-ink hover:border-line-strong cursor-pointer";
};

export const getModuleButtonTitle = (
  lockedByCurrent: boolean,
  target: number | null,
  manualDone: boolean
) => {
  if (lockedByCurrent && target !== null) {
    return `本学期已选满 ${fmtCredit(target)} 分`;
  }

  return manualDone ? "取消标记已修满" : "标记为已修满";
};

export const getModuleStatusText = (row: CreditDimensionRow) => {
  if (row.manualDone && row.current === 0) {
    return "已修";
  }

  if (row.required !== null) {
    return `${fmtCredit(row.current)}/${fmtCredit(row.required)}`;
  }

  return `${fmtCredit(row.current)}分`;
};

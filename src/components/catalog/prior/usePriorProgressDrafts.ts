import { useReducer, useRef } from "react";

import { MAJOR_ELECTIVE_BLOCK, MAX_MODULE_CREDITS, MAX_PRIOR_CREDITS } from "@/domain/constants";
import type { OPEN_ELECTIVE_BLOCK } from "@/domain/constants";
import type { CreditDimensionRow } from "@/domain/creditDimensions";
import type { PriorProgressPatch } from "@/domain/types";

import {
  computeClosePatch,
  computeTargetReqValue,
  formatNumInput,
  INITIAL_STATE,
  parseClampedCredits,
  popoverReducer,
} from "./priorProgressState";

export const usePriorProgressDrafts = (params: {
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
        maxPriorCredits: MAX_PRIOR_CREDITS,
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

    const shouldEmit = formatOnBlur || raw.trim() === "" || Number.isFinite(Number(raw));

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

  const updateMajorPriorDraft = (raw: string, formatOnBlur: boolean, badInput = false) => {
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

    const formatted = formatOnBlur ? formatNumInput(val > 0 ? val : presetRequired) : raw;

    const field = block === MAJOR_ELECTIVE_BLOCK ? "majorReqDraft" : "openReqDraft";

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
    const clearPatch = Object.fromEntries(Object.keys(req).map((k) => [k, null]));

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
      [MAJOR_ELECTIVE_BLOCK, ...Object.keys(priorModuleCredits)].map((k) => [k, null])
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

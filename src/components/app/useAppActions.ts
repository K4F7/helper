import { useCallback } from "react";

import type { WorkflowTab } from "@/domain/candidates";
import type { PriorProgressPatch } from "@/domain/types";
import {
  checkCourseQuickRevert,
  noteCourseSelection,
  trackEvent,
  trackFeatureUsed,
} from "@/services/telemetry";
import type { useCourseStore } from "@/store/useCourseStore";

export const useAppActions = (
  effectiveActiveTab: WorkflowTab,
  storeActions: Pick<
    ReturnType<typeof useCourseStore>,
    | "setCreditLimit"
    | "setIncludeOverflow"
    | "setPriorProgress"
    | "selectKey"
    | "addKey"
    | "removeKey"
    | "addMooc"
    | "removeMooc"
    | "selectAdminPartner"
    | "undo"
  >
) => {
  const {
    setCreditLimit,
    setIncludeOverflow,
    setPriorProgress,
    selectKey,
    addKey,
    removeKey,
    addMooc,
    removeMooc,
    selectAdminPartner,
    undo,
  } = storeActions;

  const handleSetCreditLimit = useCallback(
    (limit: number) => {
      trackFeatureUsed("credit_limit_change", { limit });
      setCreditLimit(limit);
    },
    [setCreditLimit]
  );

  const handleSetIncludeOverflow = useCallback(
    (enabled: boolean) => {
      trackFeatureUsed("include_overflow", { enabled });
      setIncludeOverflow(enabled);
    },
    [setIncludeOverflow]
  );

  const handleSetPriorProgress = useCallback(
    (patch: PriorProgressPatch) => {
      trackFeatureUsed("prior_progress");
      setPriorProgress(patch);
    },
    [setPriorProgress]
  );

  const handleSelectKey = useCallback(
    (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => {
      noteCourseSelection(offerKey, effectiveActiveTab);
      selectKey(offerKey, rowId, allowCrossScope);
    },
    [effectiveActiveTab, selectKey]
  );

  const handleAddKey = useCallback(
    (offerKey: string, allowCrossScope?: boolean) => {
      noteCourseSelection(offerKey, effectiveActiveTab);
      addKey(offerKey, allowCrossScope);
    },
    [effectiveActiveTab, addKey]
  );

  const handleRemoveKey = useCallback(
    (offerKey: string) => {
      checkCourseQuickRevert("remove", { targetKey: offerKey });
      removeKey(offerKey);
    },
    [removeKey]
  );

  const handleAddMooc = useCallback(
    (gid: string) => {
      noteCourseSelection(gid, effectiveActiveTab);
      addMooc(gid);
    },
    [effectiveActiveTab, addMooc]
  );

  const handleRemoveMooc = useCallback(
    (gid: string) => {
      checkCourseQuickRevert("remove", { targetKey: gid });
      removeMooc(gid);
    },
    [removeMooc]
  );

  const handleSelectAdminPartner = useCallback(
    (offerKey: string, rowId?: string | number) => {
      trackFeatureUsed("admin_partner_swap");
      noteCourseSelection(offerKey, effectiveActiveTab);
      selectAdminPartner(offerKey, rowId);
    },
    [effectiveActiveTab, selectAdminPartner]
  );

  const handleUiUndo = useCallback(() => {
    const quickRevert = checkCourseQuickRevert("undo");
    trackEvent("undo_triggered", { source: "ui", quick_revert: quickRevert });
    undo();
  }, [undo]);

  return {
    handleSetCreditLimit,
    handleSetIncludeOverflow,
    handleSetPriorProgress,
    handleSelectKey,
    handleAddKey,
    handleRemoveKey,
    handleAddMooc,
    handleRemoveMooc,
    handleSelectAdminPartner,
    handleUiUndo,
  };
};

import { toast } from "sonner";

import { isFreshmanNationalSecurityCode, rowOptionLabel } from "@/domain/classification";
import {
  applyLoadClass,
  getCohortPolicy,
  hasMajorOverflowSelections,
  isFreshmanRegularUndergradClass,
  keysForClass,
  normalizePhantomClassName,
  reconcileStateForDataset,
  rowMatchesMajorOverflow,
  unlockedAdminCourseIds,
} from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";
import { clearStoredCardMarks } from "@/services/cardMarksStorage";
import { trackEvent } from "@/services/telemetry";

import type { CourseStore } from "./courseStoreTypes";
import { resetKeepPrior } from "./storePersistence";

export const notifySelectionDelta = (
  dataset: IndexedDataset,
  prev: UserState,
  next: UserState,
  primaryOfferKey: string,
  undo: () => void,
  mode: "pick" | "partner"
) => {
  if (next === prev) {
    return;
  }

  const prevSet = new Set(prev.selectedKeys);
  const nextSet = new Set(next.selectedKeys);
  const added = next.selectedKeys.filter((k) => !prevSet.has(k));
  const dropped = prev.selectedKeys.filter((k) => !nextSet.has(k));

  const primary = dataset.offerMap.get(primaryOfferKey);
  const extraPartnerKey = added.find((k) => k !== primaryOfferKey);

  const extraPartner =
    extraPartnerKey === undefined ? undefined : dataset.offerMap.get(extraPartnerKey);

  if (
    mode === "pick" &&
    primary &&
    isFreshmanRegularUndergradClass(next.currentClass) &&
    !isFreshmanNationalSecurityCode(primary.code) &&
    !prev.lockedKeys.includes(primary.offerKey) &&
    !keysForClass(dataset, next.currentClass).some(
      (k) => dataset.offerMap.get(k)?.code === primary.code
    )
  ) {
    toast.warning("大一普通本科本轮仅开放《国家安全教育》二选一，正选通识/网课暂不开放", {
      action: { label: "撤销", onClick: undo },
    });

    return;
  }

  if (extraPartner) {
    toast(`已同步${mode === "partner" ? "切换" : "选入"}配套《${extraPartner.name}》`, {
      action: { label: "撤销", onClick: undo },
    });

    return;
  }

  if (dropped.length > 0 && primary) {
    const oldOffer = dataset.offerMap.get(dropped[0]);

    if (oldOffer) {
      const opt = primary.rows.length > 0 ? rowOptionLabel(primary.rows[0]) : "";

      let targetLabel = primary.teacher;

      if (oldOffer.name !== primary.name) {
        targetLabel = `《${primary.name}》`;
      } else if (opt.length > 0) {
        targetLabel = `${primary.teacher} · ${opt}`;
      }

      toast(`已将《${oldOffer.name}》替换为 ${targetLabel}`, {
        action: { label: "撤销", onClick: undo },
      });
    }
  }
};

export const notifyRemovedCourse = (name: string, backupCount: number, undo: () => void) => {
  toast(backupCount > 0 ? `已退选《${name}》（含 ${backupCount} 个备选）` : `已退选《${name}》`, {
    action: { label: "撤销", onClick: undo },
  });
};

export const countSelfPickedCourses = (state: UserState) => {
  const lockedSet = new Set(state.lockedKeys);

  return state.selectedKeys.filter((k) => !lockedSet.has(k)).length + state.selectedMooc.length;
};

export const emitCourseSelectedTelemetry = (
  dataset: IndexedDataset,
  prev: UserState,
  next: UserState,
  offerKey: string,
  mode: "select" | "switch_offer" | "direct" | "admin_swap"
) => {
  const offer = dataset.offerMap.get(offerKey);
  const prevSet = new Set(prev.selectedKeys);
  const pairedAutoSynced = next.selectedKeys.some((k) => !prevSet.has(k) && k !== offerKey);

  const isOverflow =
    offer !== undefined &&
    getCohortPolicy(next.currentClass).allowOverflow &&
    !next.lockedKeys.includes(offerKey) &&
    offer.rows.some((row) =>
      rowMatchesMajorOverflow(dataset, row, next, unlockedAdminCourseIds(dataset, next))
    );

  trackEvent("course_selected", {
    kind: "course",
    mode,
    course_code: offer?.code ?? "",
    credit: offer?.credit ?? 0,
    is_overflow: isOverflow,
    paired_auto_synced: pairedAutoSynced,
    selected_total: countSelfPickedCourses(next),
  });
};

export const countBackupEntries = (backups: UserState["backups"]) => {
  let total = 0;

  for (const list of Object.values(backups)) {
    total += list.length;
  }

  return total;
};

export const syncIncludeOverflow = (
  current: boolean,
  dataset: IndexedDataset,
  nextState: UserState
) => {
  if (!getCohortPolicy(nextState.currentClass).allowOverflow) {
    return false;
  }

  return current || hasMajorOverflowSelections(dataset, nextState);
};

export const normalizeAndReconcileForDataset = (
  dataset: IndexedDataset,
  state: UserState,
  preserveHistory: boolean
) => {
  if (dataset.schedule.length === 0) {
    return state;
  }

  let next = state;

  if (next.currentClass) {
    const normalizedClass = normalizePhantomClassName(dataset, next.currentClass);

    if (normalizedClass !== next.currentClass) {
      const rehydrated = applyLoadClass(
        dataset,
        next,
        normalizedClass,
        next.selectedKeys.length > 0 || next.selectedMooc.length > 0
      );

      next = { ...rehydrated, history: preserveHistory ? next.history : [] };
    }
  }

  return reconcileStateForDataset(dataset, next);
};

export const nextMutationStamp = (prevUpdatedAt: number, prevSeq: number) => ({
  localUpdatedAt: Math.max(Date.now(), prevUpdatedAt + 1),
  _localMutationSeq: prevSeq + 1,
});

export const commitStateTransition = (
  store: Pick<CourseStore, "dataset" | "includeOverflow" | "localUpdatedAt" | "_localMutationSeq">,
  nextState: UserState
) => ({
  state: nextState,
  includeOverflow: syncIncludeOverflow(store.includeOverflow, store.dataset, nextState),
  ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
});

export const resetDatasetSlice = (
  prevState: UserState,
  dataset: IndexedDataset,
  prevEpoch: number,
  prevUpdatedAt: number,
  prevSeq: number
) => {
  clearStoredCardMarks();

  return {
    dataset,
    state: resetKeepPrior(prevState),
    searchQuery: "",
    includeOverflow: false,
    strictScopePruned: true,
    _datasetEpoch: prevEpoch + 1,
    ...nextMutationStamp(prevUpdatedAt, prevSeq),
  };
};

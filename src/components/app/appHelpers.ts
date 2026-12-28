import type { WorkflowTab } from "@/domain/candidates";
import type { CohortPolicy } from "@/domain/cohortPolicy";
import { keysForClass } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";

export const clampTabForCohort = (tab: WorkflowTab, policy: CohortPolicy) => {
  if ((tab === "round2" && !policy.allowRound2) || (tab === "online" && !policy.allowOnline)) {
    return policy.defaultTab;
  }

  return tab;
};

export const computeHasSelectedCourses = (dataset: IndexedDataset, state: UserState) => {
  if (state.selectedMooc.length > 0) {
    return true;
  }

  const presetSet = new Set(keysForClass(dataset, state.currentClass));

  return (
    state.selectedKeys.some((k) => !presetSet.has(k)) || state.lockedKeys.length !== presetSet.size
  );
};

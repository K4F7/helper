import { workflowCandidates } from "@/domain/candidates";
import type { WorkflowTab } from "@/domain/candidates";
import { isExternalOnlineCode, isSchoolMoocCode } from "@/domain/classification";
import type { CohortPolicy } from "@/domain/cohortPolicy";
import { courseIdentity } from "@/domain/courseMeta";
import { EMPTY_FILTERS, keysForClass, parseBackupPrimaryId } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";

export const clampTabForCohort = (tab: WorkflowTab, policy: CohortPolicy) => {
  if ((tab === "round2" && !policy.allowRound2) || (tab === "online" && !policy.allowOnline)) {
    return policy.defaultTab;
  }

  return tab;
};

const fallbackNonLockedTab = (clamped: WorkflowTab, cohortPolicy: CohortPolicy): WorkflowTab => {
  if (clamped !== "locked") {
    return clamped;
  }

  return cohortPolicy.allowRound2 ? "round2" : "round1";
};

const resolveCourseBackupTab = (params: {
  readonly dataset: IndexedDataset;
  readonly state: UserState;
  readonly includeOverflow: boolean;
  readonly offerKey: string;
  readonly clamped: WorkflowTab;
  readonly cohortPolicy: CohortPolicy;
}): WorkflowTab => {
  const { dataset, state, includeOverflow, offerKey, clamped, cohortPolicy } = params;
  const offer = dataset.offerMap.get(offerKey);

  if (!offer) {
    return fallbackNonLockedTab(clamped, cohortPolicy);
  }

  if (
    (isSchoolMoocCode(offer.code) || isExternalOnlineCode(offer.code)) &&
    cohortPolicy.allowOnline
  ) {
    return clamped === "locked" || clamped === "round1" ? "online" : clamped;
  }

  const targetId = courseIdentity(offer);
  const round1List = workflowCandidates(
    dataset,
    state,
    "round1",
    "",
    EMPTY_FILTERS,
    cohortPolicy.allowOverflow && includeOverflow
  );

  if (round1List.some((item) => courseIdentity(item) === targetId)) {
    return "round1";
  }

  if (cohortPolicy.allowRound2) {
    const round2Match = workflowCandidates(dataset, state, "round2", "", EMPTY_FILTERS).find(
      (item) => courseIdentity(item) === targetId
    );
    const round2Offers =
      round2Match === undefined ? 0 : new Set(round2Match.sessions.map((s) => s.offerKey)).size;

    if (clamped === "locked" || round2Offers > 1) {
      return "round2";
    }
  }

  return fallbackNonLockedTab(clamped, cohortPolicy);
};

export const resolveBackupTargetTab = (params: {
  readonly dataset: IndexedDataset;
  readonly state: UserState;
  readonly includeOverflow: boolean;
  readonly primaryId: string;
  readonly currentTab: WorkflowTab;
  readonly cohortPolicy: CohortPolicy;
}): WorkflowTab => {
  const { dataset, state, includeOverflow, primaryId, currentTab, cohortPolicy } = params;
  const clamped = clampTabForCohort(currentTab, cohortPolicy);
  const parsed = parseBackupPrimaryId(primaryId);

  if (!parsed) {
    return fallbackNonLockedTab(clamped, cohortPolicy);
  }

  if (parsed.kind === "general") {
    if (cohortPolicy.allowOnline && (clamped === "locked" || clamped === "round1")) {
      return "online";
    }

    return fallbackNonLockedTab(clamped, cohortPolicy);
  }

  return resolveCourseBackupTab({
    dataset,
    state,
    includeOverflow,
    offerKey: parsed.key,
    clamped,
    cohortPolicy,
  });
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

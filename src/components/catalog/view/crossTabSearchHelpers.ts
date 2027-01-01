import { retakeCandidates, workflowCandidates } from "@/domain/candidates";
import type { WorkflowTab } from "@/domain/candidates";
import { EMPTY_FILTERS } from "@/domain/selector";
import type { CandidateItem, IndexedDataset, IndexedScheduleRow, UserState } from "@/domain/types";

import { filterVisibleOfferGroups, groupByOffer } from "../catalogHelpers";

export type CrossTabSearchHint =
  | {
      readonly kind: "tab";
      readonly tab: Exclude<WorkflowTab, "locked">;
      readonly label: string;
      readonly count: number;
    }
  | {
      readonly kind: "overflow";
      readonly count: number;
    };

export interface CrossTabSearchHintParams {
  readonly dataset: IndexedDataset;
  readonly state: UserState;
  readonly activeTab: WorkflowTab;
  readonly searchQuery: string;
  readonly allowOverflow: boolean;
  readonly includeOverflow: boolean;
  readonly allowRound2: boolean;
  readonly allowOnline: boolean;
  readonly isFreshman: boolean;
  readonly pickedRows: readonly IndexedScheduleRow[];
  readonly mainCampus: string;
  readonly lockedSet: ReadonlySet<string>;
  readonly selectedKeySet: ReadonlySet<string>;
}

const countVisibleForCandidates = (
  items: readonly CandidateItem[],
  tab: Exclude<WorkflowTab, "locked">,
  pickedRows: readonly IndexedScheduleRow[],
  mainCampus: string,
  lockedSet: ReadonlySet<string>,
  selectedKeySet: ReadonlySet<string>
) => {
  let count = 0;

  for (const item of items) {
    const allGroups = groupByOffer(item, [...pickedRows], mainCampus, lockedSet, false);

    if (allGroups.length === 0) {
      count += 1;
      continue;
    }

    const visibleGroups = filterVisibleOfferGroups(allGroups, {
      activeTab: tab,
      selectedKeySet,
      hideEarlyEight: false,
      slotFilter: null,
    });

    if (visibleGroups.length > 0) {
      count += 1;
    }
  }

  return count;
};

export const collectCrossTabSearchHints = ({
  dataset,
  state,
  activeTab,
  searchQuery,
  allowOverflow,
  includeOverflow,
  allowRound2,
  allowOnline,
  isFreshman,
  pickedRows,
  mainCampus,
  lockedSet,
  selectedKeySet,
}: CrossTabSearchHintParams): readonly CrossTabSearchHint[] => {
  if (activeTab === "locked" || searchQuery.trim() === "") {
    return [];
  }

  const hints: CrossTabSearchHint[] = [];

  if (activeTab === "round1" && allowOverflow && !includeOverflow) {
    const withOverflow = countVisibleForCandidates(
      workflowCandidates(dataset, state, "round1", searchQuery, EMPTY_FILTERS, true),
      "round1",
      pickedRows,
      mainCampus,
      lockedSet,
      selectedKeySet
    );

    if (withOverflow > 0) {
      hints.push({ kind: "overflow", count: withOverflow });
    }
  }

  const candidateTabs: {
    readonly tab: Exclude<WorkflowTab, "locked">;
    readonly label: string;
    readonly items: readonly CandidateItem[];
  }[] = [];

  if (activeTab !== "round1") {
    candidateTabs.push({
      tab: "round1",
      label: isFreshman ? "大一选课 · 国安二选一" : "培养方案课",
      items: workflowCandidates(
        dataset,
        state,
        "round1",
        searchQuery,
        EMPTY_FILTERS,
        allowOverflow && includeOverflow
      ),
    });
  }

  if (allowRound2 && activeTab !== "round2") {
    candidateTabs.push({
      tab: "round2",
      label: "通识选修课",
      items: workflowCandidates(dataset, state, "round2", searchQuery, EMPTY_FILTERS, false),
    });
  }

  if (allowOnline && activeTab !== "online") {
    candidateTabs.push({
      tab: "online",
      label: "网课 · 慕课/外校",
      items: workflowCandidates(dataset, state, "online", searchQuery, EMPTY_FILTERS, false),
    });
  }

  if (activeTab !== "retake") {
    candidateTabs.push({
      tab: "retake",
      label: "重修 / 跨专业 / 辅修",
      items: retakeCandidates(dataset, state, searchQuery),
    });
  }

  for (const entry of candidateTabs) {
    const count = countVisibleForCandidates(
      entry.items,
      entry.tab,
      pickedRows,
      mainCampus,
      lockedSet,
      selectedKeySet
    );

    if (count > 0) {
      hints.push({ kind: "tab", tab: entry.tab, label: entry.label, count });
    }
  }

  return hints;
};

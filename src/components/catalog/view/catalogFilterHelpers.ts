import { workflowCandidates } from "@/domain/candidates";
import type { WorkflowTab } from "@/domain/candidates";
import {
  examLabel,
  externalPlatformOf,
  GENERAL_MODULE_OPTIONS,
  isSchoolMoocCode,
  ROUND1_DIMENSION_OPTIONS,
  stripOnlinePlatformSuffix,
} from "@/domain/classification";
import { fmtCredit } from "@/domain/format";
import { EMPTY_FILTERS, keysForClass } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";

import { creditMatchesFilter, sessionMatchesSlot, slotPresetOf } from "../catalogHelpers";
import type { CreditFilter, ExamFilter, SlotFilter, SlotPreset } from "../catalogHelpers";
import type { CatalogTabItem, OnlineFilter, VisibleCatalogEntry } from "./catalogTypes";

const SLOT_PRESET_MAP = new Map<string, SlotPreset>([
  ["all", "all"],
  ["am", "am"],
  ["pm", "pm"],
  ["eve", "eve"],
  ["custom", "custom"],
]);

export const resolveSlotPreset = (slot: SlotFilter | null) =>
  SLOT_PRESET_MAP.get(slotPresetOf(slot)) ?? ("all" as const);

export const collectCatalogModuleCounts = (
  activeTab: WorkflowTab,
  baseTabList: readonly ReturnType<typeof workflowCandidates>[number][]
) => {
  const counts: Record<string, number> = {};

  if (activeTab !== "round1" && activeTab !== "round2" && activeTab !== "online") {
    return counts;
  }

  for (const item of baseTabList) {
    counts[item.block] = (counts[item.block] || 0) + 1;
  }

  return counts;
};

export const resolveDimensionBarOptions = (
  activeTab: WorkflowTab,
  isFreshman: boolean,
  moduleCounts: Readonly<Record<string, number>>,
  effectiveModuleFilter: string
) => {
  if (activeTab === "round1") {
    if (isFreshman) {
      return [];
    }

    const available = ROUND1_DIMENSION_OPTIONS.filter((opt) => (moduleCounts[opt.block] || 0) > 0);

    return available.length >= 2 || effectiveModuleFilter !== "" ? available : [];
  }

  if (activeTab === "round2" || activeTab === "online") {
    return [...GENERAL_MODULE_OPTIONS, { block: "公共任选课", short: "公共任选" }].filter(
      (opt) => (moduleCounts[opt.block] || 0) > 0
    );
  }

  return [];
};

export const filterCatalogCandidates = (
  rawTabCandidates: readonly ReturnType<typeof workflowCandidates>[number][],
  options: {
    readonly activeTab: WorkflowTab;
    readonly effectiveModuleFilter: string;
    readonly activeSlotFilter: SlotFilter | null;
    readonly creditFilter: CreditFilter;
    readonly effectiveExamFilter: ExamFilter;
    readonly effectiveRemainingCredits: number;
  }
) => {
  let list = rawTabCandidates;

  if (
    (options.activeTab === "round1" ||
      options.activeTab === "round2" ||
      options.activeTab === "online") &&
    options.effectiveModuleFilter !== ""
  ) {
    list = list.filter((item) => item.block === options.effectiveModuleFilter);
  }

  if (options.activeSlotFilter) {
    const slot = options.activeSlotFilter;
    list = list.filter((item) => item.sessions.some((s) => sessionMatchesSlot(s, slot)));
  }

  if (options.creditFilter !== "all") {
    list = list.filter((item) =>
      creditMatchesFilter(item.credit, options.creditFilter, options.effectiveRemainingCredits)
    );
  }

  if (options.effectiveExamFilter !== "all") {
    list = list.filter((item) => examLabel(item) === options.effectiveExamFilter);
  }

  return list;
};

export const collectDupOnlineNames = (
  activeTab: WorkflowTab,
  visibleEntries: readonly VisibleCatalogEntry[]
) => {
  const dups = new Set<string>();

  if (activeTab !== "online") {
    return dups;
  }

  const seen = new Set<string>();

  for (const { item: c } of visibleEntries) {
    const display = externalPlatformOf(c.code, c.name) ? stripOnlinePlatformSuffix(c.name) : c.name;

    if (seen.has(display)) {
      dups.add(display);
    } else {
      seen.add(display);
    }
  }

  return dups;
};

export const buildCatalogTabs = (
  isFreshman: boolean,
  lockedCredits: number,
  allowRound2: boolean,
  allowOnline: boolean,
  tabCounts: {
    readonly round1: number;
    readonly round2: number;
    readonly online: number;
    readonly retake: number;
  }
) =>
  [
    {
      id: "locked",
      label: "行政预选",
      meta: `${fmtCredit(lockedCredits)}分`,
    },
    {
      id: "round1",
      label: isFreshman ? "大一选课 · 国安二选一" : "培养方案课",
      meta: String(tabCounts.round1),
      infoKey: "round1",
    },
    ...(allowRound2
      ? [
          {
            id: "round2" as const,
            label: "通识选修课",
            meta: String(tabCounts.round2),
            infoKey: "round2" as const,
          },
        ]
      : []),
    ...(allowOnline
      ? [
          {
            id: "online" as const,
            label: "网课 · 慕课/外校",
            meta: String(tabCounts.online),
            infoKey: "online" as const,
          },
        ]
      : []),
    {
      id: "retake",
      label: "重修 / 跨专业 / 辅修",
      meta: tabCounts.retake > 0 ? String(tabCounts.retake) : "",
      infoKey: "retake",
    },
  ] satisfies CatalogTabItem[];

export const collectAdminPresetOfferings = (dataset: IndexedDataset, state: UserState) => {
  const presetKeys = keysForClass(dataset, state.currentClass);
  const allKeys = [...new Set([...state.lockedKeys, ...presetKeys])];
  const seen = new Set<string>();

  return allKeys.flatMap((k) => {
    const o = dataset.offerMap.get(k);

    if (!o) {
      return [];
    }

    const id = `${o.code}|${o.name}`;

    if (seen.has(id)) {
      return [];
    }

    seen.add(id);

    return [o];
  });
};

export const collectBaseTabList = (
  dataset: IndexedDataset,
  state: UserState,
  activeTab: WorkflowTab,
  searchQuery: string,
  allowOverflow: boolean,
  includeOverflow: boolean,
  onlineFilter: OnlineFilter
) => {
  if (activeTab === "locked" || activeTab === "retake") {
    return [];
  }

  const list = workflowCandidates(
    dataset,
    state,
    activeTab,
    searchQuery,
    EMPTY_FILTERS,
    activeTab === "round1" && allowOverflow && includeOverflow
  );

  if (activeTab === "online" && onlineFilter !== "all") {
    return list.filter((item) => {
      if (onlineFilter === "15") {
        return isSchoolMoocCode(item.code);
      }

      return externalPlatformOf(item.code, item.name) === onlineFilter;
    });
  }

  return list;
};

export const computeHasSubFilters = (options: {
  readonly hideConflicts: boolean;
  readonly hideEarlyEight: boolean;
  readonly creditFilter: CreditFilter;
  readonly effectiveExamFilter: ExamFilter;
  readonly effectiveModuleFilter: string;
  readonly activeTab: WorkflowTab;
  readonly onlineFilter: OnlineFilter;
}) =>
  options.hideConflicts ||
  options.hideEarlyEight ||
  options.creditFilter !== "all" ||
  options.effectiveExamFilter !== "all" ||
  options.effectiveModuleFilter !== "" ||
  (options.activeTab === "online" && options.onlineFilter !== "all");

export const buildFilterScrollKey = (options: {
  readonly activeTab: WorkflowTab;
  readonly onlineFilter: OnlineFilter;
  readonly effectiveModuleFilter: string;
  readonly creditFilter: CreditFilter;
  readonly effectiveExamFilter: ExamFilter;
  readonly hideConflicts: boolean;
  readonly hideEarlyEight: boolean;
  readonly activeSlotFilter: SlotFilter | null;
  readonly searchQuery: string;
}) =>
  [
    options.activeTab,
    options.onlineFilter,
    options.effectiveModuleFilter,
    options.creditFilter,
    options.effectiveExamFilter,
    options.hideConflicts ? "1" : "0",
    options.hideEarlyEight ? "1" : "0",
    options.activeSlotFilter === null
      ? ""
      : `${options.activeSlotFilter.weekday}-${options.activeSlotFilter.start}-${options.activeSlotFilter.end}`,
    options.searchQuery,
  ].join("|");

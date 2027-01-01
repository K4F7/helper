import { useMemo } from "react";

import {
  retakeCandidates,
  selectedExternalOnlineCredits,
  selectedSchoolMoocCredits,
} from "@/domain/candidates";
import type { WorkflowTab } from "@/domain/candidates";
import { buildEquivalentDupMap, examLabel } from "@/domain/classification";
import { getCohortPolicy } from "@/domain/cohortPolicy";
import { DEFAULT_CREDIT_LIMIT } from "@/domain/constants";
import { computeCreditDimensionLedger } from "@/domain/creditDimensions";
import {
  primaryCampusForState,
  selectedOfferings,
  selectedRows,
  selectedStats,
} from "@/domain/selector";
import type { BackupTarget, IndexedDataset, UserState } from "@/domain/types";

import { filterVisibleOfferGroups, groupByOffer } from "../catalogHelpers";
import type { CreditFilter, ExamFilter, SlotFilter } from "../catalogHelpers";
import {
  collectAdminPresetOfferings,
  collectBaseTabList,
  collectCatalogModuleCounts,
  collectDupOnlineNames,
  computeHasSubFilters,
  filterCatalogCandidates,
  resolveDimensionBarOptions,
  resolveSlotPreset,
} from "./catalogFilterHelpers";
import type { OnlineFilter, VisibleCatalogEntry } from "./catalogTypes";
import { collectCrossTabSearchHints } from "./crossTabSearchHelpers";
import type { CrossTabSearchHint } from "./crossTabSearchHelpers";
import { useCatalogBackupContext, useCatalogTabStats } from "./useCatalogContextHooks";

const EMPTY_CROSS_TAB_HINTS: readonly CrossTabSearchHint[] = [];

interface CatalogDerivedInput {
  readonly dataset: IndexedDataset;
  readonly state: UserState;
  readonly activeTab: WorkflowTab;
  readonly searchQuery: string;
  readonly slotFilter: SlotFilter | null;
  readonly backupTargetPrimary: string | null;
  readonly includeOverflow: boolean;
  readonly hideEarlyEight: boolean;
  readonly onlineFilter: OnlineFilter;
  readonly moduleFilter: string;
  readonly creditFilter: CreditFilter;
  readonly examFilter: ExamFilter;
  readonly onAddBackup: (primaryId: string, target: BackupTarget) => void;
  readonly onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  readonly onCancelPickBackup: () => void;
}

export const useCatalogDerived = (input: CatalogDerivedInput) => {
  const {
    dataset,
    state,
    activeTab,
    searchQuery,
    slotFilter,
    backupTargetPrimary,
    includeOverflow,
    hideEarlyEight,
    onlineFilter,
    moduleFilter,
    creditFilter,
    examFilter,
    onAddBackup,
    onRemoveBackup,
    onCancelPickBackup,
  } = input;

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);

  const lockedSet = useMemo(() => new Set(state.lockedKeys), [state.lockedKeys]);

  const pickedRows = useMemo(() => selectedRows(dataset, state), [dataset, state]);

  const selectedKeySet = useMemo(() => new Set(state.selectedKeys), [state.selectedKeys]);

  const selectedMoocSet = useMemo(() => new Set(state.selectedMooc), [state.selectedMooc]);

  const equivalentDupMap = useMemo(
    () => buildEquivalentDupMap(selectedOfferings(dataset, state), false),
    [dataset, state]
  );

  const mainCampus = useMemo(() => primaryCampusForState(dataset, state), [dataset, state]);

  const remainingCredits = Math.max(0, (state.creditLimit || DEFAULT_CREDIT_LIMIT) - stats.credits);

  const backupContext = useCatalogBackupContext(
    dataset,
    state,
    backupTargetPrimary,
    onAddBackup,
    onRemoveBackup,
    onCancelPickBackup
  );

  const effectivePickedRows = useMemo(() => {
    const excludeKey = backupContext?.ctx.primaryOfferKey;

    if (excludeKey === null || excludeKey === undefined || excludeKey === "") {
      return pickedRows;
    }

    return pickedRows.filter((r) => r.offerKey !== excludeKey);
  }, [backupContext?.ctx.primaryOfferKey, pickedRows]);

  const effectiveRemainingCredits = backupContext
    ? Math.max(
        0,
        (state.creditLimit || DEFAULT_CREDIT_LIMIT) -
          (stats.credits - backupContext.ctx.primaryCredit)
      )
    : remainingCredits;

  const extOnlineCredits = useMemo(
    () => selectedExternalOnlineCredits(dataset, state),
    [dataset, state]
  );

  const schoolMoocCredits = useMemo(
    () => selectedSchoolMoocCredits(dataset, state),
    [dataset, state]
  );

  const creditLedger = useMemo(
    () => computeCreditDimensionLedger(dataset, state),
    [dataset, state]
  );

  const satisfiedBlockSet = useMemo(() => {
    const set = new Set<string>();

    for (const row of creditLedger.rows) {
      if (row.satisfied) {
        set.add(row.block);
      }
    }

    return set;
  }, [creditLedger.rows]);

  const cohortPolicy = getCohortPolicy(state.currentClass);
  const isFreshman = cohortPolicy.kind === "regular_freshman";

  const adminPresetOfferings = useMemo(
    () => collectAdminPresetOfferings(dataset, state),
    [dataset, state]
  );

  const tabCounts = useCatalogTabStats(dataset, state);

  const activeSlotFilter = activeTab !== "online" && activeTab !== "locked" ? slotFilter : null;

  const activeSlotPreset = resolveSlotPreset(activeSlotFilter);

  const baseTabList = useMemo(
    () =>
      collectBaseTabList(
        dataset,
        state,
        activeTab,
        searchQuery,
        cohortPolicy.allowOverflow,
        includeOverflow,
        onlineFilter
      ),
    [
      activeTab,
      cohortPolicy.allowOverflow,
      dataset,
      includeOverflow,
      onlineFilter,
      searchQuery,
      state,
    ]
  );

  const moduleCounts = useMemo(
    () => collectCatalogModuleCounts(activeTab, baseTabList),
    [activeTab, baseTabList]
  );

  const effectiveModuleFilter =
    moduleFilter !== "" && (moduleCounts[moduleFilter] || 0) > 0 ? moduleFilter : "";

  const dimensionBarOptions = useMemo(
    () => resolveDimensionBarOptions(activeTab, isFreshman, moduleCounts, effectiveModuleFilter),
    [activeTab, effectiveModuleFilter, isFreshman, moduleCounts]
  );

  const retakeList = useMemo(
    () => (activeTab === "retake" ? retakeCandidates(dataset, state, searchQuery) : []),
    [activeTab, dataset, searchQuery, state]
  );

  const rawTabCandidates = activeTab === "retake" ? retakeList : baseTabList;

  const hasExamData = useMemo(
    () =>
      rawTabCandidates.some((item) => {
        const label = examLabel(item);

        return label === "考试" || label === "考查";
      }),
    [rawTabCandidates]
  );

  const effectiveExamFilter: ExamFilter = hasExamData ? examFilter : "all";

  const candidates = useMemo(
    () =>
      filterCatalogCandidates(rawTabCandidates, {
        activeTab,
        effectiveModuleFilter,
        activeSlotFilter,
        creditFilter,
        effectiveExamFilter,
        effectiveRemainingCredits,
      }),
    [
      activeSlotFilter,
      activeTab,
      creditFilter,
      effectiveExamFilter,
      effectiveModuleFilter,
      effectiveRemainingCredits,
      rawTabCandidates,
    ]
  );

  const hasSubFilters = computeHasSubFilters({
    hideEarlyEight,
    creditFilter,
    effectiveExamFilter,
    effectiveModuleFilter,
    activeTab,
    onlineFilter,
  });

  const hasActiveFilters = searchQuery.trim() !== "" || activeSlotFilter !== null || hasSubFilters;

  const visibleEntries = useMemo(() => {
    const strictConflict = Boolean(backupContext);
    const out: VisibleCatalogEntry[] = [];

    for (const item of candidates) {
      const allGroups = groupByOffer(
        item,
        effectivePickedRows,
        mainCampus,
        lockedSet,
        strictConflict
      );

      const visibleGroups = filterVisibleOfferGroups(allGroups, {
        activeTab,
        selectedKeySet,
        hideEarlyEight,
        slotFilter: activeSlotFilter,
      });

      if (allGroups.length > 0 && visibleGroups.length === 0) {
        continue;
      }

      out.push({ item, visibleGroups });
    }

    return out;
  }, [
    activeSlotFilter,
    activeTab,
    backupContext,
    candidates,
    effectivePickedRows,
    hideEarlyEight,
    lockedSet,
    mainCampus,
    selectedKeySet,
  ]);

  const crossTabHints = useMemo(() => {
    if (activeTab === "locked" || visibleEntries.length > 0 || searchQuery.trim() === "") {
      return EMPTY_CROSS_TAB_HINTS;
    }

    return collectCrossTabSearchHints({
      dataset,
      state,
      activeTab,
      searchQuery,
      allowOverflow: cohortPolicy.allowOverflow,
      includeOverflow,
      allowRound2: cohortPolicy.allowRound2,
      allowOnline: cohortPolicy.allowOnline,
      isFreshman,
      pickedRows: effectivePickedRows,
      mainCampus,
      lockedSet,
      selectedKeySet,
    });
  }, [
    activeTab,
    cohortPolicy.allowOnline,
    cohortPolicy.allowOverflow,
    cohortPolicy.allowRound2,
    dataset,
    effectivePickedRows,
    includeOverflow,
    isFreshman,
    lockedSet,
    mainCampus,
    searchQuery,
    selectedKeySet,
    state,
    visibleEntries.length,
  ]);

  const dupOnlineNames = useMemo(
    () => collectDupOnlineNames(activeTab, visibleEntries),
    [activeTab, visibleEntries]
  );

  return {
    stats,
    lockedSet,
    pickedRows,
    selectedKeySet,
    selectedMoocSet,
    equivalentDupMap,
    mainCampus,
    backupContext,
    effectiveRemainingCredits,
    extOnlineCredits,
    schoolMoocCredits,
    creditLedger,
    satisfiedBlockSet,
    cohortPolicy,
    isFreshman,
    adminPresetOfferings,
    tabCounts,
    activeSlotFilter,
    activeSlotPreset,
    baseTabList,
    moduleCounts,
    effectiveModuleFilter,
    dimensionBarOptions,
    hasExamData,
    effectiveExamFilter,
    hasSubFilters,
    hasActiveFilters,
    visibleEntries,
    crossTabHints,
    dupOnlineNames,
  };
};

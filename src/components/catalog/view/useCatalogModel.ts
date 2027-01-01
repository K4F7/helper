import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { WorkflowTab } from "@/domain/candidates";
import { courseIdentity } from "@/domain/courseMeta";
import { trackFeatureUsed } from "@/services/telemetry";

import type { CreditFilter, ExamFilter } from "../catalogHelpers";
import { useCardMarks } from "../useCardMarks";
import { buildCatalogTabs, buildFilterScrollKey } from "./catalogFilterHelpers";
import { resolveOverflowClearMessage } from "./catalogTypes";
import type { CourseCatalogProps, OnlineFilter } from "./catalogTypes";
import { useCatalogDerived } from "./useCatalogDerived";
import {
  useBackupEscShortcut,
  useSlashSearchShortcut,
  useZeroResultTracking,
} from "./useCatalogShortcuts";

export const useCatalogModel = (props: CourseCatalogProps) => {
  const {
    dataset,
    state,
    activeTab,
    searchQuery,
    slotFilter,
    backupTargetPrimary,
    includeOverflow,
    onTabChange,
    onSearchChange,
    onSlotFilterChange,
    onAddBackup,
    onRemoveBackup,
    onCancelPickBackup,
    onClearMajorOverflow,
    onUndo,
    onHoverPreview,
  } = props;

  const [hideEarlyEight, setHideEarlyEight] = useState(false);
  const [overflowDialogOpen, setOverflowDialogOpen] = useState(false);
  const [onlineFilter, setOnlineFilter] = useState<OnlineFilter>("all");
  const [moduleFilter, setModuleFilter] = useState("");
  const [creditFilter, setCreditFilter] = useState<CreditFilter>("all");
  const [examFilter, setExamFilter] = useState<ExamFilter>("all");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const [focusedTeacherKey, setFocusedTeacherKey] = useState<string | null>(null);

  const [sportFilter, setSportFilter] = useState("");
  const [teacherDayFilter, setTeacherDayFilter] = useState(0);
  const [listLimit, setListLimit] = useState(150);
  const [prevBackupPrimary, setPrevBackupPrimary] = useState(backupTargetPrimary);

  const cardMarks = useCardMarks();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const lastScrollKeyRef = useRef("");

  useSlashSearchShortcut(activeTab, searchInputRef);
  useBackupEscShortcut(backupTargetPrimary, onCancelPickBackup);

  const derived = useCatalogDerived({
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
  });

  if (backupTargetPrimary !== prevBackupPrimary) {
    setPrevBackupPrimary(backupTargetPrimary);

    if (backupTargetPrimary !== null && backupTargetPrimary.startsWith("course:")) {
      const targetOffer = dataset.offerMap.get(backupTargetPrimary.slice("course:".length));
      const targetId = targetOffer ? courseIdentity(targetOffer) : null;
      const matchIdx =
        targetId === null
          ? -1
          : derived.visibleEntries.findIndex(
              (entry) =>
                entry.item.kind === "course" &&
                courseIdentity(entry.item) === targetId &&
                entry.visibleGroups.length > 1
            );

      if (matchIdx >= 0) {
        const entry = derived.visibleEntries[matchIdx];
        setExpandedKey(`${entry.item.kind}-${entry.item.key}`);
        setFocusedTeacherKey(null);
        setSportFilter("");
        setTeacherDayFilter(0);

        if (matchIdx >= listLimit) {
          setListLimit(matchIdx + 30);
        }
      }
    }
  }

  const handleResetFilters = () => {
    setHideEarlyEight(false);
    setCreditFilter("all");
    setExamFilter("all");
    setModuleFilter("");

    if (activeTab === "online") {
      setOnlineFilter("all");
    }

    if (derived.activeSlotFilter) {
      onSlotFilterChange(null);
    }

    if (searchQuery) {
      onSearchChange("");
    }
  };

  const handleSetHideEarlyEight = (checked: boolean) => {
    setHideEarlyEight(checked);

    if (checked) {
      trackFeatureUsed("hide_early_eight");
    }
  };

  const filterScrollKey = buildFilterScrollKey({
    activeTab,
    onlineFilter,
    effectiveModuleFilter: derived.effectiveModuleFilter,
    creditFilter,
    effectiveExamFilter: derived.effectiveExamFilter,
    hideEarlyEight,
    activeSlotFilter: derived.activeSlotFilter,
    searchQuery,
  });

  useEffect(() => {
    if (lastScrollKeyRef.current !== filterScrollKey) {
      lastScrollKeyRef.current = filterScrollKey;

      if (listScrollRef.current) {
        listScrollRef.current.scrollTop = 0;
      }
    }
  }, [filterScrollKey]);

  useZeroResultTracking({
    activeTab,
    includeOverflow,
    searchQuery,
    visibleCount: derived.visibleEntries.length,
    hasSlotFilter: derived.activeSlotFilter !== null,
    hasSubFilters: derived.hasSubFilters,
  });

  const handleToggleExpand = (key: string) => {
    setExpandedKey((prev) => (prev === key ? null : key));
    setFocusedTeacherKey(null);
    setSportFilter("");
    setTeacherDayFilter(0);
  };

  const handleJumpToTabWithSearch = (tabId: Exclude<WorkflowTab, "locked">) => {
    setExpandedKey(null);
    setFocusedTeacherKey(null);
    setSportFilter("");
    setModuleFilter("");
    setTeacherDayFilter(0);
    setOnlineFilter("all");
    setCreditFilter("all");
    setExamFilter("all");
    setHideEarlyEight(false);
    setListLimit(150);
    onHoverPreview(null);

    if (derived.activeSlotFilter) {
      onSlotFilterChange(null);
    }

    onTabChange(tabId);
  };

  const handleSelectTab = (tabId: WorkflowTab) => {
    const keepSearch =
      tabId !== "locked" && derived.visibleEntries.length === 0 && searchQuery.trim() !== "";
    setExpandedKey(null);
    setFocusedTeacherKey(null);
    setSportFilter("");
    setModuleFilter("");
    setTeacherDayFilter(0);
    setListLimit(150);
    onHoverPreview(null);

    if (searchQuery && !keepSearch) {
      onSearchChange("");
    }

    onTabChange(tabId);
  };

  const handleDisableOverflow = () => {
    const { primary, backups } = onClearMajorOverflow();

    if (primary > 0 || backups > 0) {
      toast(resolveOverflowClearMessage(primary, backups), {
        action: {
          label: "撤销",
          onClick: () => {
            onUndo();
          },
        },
      });
    }
  };

  const tabs = buildCatalogTabs(
    derived.isFreshman,
    derived.stats.lockedCredits,
    derived.cohortPolicy.allowRound2,
    derived.cohortPolicy.allowOnline,
    derived.tabCounts
  );

  return {
    hideEarlyEight,
    overflowDialogOpen,
    onlineFilter,
    creditFilter,
    expandedKey,
    focusedTeacherKey,
    sportFilter,
    teacherDayFilter,
    listLimit,
    cardMarks,
    searchInputRef,
    listScrollRef,
    lockedSet: derived.lockedSet,
    pickedRows: derived.pickedRows,
    selectedKeySet: derived.selectedKeySet,
    selectedMoocSet: derived.selectedMoocSet,
    equivalentDupMap: derived.equivalentDupMap,
    mainCampus: derived.mainCampus,
    backupContext: derived.backupContext,
    effectiveRemainingCredits: derived.effectiveRemainingCredits,
    extOnlineCredits: derived.extOnlineCredits,
    schoolMoocCredits: derived.schoolMoocCredits,
    creditLedger: derived.creditLedger,
    satisfiedBlockSet: derived.satisfiedBlockSet,
    cohortPolicy: derived.cohortPolicy,
    isFreshman: derived.isFreshman,
    adminPresetOfferings: derived.adminPresetOfferings,
    tabCounts: derived.tabCounts,
    activeSlotFilter: derived.activeSlotFilter,
    activeSlotPreset: derived.activeSlotPreset,
    baseTabList: derived.baseTabList,
    moduleCounts: derived.moduleCounts,
    effectiveModuleFilter: derived.effectiveModuleFilter,
    dimensionBarOptions: derived.dimensionBarOptions,
    hasExamData: derived.hasExamData,
    effectiveExamFilter: derived.effectiveExamFilter,
    hasSubFilters: derived.hasSubFilters,
    hasActiveFilters: derived.hasActiveFilters,
    visibleEntries: derived.visibleEntries,
    crossTabHints: derived.crossTabHints,
    dupOnlineNames: derived.dupOnlineNames,
    tabs,
    handleSetHideEarlyEight,
    handleSetOverflowDialogOpen: setOverflowDialogOpen,
    handleSetOnlineFilter: setOnlineFilter,
    handleSetModuleFilter: setModuleFilter,
    handleSetCreditFilter: setCreditFilter,
    handleSetExamFilter: setExamFilter,
    handleSetFocusedTeacherKey: setFocusedTeacherKey,
    handleSetSportFilter: setSportFilter,
    handleSetTeacherDayFilter: setTeacherDayFilter,
    handleSetListLimit: setListLimit,
    handleResetFilters,
    handleJumpToTabWithSearch,
    handleToggleExpand,
    handleSelectTab,
    handleDisableOverflow,
  };
};

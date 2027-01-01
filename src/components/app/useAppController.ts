import { useCallback, useEffect, useRef, useState } from "react";

import type { SlotFilter, TimetablePreview } from "@/components/catalog/catalogHelpers";
import type { DetailDrawerState } from "@/components/DetailSheet";
import type { WorkflowTab } from "@/domain/candidates";
import { parseClassMeta } from "@/domain/classMatch";
import { getCohortPolicy } from "@/domain/cohortPolicy";
import { backupPrimaryId, primaryCampusForState } from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { IndexedDataset, UserState } from "@/domain/types";
import {
  checkCourseQuickRevert,
  isAutomatedTelemetryEnvironment,
  setTelemetryContext,
  trackEvent,
  trackFeatureUsed,
} from "@/services/telemetry";
import { useAppUpdate } from "@/services/useAppUpdate";
import { useCloudSync } from "@/store/useCloudSync";
import { useCourseStore } from "@/store/useCourseStore";

import { clampTabForCohort, resolveBackupTargetTab } from "./appHelpers";
import { useAppActions } from "./useAppActions";

interface UseAppShortcutsOptions {
  readonly drawerKind: DetailDrawerState["kind"];
  readonly needsOnboarding: boolean;
  readonly setupOpen: boolean;
  readonly historyLength: number;
  readonly undo: () => void;
}

const useAppUndoShortcut = ({
  drawerKind,
  needsOnboarding,
  setupOpen,
  historyLength,
  undo,
}: UseAppShortcutsOptions) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        e.altKey ||
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey ||
        e.key.toLowerCase() !== "z"
      ) {
        return;
      }

      if (
        needsOnboarding ||
        setupOpen ||
        drawerKind !== "closed" ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }

      const el = document.activeElement;
      const tag = (el?.tagName ?? "").toUpperCase();
      const isEditable = el instanceof HTMLElement && el.isContentEditable;

      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || isEditable) {
        return;
      }

      if (historyLength === 0) {
        return;
      }

      e.preventDefault();
      const quickRevert = checkCourseQuickRevert("undo");
      trackEvent("undo_triggered", {
        source: "keyboard",
        quick_revert: quickRevert,
      });
      undo();
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerKind, historyLength, needsOnboarding, setupOpen, undo]);
};

interface SyncTelemetryContextOptions {
  readonly dataset: IndexedDataset;
  readonly state: UserState;
  readonly cohortKind: string;
  readonly activeTab: WorkflowTab;
  readonly needsOnboarding: boolean;
  readonly cloudSyncLinked: boolean;
}

const useSyncTelemetryContext = ({
  dataset,
  state,
  cohortKind,
  activeTab,
  needsOnboarding,
  cloudSyncLinked,
}: SyncTelemetryContextOptions) => {
  const grade = parseClassMeta(state.currentClass).grade || "unknown";
  const campus = primaryCampusForState(dataset, state) || "unknown";
  const datasetSource = dataset.meta.source;
  const resolvedTab = needsOnboarding ? "onboarding" : activeTab;

  useEffect(() => {
    setTelemetryContext({
      app_version: __APP_VERSION__,
      semester: SEMESTER_CONFIG.term,
      grade,
      cohort_kind: cohortKind,
      campus,
      dataset_source: datasetSource,
      active_tab: resolvedTab,
      cloud_sync_linked: cloudSyncLinked,
    });
  }, [campus, cloudSyncLinked, cohortKind, datasetSource, grade, resolvedTab]);
};

export const useAppController = () => {
  const {
    dataset,
    datasetLoading,
    importing,
    importError,
    searchQuery,
    remoteUrl,
    state,
    includeOverflow,
    setImportError,
    setSearchQuery: handleSearchChange,
    setIncludeOverflow,
    setPriorProgress,
    setCreditLimit,
    setWeek: handleSetWeek,
    loadClassByInput,
    selectKey,
    addKey,
    removeKey,
    removeSelectedRow: handleRemoveSelectedRow,
    addMooc,
    removeMooc,
    addBackup: handleAddBackup,
    removeBackup: handleRemoveBackup,
    selectAdminPartner,
    restoreAdminPreset: handleRestoreAdminPreset,
    clearMajorOverflow: handleClearMajorOverflow,
    undo,
    importFile: handleImportFile,
    loadRemote: handleLoadRemote,
    exportJson: handleExportJson,
    clearDataset: handleClearDataset,
  } = useCourseStore();

  const cloudSync = useCloudSync(datasetLoading);
  const hasUpdate = useAppUpdate();

  const handleReloadForUpdate = useCallback(() => {
    trackFeatureUsed("app_update_reload");
    window.location.reload();
  }, []);

  const cohortPolicy = getCohortPolicy(state.currentClass);
  const [prevClass, setPrevClass] = useState(state.currentClass);

  const [activeTab, setActiveTab] = useState<WorkflowTab>(() => cohortPolicy.defaultTab);

  const [slotFilter, setSlotFilter] = useState<SlotFilter | null>(null);

  const [hoveredPreview, setHoveredPreview] = useState<TimetablePreview | null>(null);

  const [backupTargetPrimary, setBackupTargetPrimary] = useState<string | null>(null);

  const [drawer, setDrawer] = useState<DetailDrawerState>({ kind: "closed" });
  const [setupOpen, setSetupOpen] = useState(false);
  const [bypassMobileNotice, setBypassMobileNotice] = useState(false);
  const mobileGateTrackedRef = useRef(false);

  useEffect(() => {
    if (datasetLoading || bypassMobileNotice || mobileGateTrackedRef.current) {
      return;
    }

    if (
      typeof window !== "undefined" &&
      !isAutomatedTelemetryEnvironment(window.navigator, window) &&
      window.innerWidth > 0 &&
      window.innerWidth < 768
    ) {
      mobileGateTrackedRef.current = true;
      trackEvent("mobile_gate_shown", {
        viewport_w: window.innerWidth,
        viewport_h: window.innerHeight,
      });
    }
  }, [bypassMobileNotice, datasetLoading]);

  if (prevClass !== state.currentClass) {
    setPrevClass(state.currentClass);
    setActiveTab(cohortPolicy.defaultTab);
    setSlotFilter(null);
    setHoveredPreview(null);
    setBackupTargetPrimary(null);
    setDrawer({ kind: "closed" });
  }

  const effectiveActiveTab = clampTabForCohort(activeTab, cohortPolicy);

  const activeBackupPrimary = (() => {
    if (backupTargetPrimary === null || backupTargetPrimary === "") {
      return null;
    }

    const valid =
      state.selectedKeys.some((k) => backupPrimaryId("course", k) === backupTargetPrimary) ||
      state.selectedMooc.some((g) => backupPrimaryId("general", g) === backupTargetPrimary);

    return valid ? backupTargetPrimary : null;
  })();

  if (backupTargetPrimary !== null && backupTargetPrimary !== "" && activeBackupPrimary === null) {
    setBackupTargetPrimary(null);
  }

  const handleTogglePickBackup = useCallback(
    (primaryId: string) => {
      const next = activeBackupPrimary === primaryId ? null : primaryId;
      setBackupTargetPrimary(next);

      if (next !== null && next !== "") {
        trackFeatureUsed("backup_mode");
        setActiveTab((tab) =>
          resolveBackupTargetTab({
            dataset,
            state,
            includeOverflow,
            primaryId: next,
            currentTab: tab,
            cohortPolicy,
          })
        );
      }
    },
    [activeBackupPrimary, cohortPolicy, dataset, includeOverflow, state]
  );

  const handleCancelPickBackup = useCallback(() => {
    setBackupTargetPrimary(null);
  }, []);

  const handleOpenSetup = useCallback(() => {
    setImportError(null);
    setSetupOpen(true);
  }, [setImportError]);

  const handleCloseSetup = useCallback(() => {
    setSetupOpen(false);
  }, []);

  const handleSelectSlotFilter = useCallback(
    (slot: SlotFilter | null) => {
      setSlotFilter(slot);

      if (slot) {
        trackFeatureUsed("slot_filter", { source: "timetable" });
        setActiveTab((prev) => {
          const current = clampTabForCohort(prev, cohortPolicy);

          if (current === "locked" || current === "online") {
            return cohortPolicy.allowRound2 ? "round2" : "round1";
          }

          return current;
        });
      }
    },
    [cohortPolicy]
  );

  const handleCatalogSlotFilterChange = useCallback((slot: SlotFilter | null) => {
    setSlotFilter(slot);

    if (slot) {
      trackFeatureUsed("slot_filter", { source: "catalog" });
    }
  }, []);

  const handleTabChange = useCallback(
    (nextTab: WorkflowTab) => {
      if (nextTab !== effectiveActiveTab) {
        trackEvent("catalog_tab_changed", {
          from_tab: effectiveActiveTab,
          to_tab: nextTab,
        });
      }

      setActiveTab(nextTab);
    },
    [effectiveActiveTab]
  );

  const actions = useAppActions(effectiveActiveTab, {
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
  });

  const handleSelectClass = useCallback(
    (className: string, append: boolean) => {
      loadClassByInput(className, append);
    },
    [loadClassByInput]
  );

  const handleSelectOnboardingClass = useCallback(
    (className: string) => {
      loadClassByInput(className, false);
    },
    [loadClassByInput]
  );

  const hasDataset = dataset.schedule.length > 0;
  const needsOnboarding = !hasDataset || !state.currentClass;

  useSyncTelemetryContext({
    dataset,
    state,
    cohortKind: cohortPolicy.kind,
    activeTab: effectiveActiveTab,
    needsOnboarding,
    cloudSyncLinked: cloudSync.linked,
  });

  useAppUndoShortcut({
    drawerKind: drawer.kind,
    needsOnboarding,
    setupOpen,
    historyLength: state.history.length,
    undo,
  });

  const effectiveSlotFilter =
    effectiveActiveTab !== "online" && effectiveActiveTab !== "locked" ? slotFilter : null;

  return {
    dataset,
    datasetLoading,
    importing,
    importError,
    searchQuery,
    remoteUrl,
    state,
    includeOverflow,
    cloudSync,
    hasUpdate,
    effectiveActiveTab,
    slotFilter,
    effectiveSlotFilter,
    activeBackupPrimary,
    hoveredPreview,
    drawer,
    setupOpen,
    bypassMobileNotice,
    needsOnboarding,
    setBypassMobileNotice,
    handleHoverPreview: setHoveredPreview,
    handleOpenDrawer: setDrawer,
    handleReloadForUpdate,
    handleOpenSetup,
    handleCloseSetup,
    handleTabChange,
    handleSearchChange,
    handleCatalogSlotFilterChange,
    handleSelectSlotFilter,
    handleAddBackup,
    handleRemoveBackup,
    handleCancelPickBackup,
    handleTogglePickBackup,
    handleRestoreAdminPreset,
    handleClearMajorOverflow,
    handleSetWeek,
    handleRemoveSelectedRow,
    handleSelectClass,
    handleSelectOnboardingClass,
    handleImportFile,
    handleLoadRemote,
    handleExportJson,
    handleClearDataset,
    ...actions,
  };
};

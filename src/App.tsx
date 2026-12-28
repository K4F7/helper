import { Monitor } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Toaster } from "sonner";

import type {
  SlotFilter,
  TimetablePreview,
} from "@/components/catalog/catalogHelpers";
import { CourseCatalog } from "@/components/CourseCatalog";
import type { DetailDrawerState } from "@/components/DetailSheet";
import { MiniTimetable } from "@/components/MiniTimetable";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import { TopBar } from "@/components/TopBar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { WorkflowTab } from "@/domain/candidates";
import { getCohortPolicy } from "@/domain/cohortPolicy";
import type { CohortPolicy } from "@/domain/cohortPolicy";
import {
  backupPrimaryId,
  keysForClass,
  parseBackupPrimaryId,
} from "@/domain/selector";
import type {
  IndexedDataset,
  PriorProgressPatch,
  UserState,
} from "@/domain/types";
import {
  checkCourseQuickRevert,
  noteCourseSelection,
  trackEvent,
  trackFeatureUsed,
} from "@/services/telemetry";
import { useAppUpdate } from "@/services/useAppUpdate";
import { useCloudSync } from "@/store/useCloudSync";
import { useCourseStore } from "@/store/useCourseStore";

const LazyDetailSheet = lazy(async () => {
  const mod = await import("@/components/DetailSheet");

  return { default: mod.DetailSheet };
});

const LazySetupDialog = lazy(async () => {
  const mod = await import("@/components/SetupDialog");

  return { default: mod.SetupDialog };
});

const clampTabForCohort = (tab: WorkflowTab, policy: CohortPolicy) => {
  if (
    (tab === "round2" && !policy.allowRound2) ||
    (tab === "online" && !policy.allowOnline)
  ) {
    return policy.defaultTab;
  }

  return tab;
};

const computeHasSelectedCourses = (
  dataset: IndexedDataset,
  state: UserState
) => {
  if (state.selectedMooc.length > 0) {
    return true;
  }

  const presetSet = new Set(keysForClass(dataset, state.currentClass));

  return (
    state.selectedKeys.some((k) => !presetSet.has(k)) ||
    state.lockedKeys.length !== presetSet.size
  );
};

interface MobileGateNoticeProps {
  onBypass: () => void;
}

const MobileGateNotice = ({ onBypass }: MobileGateNoticeProps) => (
  <div className="bg-canvas fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 px-6 text-center md:hidden">
    <div className="border-line bg-surface text-brand grid h-12 w-12 place-items-center rounded-2xl border shadow-2xs">
      <Monitor className="h-6 w-6" />
    </div>
    <div className="space-y-1.5">
      <h1 className="text-ink text-base font-semibold">
        本工具仅推荐在电脑打开
      </h1>
      <p className="text-muted text-xs">
        请使用电脑浏览器访问以获得完整排课体验
      </p>
    </div>
    <button
      type="button"
      onClick={() => {
        trackEvent("mobile_gate_bypassed", {
          viewport_w: window.innerWidth,
          viewport_h: window.innerHeight,
        });
        onBypass();
      }}
      className="text-muted hover:text-ink mt-1 cursor-pointer text-xs underline underline-offset-4 transition"
    >
      仍要继续
    </button>
  </div>
);

interface AppWorkspaceProps {
  dataset: IndexedDataset;
  state: UserState;
  cloudSync: ReturnType<typeof useCloudSync>;
  effectiveActiveTab: WorkflowTab;
  searchQuery: string;
  slotFilter: SlotFilter | null;
  effectiveSlotFilter: SlotFilter | null;
  activeBackupPrimary: string | null;
  hoveredPreview: TimetablePreview | null;
  includeOverflow: boolean;
  hasUpdate: boolean;
  drawer: DetailDrawerState;
  setupOpen: boolean;
  importing: boolean;
  importError: string | null;
  remoteUrl: string;
  mobileGate: React.ReactNode;
  onReloadForUpdate: () => void;
  onOpenSetup: () => void;
  onCloseSetup: () => void;
  onSetCreditLimit: (limit: number) => void;
  onTabChange: (tab: WorkflowTab) => void;
  onSearchChange: (q: string) => void;
  onCatalogSlotFilterChange: (slot: SlotFilter | null) => void;
  onSelectSlotFilter: (slot: SlotFilter | null) => void;
  onSetIncludeOverflow: (enabled: boolean) => void;
  onSetPriorProgress: (patch: PriorProgressPatch) => void;
  onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onAddBackup: ReturnType<typeof useCourseStore>["addBackup"];
  onRemoveBackup: ReturnType<typeof useCourseStore>["removeBackup"];
  onCancelPickBackup: () => void;
  onTogglePickBackup: (primaryId: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onClearMajorOverflow: ReturnType<typeof useCourseStore>["clearMajorOverflow"];
  onSetWeek: (week: number) => void;
  onUiUndo: () => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onOpenDrawer: (drawer: DetailDrawerState) => void;
  onRemoveSelectedRow: (rowId: string | number) => void;
  onSelectClass: (className: string, append: boolean) => void;
  onImportFile: (file: File) => Promise<boolean>;
  onLoadRemote: () => Promise<boolean>;
  onExportJson: () => void;
  onClearDataset: () => Promise<void>;
}

const AppWorkspace = ({
  dataset,
  state,
  cloudSync,
  effectiveActiveTab,
  searchQuery,
  slotFilter,
  effectiveSlotFilter,
  activeBackupPrimary,
  hoveredPreview,
  includeOverflow,
  hasUpdate,
  drawer,
  setupOpen,
  importing,
  importError,
  remoteUrl,
  mobileGate,
  onReloadForUpdate,
  onOpenSetup,
  onCloseSetup,
  onSetCreditLimit,
  onTabChange,
  onSearchChange,
  onCatalogSlotFilterChange,
  onSelectSlotFilter,
  onSetIncludeOverflow,
  onSetPriorProgress,
  onSelectKey,
  onAddKey,
  onRemoveKey,
  onAddMooc,
  onRemoveMooc,
  onAddBackup,
  onRemoveBackup,
  onCancelPickBackup,
  onTogglePickBackup,
  onSelectAdminPartner,
  onRestoreAdminPreset,
  onClearMajorOverflow,
  onSetWeek,
  onUiUndo,
  onHoverPreview,
  onOpenDrawer,
  onRemoveSelectedRow,
  onSelectClass,
  onImportFile,
  onLoadRemote,
  onExportJson,
  onClearDataset,
}: AppWorkspaceProps) => (
  <div className="bg-canvas text-ink min-h-screen min-[1180px]:flex min-[1180px]:h-dvh min-[1180px]:flex-col min-[1180px]:overflow-hidden">
    {mobileGate}
    <TopBar
      dataset={dataset}
      state={state}
      cloudSync={cloudSync}
      activeTab={effectiveActiveTab}
      includeOverflow={includeOverflow}
      hasUpdate={hasUpdate}
      onReloadForUpdate={onReloadForUpdate}
      onOpenSetup={onOpenSetup}
      onSetCreditLimit={onSetCreditLimit}
    />

    <main className="mx-auto grid w-full max-w-[1680px] grid-cols-1 gap-3 px-4 py-3 min-[1180px]:min-h-0 min-[1180px]:flex-1 min-[1180px]:grid-cols-[minmax(0,1fr)_356px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <CourseCatalog
        key={state.currentClass}
        dataset={dataset}
        state={state}
        activeTab={effectiveActiveTab}
        searchQuery={searchQuery}
        slotFilter={slotFilter}
        backupTargetPrimary={activeBackupPrimary}
        includeOverflow={includeOverflow}
        onTabChange={onTabChange}
        onSearchChange={onSearchChange}
        onSlotFilterChange={onCatalogSlotFilterChange}
        onSetIncludeOverflow={onSetIncludeOverflow}
        onSetPriorProgress={onSetPriorProgress}
        onSelectKey={onSelectKey}
        onAddKey={onAddKey}
        onRemoveKey={onRemoveKey}
        onAddMooc={onAddMooc}
        onRemoveMooc={onRemoveMooc}
        onAddBackup={onAddBackup}
        onRemoveBackup={onRemoveBackup}
        onCancelPickBackup={onCancelPickBackup}
        onSelectAdminPartner={onSelectAdminPartner}
        onRestoreAdminPreset={onRestoreAdminPreset}
        onClearMajorOverflow={onClearMajorOverflow}
        onUndo={onUiUndo}
        onHoverPreview={onHoverPreview}
      />

      <MiniTimetable
        dataset={dataset}
        state={state}
        preview={hoveredPreview}
        slotFilter={effectiveSlotFilter}
        backupTargetPrimary={activeBackupPrimary}
        onSetWeek={onSetWeek}
        onUndo={onUiUndo}
        onSelectSlotFilter={onSelectSlotFilter}
        onOpenRow={(rowId) => {
          onOpenDrawer({ kind: "row", rowId });
        }}
        onRemoveKey={onRemoveKey}
        onRemoveMooc={onRemoveMooc}
        onRemoveBackup={onRemoveBackup}
        onTogglePickBackup={onTogglePickBackup}
        onRestoreAdminPreset={onRestoreAdminPreset}
        onHoverPreview={onHoverPreview}
      />
    </main>

    {drawer.kind === "closed" ? null : (
      <Suspense fallback={null}>
        <LazyDetailSheet
          drawer={drawer}
          dataset={dataset}
          state={state}
          onClose={() => {
            onOpenDrawer({ kind: "closed" });
          }}
          onRemoveSelectedRow={onRemoveSelectedRow}
        />
      </Suspense>
    )}

    {setupOpen ? (
      <Suspense fallback={null}>
        <LazySetupDialog
          open={setupOpen}
          currentClass={state.currentClass}
          hasSelectedCourses={computeHasSelectedCourses(dataset, state)}
          dataset={dataset}
          importing={importing}
          error={importError}
          remoteUrl={remoteUrl}
          onClose={onCloseSetup}
          onSelectClass={onSelectClass}
          onImportFile={onImportFile}
          onLoadRemote={onLoadRemote}
          onExportJson={onExportJson}
          onClearDataset={onClearDataset}
        />
      </Suspense>
    ) : null}
  </div>
);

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

const useAppActions = (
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

const useAppController = () => {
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
    window.location.reload();
  }, []);

  const cohortPolicy = getCohortPolicy(state.currentClass);
  const [prevClass, setPrevClass] = useState(state.currentClass);

  const [activeTab, setActiveTab] = useState<WorkflowTab>(
    () => cohortPolicy.defaultTab
  );

  const [slotFilter, setSlotFilter] = useState<SlotFilter | null>(null);

  const [hoveredPreview, setHoveredPreview] = useState<TimetablePreview | null>(
    null
  );

  const [backupTargetPrimary, setBackupTargetPrimary] = useState<string | null>(
    null
  );

  const [drawer, setDrawer] = useState<DetailDrawerState>({ kind: "closed" });
  const [setupOpen, setSetupOpen] = useState(false);
  const [bypassMobileNotice, setBypassMobileNotice] = useState(false);
  const mobileGateTrackedRef = useRef(false);

  useEffect(() => {
    if (datasetLoading || bypassMobileNotice || mobileGateTrackedRef.current) {
      return;
    }

    if (typeof window !== "undefined" && window.innerWidth < 768) {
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
      state.selectedKeys.some(
        (k) => backupPrimaryId("course", k) === backupTargetPrimary
      ) ||
      state.selectedMooc.some(
        (g) => backupPrimaryId("general", g) === backupTargetPrimary
      );

    return valid ? backupTargetPrimary : null;
  })();

  if (
    backupTargetPrimary !== null &&
    backupTargetPrimary !== "" &&
    activeBackupPrimary === null
  ) {
    setBackupTargetPrimary(null);
  }

  const handleTogglePickBackup = useCallback(
    (primaryId: string) => {
      const next = activeBackupPrimary === primaryId ? null : primaryId;
      setBackupTargetPrimary(next);

      if (next !== null && next !== "") {
        trackFeatureUsed("backup_mode");
        const parsed = parseBackupPrimaryId(next);
        setActiveTab((tab) => {
          const current = clampTabForCohort(tab, cohortPolicy);

          if (current !== "locked") {
            return current;
          }

          if (parsed?.kind === "general" && cohortPolicy.allowOnline) {
            return "online";
          }

          return cohortPolicy.allowRound2 ? "round2" : "round1";
        });
      }
    },
    [activeBackupPrimary, cohortPolicy]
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

  const handleCatalogSlotFilterChange = useCallback(
    (slot: SlotFilter | null) => {
      setSlotFilter(slot);

      if (slot) {
        trackFeatureUsed("slot_filter", { source: "catalog" });
      }
    },
    []
  );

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

  useAppUndoShortcut({
    drawerKind: drawer.kind,
    needsOnboarding,
    setupOpen,
    historyLength: state.history.length,
    undo,
  });

  const effectiveSlotFilter =
    effectiveActiveTab !== "online" && effectiveActiveTab !== "locked"
      ? slotFilter
      : null;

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

export const App = () => {
  const app = useAppController();

  if (app.datasetLoading) {
    return <div className="bg-canvas min-h-screen" />;
  }

  const mobileGate = app.bypassMobileNotice ? null : (
    <MobileGateNotice
      onBypass={() => {
        app.setBypassMobileNotice(true);
      }}
    />
  );

  return (
    <TooltipProvider delayDuration={150}>
      {app.needsOnboarding ? (
        <>
          {mobileGate}
          <OnboardingFlow
            dataset={app.dataset}
            importing={app.importing}
            importError={app.importError}
            remoteUrl={app.remoteUrl}
            onImportFile={app.handleImportFile}
            onLoadRemote={app.handleLoadRemote}
            onSelectClass={app.handleSelectOnboardingClass}
          />
        </>
      ) : (
        <AppWorkspace
          dataset={app.dataset}
          state={app.state}
          cloudSync={app.cloudSync}
          effectiveActiveTab={app.effectiveActiveTab}
          searchQuery={app.searchQuery}
          slotFilter={app.slotFilter}
          effectiveSlotFilter={app.effectiveSlotFilter}
          activeBackupPrimary={app.activeBackupPrimary}
          hoveredPreview={app.hoveredPreview}
          includeOverflow={app.includeOverflow}
          hasUpdate={app.hasUpdate}
          drawer={app.drawer}
          setupOpen={app.setupOpen}
          importing={app.importing}
          importError={app.importError}
          remoteUrl={app.remoteUrl}
          mobileGate={mobileGate}
          onReloadForUpdate={app.handleReloadForUpdate}
          onOpenSetup={app.handleOpenSetup}
          onCloseSetup={app.handleCloseSetup}
          onSetCreditLimit={app.handleSetCreditLimit}
          onTabChange={app.handleTabChange}
          onSearchChange={app.handleSearchChange}
          onCatalogSlotFilterChange={app.handleCatalogSlotFilterChange}
          onSelectSlotFilter={app.handleSelectSlotFilter}
          onSetIncludeOverflow={app.handleSetIncludeOverflow}
          onSetPriorProgress={app.handleSetPriorProgress}
          onSelectKey={app.handleSelectKey}
          onAddKey={app.handleAddKey}
          onRemoveKey={app.handleRemoveKey}
          onAddMooc={app.handleAddMooc}
          onRemoveMooc={app.handleRemoveMooc}
          onAddBackup={app.handleAddBackup}
          onRemoveBackup={app.handleRemoveBackup}
          onCancelPickBackup={app.handleCancelPickBackup}
          onTogglePickBackup={app.handleTogglePickBackup}
          onSelectAdminPartner={app.handleSelectAdminPartner}
          onRestoreAdminPreset={app.handleRestoreAdminPreset}
          onClearMajorOverflow={app.handleClearMajorOverflow}
          onSetWeek={app.handleSetWeek}
          onUiUndo={app.handleUiUndo}
          onHoverPreview={app.handleHoverPreview}
          onOpenDrawer={app.handleOpenDrawer}
          onRemoveSelectedRow={app.handleRemoveSelectedRow}
          onSelectClass={app.handleSelectClass}
          onImportFile={app.handleImportFile}
          onLoadRemote={app.handleLoadRemote}
          onExportJson={app.handleExportJson}
          onClearDataset={app.handleClearDataset}
        />
      )}
      <Toaster
        theme="light"
        position="bottom-center"
        duration={2600}
        toastOptions={{
          classNames: {
            toast: "!border-line !bg-surface !text-ink !shadow-lg !text-xs",
            actionButton: "!bg-brand !text-white !text-xs !font-semibold",
          },
        }}
      />
    </TooltipProvider>
  );
};

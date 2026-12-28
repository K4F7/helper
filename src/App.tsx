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
import type { PriorProgressPatch } from "@/domain/types";
import {
  checkCourseQuickRevert,
  noteCourseSelection,
  trackEvent,
  trackFeatureUsed,
} from "@/services/telemetry";
import { useAppUpdate } from "@/services/useAppUpdate";
import { useCloudSync } from "@/store/useCloudSync";
import { useCourseStore } from "@/store/useCourseStore";

const LazyDetailSheet = lazy(() =>
  import("@/components/DetailSheet").then((m) => ({ default: m.DetailSheet }))
);

const LazySetupDialog = lazy(() =>
  import("@/components/SetupDialog").then((m) => ({ default: m.SetupDialog }))
);

function clampTabForCohort(
  tab: WorkflowTab,
  policy: CohortPolicy
): WorkflowTab {
  if (
    (tab === "round2" && !policy.allowRound2) ||
    (tab === "online" && !policy.allowOnline)
  ) {
    return policy.defaultTab;
  }

  return tab;
}

export function App() {
  const store = useCourseStore();
  const cloudSync = useCloudSync(store.datasetLoading);
  const hasUpdate = useAppUpdate();

  const handleReloadForUpdate = useCallback(() => {
    window.location.reload();
  }, []);

  const cohortPolicy = getCohortPolicy(store.state.currentClass);
  const [prevClass, setPrevClass] = useState(store.state.currentClass);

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
    if (
      store.datasetLoading ||
      bypassMobileNotice ||
      mobileGateTrackedRef.current
    ) {
      return;
    }

    if (typeof window !== "undefined" && window.innerWidth < 768) {
      mobileGateTrackedRef.current = true;
      trackEvent("mobile_gate_shown", {
        viewport_w: window.innerWidth,
        viewport_h: window.innerHeight,
      });
    }
  }, [bypassMobileNotice, store.datasetLoading]);

  // Reset transient UI state synchronously during render when active class changes (zero stale frame)
  if (prevClass !== store.state.currentClass) {
    setPrevClass(store.state.currentClass);
    setActiveTab(cohortPolicy.defaultTab);
    setSlotFilter(null);
    setHoveredPreview(null);
    setBackupTargetPrimary(null);
    setDrawer({ kind: "closed" });
  }

  const effectiveActiveTab = clampTabForCohort(activeTab, cohortPolicy);

  const activeBackupPrimary = (() => {
    if (!backupTargetPrimary) {
      return null;
    }

    const valid =
      store.state.selectedKeys.some(
        (k) => backupPrimaryId("course", k) === backupTargetPrimary
      ) ||
      store.state.selectedMooc.some(
        (g) => backupPrimaryId("general", g) === backupTargetPrimary
      );

    return valid ? backupTargetPrimary : null;
  })();

  if (backupTargetPrimary && !activeBackupPrimary) {
    setBackupTargetPrimary(null);
  }

  const handleTogglePickBackup = useCallback(
    (primaryId: string) => {
      const next = activeBackupPrimary === primaryId ? null : primaryId;
      setBackupTargetPrimary(next);

      if (next) {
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
    store.setImportError(null);
    setSetupOpen(true);
  }, [store.setImportError]);

  const handleSelectSlotFilter = useCallback(
    (slot: SlotFilter | null) => {
      setSlotFilter(slot);

      if (slot) {
        trackFeatureUsed("slot_filter", { source: "timetable" });
        setActiveTab((prev) => {
          const current = clampTabForCohort(prev, cohortPolicy);

          return current === "locked" || current === "online"
            ? cohortPolicy.allowRound2
              ? "round2"
              : "round1"
            : current;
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

  const handleSetCreditLimit = useCallback(
    (limit: number) => {
      trackFeatureUsed("credit_limit_change", { limit });
      store.setCreditLimit(limit);
    },
    [store.setCreditLimit]
  );

  const handleSetIncludeOverflow = useCallback(
    (enabled: boolean) => {
      trackFeatureUsed("include_overflow", { enabled });
      store.setIncludeOverflow(enabled);
    },
    [store.setIncludeOverflow]
  );

  const handleSetPriorProgress = useCallback(
    (patch: PriorProgressPatch) => {
      trackFeatureUsed("prior_progress");
      store.setPriorProgress(patch);
    },
    [store.setPriorProgress]
  );

  const handleSelectKey = useCallback(
    (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => {
      noteCourseSelection(offerKey, effectiveActiveTab);
      store.selectKey(offerKey, rowId, allowCrossScope);
    },
    [effectiveActiveTab, store.selectKey]
  );

  const handleAddKey = useCallback(
    (offerKey: string, allowCrossScope?: boolean) => {
      noteCourseSelection(offerKey, effectiveActiveTab);
      store.addKey(offerKey, allowCrossScope);
    },
    [effectiveActiveTab, store.addKey]
  );

  const handleRemoveKey = useCallback(
    (offerKey: string) => {
      checkCourseQuickRevert("remove", { targetKey: offerKey });
      store.removeKey(offerKey);
    },
    [store.removeKey]
  );

  const handleAddMooc = useCallback(
    (gid: string) => {
      noteCourseSelection(gid, effectiveActiveTab);
      store.addMooc(gid);
    },
    [effectiveActiveTab, store.addMooc]
  );

  const handleRemoveMooc = useCallback(
    (gid: string) => {
      checkCourseQuickRevert("remove", { targetKey: gid });
      store.removeMooc(gid);
    },
    [store.removeMooc]
  );

  const handleSelectAdminPartner = useCallback(
    (offerKey: string, rowId?: string | number) => {
      trackFeatureUsed("admin_partner_swap");
      noteCourseSelection(offerKey, effectiveActiveTab);
      store.selectAdminPartner(offerKey, rowId);
    },
    [effectiveActiveTab, store.selectAdminPartner]
  );

  const handleUiUndo = useCallback(() => {
    const quickRevert = checkCourseQuickRevert("undo");
    trackEvent("undo_triggered", { source: "ui", quick_revert: quickRevert });
    store.undo();
  }, [store.undo]);

  const hasDataset = store.dataset.schedule.length > 0;
  const needsOnboarding = !hasDataset || !store.state.currentClass;

  // Ctrl/Cmd + Z undo shortcut (disabled in inputs, modals, or onboarding)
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
        drawer.kind !== "closed" ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }

      const el = document.activeElement as HTMLElement | null;
      const tag = (el?.tagName || "").toUpperCase();

      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(tag) ||
        el?.isContentEditable
      ) {
        return;
      }

      if (store.state.history.length === 0) {
        return;
      }

      e.preventDefault();
      const quickRevert = checkCourseQuickRevert("undo");
      trackEvent("undo_triggered", {
        source: "keyboard",
        quick_revert: quickRevert,
      });
      store.undo();
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    drawer.kind,
    needsOnboarding,
    setupOpen,
    store.state.history.length,
    store.undo,
  ]);

  if (store.datasetLoading) {
    return <div className="bg-canvas min-h-screen" />;
  }

  const mobileGate = !bypassMobileNotice ? (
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
          setBypassMobileNotice(true);
        }}
        className="text-muted hover:text-ink mt-1 cursor-pointer text-xs underline underline-offset-4 transition"
      >
        仍要继续
      </button>
    </div>
  ) : null;

  const effectiveSlotFilter =
    effectiveActiveTab !== "online" && effectiveActiveTab !== "locked"
      ? slotFilter
      : null;

  return (
    <TooltipProvider delayDuration={150}>
      {needsOnboarding ? (
        <>
          {mobileGate}
          <OnboardingFlow
            dataset={store.dataset}
            importing={store.importing}
            importError={store.importError}
            remoteUrl={store.remoteUrl}
            onImportFile={store.importFile}
            onLoadRemote={store.loadRemote}
            onSelectClass={(className) => {
              store.loadClassByInput(className, false);
            }}
          />
        </>
      ) : (
        <div className="bg-canvas text-ink min-h-screen min-[1180px]:flex min-[1180px]:h-dvh min-[1180px]:flex-col min-[1180px]:overflow-hidden">
          {mobileGate}
          <TopBar
            dataset={store.dataset}
            state={store.state}
            cloudSync={cloudSync}
            activeTab={effectiveActiveTab}
            includeOverflow={store.includeOverflow}
            hasUpdate={hasUpdate}
            onReloadForUpdate={handleReloadForUpdate}
            onOpenSetup={handleOpenSetup}
            onSetCreditLimit={handleSetCreditLimit}
          />

          <main className="mx-auto grid w-full max-w-[1680px] grid-cols-1 gap-3 px-4 py-3 min-[1180px]:min-h-0 min-[1180px]:flex-1 min-[1180px]:grid-cols-[minmax(0,1fr)_356px] xl:grid-cols-[minmax(0,1fr)_380px]">
            <CourseCatalog
              key={store.state.currentClass}
              dataset={store.dataset}
              state={store.state}
              activeTab={effectiveActiveTab}
              searchQuery={store.searchQuery}
              slotFilter={slotFilter}
              backupTargetPrimary={activeBackupPrimary}
              includeOverflow={store.includeOverflow}
              onTabChange={handleTabChange}
              onSearchChange={store.setSearchQuery}
              onSlotFilterChange={handleCatalogSlotFilterChange}
              onSetIncludeOverflow={handleSetIncludeOverflow}
              onSetPriorProgress={handleSetPriorProgress}
              onSelectKey={handleSelectKey}
              onAddKey={handleAddKey}
              onRemoveKey={handleRemoveKey}
              onAddMooc={handleAddMooc}
              onRemoveMooc={handleRemoveMooc}
              onAddBackup={store.addBackup}
              onRemoveBackup={store.removeBackup}
              onCancelPickBackup={handleCancelPickBackup}
              onSelectAdminPartner={handleSelectAdminPartner}
              onRestoreAdminPreset={store.restoreAdminPreset}
              onClearMajorOverflow={store.clearMajorOverflow}
              onUndo={handleUiUndo}
              onHoverPreview={setHoveredPreview}
            />

            <MiniTimetable
              dataset={store.dataset}
              state={store.state}
              preview={hoveredPreview}
              slotFilter={effectiveSlotFilter}
              backupTargetPrimary={activeBackupPrimary}
              onSetWeek={store.setWeek}
              onUndo={handleUiUndo}
              onSelectSlotFilter={handleSelectSlotFilter}
              onOpenRow={(rowId) => setDrawer({ kind: "row", rowId })}
              onRemoveKey={handleRemoveKey}
              onRemoveMooc={handleRemoveMooc}
              onRemoveBackup={store.removeBackup}
              onTogglePickBackup={handleTogglePickBackup}
              onRestoreAdminPreset={store.restoreAdminPreset}
              onHoverPreview={setHoveredPreview}
            />
          </main>

          {drawer.kind !== "closed" ? (
            <Suspense fallback={null}>
              <LazyDetailSheet
                drawer={drawer}
                dataset={store.dataset}
                state={store.state}
                onClose={() => setDrawer({ kind: "closed" })}
                onRemoveSelectedRow={store.removeSelectedRow}
              />
            </Suspense>
          ) : null}

          {setupOpen ? (
            <Suspense fallback={null}>
              <LazySetupDialog
                open={setupOpen}
                currentClass={store.state.currentClass}
                hasSelectedCourses={(() => {
                  if (store.state.selectedMooc.length > 0) {
                    return true;
                  }

                  const presetSet = new Set(
                    keysForClass(store.dataset, store.state.currentClass)
                  );

                  return (
                    store.state.selectedKeys.some((k) => !presetSet.has(k)) ||
                    store.state.lockedKeys.length !== presetSet.size
                  );
                })()}
                dataset={store.dataset}
                importing={store.importing}
                error={store.importError}
                remoteUrl={store.remoteUrl}
                onClose={() => setSetupOpen(false)}
                onSelectClass={(className, append) => {
                  store.loadClassByInput(className, append);
                }}
                onImportFile={store.importFile}
                onLoadRemote={store.loadRemote}
                onExportJson={store.exportJson}
                onClearDataset={store.clearDataset}
              />
            </Suspense>
          ) : null}
        </div>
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
}

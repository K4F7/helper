import { lazy, Suspense } from "react";
import { Toaster } from "sonner";

import { computeHasSelectedCourses } from "@/components/app/appHelpers";
import { AppWorkspace } from "@/components/app/AppWorkspace";
import { MobileGateNotice } from "@/components/app/MobileGateNotice";
import { useAppController } from "@/components/app/useAppController";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import { TooltipProvider } from "@/components/ui/tooltip";

const LazyDetailSheet = lazy(async () => {
  const mod = await import("@/components/DetailSheet");

  return { default: mod.DetailSheet };
});

const LazySetupDialog = lazy(async () => {
  const mod = await import("@/components/SetupDialog");

  return { default: mod.SetupDialog };
});

export const App = () => {
  const app = useAppController();

  if (app.datasetLoading) {
    return (
      <main className="bg-canvas min-h-screen" aria-busy="true">
        <span className="sr-only">正在加载江西财经大学选课排表助手</span>
      </main>
    );
  }

  const mobileGate = app.bypassMobileNotice ? null : (
    <MobileGateNotice
      onBypass={() => {
        app.setBypassMobileNotice(true);
      }}
    />
  );

  const detailSheet =
    app.needsOnboarding || app.drawer.kind === "closed" ? null : (
      <Suspense fallback={null}>
        <LazyDetailSheet
          drawer={app.drawer}
          dataset={app.dataset}
          state={app.state}
          onClose={() => {
            app.handleOpenDrawer({ kind: "closed" });
          }}
          onRemoveSelectedRow={app.handleRemoveSelectedRow}
          onSelectKey={app.handleSelectKey}
          onRemoveKey={app.handleRemoveKey}
          onAddMooc={app.handleAddMooc}
          onRemoveMooc={app.handleRemoveMooc}
        />
      </Suspense>
    );

  const setupDialog =
    !app.needsOnboarding && app.setupOpen ? (
      <Suspense fallback={null}>
        <LazySetupDialog
          open={app.setupOpen}
          currentClass={app.state.currentClass}
          hasSelectedCourses={computeHasSelectedCourses(app.dataset, app.state)}
          dataset={app.dataset}
          importing={app.importing}
          error={app.importError}
          remoteUrl={app.remoteUrl}
          onClose={app.handleCloseSetup}
          onSelectClass={app.handleSelectClass}
          onImportFile={app.handleImportFile}
          onLoadRemote={app.handleLoadRemote}
          onExportJson={app.handleExportJson}
          onClearDataset={app.handleClearDataset}
        />
      </Suspense>
    ) : null;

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
          mobileGate={mobileGate}
          detailSheet={detailSheet}
          setupDialog={setupDialog}
          onReloadForUpdate={app.handleReloadForUpdate}
          onOpenSetup={app.handleOpenSetup}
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

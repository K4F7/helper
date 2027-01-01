import type { SlotFilter, TimetablePreview } from "@/components/catalog/catalogHelpers";
import { CourseCatalog } from "@/components/CourseCatalog";
import type { DetailDrawerState } from "@/components/DetailSheet";
import { MiniTimetable } from "@/components/MiniTimetable";
import { TopBar } from "@/components/TopBar";
import type { WorkflowTab } from "@/domain/candidates";
import type { IndexedDataset, PriorProgressPatch, UserState } from "@/domain/types";
import type { useCloudSync } from "@/store/useCloudSync";
import type { useCourseStore } from "@/store/useCourseStore";

import { MobileTimetableBar } from "./MobileTimetableBar";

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
  mobileGate: React.ReactNode;
  detailSheet: React.ReactNode;
  setupDialog: React.ReactNode;
  onReloadForUpdate: () => void;
  onOpenSetup: () => void;
  onSetCreditLimit: (limit: number) => void;
  onTabChange: (tab: WorkflowTab) => void;
  onSearchChange: (q: string) => void;
  onCatalogSlotFilterChange: (slot: SlotFilter | null) => void;
  onSelectSlotFilter: (slot: SlotFilter | null) => void;
  onSetIncludeOverflow: (enabled: boolean) => void;
  onSetPriorProgress: (patch: PriorProgressPatch) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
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
}

export const AppWorkspace = ({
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
  mobileGate,
  detailSheet,
  setupDialog,
  onReloadForUpdate,
  onOpenSetup,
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
}: AppWorkspaceProps) => (
  <div className="bg-canvas text-ink min-h-screen lg:flex lg:h-dvh lg:flex-col lg:overflow-hidden">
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

    <main className="mx-auto grid w-full max-w-[1680px] grid-cols-1 gap-3 px-4 py-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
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
        onOpenDrawer={onOpenDrawer}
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
          onOpenDrawer({ kind: "row", rowId, source: "timetable_block" });
        }}
        onRemoveKey={onRemoveKey}
        onRemoveMooc={onRemoveMooc}
        onRemoveBackup={onRemoveBackup}
        onTogglePickBackup={onTogglePickBackup}
        onRestoreAdminPreset={onRestoreAdminPreset}
        onHoverPreview={onHoverPreview}
      />
    </main>

    <MobileTimetableBar dataset={dataset} state={state} />

    {detailSheet}

    {setupDialog}
  </div>
);

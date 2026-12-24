import { useEffect, useState } from 'react';
import { CourseCatalog, type TimetablePreview } from '@/components/CourseCatalog';
import { DetailSheet, type DetailDrawerState } from '@/components/DetailSheet';
import { MiniTimetable } from '@/components/MiniTimetable';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { SetupDialog } from '@/components/SetupDialog';
import { TopBar } from '@/components/TopBar';
import type { WorkflowTab } from '@/domain/selector';
import { useCourseStore } from '@/store/useCourseStore';

export function App() {
  const store = useCourseStore();

  const [activeTab, setActiveTab] = useState<WorkflowTab>('round1');
  const [hoveredPreview, setHoveredPreview] = useState<TimetablePreview | null>(null);
  const [drawer, setDrawer] = useState<DetailDrawerState>({ kind: 'closed' });
  const [setupOpen, setSetupOpen] = useState(false);

  // Ctrl/Cmd + Z undo shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        store.undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  const hasDataset = store.dataset.schedule.length > 0;
  const needsOnboarding = !hasDataset || !store.state.currentClass;

  if (store.datasetLoading) {
    return <div className="min-h-screen bg-canvas" />;
  }

  if (needsOnboarding) {
    return (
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
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopBar
        dataset={store.dataset}
        state={store.state}
        onOpenSetup={() => {
          store.setImportError(null);
          setSetupOpen(true);
        }}
        onSetWeek={store.setWeek}
        onSetCreditLimit={store.setCreditLimit}
      />

      <main className="mx-auto grid max-w-[1680px] grid-cols-1 gap-3 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <CourseCatalog
          dataset={store.dataset}
          state={store.state}
          activeTab={activeTab}
          searchQuery={store.searchQuery}
          onTabChange={setActiveTab}
          onSearchChange={store.setSearchQuery}
          onSelectKey={store.selectKey}
          onAddKey={store.addKey}
          onRemoveKey={store.removeKey}
          onAddMooc={store.addMooc}
          onRemoveMooc={store.removeMooc}
          onToggleLockKey={store.toggleLockKey}
          onToggleLockAllAdmin={store.toggleLockAllAdmin}
          onSelectAdminPartner={store.selectAdminPartner}
          onHoverPreview={setHoveredPreview}
        />

        <MiniTimetable
          dataset={store.dataset}
          state={store.state}
          preview={hoveredPreview}
          onOpenRow={(rowId) => setDrawer({ kind: 'row', rowId })}
          onRemoveKey={store.removeKey}
          onRemoveMooc={store.removeMooc}
        />
      </main>

      <DetailSheet
        drawer={drawer}
        dataset={store.dataset}
        state={store.state}
        onClose={() => setDrawer({ kind: 'closed' })}
        onSelectKey={store.selectKey}
        onHidePendingRow={store.hidePendingRow}
        onRemoveSelectedRow={store.removeSelectedRow}
      />

      <SetupDialog
        open={setupOpen}
        currentClass={store.state.currentClass}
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
    </div>
  );
}

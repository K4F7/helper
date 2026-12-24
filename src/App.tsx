import { useEffect, useState } from 'react';
import { DetailSheet, type DetailDrawerState } from '@/components/DetailSheet';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { RiskStrip } from '@/components/RiskStrip';
import { SetupDialog } from '@/components/SetupDialog';
import { Sidebar, type TimetablePreview } from '@/components/Sidebar';
import { TimetableGrid } from '@/components/TimetableGrid';
import { TopBar } from '@/components/TopBar';
import { useCourseStore } from '@/store/useCourseStore';

export function App() {
  const store = useCourseStore();

  const [activeBlock, setActiveBlock] = useState('');
  const [activeBlockQuery, setActiveBlockQuery] = useState('');
  const [hoveredPreview, setHoveredPreview] = useState<TimetablePreview | null>(null);
  const [drawer, setDrawer] = useState<DetailDrawerState>({ kind: 'closed' });
  const [setupOpen, setSetupOpen] = useState(false);

  // Ctrl/Cmd + Z undo shortcut (silent, no toolbar clutter)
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
        filters={store.filters}
        searchQuery={store.searchQuery}
        onSearchChange={store.setSearchQuery}
        onOpenSetup={() => {
          store.setImportError(null);
          setSetupOpen(true);
        }}
        onOpenCourseChoice={(block, query) => {
          setActiveBlock(block);
          setActiveBlockQuery(query);
        }}
        onSetWeek={store.setWeek}
      />

      <main className="print-only-full mx-auto grid max-w-[1680px] grid-cols-1 gap-3 px-4 py-3 lg:grid-cols-[330px_minmax(0,1fr)]">
        <Sidebar
          dataset={store.dataset}
          state={store.state}
          filters={store.filters}
          searchQuery={store.searchQuery}
          activeBlock={activeBlock}
          activeBlockQuery={activeBlockQuery}
          onSelectBlock={(block, query = '') => {
            setActiveBlock(block);
            setActiveBlockQuery(query);
          }}
          onSetCreditLimit={store.setCreditLimit}
          onAddKey={store.addKey}
          onSelectKey={store.selectKey}
          onRemoveKey={store.removeKey}
          onAddPendingCourse={store.addPendingCourse}
          onRemovePendingCourse={store.removePendingCourse}
          onAddMooc={store.addMooc}
          onRemoveMooc={store.removeMooc}
          onHoverPreview={setHoveredPreview}
        />

        <section className="flex min-w-0 flex-col gap-2.5 lg:max-h-[calc(100vh-64px)] lg:overflow-y-auto">
          <RiskStrip dataset={store.dataset} state={store.state} />

          <TimetableGrid
            dataset={store.dataset}
            state={store.state}
            preview={hoveredPreview}
            onOpenRow={(rowId) => setDrawer({ kind: 'row', rowId })}
            onSelectPending={store.selectKey}
            onOpenPendingGroup={(ids) => setDrawer({ kind: 'pending-group', ids })}
            onHidePendingRow={store.hidePendingRow}
          />
        </section>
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

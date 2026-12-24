import { useEffect, useState } from 'react';
import { DetailSheet, type DetailDrawerState } from '@/components/DetailSheet';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { RiskStrip } from '@/components/RiskStrip';
import { SelectedList } from '@/components/SelectedList';
import { SetupDialog } from '@/components/SetupDialog';
import { Sidebar, type TimetablePreview } from '@/components/Sidebar';
import { TimetableGrid } from '@/components/TimetableGrid';
import { TopBar, type MainViewMode } from '@/components/TopBar';
import { useCourseStore } from '@/store/useCourseStore';

export function App() {
  const store = useCourseStore();

  const [viewMode, setViewMode] = useState<MainViewMode>('timetable');
  const [activeBlock, setActiveBlock] = useState('');
  const [activeBlockQuery, setActiveBlockQuery] = useState('');
  const [hoveredPreview, setHoveredPreview] = useState<TimetablePreview | null>(null);
  const [drawer, setDrawer] = useState<DetailDrawerState>({ kind: 'closed' });
  const [setupState, setSetupState] = useState<{ open: boolean; tab: 'class' | 'data' }>({
    open: false,
    tab: 'class',
  });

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

  const openBlockInline = (block: string, query = '') => {
    setActiveBlock(block);
    setActiveBlockQuery(query);
    setViewMode('timetable');
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopBar
        dataset={store.dataset}
        state={store.state}
        filters={store.filters}
        searchQuery={store.searchQuery}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onSearchChange={store.setSearchQuery}
        onOpenSetup={(tab = 'class') => {
          store.setImportError(null);
          setSetupState({ open: true, tab });
        }}
        onOpenCourseChoice={openBlockInline}
        onAddMooc={store.addMooc}
        onSetWeek={store.setWeek}
        onUndo={store.undo}
        onAddDone={store.addDone}
      />

      <main className="print-only-full mx-auto grid max-w-[1680px] grid-cols-1 gap-3 px-4 py-3 lg:grid-cols-[340px_minmax(0,1fr)]">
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
          onFiltersChange={store.setFilters}
          onSetCreditLimit={store.setCreditLimit}
          onSetBlockReq={store.setBlockReq}
          onAddKey={store.addKey}
          onSelectKey={store.selectKey}
          onRemoveKey={store.removeKey}
          onAddPendingCourse={store.addPendingCourse}
          onRemovePendingCourse={store.removePendingCourse}
          onAddMooc={store.addMooc}
          onRemoveMooc={store.removeMooc}
          onDelDone={store.delDone}
          onHoverPreview={setHoveredPreview}
        />

        <section className="flex min-w-0 flex-col gap-2.5 lg:max-h-[calc(100vh-68px)] lg:overflow-y-auto">
          <RiskStrip
            dataset={store.dataset}
            state={store.state}
            noticeMessage={store.noticeMessage}
            onDismissNotice={() => store.setNoticeMessage(null)}
            onRemovePendingCourse={store.removePendingCourse}
            onOpenCourseChoice={openBlockInline}
          />

          {viewMode === 'timetable' ? (
            <TimetableGrid
              dataset={store.dataset}
              state={store.state}
              preview={hoveredPreview}
              onOpenRow={(rowId) => setDrawer({ kind: 'row', rowId })}
              onSelectPending={store.selectKey}
              onOpenPendingGroup={(ids) => setDrawer({ kind: 'pending-group', ids })}
              onHidePendingRow={store.hidePendingRow}
            />
          ) : (
            <SelectedList
              dataset={store.dataset}
              state={store.state}
              onRemoveKey={store.removeKey}
              onRemoveMooc={store.removeMooc}
            />
          )}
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
        open={setupState.open}
        initialTab={setupState.tab}
        currentClass={store.state.currentClass}
        dataset={store.dataset}
        importing={store.importing}
        error={store.importError}
        remoteUrl={store.remoteUrl}
        onClose={() => setSetupState((prev) => ({ ...prev, open: false }))}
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

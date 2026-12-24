import { useEffect, useState } from 'react';
import { DetailSheet, type DetailDrawerState } from '@/components/DetailSheet';
import { ImportDialog } from '@/components/ImportDialog';
import { PickerDialog } from '@/components/PickerDialog';
import { RiskStrip } from '@/components/RiskStrip';
import { SelectedList } from '@/components/SelectedList';
import { Sidebar } from '@/components/Sidebar';
import { TimetableGrid } from '@/components/TimetableGrid';
import { TopBar } from '@/components/TopBar';
import { useCourseStore } from '@/store/useCourseStore';

export function App() {
  const store = useCourseStore();

  const [pickerState, setPickerState] = useState<{ open: boolean; block: string; query: string }>({
    open: false,
    block: '',
    query: '',
  });
  const [drawer, setDrawer] = useState<DetailDrawerState>({ kind: 'closed' });
  const [importOpen, setImportOpen] = useState(false);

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

  const openBlockPicker = (block: string, query = '') => {
    setPickerState({ open: true, block, query });
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopBar
        dataset={store.dataset}
        state={store.state}
        filters={store.filters}
        searchQuery={store.searchQuery}
        onSearchChange={store.setSearchQuery}
        onLoadClass={store.loadClassByInput}
        onOpenCourseChoice={openBlockPicker}
        onAddMooc={store.addMooc}
        onSetWeek={store.setWeek}
        onUndo={store.undo}
        onAddDone={store.addDone}
        onOpenImport={() => {
          store.setImportError(null);
          setImportOpen(true);
        }}
      />

      <main className="print-only-full mx-auto grid max-w-[1680px] grid-cols-1 gap-3.5 px-4 py-3.5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Sidebar
          dataset={store.dataset}
          state={store.state}
          filters={store.filters}
          searchQuery={store.searchQuery}
          activePickerBlock={pickerState.open ? pickerState.block : ''}
          onFiltersChange={store.setFilters}
          onOpenBlock={(block) => openBlockPicker(block, '')}
          onSetBlockReq={store.setBlockReq}
          onRemoveKey={store.removeKey}
          onRemoveMooc={store.removeMooc}
          onDelDone={store.delDone}
        />

        <section className="flex min-w-0 flex-col gap-3 lg:max-h-[calc(100vh-84px)] lg:overflow-y-auto lg:pr-0.5">
          <RiskStrip
            dataset={store.dataset}
            state={store.state}
            noticeMessage={store.noticeMessage}
            onDismissNotice={() => store.setNoticeMessage(null)}
            onOpenImport={() => {
              store.setImportError(null);
              setImportOpen(true);
            }}
            onRemovePendingCourse={store.removePendingCourse}
            onOpenCourseChoice={openBlockPicker}
          />

          <TimetableGrid
            dataset={store.dataset}
            state={store.state}
            onOpenRow={(rowId) => setDrawer({ kind: 'row', rowId })}
            onSelectPending={store.selectKey}
            onOpenPendingGroup={(ids) => setDrawer({ kind: 'pending-group', ids })}
            onHidePendingRow={store.hidePendingRow}
          />

          <SelectedList
            dataset={store.dataset}
            state={store.state}
            onRemoveKey={store.removeKey}
            onRemoveMooc={store.removeMooc}
          />
        </section>
      </main>

      <PickerDialog
        open={pickerState.open}
        block={pickerState.block}
        initialQuery={pickerState.query}
        dataset={store.dataset}
        state={store.state}
        filters={store.filters}
        onClose={() => setPickerState((prev) => ({ ...prev, open: false }))}
        onAddKey={store.addKey}
        onRemoveKey={store.removeKey}
        onAddPendingCourse={store.addPendingCourse}
        onRemovePendingCourse={store.removePendingCourse}
        onAddMooc={store.addMooc}
        onRemoveMooc={store.removeMooc}
      />

      <DetailSheet
        drawer={drawer}
        dataset={store.dataset}
        state={store.state}
        onClose={() => setDrawer({ kind: 'closed' })}
        onSelectKey={store.selectKey}
        onHidePendingRow={store.hidePendingRow}
        onRemoveSelectedRow={store.removeSelectedRow}
      />

      <ImportDialog
        open={importOpen}
        dataset={store.dataset}
        importing={store.importing}
        error={store.importError}
        remoteUrl={store.remoteUrl}
        onClose={() => setImportOpen(false)}
        onImportFile={store.importFile}
        onLoadRemote={store.loadRemote}
        onExportJson={store.exportJson}
        onClearDataset={store.clearDataset}
      />
    </div>
  );
}

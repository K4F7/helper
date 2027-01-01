import { lazy, Suspense, useMemo, useState } from "react";

import { assignBlockStacks } from "@/domain/courseMeta";
import { conflictWarnings, crossCampusWarnings, currentConflictKeys } from "@/domain/risks";
import { buildSelectionSummary } from "@/domain/selectionSummary";
import { selectedRows, selectedStats, weekOK } from "@/domain/selector";
import type { BackupTarget, GridScheduleRow, IndexedDataset, UserState } from "@/domain/types";
import { trackFeatureUsed } from "@/services/telemetry";

import type { SlotFilter, TimetablePreview } from "./catalog/catalogHelpers";
import { SelectionListPanel } from "./timetable/SelectionListPanel";
import { TimetableAlerts } from "./timetable/TimetableAlerts";
import { TimetableGridCard } from "./timetable/TimetableGridCard";
import { blockSlotKey, buildPreviewBlocks } from "./timetable/timetableHelpers";

const LazyShareDialog = lazy(async () => {
  const mod = await import("./ShareDialog");

  return { default: mod.ShareDialog };
});

interface MiniTimetableProps {
  dataset: IndexedDataset;
  state: UserState;
  preview: TimetablePreview | null;
  slotFilter: SlotFilter | null;
  backupTargetPrimary: string | null;
  onSetWeek: (week: number) => void;
  onUndo: () => void;
  onSelectSlotFilter: (slot: SlotFilter | null) => void;
  onOpenRow: (rowId: string | number) => void;
  onRemoveKey: (offerKey: string) => void;
  onRemoveMooc: (gid: string) => void;
  onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  onTogglePickBackup: (primaryId: string) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

export const MiniTimetable = ({
  dataset,
  state,
  preview,
  slotFilter,
  backupTargetPrimary,
  onSetWeek,
  onUndo,
  onSelectSlotFilter,
  onOpenRow,
  onRemoveKey,
  onRemoveMooc,
  onRemoveBackup,
  onTogglePickBackup,
  onRestoreAdminPreset,
  onHoverPreview,
}: MiniTimetableProps) => {
  const [shareOpen, setShareOpen] = useState(false);

  const lockedSet = useMemo(() => new Set(state.lockedKeys), [state.lockedKeys]);

  const allSelectedRows = useMemo(() => selectedRows(dataset, state), [dataset, state]);

  const currentWeekRows = useMemo(
    () => allSelectedRows.filter((r) => weekOK(r, state.week)),
    [allSelectedRows, state.week]
  );

  const conflictKeys = useMemo(() => currentConflictKeys(currentWeekRows), [currentWeekRows]);

  const allConflictKeys = useMemo(() => currentConflictKeys(allSelectedRows), [allSelectedRows]);

  const conflicts = useMemo(
    () => conflictWarnings(allSelectedRows, state.week),
    [allSelectedRows, state.week]
  );

  const cross = useMemo(() => crossCampusWarnings(allSelectedRows), [allSelectedRows]);

  const hasSat = useMemo(
    () => allSelectedRows.some((r) => r.weekday === 6 && r.start > 0 && r.end > 0),
    [allSelectedRows]
  );

  const hasSun = useMemo(
    () => allSelectedRows.some((r) => r.weekday === 7 && r.start > 0 && r.end > 0),
    [allSelectedRows]
  );

  const weekdays = useMemo(() => {
    const days = [1, 2, 3, 4, 5];

    if (hasSat) {
      days.push(6);
    }

    if (hasSun) {
      days.push(7);
    }

    return days;
  }, [hasSat, hasSun]);

  const weekdaySet = useMemo(() => new Set(weekdays), [weekdays]);

  const previewHiddenWeekendLabels = useMemo(() => {
    if (!preview) {
      return [];
    }

    const labels = new Set<string>();

    for (const s of preview.sessions) {
      if ((s.weekday === 6 || s.weekday === 7) && !weekdaySet.has(s.weekday) && s.period !== "") {
        labels.add(s.period);
      }
    }

    return [...labels];
  }, [preview, weekdaySet]);

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);

  const overLimit = state.creditLimit > 0 && stats.credits > state.creditLimit;

  const { blocks, inCurrentWeekByKey } = useMemo(() => {
    const byKey = new Map<string, GridScheduleRow>();
    const currentWeekMap = new Map<string, boolean>();

    for (const r of allSelectedRows) {
      if (!weekdaySet.has(r.weekday) || r.start <= 0 || r.end <= 0) {
        continue;
      }

      const key = blockSlotKey(r);
      const inCurrent = weekOK(r, state.week);
      const existing = currentWeekMap.get(key);

      if (existing === undefined) {
        byKey.set(key, { ...r, _pending: false });
        currentWeekMap.set(key, inCurrent);
      } else if (inCurrent && !existing) {
        byKey.set(key, { ...r, _pending: false });
        currentWeekMap.set(key, true);
      }
    }

    return {
      blocks: assignBlockStacks([...byKey.values()]),
      inCurrentWeekByKey: currentWeekMap,
    };
  }, [allSelectedRows, state.week, weekdaySet]);

  const previewBlocks = useMemo(
    () => buildPreviewBlocks(preview, weekdaySet, allSelectedRows, lockedSet),
    [allSelectedRows, lockedSet, preview, weekdaySet]
  );

  const { selfPicked, swappedAdmin, droppedAdmin, selfPickedCredits } = useMemo(
    () => buildSelectionSummary(dataset, state),
    [dataset, state]
  );

  const periods = Array.from({ length: 13 }, (_, idx) => idx + 1);

  return (
    <aside
      id="workspace-timetable"
      className="flex scroll-mt-3 flex-col gap-2.5 lg:h-full lg:min-h-0 lg:overflow-y-auto"
    >
      <TimetableAlerts
        overLimit={overLimit}
        overCredits={stats.credits - state.creditLimit}
        conflicts={conflicts}
        cross={cross}
        droppedAdmin={droppedAdmin}
      />

      <TimetableGridCard
        week={state.week}
        weekdays={weekdays}
        periods={periods}
        slotFilter={slotFilter}
        blocks={blocks}
        inCurrentWeekByKey={inCurrentWeekByKey}
        previewBlocks={previewBlocks}
        previewHiddenWeekendLabels={previewHiddenWeekendLabels}
        lockedSet={lockedSet}
        conflictKeys={conflictKeys}
        allConflictKeys={allConflictKeys}
        onSetWeek={onSetWeek}
        onSelectSlotFilter={onSelectSlotFilter}
        onOpenRow={onOpenRow}
      />

      <SelectionListPanel
        dataset={dataset}
        currentClass={state.currentClass}
        allSelectedRows={allSelectedRows}
        selfPicked={selfPicked}
        swappedAdmin={swappedAdmin}
        droppedAdmin={droppedAdmin}
        selfPickedCredits={selfPickedCredits}
        historyLength={state.history.length}
        backupTargetPrimary={backupTargetPrimary}
        onUndo={onUndo}
        onOpenShare={() => {
          trackFeatureUsed("share_dialog");
          setShareOpen(true);
        }}
        onRemoveKey={onRemoveKey}
        onRemoveMooc={onRemoveMooc}
        onRemoveBackup={onRemoveBackup}
        onTogglePickBackup={onTogglePickBackup}
        onRestoreAdminPreset={onRestoreAdminPreset}
        onHoverPreview={onHoverPreview}
      />

      {shareOpen ? (
        <Suspense fallback={null}>
          <LazyShareDialog
            open={shareOpen}
            dataset={dataset}
            state={state}
            onClose={() => {
              setShareOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </aside>
  );
};

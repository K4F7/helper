import type { workflowCandidates, WorkflowTab } from "@/domain/candidates";
import type { BackupTarget, IndexedDataset, PriorProgressPatch, UserState } from "@/domain/types";

import type { DetailDrawerState } from "../../DetailSheet";
import type {
  BackupPickingContext,
  groupByOffer,
  SlotFilter,
  TimetablePreview,
} from "../catalogHelpers";

export type OnlineFilter = "all" | "15" | "erya" | "zhihuishu";

export type TabInfoKey = "round1" | "round2" | "online" | "retake";

export interface CatalogTabItem {
  readonly id: WorkflowTab;
  readonly label: string;
  readonly meta: string;
  readonly infoKey?: TabInfoKey;
}

export interface BackupContextState {
  readonly ctx: BackupPickingContext;
  readonly count: number;
  readonly primarySlot: SlotFilter | null;
}

export interface VisibleCatalogEntry {
  readonly item: ReturnType<typeof workflowCandidates>[number];
  readonly visibleGroups: ReturnType<typeof groupByOffer>;
}

export interface CourseCatalogProps {
  dataset: IndexedDataset;
  state: UserState;
  activeTab: WorkflowTab;
  searchQuery: string;
  slotFilter: SlotFilter | null;
  backupTargetPrimary: string | null;
  includeOverflow: boolean;
  onTabChange: (tab: WorkflowTab) => void;
  onSearchChange: (q: string) => void;
  onSlotFilterChange: (slot: SlotFilter | null) => void;
  onSetIncludeOverflow: (enabled: boolean) => void;
  onSetPriorProgress: (patch: PriorProgressPatch) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onAddBackup: (primaryId: string, target: BackupTarget) => void;
  onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  onCancelPickBackup: () => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onClearMajorOverflow: () => {
    readonly primary: number;
    readonly backups: number;
  };
  onUndo: () => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onOpenDrawer: (drawer: DetailDrawerState) => void;
}

export const resolveOverflowClearMessage = (primary: number, backups: number) => {
  if (primary > 0 && backups > 0) {
    return `已移除 ${primary} 门捡漏班次（含 ${backups} 个备选）`;
  }

  if (primary > 0) {
    return `已移除 ${primary} 门捡漏班次`;
  }

  return `已移除 ${backups} 个捡漏备选`;
};

export const resolveOnlineFilterClass = (isActive: boolean, val: OnlineFilter) => {
  if (!isActive) {
    return "text-muted hover:text-ink";
  }

  if (val === "erya") {
    return "bg-emerald-50 font-semibold text-emerald-700 shadow-2xs";
  }

  if (val === "zhihuishu") {
    return "bg-warn-soft text-warn font-semibold shadow-2xs";
  }

  if (val === "15") {
    return "bg-brand-soft text-brand font-semibold shadow-2xs";
  }

  return "bg-surface text-ink font-semibold shadow-2xs";
};

export const resolveToolbarBasisClass = (
  activeTab: WorkflowTab,
  activeSlotFilter: SlotFilter | null
) => {
  if (activeTab === "online") {
    return "basis-[260px]";
  }

  if (activeSlotFilter) {
    return "basis-[476px]";
  }

  return "basis-[380px]";
};

export const resolveDimensionPillClass = (active: boolean, done: boolean) => {
  if (active) {
    return "border-brand bg-brand text-white";
  }

  if (done) {
    return "border-brand/40 bg-brand-soft/60 text-brand hover:border-brand";
  }

  return "border-line bg-surface text-ink hover:border-brand/60";
};

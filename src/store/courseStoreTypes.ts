import type { StateCreator } from "zustand";

import type { BackupTarget, IndexedDataset, PriorProgressPatch, UserState } from "@/domain/types";
import type { SyncEnvelope } from "@/services/syncSchema";

export interface CourseStore {
  dataset: IndexedDataset;
  datasetLoading: boolean;
  importing: boolean;
  importError: string | null;
  searchQuery: string;
  remoteUrl: string;
  state: UserState;
  includeOverflow: boolean;
  strictScopePruned: boolean;
  needsLockedHydration: boolean;
  localUpdatedAt: number;
  _localMutationSeq: number;
  _initialized: boolean;
  _datasetEpoch: number;
  setImportError: (err: string | null) => void;
  setSearchQuery: (q: string) => void;
  setIncludeOverflow: (enabled: boolean) => void;
  setLocalUpdatedAt: (updatedAt: number) => void;
  ensureDatasetForSync: () => Promise<boolean>;
  applyRemoteSyncSnapshot: (envelope: SyncEnvelope) => void;
  initDataset: () => void;
  importFile: (file: File) => Promise<boolean>;
  loadRemote: (url?: string) => Promise<boolean>;
  clearDataset: () => Promise<void>;
  exportJson: () => void;
  setWeek: (week: number) => void;
  setCreditLimit: (limit: number) => void;
  setPriorProgress: (patch: PriorProgressPatch) => void;
  loadClassByInput: (input: string, append: boolean) => string | null;
  selectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  selectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  restoreAdminPreset: (presetOfferKey: string) => void;
  clearMajorOverflow: () => {
    readonly primary: number;
    readonly backups: number;
  };
  addKey: (offerKey: string, allowCrossScope?: boolean) => void;
  removeKey: (offerKey: string) => void;
  removeSelectedRow: (rowId: string | number) => void;
  addMooc: (gid: string) => void;
  removeMooc: (gid: string) => void;
  addBackup: (primaryId: string, target: BackupTarget) => void;
  removeBackup: (primaryId: string, target: BackupTarget) => void;
  undo: () => void;
}

export type CourseStoreSet = Parameters<
  StateCreator<CourseStore, [["zustand/persist", unknown]]>
>[0];
export type CourseStoreGet = Parameters<
  StateCreator<CourseStore, [["zustand/persist", unknown]]>
>[1];

import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { buildIndexedDataset, createDefaultState, createEmptyDataset } from "@/domain/selector";
import { REMOTE_DATASET_URL } from "@/services/runtime";

import { createDatasetActions } from "./courseStoreDatasetActions";
import { courseStorePersistOptions } from "./courseStorePersist";
import { createSelectionActions } from "./courseStoreSelectionActions";
import type { CourseStore } from "./courseStoreTypes";

export const useCourseZustandStore = create<CourseStore>()(
  persist(
    (set, get) => ({
      dataset: buildIndexedDataset(createEmptyDataset()),
      datasetLoading: true,
      importing: false,
      importError: null,
      searchQuery: "",
      remoteUrl: REMOTE_DATASET_URL,
      state: createDefaultState(),
      includeOverflow: false,
      strictScopePruned: true,
      needsLockedHydration: false,
      localUpdatedAt: 0,
      _localMutationSeq: 0,
      _initialized: false,
      _datasetEpoch: 0,
      ...createDatasetActions(set, get),
      ...createSelectionActions(set, get),
    }),
    courseStorePersistOptions
  )
);

export const useCourseStore = () => {
  const store = useCourseZustandStore((state) => state);
  const initDataset = useCourseZustandStore((state) => state.initDataset);

  useEffect(() => {
    initDataset();
  }, [initDataset]);

  return store;
};

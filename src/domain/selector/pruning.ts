import { isMajorElectiveRow } from "../classification";
import { getCohortPolicy } from "../cohortPolicy";
import { EMPTY_FILTERS, pruneOrphanBackups, pushUndo } from "../stateHelpers";
import type { BackupTarget, IndexedDataset, UserState } from "../types";
import { getRowByIdMap } from "./indexes";
import {
  offerAllowedForActiveClass,
  rowMatchesMajorOverflow,
  unlockedAdminCourseIds,
} from "./scope";

const pruneOfferKeys = (
  dataset: IndexedDataset,
  state: UserState,
  shouldDropKey: (offerKey: string) => boolean,
  recordUndo: boolean
) => {
  const dropKeys = new Set<string>();

  for (const k of state.selectedKeys) {
    if (shouldDropKey(k)) {
      dropKeys.add(k);
    }
  }

  for (const k of state.pendingKeys) {
    if (shouldDropKey(k)) {
      dropKeys.add(k);
    }
  }

  for (const list of Object.values(state.backups)) {
    for (const item of list) {
      if (item.kind === "course" && shouldDropKey(item.key)) {
        dropKeys.add(item.key);
      }
    }
  }

  if (dropKeys.size === 0) {
    return state;
  }

  const rowMap = getRowByIdMap(dataset);

  const keepRowId = (rowId: string) => {
    const row = rowMap.get(rowId);

    return !row || !dropKeys.has(row.offerKey);
  };

  const nextSelectedKeys = state.selectedKeys.filter((k) => !dropKeys.has(k));
  const nextPendingKeys = state.pendingKeys.filter((k) => !dropKeys.has(k));
  const nextSelectedRowIds = state.selectedRowIds.filter(keepRowId);
  const nextHiddenPendingRowIds = state.hiddenPendingRowIds.filter(keepRowId);

  const cleanedBackups: Record<string, BackupTarget[]> = {};

  for (const [primaryId, list] of Object.entries(state.backups)) {
    const filtered = list.filter((item) => !(item.kind === "course" && dropKeys.has(item.key)));

    if (filtered.length > 0) {
      cleanedBackups[primaryId] = filtered;
    }
  }

  const nextState = {
    ...state,
    selectedKeys: nextSelectedKeys,
    pendingKeys: nextPendingKeys,
    selectedRowIds: nextSelectedRowIds,
    hiddenPendingRowIds: nextHiddenPendingRowIds,
    backups: pruneOrphanBackups(cleanedBackups, nextSelectedKeys, state.selectedMooc),
  };

  if (recordUndo) {
    return {
      ...nextState,
      history: pushUndo(state),
    };
  }

  return nextState;
};

/**
 * 一次性清理旧缓存中误选的非本班专业选修/学科开放教学班：
 * 仅移除「合班信息不含当前行政班」的 isMajorElectiveRow，保留本班有效课程、行政预选及跨年级重修必修课。
 */
export const pruneStaleMajorElectiveSelections = (dataset: IndexedDataset, state: UserState) => {
  if (!state.currentClass.trim() || !dataset.schedule.length) {
    return state;
  }

  const lockedSet = new Set(state.lockedKeys);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  return pruneOfferKeys(
    dataset,
    state,
    (offerKey) => {
      if (lockedSet.has(offerKey)) {
        return false;
      }

      const offer = dataset.offerMap.get(offerKey);

      if (!offer) {
        return false;
      }

      if (!offer.rows.some(isMajorElectiveRow)) {
        return false;
      }

      return !offerAllowedForActiveClass(dataset, offer, state, EMPTY_FILTERS, unlockedIds);
    },
    false
  );
};

const createMajorOverflowMatcher = (dataset: IndexedDataset, state: UserState) => {
  if (
    !state.currentClass.trim() ||
    !dataset.schedule.length ||
    !getCohortPolicy(state.currentClass).allowOverflow
  ) {
    return null;
  }

  const lockedSet = new Set(state.lockedKeys);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  return (offerKey: string) => {
    if (lockedSet.has(offerKey)) {
      return false;
    }

    const offer = dataset.offerMap.get(offerKey);

    if (!offer) {
      return false;
    }

    return offer.rows.some((r) => rowMatchesMajorOverflow(dataset, r, state, unlockedIds));
  };
};

/**
 * 检查当前课表（已选或备选）中是否包含同年级同专业外班的「捡漏」班次。
 */
export const hasMajorOverflowSelections = (dataset: IndexedDataset, state: UserState) => {
  const isOverflow = createMajorOverflowMatcher(dataset, state);

  if (!isOverflow) {
    return false;
  }

  for (const key of state.selectedKeys) {
    if (isOverflow(key)) {
      return true;
    }
  }

  for (const list of Object.values(state.backups)) {
    for (const entry of list) {
      if (entry.kind === "course" && isOverflow(entry.key)) {
        return true;
      }
    }
  }

  return false;
};

/**
 * 关闭「捡漏」模式时，自动移除已选与备选中的同年级同专业外班专业选修班次（单步可撤销）；
 * 保留本班正常课程、行政预选、跨年级重修课与辅修班。
 */
export const applyClearMajorOverflowSelections = (dataset: IndexedDataset, state: UserState) => {
  const isOverflow = createMajorOverflowMatcher(dataset, state);

  if (!isOverflow) {
    return state;
  }

  return pruneOfferKeys(dataset, state, isOverflow, true);
};

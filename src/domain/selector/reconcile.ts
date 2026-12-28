import { DEFAULT_CREDIT_LIMIT } from "../constants";
import { courseIdentity } from "../courseMeta";
import { uniq } from "../format";
import { pruneOrphanBackups } from "../stateHelpers";
import type { IndexedDataset, UserState } from "../types";
import { isFreshmanRegularUndergradClass, normalizePhantomClassName } from "./dataset";
import { getRowByIdMap } from "./indexes";
import {
  createOfferKeyRemapper,
  remapBackupsForDataset,
  remapRowIdsForDataset,
  syncDisambiguatedPresets,
} from "./reconcileHelpers";
import { offerAllowedForActiveClass } from "./scope";

export const minimumPlanCreditLimit = (
  dataset: IndexedDataset,
  baseState: UserState,
  lockedKeys: readonly string[],
  pendingKeys: readonly string[]
) => {
  const seenLocked = new Set<string>();
  let lockedCredits = 0;

  for (const key of lockedKeys) {
    const offer = dataset.offerMap.get(key);

    if (!offer) {
      continue;
    }

    const id = courseIdentity(offer);

    if (seenLocked.has(id)) {
      continue;
    }

    seenLocked.add(id);
    lockedCredits += Number.isFinite(offer.credit) ? offer.credit : 0;
  }

  let mandatoryPendingCredits = 0;

  if (isFreshmanRegularUndergradClass(baseState.currentClass)) {
    mandatoryPendingCredits = 1;
  } else {
    const groupMinCredit = new Map<string, number>();

    for (const key of pendingKeys) {
      const offer = dataset.offerMap.get(key);

      if (!offer || !offerAllowedForActiveClass(dataset, offer, baseState)) {
        continue;
      }

      const id = courseIdentity(offer);

      if (seenLocked.has(id)) {
        continue;
      }

      const groupKey = offer.block === "体育" ? "__PE__" : id;
      const cr = Number.isFinite(offer.credit) ? offer.credit : 0;

      if (cr <= 0) {
        continue;
      }

      const prev = groupMinCredit.get(groupKey);

      if (prev === undefined || cr < prev) {
        groupMinCredit.set(groupKey, cr);
      }
    }

    for (const cr of groupMinCredit.values()) {
      mandatoryPendingCredits += cr;
    }
  }

  return Math.max(DEFAULT_CREDIT_LIMIT, Math.ceil(lockedCredits + mandatoryPendingCredits));
};

/**
 * 当底层课表数据更新（如教务发布 v4 调整任课教师、增删行导致顺序 row.id 偏移或修正合班信息）时，
 * 无损迁移用户持久化选课状态：
 * - 按 `code|classCode` 自动重映射因换老师而变更的 `offerKey`（覆盖 lockedKeys / selectedKeys / pendingKeys / backups）；
 * - 修复或重映射因中间插入排课行而整体偏移的 `selectedRowIds` / `hiddenPendingRowIds`，杜绝跨课污染；
 * - 若新课表消除了合班歧义从而新增本班自动锁定预选课（如移除冗余合班），自动补齐锁定预选并替换越权旧班次。
 */
export const reconcileStateForDataset = (
  nextDataset: IndexedDataset,
  state: UserState,
  prevDataset?: IndexedDataset
) => {
  if (!nextDataset.schedule.length) {
    return state;
  }

  const activePrevDataset =
    prevDataset !== undefined && prevDataset.schedule.length > 0 ? prevDataset : undefined;

  const remapKey = createOfferKeyRemapper(nextDataset, activePrevDataset);

  const remapKeyList = (keys: readonly string[]) =>
    uniq(
      keys.flatMap((key) => {
        const mapped = remapKey(key);

        return mapped === null ? [] : [mapped];
      })
    );

  const normalizedClass = state.currentClass
    ? normalizePhantomClassName(nextDataset, state.currentClass)
    : "";

  let nextLockedKeys = remapKeyList(state.lockedKeys);
  let nextSelectedKeys = remapKeyList(state.selectedKeys);
  let nextPendingKeys = remapKeyList(state.pendingKeys);

  if (normalizedClass) {
    const synced = syncDisambiguatedPresets(
      nextDataset,
      activePrevDataset,
      state,
      normalizedClass,
      nextLockedKeys,
      nextSelectedKeys,
      nextPendingKeys
    );

    ({ nextLockedKeys, nextSelectedKeys, nextPendingKeys } = synced);
  }

  const selectedKeySet = new Set(nextSelectedKeys);
  const pendingKeySet = new Set(nextPendingKeys);
  const nextRowMap = getRowByIdMap(nextDataset);

  const nextSelectedRowIds = remapRowIdsForDataset(
    nextDataset,
    activePrevDataset,
    nextRowMap,
    remapKey,
    state.selectedRowIds,
    selectedKeySet,
    true
  );

  const nextHiddenPendingRowIds = remapRowIdsForDataset(
    nextDataset,
    activePrevDataset,
    nextRowMap,
    remapKey,
    state.hiddenPendingRowIds,
    pendingKeySet,
    false
  );

  const nextBackups = pruneOrphanBackups(
    remapBackupsForDataset(state.backups, remapKey),
    nextSelectedKeys,
    state.selectedMooc
  );

  let nextCreditLimit = state.creditLimit;

  if (normalizedClass) {
    const floor = minimumPlanCreditLimit(
      nextDataset,
      { ...state, currentClass: normalizedClass },
      nextLockedKeys,
      nextPendingKeys
    );

    if (nextCreditLimit < floor) {
      nextCreditLimit = floor;
    }
  }

  const nextRequiredSeededClass = state.requiredSeededClass
    ? normalizePhantomClassName(nextDataset, state.requiredSeededClass)
    : state.requiredSeededClass;

  const unchanged =
    normalizedClass === state.currentClass &&
    nextRequiredSeededClass === state.requiredSeededClass &&
    nextCreditLimit === state.creditLimit &&
    JSON.stringify(nextLockedKeys) === JSON.stringify(state.lockedKeys) &&
    JSON.stringify(nextSelectedKeys) === JSON.stringify(state.selectedKeys) &&
    JSON.stringify(nextPendingKeys) === JSON.stringify(state.pendingKeys) &&
    JSON.stringify(nextSelectedRowIds) === JSON.stringify(state.selectedRowIds) &&
    JSON.stringify(nextHiddenPendingRowIds) === JSON.stringify(state.hiddenPendingRowIds) &&
    JSON.stringify(nextBackups) === JSON.stringify(state.backups);

  if (unchanged) {
    return state;
  }

  return {
    ...state,
    currentClass: normalizedClass,
    requiredSeededClass: nextRequiredSeededClass,
    creditLimit: nextCreditLimit,
    lockedKeys: nextLockedKeys,
    selectedKeys: nextSelectedKeys,
    pendingKeys: nextPendingKeys,
    selectedRowIds: nextSelectedRowIds,
    hiddenPendingRowIds: nextHiddenPendingRowIds,
    backups: nextBackups,
  };
};

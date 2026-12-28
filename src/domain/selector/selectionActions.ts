import { getCohortPolicy } from "../cohortPolicy";
import { courseIdentity, teachingClassKey } from "../courseMeta";
import { uniq } from "../format";
import { EMPTY_FILTERS, pruneOrphanBackups, pushUndo } from "../stateHelpers";
import type { IndexedDataset, IndexedScheduleRow, UserState } from "../types";
import {
  dropCourseFrom,
  dropExclusiveFrom,
  dropRowIdsForCourse,
  dropRowIdsForExclusive,
} from "./conflicts";
import { normalizePhantomClassName } from "./dataset";
import { getOffersByCourseIdMap, getRowByIdMap } from "./indexes";
import { pendingOfferKeys, teachingClassRows } from "./queries";
import { minimumPlanCreditLimit } from "./reconcile";
import {
  keysForClass,
  offerAllowedForActiveClass,
  requiredPendingKeysForClass,
  rowAllowedForActiveClass,
  unlockedAdminCourseIds,
} from "./scope";
import { selectedRows } from "./selection";

export const applyLoadClass = (
  dataset: IndexedDataset,
  state: UserState,
  className: string,
  append: boolean
) => {
  const resolvedClass = normalizePhantomClassName(dataset, className);
  const keys = keysForClass(dataset, resolvedClass);
  const pending = requiredPendingKeysForClass(dataset, resolvedClass);

  const nextBase: UserState = {
    ...state,
    currentClass: resolvedClass,
    requiredSeededClass: resolvedClass,
    history: pushUndo(state),
  };

  const keep = append
    ? state.selectedKeys.filter((k) =>
        offerAllowedForActiveClass(dataset, dataset.offerMap.get(k), nextBase)
      )
    : [];

  const keepSet = new Set(keep);
  const keepPending = append ? pendingOfferKeys(dataset, nextBase) : [];

  const nextLocked = append
    ? uniq([...state.lockedKeys.filter((k) => keepSet.has(k)), ...keys])
    : keys;

  const nextSelectedKeys = append ? uniq([...keep, ...keys]) : keys;

  const nextSelectedMooc =
    append && getCohortPolicy(resolvedClass).allowOnline ? state.selectedMooc : [];

  const nextPendingKeys = uniq([...(append ? keepPending : []), ...pending]);

  const planMinLimit = minimumPlanCreditLimit(dataset, nextBase, nextLocked, nextPendingKeys);

  const nextCreditLimit =
    append || state.currentClass === resolvedClass
      ? Math.max(state.creditLimit, planMinLimit)
      : planMinLimit;

  const nextState: UserState = {
    ...nextBase,
    creditLimit: nextCreditLimit,
    lockedKeys: nextLocked,
    selectedKeys: nextSelectedKeys,
    selectedMooc: nextSelectedMooc,
    pendingKeys: nextPendingKeys,
    selectedRowIds: append
      ? state.selectedRowIds.filter((id) => {
          const row = getRowByIdMap(dataset).get(id);

          return Boolean(row && rowAllowedForActiveClass(dataset, row, nextBase));
        })
      : [],
    hiddenPendingRowIds: append ? state.hiddenPendingRowIds : [],
    backups: append ? pruneOrphanBackups(state.backups, nextSelectedKeys, nextSelectedMooc) : {},
  };

  return nextState;
};

const resolvePickedGroupRows = (
  dataset: IndexedDataset,
  state: UserState,
  picked: IndexedScheduleRow,
  allowCrossScope: boolean
) => {
  if (!allowCrossScope) {
    return teachingClassRows(dataset, state, picked);
  }

  const targetTcKey = teachingClassKey(picked);
  const rows: IndexedScheduleRow[] = [];

  for (const offer of getOffersByCourseIdMap(dataset).get(courseIdentity(picked)) ?? []) {
    for (const x of offer.rows) {
      if (teachingClassKey(x) === targetTcKey) {
        rows.push(x);
      }
    }
  }

  return rows.sort(
    (a, b) => (a.weekday || 9) - (b.weekday || 9) || (a.start || 99) - (b.start || 99)
  );
};

export const applySelectKey = (
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  rowId?: string | number,
  allowCrossScope = false
) => {
  const base = dataset.offerMap.get(offerKey);

  if (!base) {
    return state;
  }

  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  if (
    !allowCrossScope &&
    !offerAllowedForActiveClass(dataset, base, state, EMPTY_FILTERS, unlockedIds)
  ) {
    return state;
  }

  const picked = rowId === undefined ? undefined : getRowByIdMap(dataset).get(String(rowId));

  if (rowId !== undefined && (!picked || courseIdentity(picked) !== courseIdentity(base))) {
    return state;
  }

  const groupRows =
    picked === undefined ? [] : resolvePickedGroupRows(dataset, state, picked, allowCrossScope);

  const rowIds = picked === undefined ? [] : groupRows.map((x) => String(x.id));

  const keys = picked === undefined ? [offerKey] : uniq(groupRows.map((x) => x.offerKey));

  const nextSelectedKeys = uniq([
    ...dropExclusiveFrom(dataset, state.selectedKeys, base, state.lockedKeys),
    ...keys,
  ]);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    selectedRowIds: uniq([
      ...dropRowIdsForExclusive(dataset, state.selectedRowIds, base, state.lockedKeys),
      ...rowIds,
    ]),
    hiddenPendingRowIds: dropRowIdsForExclusive(
      dataset,
      state.hiddenPendingRowIds,
      base,
      state.lockedKeys
    ),
    pendingKeys: dropExclusiveFrom(dataset, state.pendingKeys, base, state.lockedKeys),
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
};

export const applyAddKey = (
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  allowCrossScope = false
) => {
  const next = dataset.offerMap.get(offerKey);

  if (!next) {
    return state;
  }

  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  if (
    !allowCrossScope &&
    !offerAllowedForActiveClass(dataset, next, state, EMPTY_FILTERS, unlockedIds)
  ) {
    return state;
  }

  const nextSelectedKeys = uniq([
    ...dropExclusiveFrom(dataset, state.selectedKeys, next, state.lockedKeys),
    offerKey,
  ]);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    pendingKeys: dropExclusiveFrom(dataset, state.pendingKeys, next, state.lockedKeys),
    selectedRowIds: dropRowIdsForExclusive(dataset, state.selectedRowIds, next, state.lockedKeys),
    hiddenPendingRowIds: dropRowIdsForExclusive(
      dataset,
      state.hiddenPendingRowIds,
      next,
      state.lockedKeys
    ),
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
};

export const applyRemoveKey = (dataset: IndexedDataset, state: UserState, offerKey: string) => {
  if (state.lockedKeys.includes(offerKey)) {
    return state;
  }

  const base = dataset.offerMap.get(offerKey);

  if (!base) {
    const nextSelectedKeys = state.selectedKeys.filter((x) => x !== offerKey);

    return {
      ...state,
      history: pushUndo(state),
      selectedKeys: nextSelectedKeys,
      backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
    };
  }

  const id = courseIdentity(base);
  const nextSelectedKeys = dropCourseFrom(dataset, state.selectedKeys, id);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    selectedRowIds: dropRowIdsForCourse(dataset, state.selectedRowIds, id),
    pendingKeys: dropCourseFrom(dataset, state.pendingKeys, id),
    hiddenPendingRowIds: dropRowIdsForCourse(dataset, state.hiddenPendingRowIds, id),
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
};

export const applyRemoveSelectedRow = (
  dataset: IndexedDataset,
  state: UserState,
  rowId: string | number
) => {
  const row = getRowByIdMap(dataset).get(String(rowId));

  if (!row || state.lockedKeys.includes(row.offerKey)) {
    return state;
  }

  const base = dataset.offerMap.get(row.offerKey);
  const id = courseIdentity(base);
  const targetTcKey = teachingClassKey(row);
  const lockedSet = new Set(state.lockedKeys);
  const removeIds = new Set<string>();

  for (const offer of getOffersByCourseIdMap(dataset).get(id) ?? []) {
    for (const x of offer.rows) {
      if (teachingClassKey(x) === targetTcKey && !lockedSet.has(x.offerKey)) {
        removeIds.add(String(x.id));
      }
    }
  }

  const current = selectedRows(dataset, state).filter(
    (x) => courseIdentity(dataset.offerMap.get(x.offerKey)) === id
  );

  const rest = current.filter((x) => !removeIds.has(String(x.id)));

  const nextSelectedKeys = uniq([
    ...dropCourseFrom(dataset, state.selectedKeys, id),
    ...rest.map((x) => x.offerKey),
  ]);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    selectedRowIds: uniq([
      ...dropRowIdsForCourse(dataset, state.selectedRowIds, id),
      ...rest.map((x) => String(x.id)),
    ]),
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
};

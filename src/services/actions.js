import { getDataset } from '../data/loader.js';
import {
  classTokenCount,
  isMinorTextRow,
  isPeRow,
  isRequiredCourse,
} from '../domain/classification.js';
import { rowMatchesClassQuery } from '../domain/classMatch.js';
import { courseIdentity, isAmbiguousSameCourseGroup } from '../domain/courseMeta.js';
import { popHistory, pushHistory, saveState, state } from '../state/store.js';
import { arr, uniq } from '../utils/format.js';
import {
  activeClassQuery,
  coursePendingByKey,
  directSelectOffering,
  keysForClass,
  offerAllowedForActiveClass,
  pendingOfferKeys,
  preferredTableModeForKeys,
  requiredPendingKeysForClass,
  resolveClassInput,
  rowAllowedForActiveClass,
  sameCourseKeys,
  selectedRows,
  teachingClassRowIds,
  teachingClassRows,
} from './queries.js';

let changeListener = null;

export function setStateChangeListener(listener) {
  changeListener = listener;
}

function notifyChange() {
  changeListener?.();
}

export function dropCourseFrom(list, id) {
  const { offerMap } = getDataset();
  return list.filter((key) => {
    const offer = offerMap.get(key);
    return !offer || courseIdentity(offer) !== id;
  });
}

export function dropRowIdsForCourse(rowIds, id) {
  const { schedule, offerMap } = getDataset();
  return arr(rowIds).filter((rowId) => {
    const row = schedule.find((x) => String(x.id) === String(rowId));
    const offer = row ? offerMap.get(row.offerKey) : null;
    return !offer || courseIdentity(offer) !== id;
  });
}

export function dropHiddenRowsForCourse(rowIds, id) {
  return dropRowIdsForCourse(rowIds, id);
}

export function undo() {
  if (!popHistory()) return false;
  notifyChange();
  return true;
}

export function ensureRequiredSeeded() {
  const q = activeClassQuery();
  if (!q || state.requiredSeededClass === q) return;
  const { schedule, offerMap } = getDataset();
  const keys = keysForClass(q);
  const pending = requiredPendingKeysForClass(q);
  state.requiredSeededClass = q;

  if (keys.length || pending.length) {
    const keep = state.selectedKeys.filter((k) => {
      const offer = offerMap.get(k);
      return offer && offerAllowedForActiveClass(offer);
    });
    state.selectedKeys = uniq([...keep, ...keys]);
    state.pendingKeys = uniq([...pendingOfferKeys(), ...pending]);
    state.selectedRowIds = arr(state.selectedRowIds).filter((id) => {
      const row = schedule.find((x) => String(x.id) === String(id));
      return row && rowAllowedForActiveClass(row);
    });
    state.tableMode = preferredTableModeForKeys([...keys, ...pending]);
  }
  saveState();
}

export function normalizeDirectOnlinePending() {
  const { offerMap } = getDataset();
  let changed = false;

  for (const key of pendingOfferKeys()) {
    const offer = offerMap.get(key);
    if (!offer || !directSelectOffering(offer)) continue;
    const id = courseIdentity(offer);
    const already = state.selectedKeys.some((x) => {
      const existing = offerMap.get(x);
      return existing && courseIdentity(existing) === id;
    });
    state.pendingKeys = dropCourseFrom(arr(state.pendingKeys), id);
    state.hiddenPendingRowIds = dropHiddenRowsForCourse(state.hiddenPendingRowIds, id);
    if (!already) state.selectedKeys.push(key);
    changed = true;
  }

  if (changed) {
    state.selectedKeys = uniq(state.selectedKeys);
    saveState();
  }
}

export function normalizeRequiredSameGroupPending() {
  const q = activeClassQuery();
  if (!q) return;
  const { schedule, offerMap } = getDataset();
  let changed = false;

  const matched = schedule.filter(
    (r) =>
      rowMatchesClassQuery(r, q) &&
      isRequiredCourse(r) &&
      !isPeRow(r) &&
      !isMinorTextRow(r),
  );
  const groups = new Map();
  for (const row of matched) {
    const id = courseIdentity(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }

  for (const rows of groups.values()) {
    if (rows.some((r) => classTokenCount(r.classText) > 12) || isAmbiguousSameCourseGroup(rows)) {
      continue;
    }
    const id = courseIdentity(rows[0]);
    const keys = uniq(rows.map((r) => r.offerKey));
    const hasPending = arr(state.pendingKeys).some((k) => {
      const offer = offerMap.get(k);
      return offer && courseIdentity(offer) === id;
    });
    if (!hasPending) continue;

    state.pendingKeys = dropCourseFrom(arr(state.pendingKeys), id);
    state.hiddenPendingRowIds = dropHiddenRowsForCourse(state.hiddenPendingRowIds, id);
    state.selectedRowIds = dropRowIdsForCourse(state.selectedRowIds, id);
    state.selectedKeys = uniq([...dropCourseFrom(state.selectedKeys, id), ...keys]);
    changed = true;
  }

  if (changed) saveState();
}

export function loadClass(
  inputText,
  { append = false, alertFn = globalThis.alert, confirmFn = globalThis.confirm } = {},
) {
  const input = String(inputText || '').trim();
  if (!input) {
    alertFn?.('先输入班级关键词');
    return null;
  }
  const q = resolveClassInput(input, { alertFn });
  if (!q) return null;

  const keys = keysForClass(q);
  const pending = requiredPendingKeysForClass(q);
  if (!keys.length && !pending.length) {
    alertFn?.(
      '没有匹配到这个班级的固定必修课；请确认班级名称是否完整，或在左侧板块选课里手动加入选修、辅修或网课。',
    );
    return null;
  }

  if (!append && state.selectedKeys.length && confirmFn && !confirmFn('确定覆盖当前已选课表？取消则不会操作。')) {
    return null;
  }

  const { schedule, offerMap } = getDataset();
  pushHistory();
  state.currentClass = q;
  state.requiredSeededClass = q;

  const keep = append
    ? state.selectedKeys.filter((k) => {
        const offer = offerMap.get(k);
        return offer && offerAllowedForActiveClass(offer);
      })
    : [];
  const keepPending = append ? pendingOfferKeys() : [];

  state.selectedKeys = append ? uniq([...keep, ...keys]) : keys;
  state.pendingKeys = uniq([...(append ? keepPending : []), ...pending]);
  state.selectedRowIds = arr(state.selectedRowIds).filter((id) => {
    const row = schedule.find((x) => String(x.id) === String(id));
    return row && rowAllowedForActiveClass(row);
  });

  saveState();
  notifyChange();
  return q;
}

export function addPendingCourse(key, { alertFn = globalThis.alert, confirmFn = globalThis.confirm } = {}) {
  const { offerMap } = getDataset();
  const base = offerMap.get(key);
  if (!base) return false;
  if (!offerAllowedForActiveClass(base)) {
    alertFn?.('这门课没有匹配当前班级的行政班排课，不能加入。');
    return false;
  }
  if (directSelectOffering(base)) {
    return addKey(key, { alertFn, confirmFn });
  }

  const id = courseIdentity(base);
  const keys = sameCourseKeys(key);
  pushHistory();
  state.selectedKeys = dropCourseFrom(state.selectedKeys, id);
  state.selectedRowIds = dropRowIdsForCourse(state.selectedRowIds, id);
  state.hiddenPendingRowIds = dropHiddenRowsForCourse(state.hiddenPendingRowIds, id);
  state.pendingKeys = uniq([...dropCourseFrom(arr(state.pendingKeys), id), ...keys]);
  state.tableMode = preferredTableModeForKeys(keys);
  saveState();
  notifyChange();
  return true;
}

export function removePendingCourse(key) {
  const { offerMap } = getDataset();
  const base = offerMap.get(key);
  if (!base) return false;
  const id = courseIdentity(base);
  pushHistory();
  state.pendingKeys = dropCourseFrom(arr(state.pendingKeys), id);
  state.hiddenPendingRowIds = dropHiddenRowsForCourse(state.hiddenPendingRowIds, id);
  saveState();
  notifyChange();
  return true;
}

export function hidePendingRow(rowId) {
  const { schedule } = getDataset();
  const row = schedule.find((x) => String(x.id) === String(rowId));
  if (!row) return false;
  pushHistory();
  state.hiddenPendingRowIds = uniq([
    ...arr(state.hiddenPendingRowIds).map(String),
    ...teachingClassRowIds(row),
  ]);
  saveState();
  notifyChange();
  return true;
}

export function selectKey(key, rowId, { alertFn = globalThis.alert } = {}) {
  const { schedule, offerMap } = getDataset();
  const base = offerMap.get(key);
  if (!base) return false;
  if (!offerAllowedForActiveClass(base)) {
    alertFn?.('这门课没有匹配当前班级的行政班排课，不能选定。');
    return false;
  }

  const id = courseIdentity(base);
  const picked = rowId ? schedule.find((x) => String(x.id) === String(rowId)) : null;
  const groupRows = picked ? teachingClassRows(picked) : [];
  const rowIds = picked ? groupRows.map((x) => String(x.id)) : [''];
  const keys = picked ? uniq(groupRows.map((x) => x.offerKey)) : [key];

  pushHistory();
  state.selectedKeys = uniq([...dropCourseFrom(state.selectedKeys, id), ...keys]);
  state.selectedRowIds = uniq([...dropRowIdsForCourse(state.selectedRowIds, id), ...rowIds]);
  state.hiddenPendingRowIds = dropHiddenRowsForCourse(state.hiddenPendingRowIds, id);
  state.pendingKeys = dropCourseFrom(arr(state.pendingKeys), id);
  state.tableMode = preferredTableModeForKeys(keys);
  saveState();
  notifyChange();
  return true;
}

export function addKey(key, { alertFn = globalThis.alert, confirmFn = globalThis.confirm } = {}) {
  const { offerMap } = getDataset();
  const next = offerMap.get(key);
  if (!next) return false;
  if (!offerAllowedForActiveClass(next)) {
    alertFn?.('这门课没有匹配当前班级的行政班排课，不能加入。');
    return false;
  }

  const nextId = courseIdentity(next);
  const dup = state.selectedKeys.filter(
    (x) => x !== key && courseIdentity(offerMap.get(x)) === nextId,
  );
  if (dup.length) {
    const ok = confirmFn
      ? confirmFn(`已选过“${next.name}”。同名同代码课程通常只能选择一个教学班，是否用当前教学班替换？`)
      : true;
    if (!ok) return false;
  }

  if (!state.selectedKeys.includes(key) || dup.length || coursePendingByKey(key)) {
    pushHistory();
    state.selectedKeys = state.selectedKeys.filter((x) => !dup.includes(x));
    if (!state.selectedKeys.includes(key)) state.selectedKeys.push(key);
    state.pendingKeys = dropCourseFrom(arr(state.pendingKeys), nextId);
    state.selectedRowIds = dropRowIdsForCourse(state.selectedRowIds, nextId);
    state.hiddenPendingRowIds = dropHiddenRowsForCourse(state.hiddenPendingRowIds, nextId);
    state.tableMode = preferredTableModeForKeys([key]);
    saveState();
    notifyChange();
  }
  return true;
}

export function removeKey(key) {
  const { schedule, offerMap } = getDataset();
  const base = offerMap.get(key);
  pushHistory();
  if (base) {
    const id = courseIdentity(base);
    state.selectedKeys = dropCourseFrom(state.selectedKeys, id);
    state.selectedRowIds = dropRowIdsForCourse(state.selectedRowIds, id);
    state.pendingKeys = dropCourseFrom(arr(state.pendingKeys), id);
    state.hiddenPendingRowIds = dropHiddenRowsForCourse(state.hiddenPendingRowIds, id);
  } else {
    state.selectedKeys = state.selectedKeys.filter((x) => x !== key);
    state.selectedRowIds = arr(state.selectedRowIds).filter((rowId) => {
      const row = schedule.find((x) => String(x.id) === String(rowId));
      return !row || row.offerKey !== key;
    });
  }
  saveState();
  notifyChange();
  return true;
}

export function removeSelectedRow(rowId) {
  const { schedule, offerMap } = getDataset();
  const row = schedule.find((x) => String(x.id) === String(rowId));
  if (!row) return false;
  const base = offerMap.get(row.offerKey);
  const courseId = courseIdentity(base);
  const removeIds = new Set(teachingClassRowIds(row));
  const current = selectedRows().filter((x) => {
    const offer = offerMap.get(x.offerKey);
    return offer && courseIdentity(offer) === courseId;
  });
  const rest = current.filter((x) => !removeIds.has(String(x.id)));

  pushHistory();
  state.selectedKeys = uniq([
    ...dropCourseFrom(state.selectedKeys, courseId),
    ...rest.map((x) => x.offerKey),
  ]);
  state.selectedRowIds = uniq([
    ...dropRowIdsForCourse(state.selectedRowIds, courseId),
    ...rest.map((x) => String(x.id)),
  ]);
  saveState();
  notifyChange();
  return true;
}

export function addMooc(id) {
  if (state.selectedMooc.includes(id)) return false;
  pushHistory();
  state.selectedMooc.push(id);
  saveState();
  notifyChange();
  return true;
}

export function removeMooc(id) {
  pushHistory();
  state.selectedMooc = state.selectedMooc.filter((x) => x !== id);
  saveState();
  notifyChange();
  return true;
}

export function addDone({ name, credit, block, note = '' }, { alertFn = globalThis.alert } = {}) {
  const cleanName = String(name || '').trim();
  const numCredit = Number(credit || 0);
  if (!cleanName || !numCredit) {
    alertFn?.('已修课程需要课程名和学分');
    return false;
  }
  pushHistory();
  state.done.push({
    id: Date.now().toString(36),
    name: cleanName,
    credit: numCredit,
    block,
    note: String(note || '').trim(),
  });
  saveState();
  notifyChange();
  return true;
}

export function delDone(id) {
  pushHistory();
  state.done = state.done.filter((x) => x.id !== id);
  saveState();
  notifyChange();
  return true;
}

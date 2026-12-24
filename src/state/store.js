import { STORAGE_KEY } from '../constants.js';
import { arr } from '../utils/format.js';

export function defaultState() {
  return {
    week: 1,
    currentClass: '',
    requiredSeededClass: '',
    selectedKeys: [],
    selectedRowIds: [],
    hiddenPendingRowIds: [],
    pendingKeys: [],
    selectedMooc: [],
    done: [],
    req: {},
    sideWidth: 460,
    activeBlock: '',
    tableMode: 'main',
    history: [],
  };
}

function getStorage() {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function loadState() {
  const storage = getStorage();
  if (!storage) return defaultState();
  try {
    return Object.assign(defaultState(), JSON.parse(storage.getItem(STORAGE_KEY) || '{}'));
  } catch {
    return defaultState();
  }
}

export const state = loadState();

export const uiState = {
  currentTab: 'table',
  pickerBlock: '',
  pickerOpenGroups: new Set(),
};

export function saveState() {
  const storage = getStorage();
  if (!storage) return;
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function replaceState(next) {
  Object.assign(state, defaultState(), next || {});
}

export function stateSnapshot() {
  const snapshot = JSON.parse(JSON.stringify(state));
  delete snapshot.history;
  return snapshot;
}

export function pushHistory() {
  state.history = arr(state.history);
  state.history.push(stateSnapshot());
  if (state.history.length > 30) state.history.shift();
}

export function popHistory() {
  const history = arr(state.history);
  const prev = history.pop();
  if (!prev) return false;
  replaceState({ ...prev, history });
  saveState();
  return true;
}

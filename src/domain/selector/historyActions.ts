import { MAX_BACKUPS_PER_COURSE } from "../constants";
import { backupPrimaryId, cloneBackups, pushUndo } from "../stateHelpers";
import type { BackupTarget, UserState } from "../types";

export const applyAddBackup = (state: UserState, primaryId: string, target: BackupTarget) => {
  if (backupPrimaryId(target.kind, target.key) === primaryId) {
    return state;
  }

  if (target.kind === "course" && state.selectedKeys.includes(target.key)) {
    return state;
  }

  if (target.kind === "general" && state.selectedMooc.includes(target.key)) {
    return state;
  }

  const existing = state.backups[primaryId] ?? [];

  if (existing.length >= MAX_BACKUPS_PER_COURSE) {
    return state;
  }

  if (existing.some((b) => b.kind === target.kind && b.key === target.key)) {
    return state;
  }

  const nextBackups = cloneBackups(state.backups);
  nextBackups[primaryId] = [...existing, { kind: target.kind, key: target.key }];

  return {
    ...state,
    history: pushUndo(state),
    backups: nextBackups,
  };
};

export const applyRemoveBackup = (state: UserState, primaryId: string, target: BackupTarget) => {
  const existing = state.backups[primaryId];

  if (!existing?.length) {
    return state;
  }

  const filtered = existing.filter((b) => !(b.kind === target.kind && b.key === target.key));

  if (filtered.length === existing.length) {
    return state;
  }

  const nextBackups: Record<string, BackupTarget[]> = {};

  for (const [id, list] of Object.entries(state.backups)) {
    if (id === primaryId) {
      if (filtered.length > 0) {
        nextBackups[id] = filtered;
      }
    } else {
      nextBackups[id] = list.map((b) => ({ ...b }));
    }
  }

  return {
    ...state,
    history: pushUndo(state),
    backups: nextBackups,
  };
};

export const applyUndo = (state: UserState) => {
  if (!state.history.length) {
    return state;
  }

  const prev = state.history.at(-1);

  if (!prev) {
    return state;
  }

  return {
    ...state,
    ...prev,
    creditLimit: prev.creditLimit ?? state.creditLimit,
    lockedKeys: prev.lockedKeys ?? state.lockedKeys,
    backups: prev.backups ? cloneBackups(prev.backups) : {},
    priorExternalOnlineCredits: state.priorExternalOnlineCredits,
    priorSchoolMoocCredits: state.priorSchoolMoocCredits,
    completedModules: state.completedModules,
    priorModuleCredits: state.priorModuleCredits,
    req: state.req,
    history: state.history.slice(0, -1),
  };
};

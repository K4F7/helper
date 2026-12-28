import { DEFAULT_BLOCKS, DEFAULT_CREDIT_LIMIT } from "./constants";
import type {
  BackupTarget,
  CandidateFilters,
  CourseDataset,
  UserState,
  UserStateSnapshot,
} from "./types";

export const EMPTY_FILTERS: CandidateFilters = { campus: "", exam: "" };

export function createEmptyDataset(): CourseDataset {
  return {
    blocks: [...DEFAULT_BLOCKS],
    classes: [],
    schedule: [],
    generalCourses: [],
    meta: {
      label: "未导入课表",
      source: "empty",
      updatedAt: "",
    },
  };
}

export function createDefaultState(): UserState {
  return {
    week: 1,
    creditLimit: DEFAULT_CREDIT_LIMIT,
    currentClass: "",
    requiredSeededClass: "",
    lockedKeys: [],
    selectedKeys: [],
    selectedRowIds: [],
    hiddenPendingRowIds: [],
    pendingKeys: [],
    selectedMooc: [],
    backups: {},
    done: [],
    req: {},
    priorExternalOnlineCredits: 0,
    priorSchoolMoocCredits: 0,
    completedModules: [],
    priorModuleCredits: {},
    history: [],
  };
}

export function backupPrimaryId(
  kind: "course" | "general",
  key: string
): string {
  return `${kind}:${key}`;
}

export function parseBackupPrimaryId(primaryId: string): BackupTarget | null {
  if (primaryId.startsWith("course:")) {
    const key = primaryId.slice("course:".length);

    return key ? { kind: "course", key } : null;
  }

  if (primaryId.startsWith("general:")) {
    const key = primaryId.slice("general:".length);

    return key ? { kind: "general", key } : null;
  }

  return null;
}

export function cloneBackups(
  backups: Readonly<Record<string, readonly BackupTarget[]>>
): Record<string, BackupTarget[]> {
  const out: Record<string, BackupTarget[]> = {};

  for (const [k, list] of Object.entries(backups)) {
    if (list.length > 0) {
      out[k] = list.map((item) => ({ kind: item.kind, key: item.key }));
    }
  }

  return out;
}

export function pruneOrphanBackups(
  backups: Readonly<Record<string, readonly BackupTarget[]>>,
  selectedKeys: readonly string[],
  selectedMooc: readonly string[]
): Record<string, BackupTarget[]> {
  const validPrimaries = new Set<string>([
    ...selectedKeys.map((k) => backupPrimaryId("course", k)),
    ...selectedMooc.map((g) => backupPrimaryId("general", g)),
  ]);

  const out: Record<string, BackupTarget[]> = {};

  for (const [primaryId, list] of Object.entries(backups)) {
    if (!validPrimaries.has(primaryId) || list.length === 0) {
      continue;
    }

    const filtered = list.filter(
      (item) => !validPrimaries.has(backupPrimaryId(item.kind, item.key))
    );

    if (filtered.length > 0) {
      out[primaryId] = filtered.map((item) => ({
        kind: item.kind,
        key: item.key,
      }));
    }
  }

  return out;
}

export function takeSnapshot(state: UserState): UserStateSnapshot {
  return {
    week: state.week,
    creditLimit: state.creditLimit,
    currentClass: state.currentClass,
    requiredSeededClass: state.requiredSeededClass,
    lockedKeys: [...state.lockedKeys],
    selectedKeys: [...state.selectedKeys],
    selectedRowIds: [...state.selectedRowIds],
    hiddenPendingRowIds: [...state.hiddenPendingRowIds],
    pendingKeys: [...state.pendingKeys],
    selectedMooc: [...state.selectedMooc],
    backups: cloneBackups(state.backups),
    done: state.done.map((d) => ({ ...d })),
    req: { ...state.req },
  };
}

export function pushUndo(state: UserState): readonly UserStateSnapshot[] {
  const next = [...state.history, takeSnapshot(state)];

  return next.length > 30 ? next.slice(-30) : next;
}

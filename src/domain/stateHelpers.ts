import { DEFAULT_BLOCKS, DEFAULT_CREDIT_LIMIT } from "./constants";
import type {
  BackupTarget,
  CandidateFilters,
  ClassEntry,
  CourseDataset,
  DatasetMeta,
  DoneCourse,
  GeneralCourse,
  ScheduleRow,
  UserState,
  UserStateSnapshot,
} from "./types";

export const EMPTY_FILTERS: CandidateFilters = { campus: "", exam: "" };

export const createEmptyDataset = () => {
  const classes: ClassEntry[] = [];
  const schedule: ScheduleRow[] = [];
  const generalCourses: GeneralCourse[] = [];

  const meta: DatasetMeta = {
    label: "未导入课表",
    source: "empty",
    updatedAt: "",
  };

  return {
    blocks: [...DEFAULT_BLOCKS],
    classes,
    schedule,
    generalCourses,
    meta,
  } satisfies CourseDataset;
};

export const createDefaultState = () => {
  const lockedKeys: readonly string[] = [];
  const selectedKeys: readonly string[] = [];
  const selectedRowIds: readonly string[] = [];
  const hiddenPendingRowIds: readonly string[] = [];
  const pendingKeys: readonly string[] = [];
  const selectedMooc: readonly string[] = [];
  const backups: Readonly<Record<string, readonly BackupTarget[]>> = {};
  const done: readonly DoneCourse[] = [];
  const req: Readonly<Record<string, number>> = {};
  const completedModules: readonly string[] = [];
  const priorModuleCredits: Readonly<Record<string, number>> = {};
  const history: readonly UserStateSnapshot[] = [];

  return {
    week: 1,
    creditLimit: DEFAULT_CREDIT_LIMIT,
    currentClass: "",
    requiredSeededClass: "",
    lockedKeys,
    selectedKeys,
    selectedRowIds,
    hiddenPendingRowIds,
    pendingKeys,
    selectedMooc,
    backups,
    done,
    req,
    priorExternalOnlineCredits: 0,
    priorSchoolMoocCredits: 0,
    completedModules,
    priorModuleCredits,
    history,
  } satisfies UserState;
};

export const backupPrimaryId = (kind: "course" | "general", key: string) =>
  `${kind}:${key}`;

export const parseBackupPrimaryId = (primaryId: string) => {
  if (primaryId.startsWith("course:")) {
    const key = primaryId.slice("course:".length);

    return key ? { kind: "course" as const, key } : null;
  }

  if (primaryId.startsWith("general:")) {
    const key = primaryId.slice("general:".length);

    return key ? { kind: "general" as const, key } : null;
  }

  return null;
};

export const cloneBackups = (
  backups: Readonly<Record<string, readonly BackupTarget[]>>
) => {
  const out: Record<string, BackupTarget[]> = {};

  for (const [k, list] of Object.entries(backups)) {
    if (list.length > 0) {
      out[k] = list.map((item) => ({ kind: item.kind, key: item.key }));
    }
  }

  return out;
};

export const pruneOrphanBackups = (
  backups: Readonly<Record<string, readonly BackupTarget[]>>,
  selectedKeys: readonly string[],
  selectedMooc: readonly string[]
) => {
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
};

export const takeSnapshot = (state: UserState) => ({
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
});

export const pushUndo = (state: UserState) => {
  const next = [...state.history, takeSnapshot(state)];

  return next.length > 30 ? next.slice(-30) : next;
};

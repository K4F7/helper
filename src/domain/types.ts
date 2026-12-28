import * as z from "zod/mini";

export const ScheduleRowSchema = z.object({
  id: z.union([z.number(), z.string()]),
  offerKey: z.string(),
  code: z.string(),
  name: z.string(),
  credit: z.number(),
  hours: z.optional(z.number()),
  teacher: z.string(),
  otherTeachers: z.optional(z.string()),
  category: z.string(),
  block: z.string(),
  displayBlock: z.optional(z.string()),
  type: z.string(),
  status: z.optional(z.string()),
  method: z.optional(z.string()),
  exam: z.optional(z.string()),
  classCode: z.optional(z.string()),
  className: z.optional(z.string()),
  classGroup: z.optional(z.string()),
  mainClass: z.optional(z.string()),
  groupName: z.optional(z.string()),
  adminClass: z.optional(z.string()),
  classText: z.optional(z.string()),
  weeksRaw: z.string(),
  weeks: z.array(z.number()),
  periodRaw: z.string(),
  weekday: z.number(),
  start: z.number(),
  end: z.number(),
  place: z.string(),
  unit: z.optional(z.string()),
  college: z.optional(z.string()),
  campus: z.string(),
  searchText: z.optional(z.string()),
});

export const GeneralCourseSchema = z.object({
  gid: z.string(),
  sheet: z.optional(z.string()),
  applies: z.optional(z.string()),
  module: z.optional(z.string()),
  block: z.string(),
  code: z.string(),
  name: z.string(),
  owner: z.string(),
  credit: z.number(),
  remark: z.optional(z.string()),
  online: z.boolean(),
  forGrade24: z.boolean(),
  inSchedule: z.optional(z.boolean()),
  searchText: z.optional(z.string()),
});

export const ClassEntrySchema = z.object({
  name: z.string(),
  count: z.number(),
});

export const DatasetMetaSchema = z.object({
  label: z.string(),
  source: z.enum(["empty", "local-excel", "local-json", "remote-json"]),
  updatedAt: z.string(),
  fileName: z.optional(z.string()),
});

export const CourseDatasetSchema = z.object({
  blocks: z.array(z.string()),
  classes: z.array(ClassEntrySchema),
  schedule: z.array(ScheduleRowSchema),
  generalCourses: z.array(GeneralCourseSchema),
  meta: z.optional(DatasetMetaSchema),
});

export type ScheduleRow = z.infer<typeof ScheduleRowSchema>;

export type GeneralCourse = z.infer<typeof GeneralCourseSchema>;

export type ClassEntry = z.infer<typeof ClassEntrySchema>;

export type DatasetMeta = z.infer<typeof DatasetMetaSchema>;

export type CourseDataset = z.infer<typeof CourseDatasetSchema>;

export interface DoneCourse {
  readonly id: string;
  readonly name: string;
  readonly credit: number;
  readonly block: string;
  readonly note: string;
}

export interface PriorProgressPatch {
  readonly priorExternalOnlineCredits?: number;
  readonly priorSchoolMoocCredits?: number;
  readonly completedModules?: readonly string[];
  /** 按模块记录往期已修学分（<= 0 或 null 视为清零） */
  readonly priorModuleCredits?: Readonly<Record<string, number | null>>;
  /** 按模块自定义培养方案要求学分（<= 0 或 null 视为清除自定义、回退预设/未设） */
  readonly req?: Readonly<Record<string, number | null>>;
}

export interface BackupTarget {
  readonly kind: "course" | "general";
  readonly key: string;
}

export interface UserStateSnapshot {
  readonly week: number;
  readonly creditLimit?: number;
  readonly currentClass: string;
  readonly requiredSeededClass: string;
  readonly lockedKeys?: readonly string[];
  readonly selectedKeys: readonly string[];
  readonly selectedRowIds: readonly string[];
  readonly hiddenPendingRowIds: readonly string[];
  readonly pendingKeys: readonly string[];
  readonly selectedMooc: readonly string[];
  readonly backups?: Readonly<Record<string, readonly BackupTarget[]>>;
  readonly done: readonly DoneCourse[];
  readonly req: Readonly<Record<string, number>>;
}

export interface UserState extends Omit<
  UserStateSnapshot,
  "creditLimit" | "lockedKeys" | "backups"
> {
  readonly creditLimit: number;
  readonly lockedKeys: readonly string[];
  readonly backups: Readonly<Record<string, readonly BackupTarget[]>>;
  readonly priorExternalOnlineCredits: number;
  readonly priorSchoolMoocCredits: number;
  readonly completedModules: readonly string[];
  readonly priorModuleCredits: Readonly<Record<string, number>>;
  readonly history: readonly UserStateSnapshot[];
}

export interface IndexedScheduleRow extends ScheduleRow {
  readonly classText: string;
  readonly searchText: string;
  readonly displayBlock: string;
}

export interface GridScheduleRow extends IndexedScheduleRow {
  readonly _pending: boolean;
  readonly _stack?: number;
  readonly _stackTotal?: number;
}

export interface CourseOffering {
  readonly offerKey: string;
  readonly code: string;
  readonly name: string;
  readonly credit: number;
  readonly teacher: string;
  readonly category: string;
  readonly block: string;
  readonly type: string;
  readonly exam: string;
  readonly classText: string;
  readonly searchText: string;
  readonly rows: readonly IndexedScheduleRow[];
  readonly campus: readonly string[];
  readonly places: readonly string[];
  readonly times: readonly string[];
}

export interface IndexedDataset {
  readonly raw: CourseDataset;
  readonly meta: DatasetMeta;
  readonly schedule: readonly IndexedScheduleRow[];
  readonly general: readonly GeneralCourse[];
  readonly classes: readonly ClassEntry[];
  readonly blocks: readonly string[];
  readonly offerMap: ReadonlyMap<string, CourseOffering>;
  readonly offerings: readonly CourseOffering[];
  readonly campuses: readonly string[];
  readonly exams: readonly string[];
}

export interface CandidateFilters {
  readonly campus: string;
  readonly exam: string;
}

export interface SessionPart {
  readonly rowId: string | number;
  readonly offerKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly period: string;
  readonly weeks: string;
  readonly weekNumbers: readonly number[];
  readonly place: string;
  readonly campus: string;
  readonly weekday: number;
  readonly start: number;
  readonly end: number;
  /** 仅在“捡漏”模式下为 true：表示该班次为同年级同专业外班，第一轮不对本班开放，需第二轮捡漏 */
  readonly isOverflow?: boolean;
  /** 是否为辅修班（含原表显式标注「辅修」及漏标的跨专业法学辅修必修班） */
  readonly isMinor?: boolean;
}

export interface CandidateItem {
  readonly kind: "course" | "general";
  readonly key: string;
  readonly code: string;
  readonly name: string;
  readonly teacher: string;
  readonly credit: number;
  readonly block: string;
  readonly category: string;
  readonly exam: string;
  readonly option: string;
  readonly online: boolean;
  readonly webType: "" | "校内网课" | "校外网课";
  readonly sessions: readonly SessionPart[];
  readonly place: string;
  readonly classText: string;
  readonly classScoped?: boolean;
  readonly pending?: boolean;
  readonly selected?: boolean;
}

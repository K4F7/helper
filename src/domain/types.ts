import { Schema } from 'effect';

export const ScheduleRowSchema = Schema.Struct({
  id: Schema.Union([Schema.Number, Schema.String]),
  offerKey: Schema.String,
  code: Schema.String,
  name: Schema.String,
  credit: Schema.Number,
  hours: Schema.optional(Schema.Number),
  teacher: Schema.String,
  otherTeachers: Schema.optional(Schema.String),
  category: Schema.String,
  block: Schema.String,
  displayBlock: Schema.optional(Schema.String),
  type: Schema.String,
  status: Schema.optional(Schema.String),
  method: Schema.optional(Schema.String),
  exam: Schema.optional(Schema.String),
  classCode: Schema.optional(Schema.String),
  className: Schema.optional(Schema.String),
  classGroup: Schema.optional(Schema.String),
  mainClass: Schema.optional(Schema.String),
  groupName: Schema.optional(Schema.String),
  adminClass: Schema.optional(Schema.String),
  classText: Schema.String,
  weeksRaw: Schema.String,
  weeks: Schema.Array(Schema.Number),
  periodRaw: Schema.String,
  weekday: Schema.Number,
  start: Schema.Number,
  end: Schema.Number,
  place: Schema.String,
  unit: Schema.optional(Schema.String),
  college: Schema.optional(Schema.String),
  campus: Schema.String,
  searchText: Schema.String,
});

export const GeneralCourseSchema = Schema.Struct({
  gid: Schema.String,
  sheet: Schema.optional(Schema.String),
  applies: Schema.optional(Schema.String),
  module: Schema.optional(Schema.String),
  block: Schema.String,
  code: Schema.String,
  name: Schema.String,
  owner: Schema.String,
  credit: Schema.Number,
  remark: Schema.optional(Schema.String),
  online: Schema.Boolean,
  forGrade24: Schema.Boolean,
  inSchedule: Schema.optional(Schema.Boolean),
  searchText: Schema.String,
});

export const ClassEntrySchema = Schema.Struct({
  name: Schema.String,
  count: Schema.Number,
});

export const DatasetMetaSchema = Schema.Struct({
  label: Schema.String,
  source: Schema.Literals(['empty', 'local-excel', 'local-json', 'remote-json']),
  updatedAt: Schema.String,
  fileName: Schema.optional(Schema.String),
});

export const CourseDatasetSchema = Schema.Struct({
  blocks: Schema.Array(Schema.String),
  classes: Schema.Array(ClassEntrySchema),
  schedule: Schema.Array(ScheduleRowSchema),
  generalCourses: Schema.Array(GeneralCourseSchema),
  meta: Schema.optional(DatasetMetaSchema),
});

export const DoneCourseSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  credit: Schema.Number,
  block: Schema.String,
  note: Schema.String,
});

export const UserStateSnapshotSchema = Schema.Struct({
  week: Schema.Number,
  creditLimit: Schema.optional(Schema.Number),
  currentClass: Schema.String,
  requiredSeededClass: Schema.String,
  lockedKeys: Schema.optional(Schema.Array(Schema.String)),
  selectedKeys: Schema.Array(Schema.String),
  selectedRowIds: Schema.Array(Schema.String),
  hiddenPendingRowIds: Schema.Array(Schema.String),
  pendingKeys: Schema.Array(Schema.String),
  selectedMooc: Schema.Array(Schema.String),
  done: Schema.Array(DoneCourseSchema),
  req: Schema.Record(Schema.String, Schema.Number),
});

export type ScheduleRow = typeof ScheduleRowSchema.Type;
export type GeneralCourse = typeof GeneralCourseSchema.Type;
export type ClassEntry = typeof ClassEntrySchema.Type;
export type DatasetMeta = typeof DatasetMetaSchema.Type;
export type CourseDataset = typeof CourseDatasetSchema.Type;
export type DoneCourse = typeof DoneCourseSchema.Type;
export type UserStateSnapshot = typeof UserStateSnapshotSchema.Type;

export interface UserState extends Omit<UserStateSnapshot, 'creditLimit' | 'lockedKeys'> {
  readonly creditLimit: number;
  readonly lockedKeys: readonly string[];
  readonly history: readonly UserStateSnapshot[];
}

export interface IndexedScheduleRow extends ScheduleRow {
  readonly displayBlock: string;
}

export interface GridScheduleRow extends IndexedScheduleRow {
  readonly _pending: boolean;
  readonly _pendingGroup?: boolean;
  readonly _groupRows?: readonly GridScheduleRow[];
  readonly _groupCount?: number;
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
}

export interface CandidateItem {
  readonly kind: 'course' | 'general';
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
  readonly webType: '' | '校内网课' | '校外网课';
  readonly sessions: readonly SessionPart[];
  readonly place: string;
  readonly classText: string;
  readonly classScoped?: boolean;
  readonly pending?: boolean;
  readonly selected?: boolean;
  readonly added?: boolean;
}

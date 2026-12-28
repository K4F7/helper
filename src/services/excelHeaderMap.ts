import * as z from "zod/mini";

import { WHITESPACE_RE } from "./excelTimeParser";

const HEADER_ALIASES = {
  unit: ["承担单位", "开课单位", "开课学院"],
  course: ["课程", "课程名称"],
  code: ["课程代码", "课程号", "课号"],
  name: ["课程名", "课程名称"],
  credit: ["学分"],
  hours: ["学时", "总学时"],
  cat1: ["课程类别一", "课程性质", "选修/必修"],
  cat2: ["课程类别二", "课程类别", "课程归属"],
  block: ["板块", "通识模块", "课程模块"],
  method: ["授课方式", "教学方式"],
  exam: ["考核方式", "考试方式"],
  classCode: ["上课班号", "上课班级代码", "教学班号"],
  className: ["上课班级名称", "教学班名称", "项目"],
  classGroup: ["上课班组", "班组"],
  college: ["任课教师部门【主讲教师】", "院系", "开课院系", "教师部门"],
  teacher: ["任课教师", "主讲教师", "教师"],
  otherTeachers: ["其他教师", "辅助教师"],
  adminClass: ["合班信息", "行政班", "上课班级", "面向班级"],
  timePlace: ["上课时间地点", "时间地点"],
  weeksRaw: ["周次"],
  periodRaw: ["节次"],
  place: ["上课地点", "地点", "教室"],
  campus: ["校区"],
} as const;

export type HeaderField = keyof typeof HEADER_ALIASES;

const HEADER_FIELDS: readonly HeaderField[] = [
  "unit",
  "course",
  "code",
  "name",
  "credit",
  "hours",
  "cat1",
  "cat2",
  "block",
  "method",
  "exam",
  "classCode",
  "className",
  "classGroup",
  "college",
  "teacher",
  "otherTeachers",
  "adminClass",
  "timePlace",
  "weeksRaw",
  "periodRaw",
  "place",
  "campus",
];

export type ExcelCellValue = string | number | boolean | null | undefined;

const CellPrimitiveSchema = z.union([z.string(), z.number(), z.boolean()]);

export const cellStr = (value: ExcelCellValue) => {
  const parsed = CellPrimitiveSchema.safeParse(value);

  return parsed.success ? String(parsed.data).trim() : "";
};

const HEADER_ALIAS_SETS = new Map<HeaderField, ReadonlySet<string>>(
  HEADER_FIELDS.map((field) => [field, new Set(HEADER_ALIASES[field])])
);

const HEADER_ALIAS_LISTS = new Map<HeaderField, readonly string[]>(
  HEADER_FIELDS.map((field) => [field, HEADER_ALIASES[field]])
);

export const findHeaderRowAndMap = (matrix: readonly ExcelCellValue[][]) => {
  const maxScan = Math.min(matrix.length, 10);

  for (let rowIdx = 0; rowIdx < maxScan; rowIdx += 1) {
    const row = matrix[rowIdx];

    if (!Array.isArray(row)) {
      continue;
    }

    const headers = row.map((cell) => cellStr(cell).replaceAll(WHITESPACE_RE, ""));

    const colMap: Partial<Record<HeaderField, number>> = {};
    const usedCols = new Set<number>();

    for (const field of HEADER_FIELDS) {
      const aliasSet = HEADER_ALIAS_SETS.get(field);

      const exactIdx = headers.findIndex(
        (header, idx) =>
          header.length > 0 && !usedCols.has(idx) && aliasSet !== undefined && aliasSet.has(header)
      );

      if (exactIdx !== -1) {
        colMap[field] = exactIdx;
        usedCols.add(exactIdx);
      }
    }

    for (const field of HEADER_FIELDS) {
      if (colMap[field] !== undefined) {
        continue;
      }

      const aliases = HEADER_ALIAS_LISTS.get(field) ?? [];

      const fuzzyIdx = headers.findIndex(
        (header, idx) =>
          header.length > 0 &&
          !usedCols.has(idx) &&
          !header.includes("容量") &&
          !header.includes("人数") &&
          !header.includes("考试") &&
          !header.includes("考场") &&
          aliases.some((alias) => header.includes(alias))
      );

      if (fuzzyIdx !== -1) {
        colMap[field] = fuzzyIdx;
        usedCols.add(fuzzyIdx);
      }
    }

    const hasCourse = colMap.course !== undefined || colMap.name !== undefined;

    const hasScheduleSignal =
      colMap.timePlace !== undefined ||
      colMap.classCode !== undefined ||
      colMap.teacher !== undefined ||
      colMap.periodRaw !== undefined;

    if (hasCourse && hasScheduleSignal) {
      return { headerRowIndex: rowIdx, colMap };
    }
  }

  return null;
};

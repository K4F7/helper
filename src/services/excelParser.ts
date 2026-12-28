import * as z from "zod/mini";

import {
  inferRowType,
  isExternalOnlineCode,
  normalizeBlocks,
  rowBlock,
} from "@/domain/classification";
import { collectPhantomClassMap } from "@/domain/classMatch";
import { DEFAULT_BLOCKS } from "@/domain/constants";
import { norm } from "@/domain/format";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import { CourseDatasetSchema } from "@/domain/types";
import type { ClassEntry, CourseDataset, ScheduleRow } from "@/domain/types";

import { err, ok } from "./errors";

const WEEKDAY_MAP = new Map<string, number>([
  ["一", 1],
  ["二", 2],
  ["三", 3],
  ["四", 4],
  ["五", 5],
  ["六", 6],
  ["日", 7],
  ["天", 7],
]);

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

type HeaderField = keyof typeof HEADER_ALIASES;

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

type ExcelCellValue = string | number | boolean | null | undefined;

const CellPrimitiveSchema = z.union([z.string(), z.number(), z.boolean()]);
const CAMPUS_SUFFIX_RE = /(?<campus>蛟桥|麦庐|枫林)园校区$/u;
const COURSE_CELL_RE = /^\[(?<code>[^\]]+)\]\s*(?<name>.+)$/u;
const WEEK_SPLIT_RE = /[,，、;；]+/u;
const PARITY_PAREN_RE = /[()（）单双]/gu;
const DIGITS_ONLY_RE = /^\d+$/u;
const WEEK_RANGE_RE = /^(?<start>\d+)\s*[-~—至]\s*(?<end>\d+)$/u;
const NEWLINE_RE = /\r?\n/gu;
const WHITESPACE_RE = /\s+/gu;

const SESSION_RE =
  /(?<weeks>(?:\d+(?:\s*[-~—至]\s*\d+)?(?:\([单双]\)|[单双])?(?:\s*,\s*\d+(?:\s*[-~—至]\s*\d+)?(?:\([单双]\)|[单双])?)*)\s*(?:\([单双]\)|[单双])?\s*周?(?:\([单双]\)|[单双])?)\s+(?<day>[一二三四五六日天])\s*\[(?<start>\d+)(?:\s*[-~—至]\s*(?<end>\d+))?节?\]\s*(?<place>[^,，;；]*)/gu;

const UNTIMED_SESSION_RE = /^(?<weeks>.+?)\s*周?\s*\[\s*\]\s*(?<place>.*)$/u;
const ADMIN_CLASS_SPLIT_RE = /[,，;；、\s]+/u;
const EXCEL_EXT_RE = /\.(?<ext>xlsx?|csv)$/iu;
const BOM_RE = /^\uFEFF/u;
const JSON_EXT_RE = /\.json$/iu;
const UNSAFE_FILENAME_CHARS_RE = /[\\/:*?"<>|\s]+/gu;

const cellStr = (value: ExcelCellValue) => {
  const parsed = CellPrimitiveSchema.safeParse(value);

  return parsed.success ? String(parsed.data).trim() : "";
};

const normalizeCampus = (raw: string, code: string) => {
  const trimmedCode = code.trim();

  if (
    isExternalOnlineCode(trimmedCode) ||
    trimmedCode === SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode
  ) {
    return "";
  }

  return raw.trim().replace(CAMPUS_SUFFIX_RE, "$<campus>校区");
};

const parseCourseCell = (rawCourse: string, explicitCode: string) => {
  const trimmed = rawCourse.trim();
  const match = COURSE_CELL_RE.exec(trimmed);
  const matchedCode = match?.groups?.code;
  const matchedName = match?.groups?.name;

  if (matchedCode !== undefined && matchedName !== undefined) {
    return {
      code: explicitCode || matchedCode.trim(),
      name: matchedName.trim(),
    };
  }

  return {
    code: explicitCode,
    name: trimmed,
  };
};

type WeekParity = "odd" | "even" | null;

const detectWeekParity = (part: string) => {
  if (part.includes("单")) {
    return "odd" as const;
  }

  return part.includes("双") ? ("even" as const) : null;
};

const matchesWeekParity = (week: number, parity: WeekParity) => {
  if (parity === "odd") {
    return week % 2 !== 0;
  }

  if (parity === "even") {
    return week % 2 !== 1;
  }

  return true;
};

const addWeeksForPart = (
  weeks: Set<number>,
  stripped: string,
  localParity: WeekParity
) => {
  const rangeMatch = WEEK_RANGE_RE.exec(stripped);
  const startGroup = rangeMatch?.groups?.start;
  const endGroup = rangeMatch?.groups?.end;

  if (startGroup !== undefined && endGroup !== undefined) {
    const start = Number(startGroup);
    const end = Number(endGroup);

    if (start > 0 && end >= start && end <= 30) {
      for (let w = start; w <= end; w += 1) {
        if (matchesWeekParity(w, localParity)) {
          weeks.add(w);
        }
      }
    }

    return;
  }

  const single = Number(stripped);

  if (
    Number.isInteger(single) &&
    single > 0 &&
    single <= 30 &&
    matchesWeekParity(single, localParity)
  ) {
    weeks.add(single);
  }
};

export const expandWeeks = (raw: string) => {
  const cleaned = raw.replaceAll("周", "").trim();

  if (!cleaned) {
    return [];
  }

  const parts = cleaned.split(WEEK_SPLIT_RE).filter(Boolean);
  const partParities = parts.map(detectWeekParity);

  const allSingle = parts.every((p) =>
    DIGITS_ONLY_RE.test(p.replaceAll(PARITY_PAREN_RE, "").trim())
  );

  const distinctParities = new Set(partParities.filter(Boolean));
  const lastParity = partParities.at(-1) ?? null;

  const trailingParity =
    allSingle && distinctParities.size === 1 ? lastParity : null;

  const weeks = new Set<number>();

  for (let i = 0; i < parts.length; i += 1) {
    const stripped = parts[i].replaceAll(PARITY_PAREN_RE, "").trim();
    const localParity = partParities[i] ?? trailingParity;
    addWeeksForPart(weeks, stripped, localParity);
  }

  return [...weeks].sort((a, b) => a - b);
};

export interface ParsedSession {
  readonly weeksRaw: string;
  readonly weeks: readonly number[];
  readonly weekday: number;
  readonly start: number;
  readonly end: number;
  readonly periodRaw: string;
  readonly place: string;
}

const parseSessionMatch = (match: RegExpMatchArray) => {
  const rawWeeks = match.groups?.weeks ?? "";
  const dayChar = match.groups?.day ?? "";
  const start = Number(match.groups?.start ?? "0");
  const endGroup = match.groups?.end;

  const end =
    endGroup !== undefined && endGroup.length > 0 ? Number(endGroup) : start;

  const place = (match.groups?.place ?? "").trim();

  const weeksRaw = rawWeeks.replaceAll(WHITESPACE_RE, "").replaceAll("周", "");

  const weekday = WEEKDAY_MAP.get(dayChar) ?? 0;

  const periodRaw = `${dayChar}[${start === end ? start : `${start}-${end}`}节]`;

  return {
    weeksRaw,
    weeks: expandWeeks(weeksRaw),
    weekday,
    start,
    end,
    periodRaw,
    place,
  } satisfies ParsedSession;
};

/**
 * 解析 262 预排课表中的「上课时间地点」列，支持：
 * - 单段：`1-8周 一[6-9] 麦工商楼G205(35)`
 * - 多段逗号分隔：`1-16周 一[6-8] 麦一教1108(108),1-16周 二[3-5] 麦一教1108(108)`
 * - 分散周次：`3,4,8,9周 一[6-9] 蛟南区0502(50)`
 * - 单双周：`1-16(单)周 二[1-2] 麦三教3201(60)`
 */
export const parseTimePlaceSessions = (rawText: string) => {
  const normalized = rawText.replaceAll(NEWLINE_RE, ",").trim();

  if (!normalized) {
    return [];
  }

  const sessions: ParsedSession[] = [];

  for (const match of normalized.matchAll(SESSION_RE)) {
    sessions.push(parseSessionMatch(match));
  }

  if (sessions.length > 0) {
    return sessions;
  }

  const untimedMatch = UNTIMED_SESSION_RE.exec(normalized);
  const untimedWeeks = untimedMatch?.groups?.weeks;

  if (untimedWeeks !== undefined) {
    const weeksRaw = untimedWeeks
      .replaceAll(WHITESPACE_RE, "")
      .replaceAll("周", "");

    return [
      {
        weeksRaw,
        weeks: expandWeeks(weeksRaw),
        weekday: 0,
        start: 0,
        end: 0,
        periodRaw: "",
        place: (untimedMatch?.groups?.place ?? "").trim(),
      },
    ];
  }

  return [];
};

const HEADER_ALIAS_SETS = new Map<HeaderField, ReadonlySet<string>>(
  HEADER_FIELDS.map((field) => [field, new Set(HEADER_ALIASES[field])])
);

const HEADER_ALIAS_LISTS = new Map<HeaderField, readonly string[]>(
  HEADER_FIELDS.map((field) => [field, HEADER_ALIASES[field]])
);

const findHeaderRowAndMap = (matrix: readonly ExcelCellValue[][]) => {
  const maxScan = Math.min(matrix.length, 10);

  for (let rowIdx = 0; rowIdx < maxScan; rowIdx += 1) {
    const row = matrix[rowIdx];

    if (!Array.isArray(row)) {
      continue;
    }

    const headers = row.map((cell) =>
      cellStr(cell).replaceAll(WHITESPACE_RE, "")
    );

    const colMap: Partial<Record<HeaderField, number>> = {};
    const usedCols = new Set<number>();

    for (const field of HEADER_FIELDS) {
      const aliasSet = HEADER_ALIAS_SETS.get(field);

      const exactIdx = headers.findIndex(
        (header, idx) =>
          header.length > 0 &&
          !usedCols.has(idx) &&
          aliasSet !== undefined &&
          aliasSet.has(header)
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

const buildClassIndex = (schedule: readonly ScheduleRow[]) => {
  const counts = new Map<string, number>();

  for (const row of schedule) {
    const rawAdmin = (row.adminClass ?? "").trim();

    if (!rawAdmin) {
      continue;
    }

    const tokens = rawAdmin
      .split(ADMIN_CLASS_SPLIT_RE)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s !== "无");

    for (const token of tokens) {
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }

  const phantomMap = collectPhantomClassMap(schedule, counts.keys());

  return [...counts.entries()]
    .flatMap(([name, count]) =>
      phantomMap.has(norm(name)) ? [] : [{ name, count }]
    )
    .sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hans-CN")
    ) satisfies ClassEntry[];
};

const buildSessionsForRow = (
  get: (row: readonly ExcelCellValue[], field: HeaderField) => string,
  rawRow: readonly ExcelCellValue[]
) => {
  const timePlaceRaw = get(rawRow, "timePlace");

  const parsedSessions = timePlaceRaw
    ? parseTimePlaceSessions(timePlaceRaw)
    : [];

  if (parsedSessions.length > 0) {
    return parsedSessions;
  }

  return [
    {
      weeksRaw: get(rawRow, "weeksRaw"),
      weeks: expandWeeks(get(rawRow, "weeksRaw")),
      weekday: 0,
      start: 0,
      end: 0,
      periodRaw: get(rawRow, "periodRaw"),
      place: get(rawRow, "place"),
    },
  ] satisfies ParsedSession[];
};

const buildScheduleRowsFromEntry = (
  rawRow: readonly ExcelCellValue[],
  rowIndex: number,
  get: (row: readonly ExcelCellValue[], field: HeaderField) => string,
  nextId: () => number
) => {
  const rawCourse = get(rawRow, "course") || get(rawRow, "name");
  const explicitCode = get(rawRow, "code");
  const { code, name } = parseCourseCell(rawCourse, explicitCode);

  if (!name) {
    return [];
  }

  const credit = Number(get(rawRow, "credit")) || 0;
  const hours = Number(get(rawRow, "hours")) || 0;
  const cat1 = get(rawRow, "cat1");
  const cat2 = get(rawRow, "cat2");
  const category = [cat2, cat1].filter(Boolean).join("/");
  const method = get(rawRow, "method");
  const exam = get(rawRow, "exam");
  const classCode = get(rawRow, "classCode");
  const className = get(rawRow, "className");
  const classGroup = get(rawRow, "classGroup");
  const unit = get(rawRow, "unit");
  const college = get(rawRow, "college");
  const teacher = get(rawRow, "teacher");
  const otherTeachers = get(rawRow, "otherTeachers");
  const adminClass = get(rawRow, "adminClass");
  const campus = normalizeCampus(get(rawRow, "campus"), code);
  const rawBlock = get(rawRow, "block");
  const classText = [className, adminClass].filter(Boolean).join(" ");

  const offerKey = `${code || name}|${classGroup || classCode || rowIndex}|${teacher || "t"}`;
  const sessions = buildSessionsForRow(get, rawRow);

  return sessions.map((session) => {
    const baseRow = {
      code,
      category,
      block: rawBlock,
      name,
      classText,
      unit,
      className,
    };

    const block = rowBlock(baseRow);
    const type = inferRowType(baseRow);

    const searchText = [
      code,
      name,
      teacher,
      otherTeachers,
      category,
      block,
      method,
      exam,
      classCode,
      className,
      classGroup,
      adminClass,
      session.weeksRaw,
      session.periodRaw,
      session.place,
      unit,
      college,
      campus,
    ]
      .filter(Boolean)
      .join(" ");

    return {
      id: nextId(),
      offerKey,
      code,
      name,
      credit,
      hours,
      teacher,
      otherTeachers,
      category,
      block,
      type,
      method,
      exam,
      classCode,
      className,
      classGroup,
      adminClass,
      classText,
      weeksRaw: session.weeksRaw,
      weeks: [...session.weeks],
      periodRaw: session.periodRaw,
      weekday: session.weekday,
      start: session.start,
      end: session.end,
      place: session.place,
      unit,
      college,
      campus,
      searchText,
    };
  });
};

export const parseWorkbookToDataset = (
  XLSX: typeof import("xlsx"),
  buffer: ArrayBuffer,
  fileName: string
) => {
  const workbook = XLSX.read(buffer, { type: "array" });

  if (!workbook.SheetNames.length) {
    throw new Error("Excel 文件中没有任何工作表");
  }

  let selectedMatrix: ExcelCellValue[][] | null = null;

  let detected: {
    headerRowIndex: number;
    colMap: Partial<Record<HeaderField, number>>;
  } | null = null;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];

    const matrix = XLSX.utils.sheet_to_json<ExcelCellValue[]>(sheet, {
      header: 1,
      defval: "",
    });

    const match = findHeaderRowAndMap(matrix);

    if (match) {
      selectedMatrix = matrix;
      detected = match;
      break;
    }
  }

  if (!selectedMatrix || !detected) {
    throw new Error(
      "未识别到有效的排课表表头（需包含“课程”以及“上课时间地点 / 上课班号 / 任课教师”列）"
    );
  }

  const { headerRowIndex, colMap } = detected;

  const get = (row: readonly ExcelCellValue[], field: HeaderField) => {
    const idx = colMap[field];

    return idx === undefined ? "" : cellStr(row[idx]);
  };

  const schedule: ScheduleRow[] = [];
  let rowIdCounter = 1;

  const nextId = () => {
    const id = rowIdCounter;
    rowIdCounter += 1;

    return id;
  };

  for (let i = headerRowIndex + 1; i < selectedMatrix.length; i += 1) {
    const rawRow = selectedMatrix[i];

    if (!Array.isArray(rawRow)) {
      continue;
    }

    schedule.push(...buildScheduleRowsFromEntry(rawRow, i, get, nextId));
  }

  if (!schedule.length) {
    throw new Error("未解析出任何有效的排课记录，请确认文件内容是否正确");
  }

  const classes = buildClassIndex(schedule);

  const blocks = normalizeBlocks([
    ...DEFAULT_BLOCKS,
    ...schedule.map((r) => r.block),
  ]);

  return {
    blocks,
    classes,
    schedule,
    generalCourses: [],
    meta: {
      label: fileName.replace(EXCEL_EXT_RE, ""),
      source: "local-excel",
      updatedAt: new Date().toISOString(),
      fileName,
    },
  } satisfies CourseDataset;
};

const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;

const decodeCsvText = (buffer: ArrayBuffer) => {
  const utf8 = new TextDecoder("utf-8").decode(buffer).replace(BOM_RE, "");

  if (!utf8.includes("\uFFFD")) {
    return utf8;
  }

  try {
    return new TextDecoder("gbk").decode(buffer).replace(BOM_RE, "");
  } catch {
    return utf8;
  }
};

export const parseUploadedFile = async (file: File) => {
  if (file.size > MAX_UPLOAD_BYTES) {
    return err({
      kind: "ExcelParseError",
      message: "文件超过 30 MB 上限，请确认是否选对了排课表",
    } as const);
  }

  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".json")) {
    let text: string;

    try {
      text = await file.text();
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "读取 JSON 文件失败",
        cause: error,
      } as const);
    }

    let rawJson: unknown;

    try {
      rawJson = JSON.parse(text.replace(BOM_RE, ""));
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "JSON 格式无效，无法解析",
        cause: error,
      } as const);
    }

    const parsed = CourseDatasetSchema.safeParse(rawJson);

    if (!parsed.success) {
      return err({
        kind: "ExcelParseError",
        message: "JSON 数据结构不符合课表 Schema 要求",
        cause: parsed.error,
      } as const);
    }

    const decoded = parsed.data;
    const rawLabel = decoded.meta?.label;

    const label =
      rawLabel !== undefined && rawLabel.length > 0
        ? rawLabel
        : file.name.replace(JSON_EXT_RE, "");

    return ok({
      ...decoded,
      meta: {
        label,
        source: "local-json" as const,
        updatedAt: new Date().toISOString(),
        fileName: file.name,
      },
    });
  }

  if (
    lowerName.endsWith(".xls") ||
    lowerName.endsWith(".xlsx") ||
    lowerName.endsWith(".csv")
  ) {
    let buffer: ArrayBuffer;

    try {
      buffer = await file.arrayBuffer();
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "读取 Excel 文件内容失败",
        cause: error,
      } as const);
    }

    let XLSX: typeof import("xlsx");

    try {
      XLSX = await import("xlsx");
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "加载 Excel 解析引擎失败",
        cause: error,
      } as const);
    }

    try {
      if (lowerName.endsWith(".csv")) {
        const text = decodeCsvText(buffer);
        const csvWb = XLSX.read(text, { type: "string", raw: true });

        const out: unknown = XLSX.write(csvWb, {
          type: "array",
          bookType: "xlsx",
        });

        if (out instanceof ArrayBuffer) {
          return ok(parseWorkbookToDataset(XLSX, out, file.name));
        }

        if (ArrayBuffer.isView(out)) {
          const copy = new Uint8Array(
            out.buffer,
            out.byteOffset,
            out.byteLength
          );

          return ok(
            parseWorkbookToDataset(XLSX, new Uint8Array(copy).buffer, file.name)
          );
        }

        throw new Error("CSV 转换为工作簿缓冲区失败");
      }

      return ok(parseWorkbookToDataset(XLSX, buffer, file.name));
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: error instanceof Error ? error.message : "解析 Excel 课表失败",
        cause: error,
      } as const);
    }
  }

  return err({
    kind: "ExcelParseError",
    message: "仅支持导入 .xls / .xlsx / .csv 排课表或标准 .json 课表文件",
  } as const);
};

export const compactDataset = (dataset: CourseDataset) =>
  ({
    ...dataset,
    schedule: dataset.schedule.map(({ searchText: _s, classText, ...rest }) =>
      classText === undefined || classText === (rest.adminClass ?? "")
        ? rest
        : { ...rest, classText }
    ),
    generalCourses: dataset.generalCourses.map(
      ({ searchText: _s, ...rest }) => rest
    ),
  }) satisfies CourseDataset;

export const exportDatasetToJsonFile = (dataset: CourseDataset) => {
  const rawLabel = dataset.meta?.label;

  const label =
    rawLabel !== undefined && rawLabel.length > 0 ? rawLabel : "courses-export";

  const safeLabel = label.replaceAll(UNSAFE_FILENAME_CHARS_RE, "_");

  const cleanPayload: CourseDataset = compactDataset({
    ...dataset,
    meta: {
      label,
      source: "remote-json",
      updatedAt: new Date().toISOString(),
      fileName: dataset.meta?.fileName,
    },
  });

  const blob = new Blob([JSON.stringify(cleanPayload)], {
    type: "application/json;charset=utf-8",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeLabel || "courses"}.json`;
  link.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};

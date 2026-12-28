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
import type { ClassEntry, CourseDataset, ScheduleRow } from "@/domain/types";

import { cellStr, findHeaderRowAndMap } from "./excelHeaderMap";
import type { ExcelCellValue, HeaderField } from "./excelHeaderMap";
import { expandWeeks, parseTimePlaceSessions } from "./excelTimeParser";
import type { ParsedSession } from "./excelTimeParser";

const CAMPUS_SUFFIX_RE = /(?<campus>蛟桥|麦庐|枫林)园校区$/u;
const COURSE_CELL_RE = /^\[(?<code>[^\]]+)\]\s*(?<name>.+)$/u;
const ADMIN_CLASS_SPLIT_RE = /[,，;；、\s]+/u;
const EXCEL_EXT_RE = /\.(?<ext>xlsx?|csv)$/iu;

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
    .flatMap(([name, count]) => (phantomMap.has(norm(name)) ? [] : [{ name, count }]))
    .sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hans-CN")
    ) satisfies ClassEntry[];
};

const buildSessionsForRow = (
  get: (row: readonly ExcelCellValue[], field: HeaderField) => string,
  rawRow: readonly ExcelCellValue[]
) => {
  const timePlaceRaw = get(rawRow, "timePlace");

  const parsedSessions = timePlaceRaw ? parseTimePlaceSessions(timePlaceRaw) : [];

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

  const blocks = normalizeBlocks([...DEFAULT_BLOCKS, ...schedule.map((r) => r.block)]);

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

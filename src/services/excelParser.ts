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
import type { ExcelParseError, Result } from "./errors";

const WEEKDAY_MAP: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 7,
  天: 7,
};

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

function cellStr(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeCampus(raw: string, code: string): string {
  const trimmedCode = code.trim();

  if (
    isExternalOnlineCode(trimmedCode) ||
    trimmedCode === SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode
  ) {
    return "";
  }

  return raw.trim().replace(/(蛟桥|麦庐|枫林)园校区$/, "$1校区");
}

function parseCourseCell(
  rawCourse: string,
  explicitCode: string
): { code: string; name: string } {
  const trimmed = rawCourse.trim();
  const match = trimmed.match(/^\[([^\]]+)\]\s*(.+)$/);

  if (match) {
    return {
      code: explicitCode || match[1].trim(),
      name: match[2].trim(),
    };
  }

  return {
    code: explicitCode,
    name: trimmed,
  };
}

export function expandWeeks(raw: string): number[] {
  const cleaned = raw.replaceAll("周", "").trim();

  if (!cleaned) {
    return [];
  }

  const parts = cleaned.split(/[,，、;；]+/).filter(Boolean);

  const partParities = parts.map((p) =>
    p.includes("单") ? "odd" : p.includes("双") ? "even" : null
  );

  // Only inherit trailing parity across all-single lists (e.g. "1,2,3,4(单)"), never across mixed ranges like "2,3-9(单)"
  const allSingle = parts.every((p) =>
    /^\d+$/.test(p.replaceAll(/[()（）单双]/g, "").trim())
  );

  const distinctParities = new Set(partParities.filter(Boolean));

  const trailingParity =
    allSingle && distinctParities.size === 1 && partParities.at(-1) !== null
      ? partParities.at(-1)
      : null;

  const weeks = new Set<number>();

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const localParity = partParities[i] ?? trailingParity;
    const stripped = part.replaceAll(/[()（）单双]/g, "").trim();
    const rangeMatch = stripped.match(/^(\d+)\s*[-~—至]\s*(\d+)$/);

    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);

      if (start > 0 && end >= start && end <= 30) {
        for (let w = start; w <= end; w += 1) {
          if (localParity === "odd" && w % 2 === 0) {
            continue;
          }

          if (localParity === "even" && w % 2 === 1) {
            continue;
          }

          weeks.add(w);
        }
      }

      continue;
    }

    const single = Number(stripped);

    if (Number.isInteger(single) && single > 0 && single <= 30) {
      if (localParity === "odd" && single % 2 === 0) {
        continue;
      }

      if (localParity === "even" && single % 2 === 1) {
        continue;
      }

      weeks.add(single);
    }
  }

  return [...weeks].sort((a, b) => a - b);
}

export interface ParsedSession {
  readonly weeksRaw: string;
  readonly weeks: readonly number[];
  readonly weekday: number;
  readonly start: number;
  readonly end: number;
  readonly periodRaw: string;
  readonly place: string;
}

/**
 * 解析 262 预排课表中的「上课时间地点」列，支持：
 * - 单段：`1-8周 一[6-9] 麦工商楼G205(35)`
 * - 多段逗号分隔：`1-16周 一[6-8] 麦一教1108(108),1-16周 二[3-5] 麦一教1108(108)`
 * - 分散周次：`3,4,8,9周 一[6-9] 蛟南区0502(50)`
 * - 单双周：`1-16(单)周 二[1-2] 麦三教3201(60)`
 */
export function parseTimePlaceSessions(rawText: string): ParsedSession[] {
  const normalized = rawText.replaceAll(/\r?\n/g, ",").trim();

  if (!normalized) {
    return [];
  }

  const sessionRegex =
    /((?:\d+(?:\s*[-~—至]\s*\d+)?(?:\([单双]\)|[单双])?(?:\s*,\s*\d+(?:\s*[-~—至]\s*\d+)?(?:\([单双]\)|[单双])?)*)\s*(?:\([单双]\)|[单双])?\s*周?(?:\([单双]\)|[单双])?)\s+([一二三四五六日天])\s*\[(\d+)(?:\s*[-~—至]\s*(\d+))?节?\]\s*([^,，;；]*)/g;

  const sessions: ParsedSession[] = [];

  for (const match of normalized.matchAll(sessionRegex)) {
    const weeksRaw = match[1].replaceAll(/\s+/g, "").replaceAll("周", "");
    const dayChar = match[2];
    const start = Number(match[3]);
    const end = match[4] ? Number(match[4]) : start;
    const place = (match[5] || "").trim();
    const weekday = WEEKDAY_MAP[dayChar] || 0;
    const periodRaw = `${dayChar}[${start === end ? start : `${start}-${end}`}节]`;

    sessions.push({
      weeksRaw,
      weeks: expandWeeks(weeksRaw),
      weekday,
      start,
      end,
      periodRaw,
      place,
    });
  }

  if (sessions.length > 0) {
    return sessions;
  }

  // Handle week-only / untimed entries such as "2-9周 []" or "1-8周 [ ]"
  const untimedMatch = normalized.match(/^(.+?)\s*周?\s*\[\s*\]\s*(.*)$/);

  if (untimedMatch) {
    const weeksRaw = untimedMatch[1]
      .replaceAll(/\s+/g, "")
      .replaceAll("周", "");

    return [
      {
        weeksRaw,
        weeks: expandWeeks(weeksRaw),
        weekday: 0,
        start: 0,
        end: 0,
        periodRaw: "",
        place: untimedMatch[2].trim(),
      },
    ];
  }

  return [];
}

function findHeaderRowAndMap(matrix: unknown[][]): {
  headerRowIndex: number;
  colMap: Partial<Record<HeaderField, number>>;
} | null {
  const maxScan = Math.min(matrix.length, 10);
  const fields = Object.keys(HEADER_ALIASES) as HeaderField[];

  for (let rowIdx = 0; rowIdx < maxScan; rowIdx += 1) {
    const row = matrix[rowIdx];

    if (!Array.isArray(row)) {
      continue;
    }

    const headers = row.map((cell) => cellStr(cell).replaceAll(/\s+/g, ""));
    const colMap: Partial<Record<HeaderField, number>> = {};
    const usedCols = new Set<number>();

    // Pass 1: Exact header matches first so specific columns (e.g. 任课教师 vs 任课教师部门, 合班信息 vs 上课班级名称) never collide
    for (const field of fields) {
      const aliases = HEADER_ALIASES[field] as readonly string[];

      const exactIdx = headers.findIndex(
        (header, idx) =>
          header && !usedCols.has(idx) && aliases.includes(header)
      );

      if (exactIdx !== -1) {
        colMap[field] = exactIdx;
        usedCols.add(exactIdx);
      }
    }

    // Pass 2: Substring fallback only for unmatched fields on unclaimed columns
    for (const field of fields) {
      if (colMap[field] !== undefined) {
        continue;
      }

      const aliases = HEADER_ALIASES[field] as readonly string[];

      const fuzzyIdx = headers.findIndex(
        (header, idx) =>
          header &&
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
}

function buildClassIndex(schedule: readonly ScheduleRow[]): ClassEntry[] {
  const counts = new Map<string, number>();

  for (const row of schedule) {
    const rawAdmin = String(row.adminClass || "").trim();

    if (!rawAdmin) {
      continue;
    }

    const tokens = rawAdmin
      .split(/[,，;；、\s]+/)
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
    );
}

export function parseWorkbookToDataset(
  XLSX: typeof import("xlsx"),
  buffer: ArrayBuffer,
  fileName: string
): CourseDataset {
  const workbook = XLSX.read(buffer, { type: "array" });

  if (!workbook.SheetNames.length) {
    throw new Error("Excel 文件中没有任何工作表");
  }

  let selectedMatrix: unknown[][] | null = null;

  let detected: {
    headerRowIndex: number;
    colMap: Partial<Record<HeaderField, number>>;
  } | null = null;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];

    if (!sheet) {
      continue;
    }

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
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

  const get = (row: unknown[], field: HeaderField): string => {
    const idx = colMap[field];

    return idx === undefined ? "" : cellStr(row[idx]);
  };

  const schedule: ScheduleRow[] = [];
  let rowIdCounter = 1;

  for (let i = headerRowIndex + 1; i < selectedMatrix.length; i += 1) {
    const rawRow = selectedMatrix[i];

    if (!Array.isArray(rawRow)) {
      continue;
    }

    const rawCourse = get(rawRow, "course") || get(rawRow, "name");
    const explicitCode = get(rawRow, "code");
    const { code, name } = parseCourseCell(rawCourse, explicitCode);

    if (!name) {
      continue;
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

    const offerKey = `${code || name}|${classGroup || classCode || i}|${teacher || "t"}`;
    const timePlaceRaw = get(rawRow, "timePlace");

    const parsedSessions = timePlaceRaw
      ? parseTimePlaceSessions(timePlaceRaw)
      : [];

    const fallbackSessions: ParsedSession[] = parsedSessions.length
      ? parsedSessions
      : [
          {
            weeksRaw: get(rawRow, "weeksRaw"),
            weeks: expandWeeks(get(rawRow, "weeksRaw")),
            weekday: 0,
            start: 0,
            end: 0,
            periodRaw: get(rawRow, "periodRaw"),
            place: get(rawRow, "place"),
          },
        ];

    for (const session of fallbackSessions) {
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

      schedule.push({
        id: rowIdCounter++,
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
      });
    }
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
      label: fileName.replace(/\.(xlsx?|csv)$/i, ""),
      source: "local-excel",
      updatedAt: new Date().toISOString(),
      fileName,
    },
  };
}

const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;

function decodeCsvText(buffer: ArrayBuffer): string {
  const utf8 = new TextDecoder("utf-8").decode(buffer).replace(/^\uFEFF/, "");

  if (!utf8.includes("\uFFFD")) {
    return utf8;
  }

  try {
    return new TextDecoder("gbk").decode(buffer).replace(/^\uFEFF/, "");
  } catch {
    return utf8;
  }
}

export async function parseUploadedFile(
  file: File
): Promise<Result<CourseDataset, ExcelParseError>> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return err({
      kind: "ExcelParseError",
      message: "文件超过 30 MB 上限，请确认是否选对了排课表",
    });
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
      });
    }

    let rawJson: unknown;

    try {
      rawJson = JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "JSON 格式无效，无法解析",
        cause: error,
      });
    }

    const parsed = CourseDatasetSchema.safeParse(rawJson);

    if (!parsed.success) {
      return err({
        kind: "ExcelParseError",
        message: "JSON 数据结构不符合课表 Schema 要求",
        cause: parsed.error,
      });
    }

    const decoded = parsed.data;

    return ok({
      ...decoded,
      meta: {
        label: decoded.meta?.label || file.name.replace(/\.json$/i, ""),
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
      });
    }

    let XLSX: typeof import("xlsx");

    try {
      XLSX = await import("xlsx");
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "加载 Excel 解析引擎失败",
        cause: error,
      });
    }

    try {
      if (lowerName.endsWith(".csv")) {
        const text = decodeCsvText(buffer);
        const csvWb = XLSX.read(text, { type: "string", raw: true });

        const out = XLSX.write(csvWb, {
          type: "array",
          bookType: "xlsx",
        }) as ArrayBuffer;

        return ok(parseWorkbookToDataset(XLSX, out, file.name));
      }

      return ok(parseWorkbookToDataset(XLSX, buffer, file.name));
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: error instanceof Error ? error.message : "解析 Excel 课表失败",
        cause: error,
      });
    }
  }

  return err({
    kind: "ExcelParseError",
    message: "仅支持导入 .xls / .xlsx / .csv 排课表或标准 .json 课表文件",
  });
}

export function compactDataset(dataset: CourseDataset): CourseDataset {
  return {
    ...dataset,
    schedule: dataset.schedule.map(({ searchText: _s, classText, ...rest }) =>
      classText === undefined || classText === (rest.adminClass ?? "")
        ? rest
        : { ...rest, classText }
    ),
    generalCourses: dataset.generalCourses.map(
      ({ searchText: _s, ...rest }) => rest
    ),
  };
}

export function exportDatasetToJsonFile(dataset: CourseDataset) {
  const safeLabel = (dataset.meta?.label || "courses-export").replaceAll(
    /[\\/:*?"<>|\s]+/g,
    "_"
  );

  const cleanPayload: CourseDataset = compactDataset({
    ...dataset,
    meta: {
      label: dataset.meta?.label || "courses-export",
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

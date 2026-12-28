import { EQUIVALENT_COURSE_PAIRS } from "../constants";
import type { CandidateItem, CourseOffering, ScheduleRow } from "../types";
import { isMinorCourseRow, isPeRow, stripCourseTagFlags } from "./rows";

const FIRST_CLASS_TOKEN_RE = /^(?<token>[^\s,，;；]+)/u;

/**
 * 构建附件 5 等价互斥课程映射（code -> 对方课程名）。
 * - `requireBothPicked = false`（目录预警）：只要已选 A，则给未选的 B 标记对端名 A；
 * - `requireBothPicked = true`（已选核对）：仅当 A 与 B 同时已选时，互标为重复课。
 */
export const buildEquivalentDupMap = (
  offers: readonly Pick<CourseOffering, "code" | "name">[],
  requireBothPicked = false
) => {
  const dupMap = new Map<string, string>();

  if (!offers.length) {
    return dupMap;
  }

  const byCode = new Map<string, string>();

  for (const o of offers) {
    const c = o.code.trim();

    if (c && !byCode.has(c)) {
      byCode.set(c, o.name);
    }
  }

  for (const [a, b] of EQUIVALENT_COURSE_PAIRS) {
    const nameA = byCode.get(a);
    const nameB = byCode.get(b);

    if (requireBothPicked) {
      if (nameA !== undefined && nameB !== undefined) {
        if (!dupMap.has(b)) {
          dupMap.set(b, nameA);
        }

        if (!dupMap.has(a)) {
          dupMap.set(a, nameB);
        }
      }
    } else {
      if (nameA !== undefined && !dupMap.has(b)) {
        dupMap.set(b, nameA);
      }

      if (nameB !== undefined && !dupMap.has(a)) {
        dupMap.set(a, nameB);
      }
    }
  }

  return dupMap;
};

export const rowOptionLabel = (
  row: Pick<
    ScheduleRow,
    "category" | "unit" | "name" | "className" | "classText" | "adminClass" | "classGroup"
  >
) => {
  if (isMinorCourseRow(row)) {
    return "辅修班";
  }

  if (!isPeRow(row)) {
    return "";
  }

  const className = stripCourseTagFlags(row.className);

  if (className && !className.includes("辅修")) {
    return className;
  }

  const text = stripCourseTagFlags(row.classText);
  const match = FIRST_CLASS_TOKEN_RE.exec(text);

  return match?.groups?.token ?? "";
};

export const optionLabel = (
  offering: Pick<CourseOffering, "name">,
  rows: readonly ScheduleRow[]
) => {
  if (rows.length > 0 && rows.every((r) => isMinorCourseRow(r))) {
    return "辅修班";
  }

  const firstClassName = stripCourseTagFlags(rows[0]?.className);

  if (offering.name.includes("体育")) {
    if (firstClassName) {
      return firstClassName;
    }

    const text = stripCourseTagFlags(rows[0]?.classText);
    const match = FIRST_CLASS_TOKEN_RE.exec(text);

    return match?.groups?.token ?? "体育项目";
  }

  return "";
};

export const examLabel = (item: Pick<CandidateItem, "exam" | "category" | "online">) => {
  const text = item.exam === "" ? item.category : item.exam;

  if (text.includes("考试")) {
    return "考试";
  }

  if (text.includes("考查") || text.includes("考察")) {
    return "考查";
  }

  if (item.online) {
    return "";
  }

  return item.exam;
};

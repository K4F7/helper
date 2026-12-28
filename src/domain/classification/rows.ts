import { baseMajorName, parseClassMeta, splitClassTokens } from "../classMatch";
import { SEMESTER_CONFIG } from "../semesterConfig";
import type { ScheduleRow } from "../types";
import { isExternalOnlineCode, isFreshmanNationalSecurityCode, isSchoolMoocCode } from "./codes";

const PE_CATEGORY_RE = /体育课?\/必修课|公共课\/体育|模块六:艺术与体育/u;
const PE_NAME_RE = /体育\d*$/u;
const COURSE_TAG_FLAGS_RE = /(?:辅修|主干|思政)\+/gu;
const CLASS_TOKEN_COUNT_SPLIT_RE = /[,;\s，；]+/u;
const THREE_DIGITS_RE = /\d{3}/u;
const ONLINE_TEXT_RE = /MOOC|慕课|网课|网络课程|线上|在线/u;

export const stripCourseTagFlags = (text: string | undefined) =>
  (text ?? "").replaceAll(COURSE_TAG_FLAGS_RE, "").trim();

export const isMinorTextRow = (
  row: Partial<
    Pick<
      ScheduleRow,
      | "category"
      | "className"
      | "classGroup"
      | "mainClass"
      | "groupName"
      | "adminClass"
      | "classText"
    >
  >
) => {
  const text = stripCourseTagFlags(
    [
      row.category,
      row.className,
      row.classGroup,
      row.mainClass,
      row.groupName,
      row.adminClass,
      row.classText,
    ]
      .map((x) => x ?? "")
      .join(" ")
  );

  return text.includes("辅修");
};

export const isMajorElectiveRow = (row: Pick<ScheduleRow, "category" | "block">) => {
  const cat = row.category;

  return (
    cat.includes("专业方向") ||
    cat.includes("学科开放") ||
    cat.includes("专业限选") ||
    cat.includes("专业选修") ||
    (cat.includes("专业教育课") && cat.includes("选修")) ||
    row.block === "专业方向选修课" ||
    row.block === "学科开放选修课"
  );
};

export const isPublicForeignLangElectiveRow = (row: Pick<ScheduleRow, "category" | "block">) => {
  const cat = row.category;

  return (
    row.block === "公共外语选修课" ||
    (cat.includes("公共外语") && (cat.includes("选修") || cat.includes("任选")))
  );
};

/** 第二轮面向本校区全体开放的线下通识任选课（无培养方案年份前缀的「公共课/任选课」，不含 15/16 网课） */
export const isOpenGeneralElectiveRow = (row: Pick<ScheduleRow, "code" | "category">) => {
  if (isSchoolMoocCode(row.code) || isExternalOnlineCode(row.code)) {
    return false;
  }

  return row.category.trim() === "公共课/任选课";
};

/**
 * 识别原表中漏填「辅修班」的跨专业辅修必修课（如法学院周末 15~42 个跨专业合班的民法总论/刑法总论/刑事诉讼法）：
 * 属于专业教育必修课、合班跨 >12 班且涵盖 ≥3 个不同专业时，视为辅修合班课排除。
 */
export const isCrossMajorMinorRequiredRow = (
  row: Pick<ScheduleRow, "category" | "adminClass" | "classText" | "unit">,
  _activeMajor?: string
) => {
  const cat = row.category;

  if (
    !cat.includes("专业教育课") ||
    !cat.includes("必修") ||
    cat.includes("选修") ||
    cat.includes("任选")
  ) {
    return false;
  }

  const classSrc =
    row.adminClass !== undefined && row.adminClass !== "" ? row.adminClass : row.classText;

  const tokens = splitClassTokens(classSrc);

  if (tokens.length <= 12) {
    return false;
  }

  const majors = new Set<string>();

  for (const tok of tokens) {
    const base = baseMajorName(parseClassMeta(tok).major);

    if (base) {
      majors.add(base);
    }
  }

  return majors.size >= 3;
};

export const isPeRow = (row: Pick<ScheduleRow, "category" | "unit" | "name">) => {
  const cat = row.category;
  const unit = row.unit ?? "";
  const { name } = row;

  if (PE_CATEGORY_RE.test(cat)) {
    return true;
  }

  if (unit.includes("体育学院") && PE_NAME_RE.test(name.trim())) {
    return true;
  }

  return false;
};

export const isRequiredCourse = (row: Pick<ScheduleRow, "category">) => {
  const cat = row.category;

  return cat.includes("必修") && !cat.includes("选修") && !cat.includes("任选");
};

export const classTokenCount = (text: string | undefined) =>
  (text ?? "")
    .split(CLASS_TOKEN_COUNT_SPLIT_RE)
    .map((x) => x.trim())
    .filter((x) => THREE_DIGITS_RE.test(x)).length;

export const isRequiredAutoCourse = (row: ScheduleRow) => {
  const isYukePe = isPeRow(row) && row.code.trim().startsWith("00");

  if (
    !isRequiredCourse(row) ||
    (isPeRow(row) && !isYukePe) ||
    isMinorTextRow(row) ||
    isFreshmanNationalSecurityCode(row.code)
  ) {
    return false;
  }

  const count = classTokenCount(row.classText);

  return count === 0 || count <= 12;
};

export const isOnlineRows = (rows: readonly ScheduleRow[]) => {
  if (!rows.length) {
    return false;
  }

  const text = rows
    .map((r) => [r.name, r.category, r.method, r.classText, r.place].join(" "))
    .join(" ");

  return ONLINE_TEXT_RE.test(text);
};

export const hasTimedRows = (rows: readonly ScheduleRow[]) =>
  rows.some(
    (r) =>
      Number.isFinite(r.weekday) &&
      r.weekday > 0 &&
      Number.isFinite(r.start) &&
      r.start > 0 &&
      Number.isFinite(r.end) &&
      r.end > 0
  );

/** 判断排课行是否具有真实线下物理校区出席（排除网课、线上国安及无时间无教室的实践/指导占位行） */
export const isPhysicalCampusRow = (r: ScheduleRow) => {
  if (!r.campus.trim()) {
    return false;
  }

  if (
    isSchoolMoocCode(r.code) ||
    isExternalOnlineCode(r.code) ||
    r.code.trim() === SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode ||
    isOnlineRows([r])
  ) {
    return false;
  }

  return (r.weekday >= 1 && r.weekday <= 7 && r.start > 0 && r.end > 0) || Boolean(r.place.trim());
};

/** 判断排课行是否属于辅修班（显式标注「辅修」或漏标的大合班跨专业辅修必修课） */
export const isMinorCourseRow = (
  row: Pick<
    ScheduleRow,
    "category" | "className" | "classText" | "adminClass" | "classGroup" | "unit"
  >
) => isMinorTextRow(row) || isCrossMajorMinorRequiredRow(row);

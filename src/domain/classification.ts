import { baseMajorName, parseClassMeta, splitClassTokens } from "./classMatch";
import {
  EQUIVALENT_COURSE_PAIRS,
  FIXED_ELECTIVE_MODULE_TARGET_CREDIT,
  MAJOR_CHOICE_BLOCKS,
  OPEN_CHOICE_BLOCKS,
} from "./constants";
import { SEMESTER_CONFIG } from "./semesterConfig";
import type {
  CandidateItem,
  CourseOffering,
  GeneralCourse,
  ScheduleRow,
} from "./types";

export const FRESHMAN_NATIONAL_SECURITY_CODES: ReadonlySet<string> = new Set([
  SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode,
  SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode,
]);

export const FRESHMAN_PRESET_PE_CODE = SEMESTER_CONFIG.freshman.presetPeCode;

export function isFreshmanNationalSecurityCode(
  code: string | undefined
): boolean {
  return FRESHMAN_NATIONAL_SECURITY_CODES.has(String(code || "").trim());
}

export function isFreshmanPresetPeCode(code: string | undefined): boolean {
  return String(code || "").trim() === FRESHMAN_PRESET_PE_CODE;
}

export function isSchoolMoocCode(code: string | undefined): boolean {
  return String(code || "")
    .trim()
    .startsWith("15");
}

export function isExternalOnlineCode(code: string | undefined): boolean {
  return String(code || "")
    .trim()
    .startsWith("16");
}

export type ExternalOnlinePlatform = "erya" | "zhihuishu" | "";

export function externalPlatformOf(
  code: string | undefined,
  name: string | undefined
): ExternalOnlinePlatform {
  if (!isExternalOnlineCode(code)) {
    return "";
  }

  const text = String(name || "");

  if (text.includes("尔雅")) {
    return "erya";
  }

  if (text.includes("智慧树")) {
    return "zhihuishu";
  }

  return "";
}

export function stripOnlinePlatformSuffix(name: string): string {
  return String(name || "")
    .replace(/\s*[（(]\s*(?:超星)?(?:尔雅|智慧树)网络课程\s*[)）]\s*$/u, "")
    .trim();
}

export const GENERAL_MODULE_OPTIONS: readonly {
  readonly block: string;
  readonly short: string;
}[] = [
  { block: "历史、政治与社会选修", short: "历史政治" },
  { block: "哲学、思维与语言选修", short: "哲学语言" },
  { block: "科学、技术与方法选修", short: "科学技术" },
  { block: "美育选修", short: "美育" },
];

export interface ElectiveDimensionOption {
  readonly block: string;
  readonly short: string;
  readonly group: "major" | "general";
  readonly toggleable?: boolean;
  readonly fixedTarget?: number;
}

/** 7 个培养方案选修凑分维度（专业选修 + 6 个可标记已修满的小体量模块：学科开放、公共外语与通识四模块，其中后 5 项固定各 2 分） */
export const ELECTIVE_DIMENSION_OPTIONS: readonly ElectiveDimensionOption[] = [
  { block: "专业方向选修课", short: "专业选修", group: "major" },
  {
    block: "学科开放选修课",
    short: "学科开放",
    group: "major",
    toggleable: true,
  },
  {
    block: "公共外语选修课",
    short: "公共外语",
    group: "major",
    toggleable: true,
    fixedTarget: FIXED_ELECTIVE_MODULE_TARGET_CREDIT,
  },
  ...GENERAL_MODULE_OPTIONS.map((item): ElectiveDimensionOption => ({
    ...item,
    group: "general",
    toggleable: true,
    fixedTarget: FIXED_ELECTIVE_MODULE_TARGET_CREDIT,
  })),
];

/** 第一轮「培养方案课」顶部维度筛选胶囊（仅渲染本班实际有课的项） */
export const ROUND1_DIMENSION_OPTIONS: readonly {
  readonly block: string;
  readonly short: string;
}[] = [
  ...ELECTIVE_DIMENSION_OPTIONS.flatMap((d) =>
    d.group === "major" ? [{ block: d.block, short: d.short }] : []
  ),
  { block: "体育", short: "体育" },
  { block: "必修课", short: "必修" },
];

const DIMENSION_SHORT_MAP = new Map<string, string>([
  ...ELECTIVE_DIMENSION_OPTIONS.map((item): [string, string] => [
    item.block,
    item.short,
  ]),
  ["公共任选课", "公共任选"],
]);

export function dimensionShortLabel(block: string | undefined): string {
  return DIMENSION_SHORT_MAP.get(String(block || "").trim()) || "";
}

export function isMajorElectiveRow(
  row: Pick<ScheduleRow, "category" | "block">
): boolean {
  const cat = String(row.category || "");

  return (
    cat.includes("专业方向") ||
    cat.includes("学科开放") ||
    cat.includes("专业限选") ||
    cat.includes("专业选修") ||
    (cat.includes("专业教育课") && cat.includes("选修")) ||
    row.block === "专业方向选修课" ||
    row.block === "学科开放选修课"
  );
}

export function isPublicForeignLangElectiveRow(
  row: Pick<ScheduleRow, "category" | "block">
): boolean {
  const cat = String(row.category || "");

  return (
    row.block === "公共外语选修课" ||
    (cat.includes("公共外语") && (cat.includes("选修") || cat.includes("任选")))
  );
}

/** 第二轮面向本校区全体开放的线下通识任选课（无培养方案年份前缀的「公共课/任选课」，不含 15/16 网课） */
export function isOpenGeneralElectiveRow(
  row: Pick<ScheduleRow, "code" | "category">
): boolean {
  if (isSchoolMoocCode(row.code) || isExternalOnlineCode(row.code)) {
    return false;
  }

  return String(row.category || "").trim() === "公共课/任选课";
}

/**
 * 识别原表中漏填「辅修班」的跨专业辅修必修课（如法学院周末 15~42 个跨专业合班的民法总论/刑法总论/刑事诉讼法）：
 * 属于专业教育必修课、合班跨 >12 班且涵盖 ≥3 个不同专业时，视为辅修合班课排除。
 */
export function isCrossMajorMinorRequiredRow(
  row: Pick<ScheduleRow, "category" | "adminClass" | "classText" | "unit">,
  _activeMajor?: string
): boolean {
  const cat = String(row.category || "");

  if (
    !cat.includes("专业教育课") ||
    !cat.includes("必修") ||
    cat.includes("选修") ||
    cat.includes("任选")
  ) {
    return false;
  }

  const tokens = splitClassTokens(row.adminClass || row.classText);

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
}

export function isPeRow(
  row: Pick<ScheduleRow, "category" | "unit" | "name">
): boolean {
  const cat = String(row.category || "");
  const unit = String(row.unit || "");
  const name = String(row.name || "");

  if (/体育(课)?\/必修课|公共课\/体育|模块六:艺术与体育/.test(cat)) {
    return true;
  }

  if (unit.includes("体育学院") && /体育\d*$/.test(name.trim())) {
    return true;
  }

  return false;
}

export function inferRowType(
  row: Pick<ScheduleRow, "category" | "block" | "name" | "unit" | "className">
): string {
  if (isMinorTextRow(row)) {
    return "minor";
  }

  if (isPeRow(row)) {
    return "pe";
  }

  const cat = String(row.category || "");

  if (cat.includes("思想政治") || cat.includes("国情教育")) {
    return "politics";
  }

  if (cat.includes("公共外语") || cat.includes("语言与文化")) {
    return "language";
  }

  if (cat.includes("通识")) {
    return "general";
  }

  if (cat.includes("必修课") && !cat.includes("选修")) {
    return "major";
  }

  if (cat.includes("选修") || cat.includes("任选") || cat.includes("限选")) {
    return "elective";
  }

  if (cat.includes("公共课")) {
    return "public";
  }

  return "other";
}

export function rowBlock(
  row: Pick<
    ScheduleRow,
    "category" | "block" | "name" | "classText" | "unit" | "className"
  > & {
    readonly code?: string;
  }
): string {
  const cat = String(row.category || "");
  const block = String(row.block || "");
  const text = `${row.name || ""}${cat}${row.classText || ""}`;

  if (isPeRow(row)) {
    return "体育";
  }

  if (isFreshmanNationalSecurityCode(row.code)) {
    return "必修课";
  }

  if (
    cat.includes("公共外语") &&
    (cat.includes("选修") || cat.includes("任选"))
  ) {
    return "公共外语选修课";
  }

  if (cat.includes("学科开放") && cat.includes("选修")) {
    return "学科开放选修课";
  }

  if (
    (cat.includes("专业方向") &&
      (cat.includes("选修") || cat.includes("产教融合"))) ||
    cat.includes("专业限选") ||
    cat.includes("专业选修") ||
    (cat.includes("专业必修课") && cat.includes("选修"))
  ) {
    return "专业方向选修课";
  }

  if (cat.includes("必修课") && !cat.includes("选修课")) {
    return "必修课";
  }

  if (/MOOC|慕课/.test(text) && block && block !== "其他") {
    return block;
  }

  if (block && block !== "其他") {
    return block;
  }

  if (cat.includes("美育") || cat.includes("艺术与审美")) {
    return "美育选修";
  }

  if (
    cat.includes("科学") ||
    cat.includes("技术") ||
    cat.includes("数学与科技")
  ) {
    return "科学、技术与方法选修";
  }

  if (cat.includes("历史") || cat.includes("政治") || cat.includes("社会")) {
    return "历史、政治与社会选修";
  }

  if (cat.includes("哲学") || cat.includes("思维") || cat.includes("语言")) {
    return "哲学、思维与语言选修";
  }

  if (
    cat.includes("公共课/任选课") ||
    (cat.includes("公共课") && cat.includes("任选"))
  ) {
    return "公共任选课";
  }

  return "其他课程";
}

export function normalizeBlocks(list: readonly string[]): string[] {
  const out: string[] = [];

  for (const block of list) {
    if (block && block !== "其他" && !out.includes(block)) {
      out.push(block);
    }
  }

  if (!out.includes("体育")) {
    out.push("体育");
  }

  if (!out.includes("其他课程")) {
    out.push("其他课程");
  }

  return out;
}

export function generalBlock(
  course: Pick<GeneralCourse, "block" | "module">
): string {
  const block = String(course.block || "").trim();

  if (block && block !== "其他") {
    return block;
  }

  const moduleName = String(course.module || "");

  if (moduleName.includes("美育")) {
    return "美育选修";
  }

  if (moduleName.includes("科学") || moduleName.includes("技术")) {
    return "科学、技术与方法选修";
  }

  if (
    moduleName.includes("历史") ||
    moduleName.includes("政治") ||
    moduleName.includes("社会")
  ) {
    return "历史、政治与社会选修";
  }

  if (
    moduleName.includes("哲学") ||
    moduleName.includes("思维") ||
    moduleName.includes("语言")
  ) {
    return "哲学、思维与语言选修";
  }

  return "其他课程";
}

export function blockTitle(block: string): string {
  return block === "其他" ? "其他课程" : block;
}

export function isRequiredCourse(row: Pick<ScheduleRow, "category">): boolean {
  const cat = String(row.category || "");

  return cat.includes("必修") && !cat.includes("选修") && !cat.includes("任选");
}

export function stripCourseTagFlags(text: string | undefined): string {
  return String(text || "")
    .replaceAll(/(?:辅修|主干|思政)\+/g, "")
    .trim();
}

export function isMinorTextRow(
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
): boolean {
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
      .map((x) => String(x || ""))
      .join(" ")
  );

  return text.includes("辅修");
}

export function classTokenCount(text: string | undefined): number {
  return String(text || "")
    .split(/[,;\s，；]+/)
    .map((x) => x.trim())
    .filter((x) => /\d{3}/.test(x)).length;
}

export function isRequiredAutoCourse(row: ScheduleRow): boolean {
  const isYukePe =
    isPeRow(row) &&
    String(row.code || "")
      .trim()
      .startsWith("00");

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
}

export type BlockScopeMode = "open" | "major" | "class";

function blockScopeMode(block: string): BlockScopeMode {
  if (OPEN_CHOICE_BLOCKS.has(block)) {
    return "open";
  }

  if (MAJOR_CHOICE_BLOCKS.has(block)) {
    return "major";
  }

  return "class";
}

export function blockUsesClassScope(block: string): boolean {
  return blockScopeMode(block) === "class";
}

export function isOnlineRows(rows: readonly ScheduleRow[]): boolean {
  if (!rows.length) {
    return false;
  }

  const text = rows
    .map((r) => [r.name, r.category, r.method, r.classText, r.place].join(" "))
    .join(" ");

  return /MOOC|慕课|网课|网络课程|线上|在线/.test(text);
}

export function hasTimedRows(rows: readonly ScheduleRow[]): boolean {
  return rows.some(
    (r) => Number(r.weekday) > 0 && Number(r.start) > 0 && Number(r.end) > 0
  );
}

/** 判断排课行是否具有真实线下物理校区出席（排除网课、线上国安及无时间无教室的实践/指导占位行） */
export function isPhysicalCampusRow(r: ScheduleRow): boolean {
  if (!r.campus?.trim()) {
    return false;
  }

  if (
    isSchoolMoocCode(r.code) ||
    isExternalOnlineCode(r.code) ||
    String(r.code || "").trim() ===
      SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode ||
    isOnlineRows([r])
  ) {
    return false;
  }

  return (
    (r.weekday >= 1 && r.weekday <= 7 && r.start > 0 && r.end > 0) ||
    Boolean(r.place?.trim())
  );
}

/** 判断排课行是否属于辅修班（显式标注「辅修」或漏标的大合班跨专业辅修必修课） */
export function isMinorCourseRow(
  row: Pick<
    ScheduleRow,
    | "category"
    | "className"
    | "classText"
    | "adminClass"
    | "classGroup"
    | "unit"
  >
): boolean {
  return isMinorTextRow(row) || isCrossMajorMinorRequiredRow(row);
}

/**
 * 构建附件 5 等价互斥课程映射（code -> 对方课程名）。
 * - `requireBothPicked = false`（目录预警）：只要已选 A，则给未选的 B 标记对端名 A；
 * - `requireBothPicked = true`（已选核对）：仅当 A 与 B 同时已选时，互标为重复课。
 */
export function buildEquivalentDupMap(
  offers: readonly Pick<CourseOffering, "code" | "name">[],
  requireBothPicked = false
): Map<string, string> {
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
      if (nameA && nameB) {
        if (!dupMap.has(b)) {
          dupMap.set(b, nameA);
        }

        if (!dupMap.has(a)) {
          dupMap.set(a, nameB);
        }
      }
    } else {
      if (nameA && !dupMap.has(b)) {
        dupMap.set(b, nameA);
      }

      if (nameB && !dupMap.has(a)) {
        dupMap.set(a, nameB);
      }
    }
  }

  return dupMap;
}

export function rowOptionLabel(
  row: Pick<
    ScheduleRow,
    | "category"
    | "unit"
    | "name"
    | "className"
    | "classText"
    | "adminClass"
    | "classGroup"
  >
): string {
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
  const match = text.match(/^([^\s,，;；]+)/);

  return match ? match[1] : "";
}

export function optionLabel(
  offering: Pick<CourseOffering, "name">,
  rows: readonly ScheduleRow[]
): string {
  if (rows.length > 0 && rows.every((r) => isMinorCourseRow(r))) {
    return "辅修班";
  }

  const firstClassName = stripCourseTagFlags(rows[0]?.className);

  if (String(offering.name || "").includes("体育")) {
    if (firstClassName) {
      return firstClassName;
    }

    const text = stripCourseTagFlags(rows[0]?.classText);
    const match = text.match(/^([^\s,，;；]+)/);

    return match ? match[1] : "体育项目";
  }

  return "";
}

export function examLabel(
  item: Pick<CandidateItem, "exam" | "category" | "online">
): string {
  const text = String(item.exam || item.category || "");

  if (text.includes("考试")) {
    return "考试";
  }

  if (text.includes("考查") || text.includes("考察")) {
    return "考查";
  }

  if (item.online) {
    return "";
  }

  return String(item.exam || "");
}

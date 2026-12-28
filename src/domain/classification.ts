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

export const isFreshmanNationalSecurityCode = (code: string | undefined) =>
  FRESHMAN_NATIONAL_SECURITY_CODES.has((code ?? "").trim());

export const isFreshmanPresetPeCode = (code: string | undefined) =>
  (code ?? "").trim() === FRESHMAN_PRESET_PE_CODE;

export const isSchoolMoocCode = (code: string | undefined) =>
  (code ?? "").trim().startsWith("15");

export const isExternalOnlineCode = (code: string | undefined) =>
  (code ?? "").trim().startsWith("16");

export type ExternalOnlinePlatform = "erya" | "zhihuishu" | "";

export const externalPlatformOf = (
  code: string | undefined,
  name: string | undefined
) => {
  if (!isExternalOnlineCode(code)) {
    return "" as const;
  }

  const text = name ?? "";

  if (text.includes("尔雅")) {
    return "erya" as const;
  }

  if (text.includes("智慧树")) {
    return "zhihuishu" as const;
  }

  return "" as const;
};

export const stripOnlinePlatformSuffix = (name: string) =>
  name
    .replace(/\s*[（(]\s*(?:超星)?(?:尔雅|智慧树)网络课程\s*[)）]\s*$/u, "")
    .trim();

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
  ...GENERAL_MODULE_OPTIONS.map((item) => ({
    ...item,
    group: "general" as const,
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

const DIMENSION_SHORT_ENTRIES: [string, string][] =
  ELECTIVE_DIMENSION_OPTIONS.map((item) => [item.block, item.short]);

DIMENSION_SHORT_ENTRIES.push(["公共任选课", "公共任选"]);

const DIMENSION_SHORT_MAP = new Map<string, string>(DIMENSION_SHORT_ENTRIES);

const PE_CATEGORY_RE = /体育课?\/必修课|公共课\/体育|模块六:艺术与体育/u;
const PE_NAME_RE = /体育\d*$/u;
const MOOC_TEXT_RE = /MOOC|慕课/u;
const COURSE_TAG_FLAGS_RE = /(?:辅修|主干|思政)\+/gu;
const CLASS_TOKEN_COUNT_SPLIT_RE = /[,;\s，；]+/u;
const THREE_DIGITS_RE = /\d{3}/u;
const ONLINE_TEXT_RE = /MOOC|慕课|网课|网络课程|线上|在线/u;
const FIRST_CLASS_TOKEN_RE = /^(?<token>[^\s,，;；]+)/u;

const GENERAL_CATEGORY_BLOCKS = [
  { keywords: ["美育", "艺术与审美"], block: "美育选修" },
  { keywords: ["科学", "技术", "数学与科技"], block: "科学、技术与方法选修" },
  { keywords: ["历史", "政治", "社会"], block: "历史、政治与社会选修" },
  { keywords: ["哲学", "思维", "语言"], block: "哲学、思维与语言选修" },
] as const;

const matchBlockByKeywords = (
  text: string,
  rules: readonly {
    readonly keywords: readonly string[];
    readonly block: string;
  }[]
) => {
  for (const rule of rules) {
    if (rule.keywords.some((kw) => text.includes(kw))) {
      return rule.block;
    }
  }

  return null;
};

const matchMajorBlockFromCategory = (cat: string) => {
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

  return null;
};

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

export const dimensionShortLabel = (block: string | undefined) =>
  DIMENSION_SHORT_MAP.get((block ?? "").trim()) ?? "";

export const isMajorElectiveRow = (
  row: Pick<ScheduleRow, "category" | "block">
) => {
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

export const isPublicForeignLangElectiveRow = (
  row: Pick<ScheduleRow, "category" | "block">
) => {
  const cat = row.category;

  return (
    row.block === "公共外语选修课" ||
    (cat.includes("公共外语") && (cat.includes("选修") || cat.includes("任选")))
  );
};

/** 第二轮面向本校区全体开放的线下通识任选课（无培养方案年份前缀的「公共课/任选课」，不含 15/16 网课） */
export const isOpenGeneralElectiveRow = (
  row: Pick<ScheduleRow, "code" | "category">
) => {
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
    row.adminClass !== undefined && row.adminClass !== ""
      ? row.adminClass
      : row.classText;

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

export const isPeRow = (
  row: Pick<ScheduleRow, "category" | "unit" | "name">
) => {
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

export const inferRowType = (
  row: Pick<ScheduleRow, "category" | "block" | "name" | "unit" | "className">
) => {
  if (isMinorTextRow(row)) {
    return "minor";
  }

  if (isPeRow(row)) {
    return "pe";
  }

  const cat = row.category;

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
};

export const rowBlock = (
  row: Pick<
    ScheduleRow,
    "category" | "block" | "name" | "classText" | "unit" | "className"
  > & {
    readonly code?: string;
  }
) => {
  const cat = row.category;
  const { block } = row;
  const text = `${row.name}${cat}${row.classText ?? ""}`;

  if (isPeRow(row)) {
    return "体育";
  }

  if (isFreshmanNationalSecurityCode(row.code)) {
    return "必修课";
  }

  const majorBlock = matchMajorBlockFromCategory(cat);

  if (majorBlock !== null) {
    return majorBlock;
  }

  if (MOOC_TEXT_RE.test(text) && block && block !== "其他") {
    return block;
  }

  if (block && block !== "其他") {
    return block;
  }

  const generalMatch = matchBlockByKeywords(cat, GENERAL_CATEGORY_BLOCKS);

  if (generalMatch !== null) {
    return generalMatch;
  }

  if (
    cat.includes("公共课/任选课") ||
    (cat.includes("公共课") && cat.includes("任选"))
  ) {
    return "公共任选课";
  }

  return "其他课程";
};

export const normalizeBlocks = (list: readonly string[]) => {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const block of list) {
    if (block && block !== "其他" && !seen.has(block)) {
      seen.add(block);
      out.push(block);
    }
  }

  if (!seen.has("体育")) {
    out.push("体育");
  }

  if (!seen.has("其他课程")) {
    out.push("其他课程");
  }

  return out;
};

export const generalBlock = (
  course: Pick<GeneralCourse, "block" | "module">
) => {
  const block = course.block.trim();

  if (block && block !== "其他") {
    return block;
  }

  const moduleName = course.module ?? "";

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
};

export const blockTitle = (block: string) =>
  block === "其他" ? "其他课程" : block;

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

export type BlockScopeMode = "open" | "major" | "class";

const blockScopeMode = (block: string) => {
  if (OPEN_CHOICE_BLOCKS.has(block)) {
    return "open" as const;
  }

  if (MAJOR_CHOICE_BLOCKS.has(block)) {
    return "major" as const;
  }

  return "class" as const;
};

export const blockUsesClassScope = (block: string) =>
  blockScopeMode(block) === "class";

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

  return (
    (r.weekday >= 1 && r.weekday <= 7 && r.start > 0 && r.end > 0) ||
    Boolean(r.place.trim())
  );
};

/** 判断排课行是否属于辅修班（显式标注「辅修」或漏标的大合班跨专业辅修必修课） */
export const isMinorCourseRow = (
  row: Pick<
    ScheduleRow,
    | "category"
    | "className"
    | "classText"
    | "adminClass"
    | "classGroup"
    | "unit"
  >
) => isMinorTextRow(row) || isCrossMajorMinorRequiredRow(row);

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
    | "category"
    | "unit"
    | "name"
    | "className"
    | "classText"
    | "adminClass"
    | "classGroup"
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

export const examLabel = (
  item: Pick<CandidateItem, "exam" | "category" | "online">
) => {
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

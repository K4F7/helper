import { MAJOR_CHOICE_BLOCKS, OPEN_CHOICE_BLOCKS } from "../constants";
import type { GeneralCourse, ScheduleRow } from "../types";
import { isFreshmanNationalSecurityCode } from "./codes";
import { isMinorTextRow, isPeRow } from "./rows";

const MOOC_TEXT_RE = /MOOC|慕课/u;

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
  if (cat.includes("公共外语") && (cat.includes("选修") || cat.includes("任选"))) {
    return "公共外语选修课";
  }

  if (cat.includes("学科开放") && cat.includes("选修")) {
    return "学科开放选修课";
  }

  if (
    (cat.includes("专业方向") && (cat.includes("选修") || cat.includes("产教融合"))) ||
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
  row: Pick<ScheduleRow, "category" | "block" | "name" | "classText" | "unit" | "className"> & {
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

  if (cat.includes("公共课/任选课") || (cat.includes("公共课") && cat.includes("任选"))) {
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

export const generalBlock = (course: Pick<GeneralCourse, "block" | "module">) => {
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

  if (moduleName.includes("历史") || moduleName.includes("政治") || moduleName.includes("社会")) {
    return "历史、政治与社会选修";
  }

  if (moduleName.includes("哲学") || moduleName.includes("思维") || moduleName.includes("语言")) {
    return "哲学、思维与语言选修";
  }

  return "其他课程";
};

export const blockTitle = (block: string) => (block === "其他" ? "其他课程" : block);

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

export const blockUsesClassScope = (block: string) => blockScopeMode(block) === "class";

import { FIXED_ELECTIVE_MODULE_TARGET_CREDIT } from "../constants";
import { SEMESTER_CONFIG } from "../semesterConfig";

export const FRESHMAN_NATIONAL_SECURITY_CODES: ReadonlySet<string> = new Set([
  SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode,
  SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode,
]);

export const FRESHMAN_PRESET_PE_CODE = SEMESTER_CONFIG.freshman.presetPeCode;

export const isFreshmanNationalSecurityCode = (code: string | undefined) =>
  FRESHMAN_NATIONAL_SECURITY_CODES.has((code ?? "").trim());

export const isFreshmanPresetPeCode = (code: string | undefined) =>
  (code ?? "").trim() === FRESHMAN_PRESET_PE_CODE;

export const isSchoolMoocCode = (code: string | undefined) => (code ?? "").trim().startsWith("15");

export const isExternalOnlineCode = (code: string | undefined) =>
  (code ?? "").trim().startsWith("16");

export type ExternalOnlinePlatform = "erya" | "zhihuishu" | "";

export const externalPlatformOf = (code: string | undefined, name: string | undefined) => {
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
  name.replace(/\s*[（(]\s*(?:超星)?(?:尔雅|智慧树)网络课程\s*[)）]\s*$/u, "").trim();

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

const DIMENSION_SHORT_ENTRIES: [string, string][] = ELECTIVE_DIMENSION_OPTIONS.map((item) => [
  item.block,
  item.short,
]);

DIMENSION_SHORT_ENTRIES.push(["公共任选课", "公共任选"]);

const DIMENSION_SHORT_MAP = new Map<string, string>(DIMENSION_SHORT_ENTRIES);

export const dimensionShortLabel = (block: string | undefined) =>
  DIMENSION_SHORT_MAP.get((block ?? "").trim()) ?? "";

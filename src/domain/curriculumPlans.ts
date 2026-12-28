import { parseClassMeta } from "./classMatch";
import { getCohortPolicy } from "./cohortPolicy";
import { MAJOR_ELECTIVE_BLOCK, OPEN_ELECTIVE_BLOCK } from "./constants";

export interface CurriculumPlanPreset {
  readonly id: string;
  readonly label: string;
  /** 专业差异化的选修模块毕业学分要求（不含全校统一的 5 项固定 2 学分模块） */
  readonly targets: Readonly<Record<string, number>>;
}

/**
 * 已按学校教务系统「培养方案 → 毕业学分要求」核实录入的内置方案预设。
 * 仅对普通本科且专业全名精确匹配的班级生效；特殊方向（如中外合作、VR、专升本）与未录入专业不做猜测，由用户自行配置。
 */
export const BUILT_IN_CURRICULUM_PLANS = {
  "25|软件工程": {
    id: "25|软件工程",
    label: "25级软件工程",
    targets: {
      [MAJOR_ELECTIVE_BLOCK]: 21,
      [OPEN_ELECTIVE_BLOCK]: 2,
    },
  },
} satisfies Readonly<Record<string, CurriculumPlanPreset>>;

const BUILT_IN_CURRICULUM_PLAN_MAP = new Map<string, CurriculumPlanPreset>(
  Object.entries(BUILT_IN_CURRICULUM_PLANS)
);

export const resolveCurriculumPlan = (currentClass: string) => {
  const trimmed = currentClass.trim();

  if (!trimmed) {
    return null;
  }

  if (getCohortPolicy(trimmed).kind !== "regular_undergrad") {
    return null;
  }

  const meta = parseClassMeta(trimmed);
  const exactMajor = meta.major.trim();

  if (!meta.grade || !exactMajor) {
    return null;
  }

  return (
    BUILT_IN_CURRICULUM_PLAN_MAP.get(`${meta.grade}|${exactMajor}`) ?? null
  );
};

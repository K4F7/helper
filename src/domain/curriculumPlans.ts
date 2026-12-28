import { parseClassMeta } from "./classMatch";
import { getCohortPolicy } from "./cohortPolicy";
import { MAJOR_ELECTIVE_BLOCK, OPEN_ELECTIVE_BLOCK } from "./constants";

interface CurriculumPlanPreset {
  readonly id: string;
  readonly label: string;
  readonly targets: Readonly<Record<string, number>>;
}

const BUILT_IN_CURRICULUM_PLANS = {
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

  return BUILT_IN_CURRICULUM_PLAN_MAP.get(`${meta.grade}|${exactMajor}`) ?? null;
};

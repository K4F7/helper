import { parseClassMeta } from "./classMatch";
import { SEMESTER_CONFIG } from "./semesterConfig";

export type CohortKind =
  | "regular_undergrad"
  | "regular_freshman"
  | "zhuanshengben"
  | "international"
  | "yuke";

export interface CohortPolicy {
  readonly kind: CohortKind;
  readonly allowRound2: boolean;
  readonly allowOnline: boolean;
  readonly allowOverflow: boolean;
  readonly defaultTab: "locked" | "round1";
}

const COHORT_POLICIES: Readonly<Record<CohortKind, CohortPolicy>> = {
  regular_undergrad: {
    kind: "regular_undergrad",
    allowRound2: true,
    allowOnline: true,
    allowOverflow: true,
    defaultTab: "round1",
  },
  regular_freshman: {
    kind: "regular_freshman",
    allowRound2: false,
    allowOnline: false,
    allowOverflow: false,
    defaultTab: "round1",
  },
  zhuanshengben: {
    kind: "zhuanshengben",
    allowRound2: true,
    allowOnline: true,
    allowOverflow: true,
    defaultTab: "round1",
  },
  international: {
    kind: "international",
    allowRound2: true,
    allowOnline: true,
    allowOverflow: true,
    defaultTab: "round1",
  },
  yuke: {
    kind: "yuke",
    allowRound2: false,
    allowOnline: false,
    allowOverflow: false,
    defaultTab: "locked",
  },
};

export const classifyClassCohort = (className: string) => {
  const s = className.trim();

  if (!s) {
    return "regular_undergrad" as const;
  }

  if (s.includes("预科")) {
    return "yuke" as const;
  }

  if (/[（(][留中][)）]/u.test(s)) {
    return "international" as const;
  }

  if (/^\d{2}.+(?:S|UC)\d+班$/iu.test(s)) {
    return "zhuanshengben" as const;
  }

  if (parseClassMeta(s).grade === SEMESTER_CONFIG.freshman.grade) {
    return "regular_freshman" as const;
  }

  return "regular_undergrad" as const;
};

export const getCohortPolicy = (className: string) =>
  COHORT_POLICIES[classifyClassCohort(className)];

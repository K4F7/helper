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

export function classifyClassCohort(className: string): CohortKind {
  const s = String(className || "").trim();

  if (!s) {
    return "regular_undergrad";
  }

  if (s.includes("预科")) {
    return "yuke";
  }

  if (/[（(][留中][)）]/.test(s)) {
    return "international";
  }

  if (/^\d{2}.+(?:S|UC)\d+班$/i.test(s)) {
    return "zhuanshengben";
  }

  if (parseClassMeta(s).grade === SEMESTER_CONFIG.freshman.grade) {
    return "regular_freshman";
  }

  return "regular_undergrad";
}

export function getCohortPolicy(className: string): CohortPolicy {
  return COHORT_POLICIES[classifyClassCohort(className)];
}

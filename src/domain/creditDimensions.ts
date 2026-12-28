import {
  dimensionShortLabel,
  ELECTIVE_DIMENSION_OPTIONS,
  GENERAL_MODULE_OPTIONS,
  isFreshmanNationalSecurityCode,
  isMinorCourseRow,
  isPeRow,
  isRequiredCourse,
} from "./classification";
import { MAJOR_CHOICE_BLOCKS } from "./constants";
import { courseIdentity } from "./courseMeta";
import { resolveCurriculumPlan } from "./curriculumPlans";
import {
  EMPTY_FILTERS,
  getOffersByCourseIdMap,
  offerAllowedForActiveClass,
  rowMatchesMajorOverflow,
  selectedGeneral,
  selectedOfferings,
  unlockedAdminCourseIds,
} from "./selector";
import type { CourseOffering, IndexedDataset, UserState } from "./types";

export type CreditLedgerBucket =
  | {
      readonly kind: "dimension";
      readonly block: string;
      readonly short: string;
    }
  | { readonly kind: "required_pe" }
  | { readonly kind: "open_general" }
  | { readonly kind: "cross_major_minor" };

const ELECTIVE_BLOCK_SET = new Set(
  ELECTIVE_DIMENSION_OPTIONS.map((d) => d.block)
);

const GENERAL_MODULE_SET = new Set(GENERAL_MODULE_OPTIONS.map((m) => m.block));

const resolveEffectiveBlock = (
  dataset: IndexedDataset,
  offering: CourseOffering,
  state: UserState,
  unlockedIds: ReadonlySet<string>,
  inOwnClassScope: boolean,
  isOverflow: boolean
) => {
  const defaultBlock = offering.rows[0]?.displayBlock ?? "";

  if (!inOwnClassScope && isOverflow) {
    const siblings =
      getOffersByCourseIdMap(dataset).get(courseIdentity(offering)) ?? [];

    const ownClassSibling = siblings.find((cand) =>
      offerAllowedForActiveClass(
        dataset,
        cand,
        state,
        EMPTY_FILTERS,
        unlockedIds
      )
    );

    if (ownClassSibling) {
      if (
        ownClassSibling.rows.some(isPeRow) ||
        ownClassSibling.rows.some((r) => isRequiredCourse(r))
      ) {
        return null;
      }

      const siblingBlock = ownClassSibling.rows[0]?.displayBlock ?? "";

      return siblingBlock === "" ? ownClassSibling.block : siblingBlock;
    }
  }

  return defaultBlock === "" ? offering.block : defaultBlock;
};

/**
 * 解析一门已选课程在当前学生培养方案下的学分对账归属（方案 A，严格防串账）：
 * 1. 辅修专班 → `cross_major_minor`（绝不串入 7 项选修维度）；
 * 2. 大一国安（含误标「选修课」的 16 行）、体育、纯必修 → `required_pe`；
 * 3. 同课异类（附件 6 问题 3）：若本班直开范围存在同 `courseIdentity` 教学班，优先按本班该课维度认定；
 * 4. 跨专业选修（既非本班直开也非同年级同专业捡漏的专业选修/学科开放）→ `cross_major_minor`；
 * 5. 非通识四模块的 `公共任选课`（含 20 门非四模块校级慕课、29 门线下公选）→ `open_general`。
 */
export const resolveOfferingCreditBucket = (
  dataset: IndexedDataset,
  state: UserState,
  offering: CourseOffering,
  unlockedIds?: ReadonlySet<string>
) => {
  if (
    offering.rows.length > 0 &&
    offering.rows.every((r) => isMinorCourseRow(r))
  ) {
    return { kind: "cross_major_minor" as const };
  }

  if (
    isFreshmanNationalSecurityCode(offering.code) ||
    offering.rows.some(isPeRow) ||
    offering.rows.some((r) => isRequiredCourse(r))
  ) {
    return { kind: "required_pe" as const };
  }

  const resolvedUnlocked =
    unlockedIds ?? unlockedAdminCourseIds(dataset, state);

  const inOwnClassScope = offerAllowedForActiveClass(
    dataset,
    offering,
    state,
    EMPTY_FILTERS,
    resolvedUnlocked
  );

  const isOverflow = offering.rows.some((r) =>
    rowMatchesMajorOverflow(dataset, r, state, resolvedUnlocked)
  );

  const effectiveBlock = resolveEffectiveBlock(
    dataset,
    offering,
    state,
    resolvedUnlocked,
    inOwnClassScope,
    isOverflow
  );

  if (
    effectiveBlock === null ||
    effectiveBlock === "必修课" ||
    effectiveBlock === "体育"
  ) {
    return { kind: "required_pe" as const };
  }

  if (MAJOR_CHOICE_BLOCKS.has(effectiveBlock)) {
    if (!inOwnClassScope && !isOverflow) {
      return { kind: "cross_major_minor" as const };
    }

    return {
      kind: "dimension" as const,
      block: effectiveBlock,
      short: dimensionShortLabel(effectiveBlock),
    };
  }

  if (ELECTIVE_BLOCK_SET.has(effectiveBlock)) {
    return {
      kind: "dimension" as const,
      block: effectiveBlock,
      short: dimensionShortLabel(effectiveBlock),
    };
  }

  return { kind: "open_general" as const };
};

/** 用于右侧「本次自选」列表展示的紧凑维度短标签（必修/体育/辅修返回空串） */
export const offeringDimensionLabel = (
  dataset: IndexedDataset,
  state: UserState,
  offering: CourseOffering,
  unlockedIds?: ReadonlySet<string>
) => {
  const bucket = resolveOfferingCreditBucket(
    dataset,
    state,
    offering,
    unlockedIds
  );

  if (bucket.kind === "dimension") {
    return bucket.short;
  }

  if (bucket.kind === "open_general") {
    return "公共任选";
  }

  return "";
};

export interface CreditDimensionRow {
  readonly block: string;
  readonly short: string;
  readonly group: "major" | "general";
  readonly prior: number;
  readonly current: number;
  readonly earned: number;
  readonly toggleable: boolean;
  readonly required: number | null;
  readonly presetRequired: number | null;
  readonly remaining: number | null;
  readonly manualDone: boolean;
  readonly autoSatisfied: boolean;
  readonly satisfied: boolean;
}

export interface CreditDimensionLedger {
  readonly planLabel: string | null;
  readonly rows: readonly CreditDimensionRow[];
  readonly electiveCurrentTotal: number;
  readonly requiredAndPeCredits: number;
  readonly openGeneralCredits: number;
  readonly crossMajorOrMinorCredits: number;
  readonly totalSelectedCredits: number;
}

const positiveFiniteOr = <TFallback>(
  raw: number | undefined,
  fallback: TFallback
) => {
  if (raw !== undefined && Number.isFinite(raw) && raw > 0) {
    return raw;
  }

  return fallback;
};

const courseCreditKey = (code: string, name: string, fallback: string) => {
  const trimmedCode = code.trim();
  const trimmedName = name.trim();

  return trimmedCode || trimmedName
    ? `${trimmedCode}|${trimmedName}`
    : fallback;
};

const buildDimensionRow = (
  opt: (typeof ELECTIVE_DIMENSION_OPTIONS)[number],
  currentByBlock: ReadonlyMap<string, number>,
  plan: ReturnType<typeof resolveCurriculumPlan>,
  state: UserState
) => {
  const prior = positiveFiniteOr(state.priorModuleCredits[opt.block], 0);
  const current = currentByBlock.get(opt.block) ?? 0;
  const earned = prior + current;
  const presetRequired = plan?.targets[opt.block] ?? opt.fixedTarget ?? null;
  const customRequired = positiveFiniteOr(state.req[opt.block], null);
  const required = customRequired ?? presetRequired;
  const toggleable = opt.toggleable === true || opt.fixedTarget !== undefined;
  const manualDone = toggleable && state.completedModules.includes(opt.block);
  const autoSatisfied = required !== null && earned + 1e-6 >= required;
  const satisfied = manualDone || autoSatisfied;

  let remaining: number | null = null;

  if (required !== null) {
    remaining = manualDone
      ? 0
      : Math.max(0, Number((required - earned).toFixed(2)));
  }

  return {
    block: opt.block,
    short: opt.short,
    group: opt.group,
    prior,
    current,
    earned,
    toggleable,
    required,
    presetRequired,
    remaining,
    manualDone,
    autoSatisfied,
    satisfied,
  };
};

/**
 * 计算当前学生的 7 项培养方案选修维度进度 + 本学期全账闭合核对表：
 * `electiveCurrentTotal + requiredAndPeCredits + openGeneralCredits + crossMajorOrMinorCredits === selectedStats(dataset, state).credits`
 */
export const computeCreditDimensionLedger = (
  dataset: IndexedDataset,
  state: UserState
) => {
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const off = selectedOfferings(dataset, state);
  const mo = selectedGeneral(dataset, state);

  const currentByBlock = new Map<string, number>();
  let requiredAndPeCredits = 0;
  let openGeneralCredits = 0;
  let crossMajorOrMinorCredits = 0;

  const seen = new Set<string>();

  for (const o of off) {
    const key = courseCreditKey(o.code, o.name, o.offerKey);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    const credit = Number.isFinite(o.credit) ? o.credit : 0;
    const bucket = resolveOfferingCreditBucket(dataset, state, o, unlockedIds);

    if (bucket.kind === "dimension") {
      currentByBlock.set(
        bucket.block,
        (currentByBlock.get(bucket.block) ?? 0) + credit
      );
    } else if (bucket.kind === "required_pe") {
      requiredAndPeCredits += credit;
    } else if (bucket.kind === "open_general") {
      openGeneralCredits += credit;
    } else {
      crossMajorOrMinorCredits += credit;
    }
  }

  for (const g of mo) {
    const key = courseCreditKey(g.code, g.name, `mooc|${g.gid}`);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    const credit = Number.isFinite(g.credit) ? g.credit : 0;

    if (GENERAL_MODULE_SET.has(g.block)) {
      currentByBlock.set(g.block, (currentByBlock.get(g.block) ?? 0) + credit);
    } else {
      openGeneralCredits += credit;
    }
  }

  const plan = resolveCurriculumPlan(state.currentClass);
  let electiveCurrentTotal = 0;

  const rows: CreditDimensionRow[] = ELECTIVE_DIMENSION_OPTIONS.map((opt) => {
    const row = buildDimensionRow(opt, currentByBlock, plan, state);
    electiveCurrentTotal += row.current;

    return row;
  });

  const totalSelectedCredits =
    electiveCurrentTotal +
    requiredAndPeCredits +
    openGeneralCredits +
    crossMajorOrMinorCredits;

  return {
    planLabel: plan?.label ?? null,
    rows,
    electiveCurrentTotal,
    requiredAndPeCredits,
    openGeneralCredits,
    crossMajorOrMinorCredits,
    totalSelectedCredits,
  };
};

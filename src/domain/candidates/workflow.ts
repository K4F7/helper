import {
  blockUsesClassScope,
  hasTimedRows,
  isExternalOnlineCode,
  isFreshmanNationalSecurityCode,
  isMajorElectiveRow,
  isOnlineRows,
  isPeRow,
  isPublicForeignLangElectiveRow,
  isRequiredCourse,
  isSchoolMoocCode,
} from "../classification";
import { getCohortPolicy } from "../cohortPolicy";
import { courseIdentity } from "../courseMeta";
import { hasAllQ, norm } from "../format";
import {
  activeClassQuery,
  adminPresetCourseIds,
  EMPTY_FILTERS,
  pendingOfferKeys,
  primaryCampusForState,
  rowsForOfferingMajorOverflow,
  rowsForOfferingScoped,
  unlockedAdminCourseIds,
} from "../selector";
import type {
  CandidateFilters,
  CourseOffering,
  IndexedDataset,
  IndexedScheduleRow,
  UserState,
} from "../types";
import { buildSelectedIdSet, toCandidateItem, ZH_COLLATOR } from "./shared";
import type { GroupedCourse, WorkflowTab } from "./shared";

const computeBaseOfferTab = (offering: CourseOffering) => {
  if (isSchoolMoocCode(offering.code) || isExternalOnlineCode(offering.code)) {
    return "online" as const;
  }

  const { rows } = offering;

  if (rows.some((r) => isOnlineRows([r]) && !hasTimedRows([r]))) {
    return "online" as const;
  }

  if (
    rows.some(isPeRow) ||
    rows.some(isMajorElectiveRow) ||
    rows.some(isPublicForeignLangElectiveRow) ||
    rows.some((r) => isRequiredCourse(r))
  ) {
    return "round1" as const;
  }

  return "round2" as const;
};

const offerTabBucketsCache = new WeakMap<
  IndexedDataset,
  {
    round1: CourseOffering[];
    round2: CourseOffering[];
    online: CourseOffering[];
    freshmanRound1: CourseOffering[];
  }
>();

const getOfferTabBuckets = (dataset: IndexedDataset) => {
  let cached = offerTabBucketsCache.get(dataset);

  if (cached) {
    return cached;
  }

  const round1: CourseOffering[] = [];
  const round2: CourseOffering[] = [];
  const online: CourseOffering[] = [];
  const freshmanRound1: CourseOffering[] = [];

  for (const offer of dataset.offerings) {
    const baseTab = computeBaseOfferTab(offer);

    if (baseTab === "round1") {
      round1.push(offer);
    } else if (baseTab === "round2") {
      round2.push(offer);
    } else {
      online.push(offer);
    }

    if (baseTab === "round1" || isFreshmanNationalSecurityCode(offer.code)) {
      freshmanRound1.push(offer);
    }
  }

  cached = { round1, round2, online, freshmanRound1 };
  offerTabBucketsCache.set(dataset, cached);

  return cached;
};

const shouldSkipWorkflowOffer = (
  offer: CourseOffering,
  tab: Exclude<WorkflowTab, "locked" | "retake">,
  isFreshman: boolean,
  lockedSet: ReadonlySet<string>,
  presetIds: ReadonlySet<string>,
  unlockedIds: ReadonlySet<string>
) => {
  if (lockedSet.has(offer.offerKey)) {
    return true;
  }

  const isNs = isFreshmanNationalSecurityCode(offer.code);

  if (isFreshman && isNs && tab !== "round1") {
    return true;
  }

  if (tab !== "round1" || isNs) {
    return false;
  }

  const cid = courseIdentity(offer);

  if (presetIds.has(cid)) {
    return true;
  }

  return isFreshman && !unlockedIds.has(cid);
};

const matchesWorkflowQuery = (
  offer: CourseOffering,
  rows: readonly IndexedScheduleRow[],
  tab: Exclude<WorkflowTab, "locked" | "retake">,
  query: string
) => {
  const searchableRowFields =
    tab === "round2"
      ? rows.flatMap((r) => [r.place, r.unit, r.campus])
      : rows.flatMap((r) => [r.classText, r.className, r.place, r.unit, r.campus]);

  return hasAllQ(
    [
      offer.name,
      offer.code,
      offer.teacher,
      offer.category,
      offer.block,
      offer.exam,
      ...searchableRowFields,
    ],
    query
  );
};

const collectWorkflowOfferRows = (
  dataset: IndexedDataset,
  offer: CourseOffering,
  state: UserState,
  filters: CandidateFilters,
  allowOverflow: boolean,
  unlockedIds: ReadonlySet<string>,
  userCampus: string,
  activeClassNorm: string
) => {
  const directRows = rowsForOfferingScoped(
    dataset,
    offer,
    state,
    filters,
    false,
    unlockedIds,
    userCampus,
    activeClassNorm
  );

  if (!allowOverflow) {
    const emptyOverflow: IndexedScheduleRow[] = [];

    return { rows: directRows, overflowRows: emptyOverflow };
  }

  const overflowRows = rowsForOfferingMajorOverflow(dataset, offer, state, filters, unlockedIds);

  return {
    rows: overflowRows.length > 0 ? [...directRows, ...overflowRows] : directRows,
    overflowRows,
  };
};

const addOfferToGroup = (
  grouped: Map<string, GroupedCourse>,
  offer: CourseOffering,
  rows: readonly IndexedScheduleRow[],
  overflowRows: readonly IndexedScheduleRow[]
) => {
  const id = courseIdentity(offer);

  const group = grouped.get(id) ?? {
    base: offer,
    rows: [],
    overflowRowIds: new Set<string>(),
    teachers: [],
    keys: [],
  };

  group.rows.push(...rows);

  for (const r of overflowRows) {
    group.overflowRowIds?.add(String(r.id));
  }

  group.teachers.push(offer.teacher);
  group.keys.push(offer.offerKey);
  grouped.set(id, group);
};

export const workflowCandidates = (
  dataset: IndexedDataset,
  state: UserState,
  tab: Exclude<WorkflowTab, "locked" | "retake">,
  query: string,
  filters: CandidateFilters = EMPTY_FILTERS,
  includeMajorOverflow = false
) => {
  const policy = getCohortPolicy(state.currentClass);

  if ((tab === "round2" && !policy.allowRound2) || (tab === "online" && !policy.allowOnline)) {
    return [];
  }

  const isFreshman = policy.kind === "regular_freshman";
  const lockedSet = new Set(state.lockedKeys);
  const presetIds = adminPresetCourseIds(dataset, state);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const userCampus = primaryCampusForState(dataset, state);
  const activeClassNorm = norm(activeClassQuery(state, dataset));
  const hasQuery = Boolean(norm(query));
  const buckets = getOfferTabBuckets(dataset);

  const candidateOffers = isFreshman && tab === "round1" ? buckets.freshmanRound1 : buckets[tab];

  const grouped = new Map<string, GroupedCourse>();

  const allowOverflow = tab === "round1" && includeMajorOverflow && policy.allowOverflow;

  for (const offer of candidateOffers) {
    if (shouldSkipWorkflowOffer(offer, tab, isFreshman, lockedSet, presetIds, unlockedIds)) {
      continue;
    }

    const { rows, overflowRows } = collectWorkflowOfferRows(
      dataset,
      offer,
      state,
      filters,
      allowOverflow,
      unlockedIds,
      userCampus,
      activeClassNorm
    );

    if (!rows.length || (hasQuery && !matchesWorkflowQuery(offer, rows, tab, query))) {
      continue;
    }

    addOfferToGroup(grouped, offer, rows, overflowRows);
  }

  const selectedIds = buildSelectedIdSet(dataset, state);
  const pendingIds = new Set<string>();

  for (const k of pendingOfferKeys(dataset, state)) {
    const o = dataset.offerMap.get(k);

    if (o) {
      pendingIds.add(courseIdentity(o));
    }
  }

  return [...grouped.values()]
    .map((g) =>
      toCandidateItem(g, selectedIds, {
        optionSuffix: "项目/班",
        classScoped: blockUsesClassScope(g.base.block),
        pendingIds,
      })
    )
    .sort((a, b) => {
      const aPe = a.block === "体育" ? 0 : 1;
      const bPe = b.block === "体育" ? 0 : 1;

      if (aPe !== bPe) {
        return aPe - bPe;
      }

      return ZH_COLLATOR.compare(a.name, b.name);
    });
};

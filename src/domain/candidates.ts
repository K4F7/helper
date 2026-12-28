import {
  blockUsesClassScope,
  hasTimedRows,
  isExternalOnlineCode,
  isFreshmanNationalSecurityCode,
  isMajorElectiveRow,
  isMinorTextRow,
  isOnlineRows,
  isPeRow,
  isPublicForeignLangElectiveRow,
  isRequiredCourse,
  isSchoolMoocCode,
  optionLabel,
  rowOptionLabel,
} from "./classification";
import { getCohortPolicy } from "./cohortPolicy";
import {
  compactCandidateRows,
  courseIdentity,
  sessionParts,
} from "./courseMeta";
import { hasAllQ, norm, uniq } from "./format";
import {
  activeClassQuery,
  adminPresetCourseIds,
  EMPTY_FILTERS,
  getOffersByCourseIdMap,
  offerAllowedForActiveClass,
  pendingOfferKeys,
  primaryCampusForState,
  rowsForOfferingMajorOverflow,
  rowsForOfferingScoped,
  selectedGeneral,
  selectedOfferings,
  unlockedAdminCourseIds,
} from "./selector";
import type {
  CandidateFilters,
  CandidateItem,
  CourseOffering,
  IndexedDataset,
  IndexedScheduleRow,
  UserState,
} from "./types";

export type WorkflowTab = "locked" | "round1" | "round2" | "online" | "retake";

export function directSelectCandidate(item: CandidateItem): boolean {
  return (
    item.kind === "course" &&
    item.online &&
    !item.sessions.some((s) => s.weekday > 0 && s.start > 0 && s.end > 0)
  );
}

const ZH_COLLATOR = new Intl.Collator("zh-Hans-CN");

type BaseOfferTab = Exclude<WorkflowTab, "locked" | "retake">;

function computeBaseOfferTab(offering: CourseOffering): BaseOfferTab {
  if (isSchoolMoocCode(offering.code) || isExternalOnlineCode(offering.code)) {
    return "online";
  }

  const rows = offering.rows;

  if (rows.some((r) => isOnlineRows([r]) && !hasTimedRows([r]))) {
    return "online";
  }

  if (
    rows.some(isPeRow) ||
    rows.some(isMajorElectiveRow) ||
    rows.some(isPublicForeignLangElectiveRow) ||
    rows.some((r) => isRequiredCourse(r))
  ) {
    return "round1";
  }

  return "round2";
}

const offerTabBucketsCache = new WeakMap<
  IndexedDataset,
  {
    round1: CourseOffering[];
    round2: CourseOffering[];
    online: CourseOffering[];
    freshmanRound1: CourseOffering[];
  }
>();

function getOfferTabBuckets(dataset: IndexedDataset) {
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
}

/** 判断某门已选课程是否属于重修/跨年级选课（不在本班正常作用域内） */
export function isCrossScopeSelectedOffering(
  dataset: IndexedDataset,
  state: UserState,
  offer: CourseOffering
): boolean {
  if (state.lockedKeys.includes(offer.offerKey)) {
    return false;
  }

  const presetIds = adminPresetCourseIds(dataset, state);

  return !offerAllowedForActiveClass(
    dataset,
    offer,
    state,
    EMPTY_FILTERS,
    presetIds
  );
}

interface GroupedCourse {
  base: CourseOffering;
  rows: IndexedScheduleRow[];
  overflowRowIds?: Set<string>;
  teachers: string[];
  keys: string[];
}

function buildSelectedIdSet(
  dataset: IndexedDataset,
  state: UserState
): Set<string> {
  const ids = new Set<string>();

  for (const k of state.selectedKeys) {
    const o = dataset.offerMap.get(k);

    if (o) {
      ids.add(courseIdentity(o));
    }
  }

  return ids;
}

function toCandidateItem(
  group: GroupedCourse,
  selectedIds: ReadonlySet<string>,
  options: {
    optionSuffix: string;
    onlineOverride?: boolean;
    classScoped?: boolean;
    pendingIds?: ReadonlySet<string>;
  }
): CandidateItem {
  const offer = group.base;
  const rows = compactCandidateRows(group.rows);
  const campus = uniq(rows.map((r) => r.campus));
  const places = uniq(rows.map((r) => r.place)).slice(0, 3);
  const isExt = isExternalOnlineCode(offer.code);
  const isMooc = isSchoolMoocCode(offer.code);

  const online =
    options.onlineOverride !== undefined
      ? options.onlineOverride
      : isExt || isMooc || isOnlineRows(rows);

  const opts = uniq(rows.map((r) => rowOptionLabel(r)));
  const id = courseIdentity(offer);

  return {
    kind: "course",
    key: offer.offerKey,
    code: offer.code,
    name: offer.name,
    teacher: uniq(group.teachers).join("、") || "未列教师",
    credit: offer.credit,
    block: offer.block,
    category: offer.category,
    exam: offer.exam,
    option:
      opts.length > 1
        ? `${opts.length} 个${options.optionSuffix}`
        : optionLabel(offer, rows),
    online,
    webType: isExt ? "校外网课" : isMooc || online ? "校内网课" : "",
    sessions: rows.map((r) => {
      const part = sessionParts(r);

      return group.overflowRowIds?.has(String(r.id))
        ? { ...part, isOverflow: true }
        : part;
    }),
    place: [campus.join("/"), places.join("、")].filter(Boolean).join(" · "),
    classText: uniq(rows.map((r) => r.classText)).join("；"),
    classScoped: options.classScoped ?? false,
    pending: options.pendingIds ? options.pendingIds.has(id) : false,
    selected: selectedIds.has(id),
  };
}

/**
 * 重修 / 跨专业 / 辅修全校搜索（官方附件1/附件6：可按课程名、代码或「辅修」搜索全校本学期开课）。
 * - 未输入关键词时：仅返回当前已选的跨作用域课程（含重修、跨专业与主动选入的辅修班）。
 * - 输入关键词后：搜索全校所有开课班级（含周末/晚间辅修班）。
 */
export function retakeCandidates(
  dataset: IndexedDataset,
  state: UserState,
  query: string
): CandidateItem[] {
  const lockedSet = new Set(state.lockedKeys);
  const trimmed = norm(query);
  const selectedCrossIds = new Set<string>();

  for (const k of state.selectedKeys) {
    const o = dataset.offerMap.get(k);

    if (o && isCrossScopeSelectedOffering(dataset, state, o)) {
      selectedCrossIds.add(courseIdentity(o));
    }
  }

  if (!trimmed && selectedCrossIds.size === 0) {
    return [];
  }

  const grouped = new Map<string, GroupedCourse>();

  for (const offer of dataset.offerings) {
    if (lockedSet.has(offer.offerKey)) {
      continue;
    }

    const id = courseIdentity(offer);
    const rows = offer.rows;

    if (!rows.length) {
      continue;
    }

    if (!trimmed) {
      if (!selectedCrossIds.has(id)) {
        continue;
      }
    } else if (
      !hasAllQ(
        [
          offer.name,
          offer.code,
          offer.teacher,
          offer.category,
          offer.exam,
          ...rows.flatMap((r) => [
            r.classCode || "",
            r.className || "",
            rowOptionLabel(r),
            r.place,
            r.unit,
            r.campus,
          ]),
        ],
        query
      )
    ) {
      continue;
    }

    const group = grouped.get(id) ?? {
      base: offer,
      rows: [],
      teachers: [],
      keys: [],
    };

    group.rows.push(...rows);
    group.teachers.push(offer.teacher);
    group.keys.push(offer.offerKey);
    grouped.set(id, group);
  }

  const selectedIds = buildSelectedIdSet(dataset, state);

  return [...grouped.values()]
    .map((g) => toCandidateItem(g, selectedIds, { optionSuffix: "项目/班" }))
    .sort((a, b) => {
      const aSel = a.selected ? 0 : 1;
      const bSel = b.selected ? 0 : 1;

      if (aSel !== bSel) {
        return aSel - bSel;
      }

      return ZH_COLLATOR.compare(a.name, b.name);
    });
}

export function workflowCandidates(
  dataset: IndexedDataset,
  state: UserState,
  tab: Exclude<WorkflowTab, "locked" | "retake">,
  query: string,
  filters: CandidateFilters = EMPTY_FILTERS,
  includeMajorOverflow = false
): CandidateItem[] {
  const policy = getCohortPolicy(state.currentClass);

  if (
    (tab === "round2" && !policy.allowRound2) ||
    (tab === "online" && !policy.allowOnline)
  ) {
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

  const candidateOffers =
    isFreshman && tab === "round1" ? buckets.freshmanRound1 : buckets[tab];

  const grouped = new Map<string, GroupedCourse>();

  for (const offer of candidateOffers) {
    if (lockedSet.has(offer.offerKey)) {
      continue;
    }

    const isFreshmanNs =
      isFreshman && isFreshmanNationalSecurityCode(offer.code);

    if (isFreshmanNs && tab !== "round1") {
      continue;
    }

    if (
      tab === "round1" &&
      !isFreshmanNationalSecurityCode(offer.code) &&
      presetIds.has(courseIdentity(offer))
    ) {
      continue;
    }

    if (
      isFreshman &&
      tab === "round1" &&
      !isFreshmanNationalSecurityCode(offer.code) &&
      !unlockedIds.has(courseIdentity(offer))
    ) {
      continue;
    }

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

    const overflowRows =
      tab === "round1" && includeMajorOverflow && policy.allowOverflow
        ? rowsForOfferingMajorOverflow(
            dataset,
            offer,
            state,
            filters,
            unlockedIds
          )
        : [];

    const rows =
      overflowRows.length > 0 ? [...directRows, ...overflowRows] : directRows;

    if (!rows.length) {
      continue;
    }

    if (hasQuery) {
      const searchableRowFields =
        tab === "round2"
          ? rows.flatMap((r) => [r.place, r.unit, r.campus])
          : rows.flatMap((r) => [
              r.classText,
              r.className,
              r.place,
              r.unit,
              r.campus,
            ]);

      if (
        !hasAllQ(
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
        )
      ) {
        continue;
      }
    }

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
}

/** 获取某门行政预选课的同课全部教学班候选（不同老师、不同时间），用于直接换班 */
export function adminCourseCandidate(
  dataset: IndexedDataset,
  state: UserState,
  baseOffer: CourseOffering
): CandidateItem {
  const id = courseIdentity(baseOffer);
  const allOffers = getOffersByCourseIdMap(dataset).get(id) ?? [];

  const allRows = compactCandidateRows(
    allOffers.flatMap((o) => o.rows.filter((r) => !isMinorTextRow(r)))
  );

  const campus = uniq(allRows.map((r) => r.campus));
  const places = uniq(allRows.map((r) => r.place)).slice(0, 3);
  const classTexts = uniq(allRows.map((r) => r.classText));
  const isExt = isExternalOnlineCode(baseOffer.code);
  const isMooc = isSchoolMoocCode(baseOffer.code);
  const online = isExt || isMooc || isOnlineRows(allRows);
  const opts = uniq(allRows.map((r) => rowOptionLabel(r)));

  return {
    kind: "course",
    key: baseOffer.offerKey,
    code: baseOffer.code,
    name: baseOffer.name,
    teacher: uniq(allOffers.map((o) => o.teacher)).join("、") || "未列教师",
    credit: baseOffer.credit,
    block: baseOffer.block,
    category: baseOffer.category,
    exam: baseOffer.exam,
    option:
      opts.length > 1
        ? `${opts.length} 个项目/班`
        : optionLabel(baseOffer, allRows),
    online,
    webType: isExt ? "校外网课" : isMooc || online ? "校内网课" : "",
    sessions: allRows.map(sessionParts),
    place: [campus.join("/"), places.join("、")].filter(Boolean).join(" · "),
    classText: classTexts.join("；"),
    classScoped: false,
    pending: false,
    selected: buildSelectedIdSet(dataset, state).has(id),
  };
}

function sumSelectedOnlineCredits(
  dataset: IndexedDataset,
  state: UserState,
  matchCode: (code: string | undefined) => boolean
): number {
  const seen = new Set<string>();
  let total = 0;

  for (const o of selectedOfferings(dataset, state)) {
    if (!matchCode(o.code)) {
      continue;
    }

    const id = courseIdentity(o);

    if (seen.has(id)) {
      continue;
    }

    seen.add(id);
    total += o.credit;
  }

  for (const g of selectedGeneral(dataset, state)) {
    if (!matchCode(g.code)) {
      continue;
    }

    const id = courseIdentity(g);

    if (seen.has(id)) {
      continue;
    }

    seen.add(id);
    total += g.credit;
  }

  return total;
}

/** 计算已选的 16 开头外校网络通识课总学分（毕业学分不设上限，四年最高 2 学分计入加权） */
export function selectedExternalOnlineCredits(
  dataset: IndexedDataset,
  state: UserState
): number {
  return sumSelectedOnlineCredits(dataset, state, isExternalOnlineCode);
}

/** 计算已选的 15 开头校级慕课总学分（毕业学分不设上限，四年最高 5 学分计课程加权、3 学分计推免加权） */
export function selectedSchoolMoocCredits(
  dataset: IndexedDataset,
  state: UserState
): number {
  return sumSelectedOnlineCredits(dataset, state, isSchoolMoocCode);
}

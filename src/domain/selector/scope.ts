import {
  classTokenCount,
  isCrossMajorMinorRequiredRow,
  isExternalOnlineCode,
  isFreshmanPresetPeCode,
  isMajorElectiveRow,
  isMinorTextRow,
  isOpenGeneralElectiveRow,
  isPeRow,
  isRequiredAutoCourse,
  isRequiredCourse,
  isSchoolMoocCode,
} from "../classification";
import { rowMatchesGradeMajorQuery } from "../classMatch";
import { getCohortPolicy } from "../cohortPolicy";
import { courseIdentity, isAmbiguousSameCourseGroup } from "../courseMeta";
import { norm, uniq } from "../format";
import { EMPTY_FILTERS } from "../stateHelpers";
import type {
  CandidateFilters,
  CourseOffering,
  IndexedDataset,
  IndexedScheduleRow,
  ScheduleRow,
  UserState,
} from "../types";
import {
  activeClassQuery,
  activeGradeQuery,
  activeMajorQuery,
  isFreshmanRegularUndergradClass,
  normalizePhantomClassName,
  rowMatchesActiveClass,
  weekOK,
} from "./dataset";
import { getMinorFlags, getRowsForNormalizedClass, inferMoocRowCampus } from "./indexes";
import { resolveUserCampus } from "./selection";

const keysForClassCache = new WeakMap<IndexedDataset, Map<string, string[]>>();

const pendingForClassCache = new WeakMap<IndexedDataset, Map<string, string[]>>();

export const keysForClass = (dataset: IndexedDataset, query: string) => {
  const cacheKey = normalizePhantomClassName(dataset, query);
  let byQuery = keysForClassCache.get(dataset);

  if (!byQuery) {
    byQuery = new Map();
    keysForClassCache.set(dataset, byQuery);
  }

  const cached = byQuery.get(cacheKey);

  if (cached) {
    return [...cached];
  }

  const matched = getRowsForNormalizedClass(dataset, cacheKey).filter(isRequiredAutoCourse);

  const groups = new Map<string, IndexedScheduleRow[]>();

  for (const row of matched) {
    const key = courseIdentity(row);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const keys: string[] = [];

  for (const rows of groups.values()) {
    if (isAmbiguousSameCourseGroup(rows)) {
      continue;
    }

    keys.push(...rows.map((r) => r.offerKey));
  }

  const result = uniq(keys);
  byQuery.set(cacheKey, result);

  return [...result];
};

export const requiredPendingKeysForClass = (dataset: IndexedDataset, query: string) => {
  const normalizedQuery = normalizePhantomClassName(dataset, query);
  let byQuery = pendingForClassCache.get(dataset);

  if (!byQuery) {
    byQuery = new Map();
    pendingForClassCache.set(dataset, byQuery);
  }

  const cached = byQuery.get(normalizedQuery);

  if (cached) {
    return [...cached];
  }

  const matched = getRowsForNormalizedClass(dataset, normalizedQuery).filter(
    (r) => isRequiredCourse(r) && !isMinorTextRow(r)
  );

  const groups = new Map<string, IndexedScheduleRow[]>();

  for (const row of matched) {
    const key = courseIdentity(row);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const keys: string[] = [];

  for (const rows of groups.values()) {
    const broad = rows.some((r) => classTokenCount(r.classText) > 12);

    if (rows.some(isPeRow) || isAmbiguousSameCourseGroup(rows) || broad) {
      keys.push(...rows.map((r) => r.offerKey));
    }
  }

  const result = uniq(keys);
  byQuery.set(normalizedQuery, result);

  return [...result];
};

/** 当前行政班全部行政预选课的课程身份（code|name） */
export const adminPresetCourseIds = (dataset: IndexedDataset, state: UserState) => {
  const ids = new Set<string>();

  for (const k of keysForClass(dataset, state.currentClass)) {
    const o = dataset.offerMap.get(k);

    if (o) {
      ids.add(courseIdentity(o));
    }
  }

  return ids;
};

/** 已解锁的行政预选课程（按 code|name 识别），放开该门课全部同课教学班供换班 */
export const unlockedAdminCourseIds = (dataset: IndexedDataset, state: UserState) => {
  const lockedCourseIds = new Set<string>();

  for (const k of state.lockedKeys) {
    const o = dataset.offerMap.get(k);

    if (o) {
      lockedCourseIds.add(courseIdentity(o));
    }
  }

  const unlocked = new Set<string>();

  for (const id of adminPresetCourseIds(dataset, state)) {
    if (!lockedCourseIds.has(id)) {
      unlocked.add(id);
    }
  }

  return unlocked;
};

/**
 * 课程作用域过滤：
 * - 排除漏标「辅修班」的跨专业辅修必修课；
 * - 26 级大一隐藏已预置分班的《体育2》；
 * - 16* 外校网课全校开放；
 * - 线下「公共课/任选课」（第二轮通识公选）面向本校区开放；
 * - 15* 校级慕课按合班占位班反推所属校区，保留与用户主校区一致的班号；
 * - 其余课程（专业选修、学科开放、公共外语选修、体育、必修）严格按本班「合班信息」精确匹配（已解锁行政预选换班除外）。
 */
export const rowMatchesActiveScope = (
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>,
  resolvedUserCampus?: string,
  normalizedActiveClassNorm?: string
) => {
  const { crossMajorMinorRows } = getMinorFlags(dataset);

  if (crossMajorMinorRows.has(row) || isCrossMajorMinorRequiredRow(row)) {
    return false;
  }

  if (isFreshmanRegularUndergradClass(state.currentClass) && isFreshmanPresetPeCode(row.code)) {
    return false;
  }

  if (isExternalOnlineCode(row.code)) {
    return true;
  }

  if (isOpenGeneralElectiveRow(row)) {
    const userCampus = resolvedUserCampus ?? resolveUserCampus(dataset, state);
    const rowCampus = row.campus.trim();

    if (userCampus && rowCampus) {
      return rowCampus === userCampus;
    }

    return true;
  }

  if (isSchoolMoocCode(row.code)) {
    if (rowMatchesActiveClass(row, state, dataset, normalizedActiveClassNorm)) {
      return true;
    }

    const userCampus = resolvedUserCampus ?? resolveUserCampus(dataset, state);
    const moocCampus = inferMoocRowCampus(dataset, row);

    if (userCampus && moocCampus) {
      return moocCampus === userCampus;
    }

    return true;
  }

  if (unlockedAdminIds && unlockedAdminIds.size > 0 && unlockedAdminIds.has(courseIdentity(row))) {
    return true;
  }

  return rowMatchesActiveClass(row, state, dataset, normalizedActiveClassNorm);
};

export const rowAllowedForActiveClass = (
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>
) => {
  const { minorTextRows } = getMinorFlags(dataset);
  const isMinor = minorTextRows.has(row) || isMinorTextRow(row);

  return !isMinor && rowMatchesActiveScope(dataset, row, state, unlockedAdminIds);
};

export const rowsForOfferingScoped = (
  dataset: IndexedDataset,
  offering: CourseOffering,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  weekOnly = false,
  unlockedAdminIds?: ReadonlySet<string>,
  resolvedUserCampus?: string,
  normalizedActiveClassNorm?: string
) => {
  const { minorTextRows } = getMinorFlags(dataset);

  const classNorm = normalizedActiveClassNorm ?? norm(activeClassQuery(state, dataset));

  return offering.rows.filter(
    (row) =>
      !minorTextRows.has(row) &&
      (!filters.campus || row.campus === filters.campus) &&
      (!filters.exam || row.exam === filters.exam) &&
      (!weekOnly || weekOK(row, state.week)) &&
      rowMatchesActiveScope(dataset, row, state, unlockedAdminIds, resolvedUserCampus, classNorm)
  );
};

export const offerAllowedForActiveClass = (
  dataset: IndexedDataset,
  offering: CourseOffering | undefined,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  unlockedAdminIds?: ReadonlySet<string>
) => {
  if (!offering) {
    return false;
  }

  return (
    rowsForOfferingScoped(dataset, offering, state, filters, false, unlockedAdminIds).length > 0
  );
};

/** 判断某行是否属于同年级同专业其他行政班的专业选修/学科开放班次（供第二轮“捡漏”模式展示） */
export const rowMatchesMajorOverflow = (
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>
) => {
  if (!getCohortPolicy(state.currentClass).allowOverflow) {
    return false;
  }

  if (isMinorTextRow(row)) {
    return false;
  }

  if (!isMajorElectiveRow(row)) {
    return false;
  }

  if (rowMatchesActiveScope(dataset, row, state, unlockedAdminIds)) {
    return false;
  }

  return rowMatchesGradeMajorQuery(row, activeMajorQuery(state), activeGradeQuery(state));
};

export const rowsForOfferingMajorOverflow = (
  dataset: IndexedDataset,
  offering: CourseOffering,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  unlockedAdminIds?: ReadonlySet<string>
) =>
  offering.rows.filter(
    (row) =>
      (!filters.campus || row.campus === filters.campus) &&
      (!filters.exam || row.exam === filters.exam) &&
      rowMatchesMajorOverflow(dataset, row, state, unlockedAdminIds)
  );

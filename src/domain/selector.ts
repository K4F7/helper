import {
  classTokenCount,
  generalBlock,
  inferRowType,
  isCrossMajorMinorRequiredRow,
  isExternalOnlineCode,
  isFreshmanNationalSecurityCode,
  isFreshmanPresetPeCode,
  isMajorElectiveRow,
  isMinorTextRow,
  isOnlineRows,
  isOpenGeneralElectiveRow,
  isPeRow,
  isPhysicalCampusRow,
  isRequiredAutoCourse,
  isRequiredCourse,
  isSchoolMoocCode,
  normalizeBlocks,
  rowBlock,
} from "./classification";
import {
  baseMajorName,
  classGradeToken,
  classHitRank,
  classMajorToken,
  classMatchesSearch,
  classSearchNorm,
  collectPhantomClassMap,
  getRowClassTokenSet,
  parseClassMeta,
  rowMatchesGradeMajorQuery,
  splitClassTokens,
} from "./classMatch";
import { classifyClassCohort, getCohortPolicy } from "./cohortPolicy";
import { DEFAULT_CREDIT_LIMIT, MAX_BACKUPS_PER_COURSE } from "./constants";
import {
  courseIdentity,
  isAmbiguousSameCourseGroup,
  teachingClassKey,
} from "./courseMeta";
import { norm, uniq } from "./format";
import { SEMESTER_CONFIG } from "./semesterConfig";
import {
  backupPrimaryId,
  cloneBackups,
  EMPTY_FILTERS,
  parseBackupPrimaryId,
  pruneOrphanBackups,
  pushUndo,
} from "./stateHelpers";
import type {
  BackupTarget,
  CandidateFilters,
  ClassEntry,
  CourseDataset,
  CourseOffering,
  DatasetMeta,
  GeneralCourse,
  IndexedDataset,
  IndexedScheduleRow,
  ScheduleRow,
  SessionPart,
  UserState,
} from "./types";

export {
  backupPrimaryId,
  createDefaultState,
  createEmptyDataset,
  EMPTY_FILTERS,
  parseBackupPrimaryId,
  pruneOrphanBackups,
  pushUndo,
  takeSnapshot,
} from "./stateHelpers";

export function buildIndexedDataset(raw: CourseDataset): IndexedDataset {
  const offerMap = new Map<
    string,
    {
      offerKey: string;
      code: string;
      name: string;
      credit: number;
      teacher: string;
      category: string;
      block: string;
      type: string;
      exam: string;
      classText: string;
      searchText: string;
      rows: IndexedScheduleRow[];
      campus: Set<string>;
      places: Set<string>;
      times: Set<string>;
    }
  >();

  const schedule: IndexedScheduleRow[] = raw.schedule.map((item) => {
    const classText = item.classText ?? item.adminClass ?? "";
    const displayBlock = rowBlock({ ...item, classText });

    const searchText =
      item.searchText?.trim() ||
      [
        item.code,
        item.name,
        item.teacher,
        item.otherTeachers,
        item.category,
        displayBlock,
        item.method,
        item.exam,
        item.classCode,
        item.className,
        item.classGroup,
        item.adminClass,
        item.weeksRaw,
        item.periodRaw,
        item.place,
        item.unit,
        item.college,
        item.campus,
      ]
        .filter(Boolean)
        .join(" ");

    const row: IndexedScheduleRow = {
      ...item,
      classText,
      searchText,
      displayBlock,
      type: item.type || inferRowType(item),
    };

    let offer = offerMap.get(row.offerKey);

    if (!offer) {
      offer = {
        offerKey: row.offerKey,
        code: row.code,
        name: row.name,
        credit: Number(row.credit) || 0,
        teacher: row.teacher,
        category: row.category,
        block: displayBlock,
        type: row.type,
        exam: row.exam || "",
        classText: row.classText,
        searchText: "",
        rows: [],
        campus: new Set(),
        places: new Set(),
        times: new Set(),
      };
      offerMap.set(row.offerKey, offer);
    }

    offer.rows.push(row);
    offer.searchText += ` ${row.searchText || ""}`;

    if (row.campus) {
      offer.campus.add(row.campus);
    }

    if (row.place) {
      offer.places.add(row.place);
    }

    if (row.periodRaw) {
      offer.times.add(`${row.weeksRaw || ""} ${row.periodRaw}`.trim());
    }

    return row;
  });

  const finalOfferMap = new Map<string, CourseOffering>();

  for (const [k, o] of offerMap) {
    finalOfferMap.set(k, {
      ...o,
      campus: [...o.campus],
      places: [...o.places],
      times: [...o.times],
    });
  }

  const offerings = [...finalOfferMap.values()];

  const blocks = normalizeBlocks([
    ...raw.blocks,
    ...schedule.map((r) => r.displayBlock),
    ...raw.generalCourses.map((g) => generalBlock(g)),
  ]);

  const phantomMap = collectPhantomClassMap(
    schedule,
    collectRawClassCandidates(raw.classes, schedule)
  );

  const classes = raw.classes.filter((c) => !phantomMap.has(norm(c.name)));

  const meta: DatasetMeta = raw.meta ?? {
    label: schedule.length ? `已加载 ${schedule.length} 条排课` : "未导入课表",
    source: schedule.length ? "local-json" : "empty",
    updatedAt: new Date().toISOString(),
  };

  return {
    raw,
    meta,
    schedule,
    general: raw.generalCourses,
    classes,
    blocks,
    offerMap: finalOfferMap,
    offerings,
    campuses: uniq(schedule.map((r) => r.campus)),
    exams: uniq(schedule.map((r) => r.exam)),
  };
}

function collectRawClassCandidates(
  rawClasses: readonly ClassEntry[],
  schedule: readonly Pick<ScheduleRow, "adminClass">[]
): Set<string> {
  const names = new Set<string>(rawClasses.map((c) => c.name));

  for (const row of schedule) {
    for (const token of splitClassTokens(row.adminClass)) {
      if (token.length >= 2 && token !== "无") {
        names.add(token);
      }
    }
  }

  return names;
}

const phantomMapCache = new WeakMap<IndexedDataset, Map<string, string>>();

function getPhantomMap(dataset: IndexedDataset): Map<string, string> {
  let map = phantomMapCache.get(dataset);

  if (!map) {
    map = collectPhantomClassMap(
      dataset.schedule,
      collectRawClassCandidates(dataset.raw.classes, dataset.schedule)
    );
    phantomMapCache.set(dataset, map);
  }

  return map;
}

/** 将占位 `-0` / `-1` 班名（如 `会计学(国际会计)241-0`、`网络空间安全231-1`）归一化为真实行政班 */
export function normalizePhantomClassName(
  dataset: IndexedDataset,
  className: string
): string {
  const trimmed = String(className || "").trim();
  const mapped = getPhantomMap(dataset).get(norm(trimmed));

  if (mapped) {
    return mapped;
  }

  return trimmed;
}

export function activeClassQuery(
  state: UserState,
  dataset?: IndexedDataset
): string {
  const trimmed = state.currentClass.trim();

  return dataset ? normalizePhantomClassName(dataset, trimmed) : trimmed;
}

export function activeMajorQuery(state: UserState): string {
  return classMajorToken(activeClassQuery(state));
}

export function activeGradeQuery(state: UserState): string {
  return classGradeToken(activeClassQuery(state));
}

export { classifyClassCohort, getCohortPolicy } from "./cohortPolicy";

export type { CohortKind, CohortPolicy } from "./cohortPolicy";

/** 判定是否为少数民族预科班 */
export function isYukeClass(className: string): boolean {
  return classifyClassCohort(className) === "yuke";
}

/** 判定是否为当届大一普通本科班（排除来华留学、26 级专升本 S/UC 班与少数民族预科班） */
export function isFreshmanRegularUndergradClass(className: string): boolean {
  return classifyClassCohort(className) === "regular_freshman";
}

export function weekOK(row: ScheduleRow, week: number): boolean {
  return !row.weeks.length || row.weeks.includes(week);
}

export function rowMatchesActiveClass(
  row: ScheduleRow,
  state: UserState,
  dataset?: IndexedDataset,
  normalizedActiveClassNorm?: string
): boolean {
  const target =
    normalizedActiveClassNorm ?? norm(activeClassQuery(state, dataset));

  if (!target) {
    return true;
  }

  const tokenSet = getRowClassTokenSet(row);

  if (tokenSet.size === 0) {
    return true;
  }

  return tokenSet.has(target);
}

const rowByIdCache = new WeakMap<
  IndexedDataset,
  Map<string, IndexedScheduleRow>
>();

const offersByCourseIdCache = new WeakMap<
  IndexedDataset,
  Map<string, CourseOffering[]>
>();

const rowsByClassNormCache = new WeakMap<
  IndexedDataset,
  Map<string, IndexedScheduleRow[]>
>();

const keysForClassCache = new WeakMap<IndexedDataset, Map<string, string[]>>();

const pendingForClassCache = new WeakMap<
  IndexedDataset,
  Map<string, string[]>
>();

const moocRowCampusCache = new WeakMap<
  IndexedDataset,
  WeakMap<ScheduleRow, string>
>();

const minorFlagsCache = new WeakMap<
  IndexedDataset,
  {
    minorTextRows: WeakSet<ScheduleRow>;
    crossMajorMinorRows: WeakSet<ScheduleRow>;
  }
>();

function getMinorFlags(dataset: IndexedDataset) {
  let cached = minorFlagsCache.get(dataset);

  if (cached) {
    return cached;
  }

  const minorTextRows = new WeakSet<ScheduleRow>();
  const crossMajorMinorRows = new WeakSet<ScheduleRow>();

  for (const row of dataset.schedule) {
    if (isMinorTextRow(row)) {
      minorTextRows.add(row);
    }

    if (isCrossMajorMinorRequiredRow(row)) {
      crossMajorMinorRows.add(row);
    }
  }

  cached = { minorTextRows, crossMajorMinorRows };
  minorFlagsCache.set(dataset, cached);

  return cached;
}

const campusInferenceCache = new WeakMap<
  IndexedDataset,
  {
    classToCampus: Map<string, string>;
    wideClassToCampus: Map<string, string>;
    majorToCampus: Map<string, string>;
  }
>();

function getRowsForNormalizedClass(
  dataset: IndexedDataset,
  classQuery: string
): readonly IndexedScheduleRow[] {
  const target = norm(classQuery);

  if (!target) {
    return [];
  }

  let index = rowsByClassNormCache.get(dataset);

  if (!index) {
    index = new Map();

    for (const row of dataset.schedule) {
      for (const tok of getRowClassTokenSet(row)) {
        const list = index.get(tok);

        if (list) {
          list.push(row);
        } else {
          index.set(tok, [row]);
        }
      }
    }

    rowsByClassNormCache.set(dataset, index);
  }

  return index.get(target) ?? [];
}

function inferMoocPlaceholderCampus(className: string | undefined): string {
  const name = String(className || "");

  if (!name) {
    return "";
  }

  if (name.includes("蛟桥")) {
    return "蛟桥校区";
  }

  if (name.includes("麦庐")) {
    return "麦庐校区";
  }

  if (name.includes("枫林")) {
    return "枫林校区";
  }

  return "";
}

function addCampusVote(
  votesMap: Map<string, Map<string, number>>,
  token: string,
  campus: string
) {
  let votes = votesMap.get(token);

  if (!votes) {
    votes = new Map();
    votesMap.set(token, votes);
  }

  votes.set(campus, (votes.get(campus) ?? 0) + 1);
}

function getCampusInferenceMaps(dataset: IndexedDataset) {
  let cached = campusInferenceCache.get(dataset);

  if (cached) {
    return cached;
  }

  const classVotes = new Map<string, Map<string, number>>();
  const wideClassVotes = new Map<string, Map<string, number>>();

  for (const row of dataset.schedule) {
    if (isMinorTextRow(row)) {
      continue;
    }

    const tokens = splitClassTokens(row.adminClass || row.classText);

    if (tokens.length === 0) {
      continue;
    }

    const explicitCampus = String(row.campus || "").trim();

    if (explicitCampus) {
      const nonOnline =
        !isSchoolMoocCode(row.code) &&
        !isExternalOnlineCode(row.code) &&
        String(row.code || "").trim() !==
          SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode &&
        !isOnlineRows([row]);

      if (isPhysicalCampusRow(row) && tokens.length <= 12) {
        for (const tok of tokens) {
          addCampusVote(classVotes, tok, explicitCampus);
        }
      }

      if (nonOnline) {
        for (const tok of tokens) {
          addCampusVote(wideClassVotes, tok, explicitCampus);
        }
      }
    } else if (isSchoolMoocCode(row.code)) {
      const moocCampus = inferMoocPlaceholderCampus(row.className);

      if (moocCampus) {
        for (const tok of tokens) {
          addCampusVote(wideClassVotes, tok, moocCampus);
        }
      }
    }
  }

  const classToCampus = new Map<string, string>();
  const majorVotes = new Map<string, Map<string, number>>();

  for (const [cls, votes] of classVotes) {
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

    if (!best) {
      continue;
    }

    classToCampus.set(cls, best);
    const major = parseClassMeta(cls).major;

    for (const key of new Set([major, baseMajorName(major)].filter(Boolean))) {
      addCampusVote(majorVotes, key, best);
    }
  }

  const wideClassToCampus = new Map<string, string>();

  for (const [cls, votes] of wideClassVotes) {
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

    if (best) {
      wideClassToCampus.set(cls, best);
    }
  }

  const majorToCampus = new Map<string, string>();

  for (const [major, votes] of majorVotes) {
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

    if (best) {
      majorToCampus.set(major, best);
    }
  }

  cached = { classToCampus, wideClassToCampus, majorToCampus };
  campusInferenceCache.set(dataset, cached);

  return cached;
}

/** 通过窄合班排课表反推 15* 校级慕课教学班所属校区（#001/#002/#003 分别对应不同校区） */
export function inferMoocRowCampus(
  dataset: IndexedDataset,
  row: ScheduleRow
): string {
  const explicit = String(row.campus || "").trim();

  if (explicit) {
    return explicit;
  }

  let perDataset = moocRowCampusCache.get(dataset);

  if (!perDataset) {
    perDataset = new WeakMap();
    moocRowCampusCache.set(dataset, perDataset);
  }

  const cached = perDataset.get(row);

  if (cached !== undefined) {
    return cached;
  }

  const tokens = splitClassTokens(row.adminClass || row.classText);

  if (!tokens.length) {
    perDataset.set(row, "");

    return "";
  }

  const { classToCampus, majorToCampus } = getCampusInferenceMaps(dataset);
  const votes = new Map<string, number>();

  for (const tok of tokens) {
    const meta = parseClassMeta(tok);

    const campus =
      classToCampus.get(tok) ||
      majorToCampus.get(meta.major) ||
      majorToCampus.get(baseMajorName(meta.major));

    if (campus) {
      votes.set(campus, (votes.get(campus) ?? 0) + 1);
    }
  }

  const inferred =
    [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";

  perDataset.set(row, inferred);

  return inferred;
}

function selectedPrimaryCampus(
  dataset: IndexedDataset,
  state: UserState
): string {
  const physicalRows = selectedRows(dataset, state).filter(isPhysicalCampusRow);

  if (!physicalRows.length) {
    return "";
  }

  const counts = new Map<string, number>();
  const lockedSet = new Set(state.lockedKeys);

  for (const r of physicalRows) {
    const campus = r.campus.trim();
    const weight = lockedSet.has(r.offerKey) ? 3 : 1;
    counts.set(campus, (counts.get(campus) ?? 0) + weight);
  }

  let best = "";
  let max = 0;

  for (const [campus, count] of counts) {
    if (count > max) {
      best = campus;
      max = count;
    }
  }

  return best;
}

function resolveUserCampus(dataset: IndexedDataset, state: UserState): string {
  const fromSelected = selectedPrimaryCampus(dataset, state);

  if (fromSelected) {
    return fromSelected;
  }

  const cls = activeClassQuery(state, dataset);

  if (!cls) {
    return "";
  }

  const { classToCampus, wideClassToCampus, majorToCampus } =
    getCampusInferenceMaps(dataset);

  const direct = classToCampus.get(cls);

  if (direct) {
    return direct;
  }

  const wide = wideClassToCampus.get(cls);

  if (wide) {
    return wide;
  }

  const meta = parseClassMeta(cls);

  return (
    majorToCampus.get(meta.major) ||
    majorToCampus.get(baseMajorName(meta.major)) ||
    ""
  );
}

function getRowByIdMap(
  dataset: IndexedDataset
): Map<string, IndexedScheduleRow> {
  let map = rowByIdCache.get(dataset);

  if (!map) {
    map = new Map();

    for (const row of dataset.schedule) {
      map.set(String(row.id), row);
    }

    rowByIdCache.set(dataset, map);
  }

  return map;
}

export function findScheduleRowById(
  dataset: IndexedDataset,
  rowId: string | number
): IndexedScheduleRow | undefined {
  return getRowByIdMap(dataset).get(String(rowId));
}

export function getOffersByCourseIdMap(
  dataset: IndexedDataset
): Map<string, CourseOffering[]> {
  let map = offersByCourseIdCache.get(dataset);

  if (!map) {
    map = new Map();

    for (const offer of dataset.offerings) {
      const id = courseIdentity(offer);
      const list = map.get(id);

      if (list) {
        list.push(offer);
      } else {
        map.set(id, [offer]);
      }
    }

    offersByCourseIdCache.set(dataset, map);
  }

  return map;
}

/** 当前行政班全部行政预选课的课程身份（code|name） */
export function adminPresetCourseIds(
  dataset: IndexedDataset,
  state: UserState
): Set<string> {
  const ids = new Set<string>();

  for (const k of keysForClass(dataset, state.currentClass)) {
    const o = dataset.offerMap.get(k);

    if (o) {
      ids.add(courseIdentity(o));
    }
  }

  return ids;
}

/** 已解锁的行政预选课程（按 code|name 识别），放开该门课全部同课教学班供换班 */
export function unlockedAdminCourseIds(
  dataset: IndexedDataset,
  state: UserState
): Set<string> {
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
}

/**
 * 课程作用域过滤：
 * - 排除漏标「辅修班」的跨专业辅修必修课；
 * - 26 级大一隐藏已预置分班的《体育2》；
 * - 16* 外校网课全校开放；
 * - 线下「公共课/任选课」（第二轮通识公选）面向本校区开放；
 * - 15* 校级慕课按合班占位班反推所属校区，保留与用户主校区一致的班号；
 * - 其余课程（专业选修、学科开放、公共外语选修、体育、必修）严格按本班「合班信息」精确匹配（已解锁行政预选换班除外）。
 */
export function rowMatchesActiveScope(
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>,
  resolvedUserCampus?: string,
  normalizedActiveClassNorm?: string
): boolean {
  const { crossMajorMinorRows } = getMinorFlags(dataset);

  if (crossMajorMinorRows.has(row) || isCrossMajorMinorRequiredRow(row)) {
    return false;
  }

  if (
    isFreshmanRegularUndergradClass(state.currentClass) &&
    isFreshmanPresetPeCode(row.code)
  ) {
    return false;
  }

  if (isExternalOnlineCode(row.code)) {
    return true;
  }

  if (isOpenGeneralElectiveRow(row)) {
    const userCampus = resolvedUserCampus ?? resolveUserCampus(dataset, state);
    const rowCampus = String(row.campus || "").trim();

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

  if (
    unlockedAdminIds &&
    unlockedAdminIds.size > 0 &&
    unlockedAdminIds.has(courseIdentity(row))
  ) {
    return true;
  }

  return rowMatchesActiveClass(row, state, dataset, normalizedActiveClassNorm);
}

export function rowAllowedForActiveClass(
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>
): boolean {
  const { minorTextRows } = getMinorFlags(dataset);
  const isMinor = minorTextRows.has(row) || isMinorTextRow(row);

  return (
    !isMinor && rowMatchesActiveScope(dataset, row, state, unlockedAdminIds)
  );
}

export function rowsForOfferingScoped(
  dataset: IndexedDataset,
  offering: CourseOffering,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  weekOnly = false,
  unlockedAdminIds?: ReadonlySet<string>,
  resolvedUserCampus?: string,
  normalizedActiveClassNorm?: string
): IndexedScheduleRow[] {
  const { minorTextRows } = getMinorFlags(dataset);

  const classNorm =
    normalizedActiveClassNorm ?? norm(activeClassQuery(state, dataset));

  return offering.rows.filter(
    (row) =>
      !minorTextRows.has(row) &&
      (!filters.campus || row.campus === filters.campus) &&
      (!filters.exam || row.exam === filters.exam) &&
      (!weekOnly || weekOK(row, state.week)) &&
      rowMatchesActiveScope(
        dataset,
        row,
        state,
        unlockedAdminIds,
        resolvedUserCampus,
        classNorm
      )
  );
}

/** 判断某行是否属于同年级同专业其他行政班的专业选修/学科开放班次（供第二轮“捡漏”模式展示） */
export function rowMatchesMajorOverflow(
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>
): boolean {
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

  return rowMatchesGradeMajorQuery(
    row,
    activeMajorQuery(state),
    activeGradeQuery(state)
  );
}

export function rowsForOfferingMajorOverflow(
  dataset: IndexedDataset,
  offering: CourseOffering,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  unlockedAdminIds?: ReadonlySet<string>
): IndexedScheduleRow[] {
  return offering.rows.filter(
    (row) =>
      (!filters.campus || row.campus === filters.campus) &&
      (!filters.exam || row.exam === filters.exam) &&
      rowMatchesMajorOverflow(dataset, row, state, unlockedAdminIds)
  );
}

function pruneOfferKeys(
  dataset: IndexedDataset,
  state: UserState,
  shouldDropKey: (offerKey: string) => boolean,
  recordUndo: boolean
): UserState {
  const dropKeys = new Set<string>();

  for (const k of state.selectedKeys) {
    if (shouldDropKey(k)) {
      dropKeys.add(k);
    }
  }

  for (const k of state.pendingKeys) {
    if (shouldDropKey(k)) {
      dropKeys.add(k);
    }
  }

  for (const list of Object.values(state.backups)) {
    for (const item of list) {
      if (item.kind === "course" && shouldDropKey(item.key)) {
        dropKeys.add(item.key);
      }
    }
  }

  if (dropKeys.size === 0) {
    return state;
  }

  const rowMap = getRowByIdMap(dataset);

  const keepRowId = (rowId: string): boolean => {
    const row = rowMap.get(String(rowId));

    return !row || !dropKeys.has(row.offerKey);
  };

  const nextSelectedKeys = state.selectedKeys.filter((k) => !dropKeys.has(k));
  const nextPendingKeys = state.pendingKeys.filter((k) => !dropKeys.has(k));
  const nextSelectedRowIds = state.selectedRowIds.filter(keepRowId);
  const nextHiddenPendingRowIds = state.hiddenPendingRowIds.filter(keepRowId);

  const cleanedBackups: Record<string, BackupTarget[]> = {};

  for (const [primaryId, list] of Object.entries(state.backups)) {
    const filtered = list.filter(
      (item) => !(item.kind === "course" && dropKeys.has(item.key))
    );

    if (filtered.length > 0) {
      cleanedBackups[primaryId] = filtered;
    }
  }

  return {
    ...state,
    ...(recordUndo ? { history: pushUndo(state) } : {}),
    selectedKeys: nextSelectedKeys,
    pendingKeys: nextPendingKeys,
    selectedRowIds: nextSelectedRowIds,
    hiddenPendingRowIds: nextHiddenPendingRowIds,
    backups: pruneOrphanBackups(
      cleanedBackups,
      nextSelectedKeys,
      state.selectedMooc
    ),
  };
}

/**
 * 一次性清理旧缓存中误选的非本班专业选修/学科开放教学班：
 * 仅移除「合班信息不含当前行政班」的 isMajorElectiveRow，保留本班有效课程、行政预选及跨年级重修必修课。
 */
export function pruneStaleMajorElectiveSelections(
  dataset: IndexedDataset,
  state: UserState
): UserState {
  if (!state.currentClass.trim() || !dataset.schedule.length) {
    return state;
  }

  const lockedSet = new Set(state.lockedKeys);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  return pruneOfferKeys(
    dataset,
    state,
    (offerKey) => {
      if (lockedSet.has(offerKey)) {
        return false;
      }

      const offer = dataset.offerMap.get(offerKey);

      if (!offer) {
        return false;
      }

      if (!offer.rows.some(isMajorElectiveRow)) {
        return false;
      }

      return !offerAllowedForActiveClass(
        dataset,
        offer,
        state,
        EMPTY_FILTERS,
        unlockedIds
      );
    },
    false
  );
}

function createMajorOverflowMatcher(
  dataset: IndexedDataset,
  state: UserState
): ((offerKey: string) => boolean) | null {
  if (
    !state.currentClass.trim() ||
    !dataset.schedule.length ||
    !getCohortPolicy(state.currentClass).allowOverflow
  ) {
    return null;
  }

  const lockedSet = new Set(state.lockedKeys);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  return (offerKey: string): boolean => {
    if (lockedSet.has(offerKey)) {
      return false;
    }

    const offer = dataset.offerMap.get(offerKey);

    if (!offer) {
      return false;
    }

    return offer.rows.some((r) =>
      rowMatchesMajorOverflow(dataset, r, state, unlockedIds)
    );
  };
}

/**
 * 检查当前课表（已选或备选）中是否包含同年级同专业外班的「捡漏」班次。
 */
export function hasMajorOverflowSelections(
  dataset: IndexedDataset,
  state: UserState
): boolean {
  const isOverflow = createMajorOverflowMatcher(dataset, state);

  if (!isOverflow) {
    return false;
  }

  for (const key of state.selectedKeys) {
    if (isOverflow(key)) {
      return true;
    }
  }

  for (const list of Object.values(state.backups)) {
    for (const entry of list) {
      if (entry.kind === "course" && isOverflow(entry.key)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * 关闭「捡漏」模式时，自动移除已选与备选中的同年级同专业外班专业选修班次（单步可撤销）；
 * 保留本班正常课程、行政预选、跨年级重修课与辅修班。
 */
export function applyClearMajorOverflowSelections(
  dataset: IndexedDataset,
  state: UserState
): UserState {
  const isOverflow = createMajorOverflowMatcher(dataset, state);

  if (!isOverflow) {
    return state;
  }

  return pruneOfferKeys(dataset, state, isOverflow, true);
}

export function offerAllowedForActiveClass(
  dataset: IndexedDataset,
  offering: CourseOffering | undefined,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  unlockedAdminIds?: ReadonlySet<string>
): boolean {
  if (!offering) {
    return false;
  }

  return (
    rowsForOfferingScoped(
      dataset,
      offering,
      state,
      filters,
      false,
      unlockedAdminIds
    ).length > 0
  );
}

export function classHits(
  dataset: IndexedDataset,
  query: string
): ClassEntry[] {
  if (!norm(query)) {
    return [];
  }

  return dataset.classes
    .filter((c) => classMatchesSearch(c.name, query))
    .sort(
      (a, b) =>
        classHitRank(a.name, query) - classHitRank(b.name, query) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name, "zh-Hans-CN")
    )
    .slice(0, 30);
}

export function resolveClassInput(
  dataset: IndexedDataset,
  query: string
): { resolved: string; ambiguous?: ClassEntry[] } {
  const normalizedQuery = normalizePhantomClassName(dataset, query);

  const exact = dataset.classes.find(
    (c) =>
      norm(c.name) === norm(normalizedQuery) ||
      classSearchNorm(c.name) === classSearchNorm(normalizedQuery)
  );

  if (exact) {
    return { resolved: exact.name };
  }

  const hits = classHits(dataset, normalizedQuery);

  if (hits.length === 1) {
    return { resolved: hits[0].name };
  }

  if (hits.length > 1) {
    return { resolved: "", ambiguous: hits.slice(0, 8) };
  }

  return { resolved: normalizedQuery };
}

export function selectedOfferings(
  dataset: IndexedDataset,
  state: UserState
): CourseOffering[] {
  return state.selectedKeys
    .map((key) => dataset.offerMap.get(key))
    .filter((o): o is CourseOffering => Boolean(o && o.rows.length > 0));
}

export function selectedRows(
  dataset: IndexedDataset,
  state: UserState
): IndexedScheduleRow[] {
  if (!state.selectedKeys.length) {
    return [];
  }

  const rowMap = getRowByIdMap(dataset);
  const rowSet = new Set(state.selectedRowIds.map(String));
  const offersWithPickedRows = new Set<string>();

  for (const id of rowSet) {
    const row = rowMap.get(id);

    if (row) {
      offersWithPickedRows.add(row.offerKey);
    }
  }

  const seenOfferKeys = new Set<string>();
  const out: IndexedScheduleRow[] = [];

  for (const offerKey of state.selectedKeys) {
    if (seenOfferKeys.has(offerKey)) {
      continue;
    }

    seenOfferKeys.add(offerKey);
    const offer = dataset.offerMap.get(offerKey);

    if (!offer) {
      continue;
    }

    const filterByRowId = offersWithPickedRows.has(offerKey);

    for (const r of offer.rows) {
      if (filterByRowId && !rowSet.has(String(r.id))) {
        continue;
      }

      out.push(r);
    }
  }

  return out;
}

export function pendingOfferKeys(
  dataset: IndexedDataset,
  state: UserState
): string[] {
  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  return uniq(
    state.pendingKeys.filter((key) => {
      const offer = dataset.offerMap.get(key);

      return Boolean(
        offer &&
        offerAllowedForActiveClass(
          dataset,
          offer,
          state,
          EMPTY_FILTERS,
          unlockedIds
        ) &&
        !state.selectedKeys.includes(key)
      );
    })
  );
}

export function selectedGeneral(
  dataset: IndexedDataset,
  state: UserState
): GeneralCourse[] {
  const set = new Set(state.selectedMooc);

  return dataset.general.filter((g) => set.has(g.gid));
}

export function visibleRows(
  dataset: IndexedDataset,
  state: UserState
): IndexedScheduleRow[] {
  return selectedRows(dataset, state).filter((r) => weekOK(r, state.week));
}

export function teachingClassRows(
  dataset: IndexedDataset,
  state: UserState,
  row: ScheduleRow
): IndexedScheduleRow[] {
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const key = teachingClassKey(row);

  const courseOffers =
    getOffersByCourseIdMap(dataset).get(courseIdentity(row)) ?? [];

  const rows: IndexedScheduleRow[] = [];

  for (const offer of courseOffers) {
    for (const x of offer.rows) {
      if (
        teachingClassKey(x) === key &&
        rowAllowedForActiveClass(dataset, x, state, unlockedIds)
      ) {
        rows.push(x);
      }
    }
  }

  return rows.sort(
    (a, b) =>
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      String(a.periodRaw || "").localeCompare(
        String(b.periodRaw || ""),
        "zh-Hans-CN"
      )
  );
}

export function keysForClass(dataset: IndexedDataset, query: string): string[] {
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

  const matched = getRowsForNormalizedClass(dataset, cacheKey).filter(
    isRequiredAutoCourse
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
    if (isAmbiguousSameCourseGroup(rows)) {
      continue;
    }

    keys.push(...rows.map((r) => r.offerKey));
  }

  const result = uniq(keys);
  byQuery.set(cacheKey, result);

  return [...result];
}

export function requiredPendingKeysForClass(
  dataset: IndexedDataset,
  query: string
): string[] {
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
}

export function selectedStats(
  dataset: IndexedDataset,
  state: UserState
): {
  credits: number;
  lockedCredits: number;
  electiveCredits: number;
  count: number;
  lockedCount: number;
  electiveCount: number;
  offline: number;
  online: number;
} {
  const off = selectedOfferings(dataset, state);
  const mo = selectedGeneral(dataset, state);
  const lockedSet = new Set(state.lockedKeys);
  const seen = new Set<string>();
  let credits = 0;
  let lockedCredits = 0;
  let electiveCredits = 0;
  let count = 0;
  let lockedCount = 0;
  let electiveCount = 0;
  let offline = 0;
  let online = 0;

  const presetIds = adminPresetCourseIds(dataset, state);

  for (const o of off) {
    const code = (o.code || "").trim();
    const name = (o.name || "").trim();

    if (!code && !name) {
      continue;
    }

    const key = `${code}|${name}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    const c = Number(o.credit) || 0;
    credits += c;
    count += 1;

    if (lockedSet.has(o.offerKey)) {
      lockedCredits += c;
      lockedCount += 1;
    } else {
      electiveCredits += c;
      electiveCount += 1;
    }

    const rows = rowsForOfferingScoped(
      dataset,
      o,
      state,
      EMPTY_FILTERS,
      false,
      presetIds
    );

    if (isOnlineRows(rows.length > 0 ? rows : o.rows)) {
      online += 1;
    } else {
      offline += 1;
    }
  }

  for (const g of mo) {
    const code = (g.code || "").trim();
    const name = (g.name || "").trim();
    const key = code || name ? `${code}|${name}` : `mooc|${g.gid}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    const c = Number(g.credit) || 0;
    credits += c;
    electiveCredits += c;
    count += 1;
    electiveCount += 1;

    if (g.online) {
      online += 1;
    } else {
      offline += 1;
    }
  }

  return {
    credits,
    lockedCredits,
    electiveCredits,
    count,
    lockedCount,
    electiveCount,
    offline,
    online,
  };
}

/** Detect the student's primary campus from their locked admin preset courses, or infer from class metadata */
export function primaryCampusForState(
  dataset: IndexedDataset,
  state: UserState
): string {
  return (
    selectedPrimaryCampus(dataset, state) || resolveUserCampus(dataset, state)
  );
}

/**
 * Mutually exclusive single-pick siblings:
 * - Same course identity (same code & name)
 * - Same single-pick category: public PE (体育)
 */
export function isSameExclusiveCourse(
  a:
    | {
        readonly code?: string;
        readonly name?: string;
        readonly block?: string;
        readonly displayBlock?: string;
      }
    | undefined,
  b:
    | {
        readonly code?: string;
        readonly name?: string;
        readonly block?: string;
        readonly displayBlock?: string;
      }
    | undefined
): boolean {
  if (!a || !b) {
    return false;
  }

  const idA = courseIdentity(a);
  const idB = courseIdentity(b);

  if (idA && idA !== "|" && idA === idB) {
    return true;
  }

  const blockA = a.displayBlock || a.block || "";
  const blockB = b.displayBlock || b.block || "";

  if (blockA === "体育" && blockB === "体育") {
    return true;
  }

  if (
    isFreshmanNationalSecurityCode(a.code) &&
    isFreshmanNationalSecurityCode(b.code)
  ) {
    return true;
  }

  return false;
}

/** Check whether a candidate's sessions collide with currently selected courses (all weeks overlap) */
export function findSessionConflicts(
  selected: readonly IndexedScheduleRow[],
  candidateSessions: readonly SessionPart[],
  exclude?: {
    readonly offerKey?: string;
    readonly code?: string;
    readonly name?: string;
    readonly block?: string;
    readonly lockedKeys?: ReadonlySet<string>;
  }
): string[] {
  const conflicts = new Set<string>();

  for (const s of candidateSessions) {
    if (!s.weekday || !s.start || !s.end) {
      continue;
    }

    for (const r of selected) {
      if (exclude?.offerKey && r.offerKey === exclude.offerKey) {
        continue;
      }

      if (
        exclude &&
        !exclude.lockedKeys?.has(r.offerKey) &&
        isSameExclusiveCourse(r, exclude)
      ) {
        continue;
      }

      if (r.weekday !== s.weekday || !r.start || !r.end) {
        continue;
      }

      if (s.start > r.end || r.start > s.end) {
        continue;
      }

      const weeksOverlap =
        !s.weekNumbers.length ||
        !r.weeks.length ||
        s.weekNumbers.some((w) => r.weeks.includes(w));

      if (!weeksOverlap) {
        continue;
      }

      conflicts.add(r.name);
    }
  }

  return [...conflicts];
}

export function dropCourseFrom(
  dataset: IndexedDataset,
  list: readonly string[],
  id: string
): string[] {
  return list.filter((key) => {
    const offer = dataset.offerMap.get(key);

    return !offer || courseIdentity(offer) !== id;
  });
}

export function dropRowIdsForCourse(
  dataset: IndexedDataset,
  rowIds: readonly string[],
  id: string
): string[] {
  const rowMap = getRowByIdMap(dataset);

  return rowIds.filter((rowId) => {
    const row = rowMap.get(String(rowId));
    const offer = row ? dataset.offerMap.get(row.offerKey) : undefined;

    return !offer || courseIdentity(offer) !== id;
  });
}

function dropExclusiveFrom(
  dataset: IndexedDataset,
  list: readonly string[],
  base: CourseOffering,
  lockedKeys: readonly string[]
): string[] {
  const lockedSet = new Set(lockedKeys);

  return list.filter((key) => {
    if (lockedSet.has(key)) {
      return true;
    }

    const offer = dataset.offerMap.get(key);

    return !offer || !isSameExclusiveCourse(offer, base);
  });
}

function dropRowIdsForExclusive(
  dataset: IndexedDataset,
  rowIds: readonly string[],
  base: CourseOffering,
  lockedKeys: readonly string[]
): string[] {
  const lockedSet = new Set(lockedKeys);
  const rowMap = getRowByIdMap(dataset);

  return rowIds.filter((rowId) => {
    const row = rowMap.get(String(rowId));

    if (!row || lockedSet.has(row.offerKey)) {
      return true;
    }

    const offer = dataset.offerMap.get(row.offerKey);

    return !offer || !isSameExclusiveCourse(offer, base);
  });
}

function minimumPlanCreditLimit(
  dataset: IndexedDataset,
  baseState: UserState,
  lockedKeys: readonly string[],
  pendingKeys: readonly string[]
): number {
  const seenLocked = new Set<string>();
  let lockedCredits = 0;

  for (const key of lockedKeys) {
    const offer = dataset.offerMap.get(key);

    if (!offer) {
      continue;
    }

    const id = courseIdentity(offer);

    if (seenLocked.has(id)) {
      continue;
    }

    seenLocked.add(id);
    lockedCredits += Number(offer.credit) || 0;
  }

  let mandatoryPendingCredits = 0;

  if (isFreshmanRegularUndergradClass(baseState.currentClass)) {
    mandatoryPendingCredits = 1;
  } else {
    const groupMinCredit = new Map<string, number>();

    for (const key of pendingKeys) {
      const offer = dataset.offerMap.get(key);

      if (!offer || !offerAllowedForActiveClass(dataset, offer, baseState)) {
        continue;
      }

      const id = courseIdentity(offer);

      if (seenLocked.has(id)) {
        continue;
      }

      const groupKey = offer.block === "体育" ? "__PE__" : id;
      const cr = Number(offer.credit) || 0;

      if (cr <= 0) {
        continue;
      }

      const prev = groupMinCredit.get(groupKey);

      if (prev === undefined || cr < prev) {
        groupMinCredit.set(groupKey, cr);
      }
    }

    for (const cr of groupMinCredit.values()) {
      mandatoryPendingCredits += cr;
    }
  }

  return Math.max(
    DEFAULT_CREDIT_LIMIT,
    Math.ceil(lockedCredits + mandatoryPendingCredits)
  );
}

function offerCodeSectionKey(offer: CourseOffering): string {
  const code = String(offer.code || "").trim();
  const classCode = String(offer.rows[0]?.classCode || "").trim();

  return code && classCode ? `${code}|${classCode}` : "";
}

function parseOfferKeyCodeSection(offerKey: string): string {
  const parts = String(offerKey || "").split("|");

  if (parts.length < 2) {
    return "";
  }

  const code = parts[0].trim();
  const classCode = parts[1].trim();

  return code && classCode ? `${code}|${classCode}` : "";
}

/**
 * 当底层课表数据更新（如教务发布 v4 调整任课教师、增删行导致顺序 row.id 偏移或修正合班信息）时，
 * 无损迁移用户持久化选课状态：
 * - 按 `code|classCode` 自动重映射因换老师而变更的 `offerKey`（覆盖 lockedKeys / selectedKeys / pendingKeys / backups）；
 * - 修复或重映射因中间插入排课行而整体偏移的 `selectedRowIds` / `hiddenPendingRowIds`，杜绝跨课污染；
 * - 若新课表消除了合班歧义从而新增本班自动锁定预选课（如移除冗余合班），自动补齐锁定预选并替换越权旧班次。
 */
export function reconcileStateForDataset(
  nextDataset: IndexedDataset,
  state: UserState,
  prevDataset?: IndexedDataset
): UserState {
  if (!nextDataset.schedule.length) {
    return state;
  }

  const hasPrev = Boolean(prevDataset && prevDataset.schedule.length > 0);
  const byCodeSection = new Map<string, CourseOffering>();

  for (const offer of nextDataset.offerings) {
    const cc = offerCodeSectionKey(offer);

    if (cc && !byCodeSection.has(cc)) {
      byCodeSection.set(cc, offer);
    }
  }

  const remapKey = (key: string): string | null => {
    if (nextDataset.offerMap.has(key)) {
      return key;
    }

    const prevOffer = hasPrev ? prevDataset?.offerMap.get(key) : undefined;

    const cc = prevOffer
      ? offerCodeSectionKey(prevOffer)
      : parseOfferKeyCodeSection(key);

    if (!cc) {
      return null;
    }

    return byCodeSection.get(cc)?.offerKey ?? null;
  };

  const remapKeyList = (keys: readonly string[]): string[] =>
    uniq(
      keys.flatMap((key) => {
        const mapped = remapKey(key);

        return mapped ? [mapped] : [];
      })
    );

  const normalizedClass = state.currentClass
    ? normalizePhantomClassName(nextDataset, state.currentClass)
    : "";

  let nextLockedKeys = remapKeyList(state.lockedKeys);
  let nextSelectedKeys = remapKeyList(state.selectedKeys);
  let nextPendingKeys = remapKeyList(state.pendingKeys);

  // Sync newly disambiguated auto-locked presets (both on hot-refresh and cold-boot)
  if (normalizedClass) {
    const prevPresetIds =
      hasPrev && prevDataset
        ? new Set(
            keysForClass(prevDataset, normalizedClass).flatMap((k) => {
              const o = prevDataset.offerMap.get(k);

              return o ? [courseIdentity(o)] : [];
            })
          )
        : null;

    const lockedSet = new Set(nextLockedKeys);

    const pendingCourseIds = new Set(
      nextPendingKeys.flatMap((k) => {
        const o = nextDataset.offerMap.get(k);

        return o ? [courseIdentity(o)] : [];
      })
    );

    const baseStateForScope: UserState = {
      ...state,
      currentClass: normalizedClass,
      lockedKeys: nextLockedKeys,
    };

    for (const presetKey of keysForClass(nextDataset, normalizedClass)) {
      const presetOffer = nextDataset.offerMap.get(presetKey);

      if (!presetOffer || lockedSet.has(presetKey)) {
        continue;
      }

      const cid = courseIdentity(presetOffer);

      const hasOutOfScopePick = nextSelectedKeys.some((k) => {
        const o = nextDataset.offerMap.get(k);

        return Boolean(
          o &&
          courseIdentity(o) === cid &&
          !offerAllowedForActiveClass(nextDataset, o, baseStateForScope)
        );
      });

      const isNewlyDisambiguated = prevPresetIds
        ? !prevPresetIds.has(cid)
        : pendingCourseIds.has(cid) || hasOutOfScopePick;

      if (!isNewlyDisambiguated) {
        continue;
      }

      lockedSet.add(presetKey);
      nextLockedKeys = uniq([...nextLockedKeys, presetKey]);
      nextSelectedKeys = nextSelectedKeys.filter((k) => {
        const o = nextDataset.offerMap.get(k);

        if (!o || courseIdentity(o) !== cid) {
          return true;
        }

        return offerAllowedForActiveClass(nextDataset, o, baseStateForScope);
      });

      const alreadyHasValidPick = nextSelectedKeys.some((k) => {
        const o = nextDataset.offerMap.get(k);

        return Boolean(o && courseIdentity(o) === cid);
      });

      if (!alreadyHasValidPick) {
        nextSelectedKeys = uniq([...nextSelectedKeys, presetKey]);
      }

      nextPendingKeys = nextPendingKeys.filter((k) => {
        const o = nextDataset.offerMap.get(k);

        return !o || courseIdentity(o) !== cid;
      });
    }
  }

  const selectedKeySet = new Set(nextSelectedKeys);
  const pendingKeySet = new Set(nextPendingKeys);
  const nextRowMap = getRowByIdMap(nextDataset);

  const remapRowIds = (
    rawIds: readonly string[],
    allowedOfferKeys: ReadonlySet<string>,
    expandFullOfferOnPartial: boolean
  ): string[] => {
    if (!rawIds.length) {
      return [];
    }

    const byOffer = new Map<string, string[]>();

    const pushMapped = (offerKey: string, rowId: string) => {
      const list = byOffer.get(offerKey);

      if (list) {
        list.push(rowId);
      } else {
        byOffer.set(offerKey, [rowId]);
      }
    };

    if (hasPrev && prevDataset) {
      for (const id of rawIds) {
        const oldRow = findScheduleRowById(prevDataset, id);

        if (!oldRow) {
          continue;
        }

        const mappedKey = remapKey(oldRow.offerKey);

        if (!mappedKey || !allowedOfferKeys.has(mappedKey)) {
          continue;
        }

        const nextOffer = nextDataset.offerMap.get(mappedKey);

        if (!nextOffer) {
          continue;
        }

        const exact = nextOffer.rows.find(
          (r) =>
            r.weekday === oldRow.weekday &&
            r.start === oldRow.start &&
            r.end === oldRow.end &&
            r.weeksRaw === oldRow.weeksRaw
        );

        if (exact) {
          pushMapped(mappedKey, String(exact.id));
        } else {
          for (const r of nextOffer.rows) {
            pushMapped(mappedKey, String(r.id));
          }
        }
      }
    } else {
      for (const id of rawIds) {
        const row = nextRowMap.get(String(id));

        if (!row || !allowedOfferKeys.has(row.offerKey)) {
          continue;
        }

        pushMapped(row.offerKey, String(row.id));
      }
    }

    const out: string[] = [];

    for (const [offerKey, pickedIds] of byOffer) {
      const offer = nextDataset.offerMap.get(offerKey);

      if (!offer) {
        continue;
      }

      const deduped = uniq(pickedIds);

      if (expandFullOfferOnPartial && deduped.length < offer.rows.length) {
        out.push(...offer.rows.map((r) => String(r.id)));
      } else {
        out.push(...deduped);
      }
    }

    return uniq(out);
  };

  const nextSelectedRowIds = remapRowIds(
    state.selectedRowIds,
    selectedKeySet,
    true
  );

  const nextHiddenPendingRowIds = remapRowIds(
    state.hiddenPendingRowIds,
    pendingKeySet,
    false
  );

  const remappedBackups: Record<string, BackupTarget[]> = {};

  for (const [primaryId, list] of Object.entries(state.backups)) {
    const parsed = parseBackupPrimaryId(primaryId);

    if (!parsed) {
      continue;
    }

    let nextPrimaryId = primaryId;

    if (parsed.kind === "course") {
      const mappedPrimary = remapKey(parsed.key);

      if (!mappedPrimary) {
        continue;
      }

      nextPrimaryId = backupPrimaryId("course", mappedPrimary);
    }

    const targets: BackupTarget[] = [];

    for (const item of list) {
      if (item.kind === "course") {
        const mappedTarget = remapKey(item.key);

        if (mappedTarget) {
          targets.push({ kind: "course", key: mappedTarget });
        }
      } else {
        targets.push({ kind: "general", key: item.key });
      }
    }

    if (targets.length > 0) {
      remappedBackups[nextPrimaryId] = [
        ...(remappedBackups[nextPrimaryId] ?? []),
        ...targets,
      ];
    }
  }

  const nextBackups = pruneOrphanBackups(
    remappedBackups,
    nextSelectedKeys,
    state.selectedMooc
  );

  let nextCreditLimit = state.creditLimit;

  if (normalizedClass) {
    const floor = minimumPlanCreditLimit(
      nextDataset,
      { ...state, currentClass: normalizedClass },
      nextLockedKeys,
      nextPendingKeys
    );

    if (nextCreditLimit < floor) {
      nextCreditLimit = floor;
    }
  }

  const nextRequiredSeededClass = state.requiredSeededClass
    ? normalizePhantomClassName(nextDataset, state.requiredSeededClass)
    : state.requiredSeededClass;

  const unchanged =
    normalizedClass === state.currentClass &&
    nextRequiredSeededClass === state.requiredSeededClass &&
    nextCreditLimit === state.creditLimit &&
    JSON.stringify(nextLockedKeys) === JSON.stringify(state.lockedKeys) &&
    JSON.stringify(nextSelectedKeys) === JSON.stringify(state.selectedKeys) &&
    JSON.stringify(nextPendingKeys) === JSON.stringify(state.pendingKeys) &&
    JSON.stringify(nextSelectedRowIds) ===
      JSON.stringify(state.selectedRowIds) &&
    JSON.stringify(nextHiddenPendingRowIds) ===
      JSON.stringify(state.hiddenPendingRowIds) &&
    JSON.stringify(nextBackups) === JSON.stringify(state.backups);

  if (unchanged) {
    return state;
  }

  return {
    ...state,
    currentClass: normalizedClass,
    requiredSeededClass: nextRequiredSeededClass,
    creditLimit: nextCreditLimit,
    lockedKeys: nextLockedKeys,
    selectedKeys: nextSelectedKeys,
    pendingKeys: nextPendingKeys,
    selectedRowIds: nextSelectedRowIds,
    hiddenPendingRowIds: nextHiddenPendingRowIds,
    backups: nextBackups,
  };
}

export function applyLoadClass(
  dataset: IndexedDataset,
  state: UserState,
  className: string,
  append: boolean
): UserState {
  const resolvedClass = normalizePhantomClassName(dataset, className);
  const keys = keysForClass(dataset, resolvedClass);
  const pending = requiredPendingKeysForClass(dataset, resolvedClass);

  const nextBase: UserState = {
    ...state,
    currentClass: resolvedClass,
    requiredSeededClass: resolvedClass,
    history: pushUndo(state),
  };

  const keep = append
    ? state.selectedKeys.filter((k) =>
        offerAllowedForActiveClass(dataset, dataset.offerMap.get(k), nextBase)
      )
    : [];

  const keepSet = new Set(keep);
  const keepPending = append ? pendingOfferKeys(dataset, nextBase) : [];

  const nextLocked = append
    ? uniq([...state.lockedKeys.filter((k) => keepSet.has(k)), ...keys])
    : keys;

  const nextSelectedKeys = append ? uniq([...keep, ...keys]) : keys;

  const nextSelectedMooc =
    append && getCohortPolicy(resolvedClass).allowOnline
      ? state.selectedMooc
      : [];

  const nextPendingKeys = uniq([...(append ? keepPending : []), ...pending]);

  const planMinLimit = minimumPlanCreditLimit(
    dataset,
    nextBase,
    nextLocked,
    nextPendingKeys
  );

  const nextCreditLimit =
    append || state.currentClass === resolvedClass
      ? Math.max(state.creditLimit, planMinLimit)
      : planMinLimit;

  return {
    ...nextBase,
    creditLimit: nextCreditLimit,
    lockedKeys: nextLocked,
    selectedKeys: nextSelectedKeys,
    selectedMooc: nextSelectedMooc,
    pendingKeys: nextPendingKeys,
    selectedRowIds: append
      ? state.selectedRowIds.filter((id) => {
          const row = getRowByIdMap(dataset).get(String(id));

          return Boolean(
            row && rowAllowedForActiveClass(dataset, row, nextBase)
          );
        })
      : [],
    hiddenPendingRowIds: append ? state.hiddenPendingRowIds : [],
    backups: append
      ? pruneOrphanBackups(state.backups, nextSelectedKeys, nextSelectedMooc)
      : {},
  };
}

export function applySelectKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  rowId?: string | number,
  allowCrossScope = false
): UserState {
  const base = dataset.offerMap.get(offerKey);

  if (!base) {
    return state;
  }

  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  if (
    !allowCrossScope &&
    !offerAllowedForActiveClass(
      dataset,
      base,
      state,
      EMPTY_FILTERS,
      unlockedIds
    )
  ) {
    return state;
  }

  const picked =
    rowId !== undefined ? getRowByIdMap(dataset).get(String(rowId)) : undefined;

  if (
    rowId !== undefined &&
    (!picked || courseIdentity(picked) !== courseIdentity(base))
  ) {
    return state;
  }

  const groupRows = picked
    ? allowCrossScope
      ? (getOffersByCourseIdMap(dataset).get(courseIdentity(picked)) ?? [])
          .flatMap((o) => o.rows)
          .filter((x) => teachingClassKey(x) === teachingClassKey(picked))
          .sort(
            (a, b) =>
              (a.weekday || 9) - (b.weekday || 9) ||
              (a.start || 99) - (b.start || 99)
          )
      : teachingClassRows(dataset, state, picked)
    : [];

  const rowIds = picked ? groupRows.map((x) => String(x.id)) : [];
  const keys = picked ? uniq(groupRows.map((x) => x.offerKey)) : [offerKey];

  const nextSelectedKeys = uniq([
    ...dropExclusiveFrom(dataset, state.selectedKeys, base, state.lockedKeys),
    ...keys,
  ]);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    selectedRowIds: uniq([
      ...dropRowIdsForExclusive(
        dataset,
        state.selectedRowIds,
        base,
        state.lockedKeys
      ),
      ...rowIds,
    ]),
    hiddenPendingRowIds: dropRowIdsForExclusive(
      dataset,
      state.hiddenPendingRowIds,
      base,
      state.lockedKeys
    ),
    pendingKeys: dropExclusiveFrom(
      dataset,
      state.pendingKeys,
      base,
      state.lockedKeys
    ),
    backups: pruneOrphanBackups(
      state.backups,
      nextSelectedKeys,
      state.selectedMooc
    ),
  };
}

export function applyAddKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  allowCrossScope = false
): UserState {
  const next = dataset.offerMap.get(offerKey);

  if (!next) {
    return state;
  }

  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  if (
    !allowCrossScope &&
    !offerAllowedForActiveClass(
      dataset,
      next,
      state,
      EMPTY_FILTERS,
      unlockedIds
    )
  ) {
    return state;
  }

  const nextSelectedKeys = uniq([
    ...dropExclusiveFrom(dataset, state.selectedKeys, next, state.lockedKeys),
    offerKey,
  ]);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    pendingKeys: dropExclusiveFrom(
      dataset,
      state.pendingKeys,
      next,
      state.lockedKeys
    ),
    selectedRowIds: dropRowIdsForExclusive(
      dataset,
      state.selectedRowIds,
      next,
      state.lockedKeys
    ),
    hiddenPendingRowIds: dropRowIdsForExclusive(
      dataset,
      state.hiddenPendingRowIds,
      next,
      state.lockedKeys
    ),
    backups: pruneOrphanBackups(
      state.backups,
      nextSelectedKeys,
      state.selectedMooc
    ),
  };
}

export function applyRemoveKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string
): UserState {
  if (state.lockedKeys.includes(offerKey)) {
    return state;
  }

  const base = dataset.offerMap.get(offerKey);

  if (!base) {
    const nextSelectedKeys = state.selectedKeys.filter((x) => x !== offerKey);

    return {
      ...state,
      history: pushUndo(state),
      selectedKeys: nextSelectedKeys,
      backups: pruneOrphanBackups(
        state.backups,
        nextSelectedKeys,
        state.selectedMooc
      ),
    };
  }

  const id = courseIdentity(base);
  const nextSelectedKeys = dropCourseFrom(dataset, state.selectedKeys, id);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    selectedRowIds: dropRowIdsForCourse(dataset, state.selectedRowIds, id),
    pendingKeys: dropCourseFrom(dataset, state.pendingKeys, id),
    hiddenPendingRowIds: dropRowIdsForCourse(
      dataset,
      state.hiddenPendingRowIds,
      id
    ),
    backups: pruneOrphanBackups(
      state.backups,
      nextSelectedKeys,
      state.selectedMooc
    ),
  };
}

export function applyRemoveSelectedRow(
  dataset: IndexedDataset,
  state: UserState,
  rowId: string | number
): UserState {
  const row = getRowByIdMap(dataset).get(String(rowId));

  if (!row || state.lockedKeys.includes(row.offerKey)) {
    return state;
  }

  const base = dataset.offerMap.get(row.offerKey);
  const id = courseIdentity(base);
  const targetTcKey = teachingClassKey(row);

  const removeIds = new Set(
    (getOffersByCourseIdMap(dataset).get(id) ?? [])
      .flatMap((o) => o.rows)
      .filter(
        (x) =>
          teachingClassKey(x) === targetTcKey &&
          !state.lockedKeys.includes(x.offerKey)
      )
      .map((x) => String(x.id))
  );

  const current = selectedRows(dataset, state).filter(
    (x) => courseIdentity(dataset.offerMap.get(x.offerKey)) === id
  );

  const rest = current.filter((x) => !removeIds.has(String(x.id)));

  const nextSelectedKeys = uniq([
    ...dropCourseFrom(dataset, state.selectedKeys, id),
    ...rest.map((x) => x.offerKey),
  ]);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: nextSelectedKeys,
    selectedRowIds: uniq([
      ...dropRowIdsForCourse(dataset, state.selectedRowIds, id),
      ...rest.map((x) => String(x.id)),
    ]),
    backups: pruneOrphanBackups(
      state.backups,
      nextSelectedKeys,
      state.selectedMooc
    ),
  };
}

export function applyAddBackup(
  state: UserState,
  primaryId: string,
  target: BackupTarget
): UserState {
  if (backupPrimaryId(target.kind, target.key) === primaryId) {
    return state;
  }

  if (target.kind === "course" && state.selectedKeys.includes(target.key)) {
    return state;
  }

  if (target.kind === "general" && state.selectedMooc.includes(target.key)) {
    return state;
  }

  const existing = state.backups[primaryId] ?? [];

  if (existing.length >= MAX_BACKUPS_PER_COURSE) {
    return state;
  }

  if (existing.some((b) => b.kind === target.kind && b.key === target.key)) {
    return state;
  }

  const nextBackups = cloneBackups(state.backups);
  nextBackups[primaryId] = [
    ...existing,
    { kind: target.kind, key: target.key },
  ];

  return {
    ...state,
    history: pushUndo(state),
    backups: nextBackups,
  };
}

export function applyRemoveBackup(
  state: UserState,
  primaryId: string,
  target: BackupTarget
): UserState {
  const existing = state.backups[primaryId];

  if (!existing?.length) {
    return state;
  }

  const filtered = existing.filter(
    (b) => !(b.kind === target.kind && b.key === target.key)
  );

  if (filtered.length === existing.length) {
    return state;
  }

  const nextBackups: Record<string, BackupTarget[]> = {};

  for (const [id, list] of Object.entries(state.backups)) {
    if (id === primaryId) {
      if (filtered.length > 0) {
        nextBackups[id] = filtered;
      }
    } else {
      nextBackups[id] = list.map((b) => ({ ...b }));
    }
  }

  return {
    ...state,
    history: pushUndo(state),
    backups: nextBackups,
  };
}

export function applyUndo(state: UserState): UserState {
  if (!state.history.length) {
    return state;
  }

  const prev = state.history.at(-1);

  if (!prev) {
    return state;
  }

  return {
    ...state,
    ...prev,
    creditLimit: prev.creditLimit ?? state.creditLimit,
    lockedKeys: prev.lockedKeys ?? state.lockedKeys,
    backups: prev.backups ? cloneBackups(prev.backups) : {},
    priorExternalOnlineCredits: state.priorExternalOnlineCredits,
    priorSchoolMoocCredits: state.priorSchoolMoocCredits,
    completedModules: state.completedModules,
    priorModuleCredits: state.priorModuleCredits,
    req: state.req,
    history: state.history.slice(0, -1),
  };
}

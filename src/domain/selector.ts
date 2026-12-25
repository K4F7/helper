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
  isRequiredAutoCourse,
  isRequiredCourse,
  isSchoolMoocCode,
  normalizeBlocks,
  rowBlock,
} from './classification';
import {
  baseMajorName,
  classGradeToken,
  classHitRank,
  classMajorToken,
  classMatchesSearch,
  classSearchNorm,
  parseClassMeta,
  rowClassBlob,
  rowMatchesClassQuery,
  rowMatchesGradeMajorQuery,
  splitClassTokens,
} from './classMatch';
import { DEFAULT_BLOCKS, DEFAULT_CREDIT_LIMIT, MAX_BACKUPS_PER_COURSE } from './constants';
import { courseIdentity, isAmbiguousSameCourseGroup, teachingClassKey } from './courseMeta';
import { norm, uniq } from './format';
import { SEMESTER_CONFIG } from './semesterConfig';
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
  UserStateSnapshot,
} from './types';

export const EMPTY_FILTERS: CandidateFilters = { campus: '', exam: '' };

export function createEmptyDataset(): CourseDataset {
  return {
    blocks: [...DEFAULT_BLOCKS],
    classes: [],
    schedule: [],
    generalCourses: [],
    meta: {
      label: '未导入课表',
      source: 'empty',
      updatedAt: '',
    },
  };
}

export function createDefaultState(): UserState {
  return {
    week: 1,
    creditLimit: DEFAULT_CREDIT_LIMIT,
    currentClass: '',
    requiredSeededClass: '',
    lockedKeys: [],
    selectedKeys: [],
    selectedRowIds: [],
    hiddenPendingRowIds: [],
    pendingKeys: [],
    selectedMooc: [],
    backups: {},
    done: [],
    req: {},
    priorExternalOnlineCredits: 0,
    priorSchoolMoocCredits: 0,
    completedModules: [],
    history: [],
  };
}

export function backupPrimaryId(kind: 'course' | 'general', key: string): string {
  return `${kind}:${key}`;
}

export function parseBackupPrimaryId(primaryId: string): BackupTarget | null {
  if (primaryId.startsWith('course:')) {
    const key = primaryId.slice('course:'.length);
    return key ? { kind: 'course', key } : null;
  }
  if (primaryId.startsWith('general:')) {
    const key = primaryId.slice('general:'.length);
    return key ? { kind: 'general', key } : null;
  }
  return null;
}

function cloneBackups(
  backups: Readonly<Record<string, readonly BackupTarget[]>>,
): Record<string, BackupTarget[]> {
  const out: Record<string, BackupTarget[]> = {};
  for (const [k, list] of Object.entries(backups)) {
    if (list.length > 0) {
      out[k] = list.map((item) => ({ kind: item.kind, key: item.key }));
    }
  }
  return out;
}

export function pruneOrphanBackups(
  backups: Readonly<Record<string, readonly BackupTarget[]>>,
  selectedKeys: readonly string[],
  selectedMooc: readonly string[],
): Record<string, BackupTarget[]> {
  const validPrimaries = new Set<string>([
    ...selectedKeys.map((k) => backupPrimaryId('course', k)),
    ...selectedMooc.map((g) => backupPrimaryId('general', g)),
  ]);
  const out: Record<string, BackupTarget[]> = {};
  for (const [primaryId, list] of Object.entries(backups)) {
    if (!validPrimaries.has(primaryId) || list.length === 0) continue;
    out[primaryId] = list.map((item) => ({ kind: item.kind, key: item.key }));
  }
  return out;
}

export function takeSnapshot(state: UserState): UserStateSnapshot {
  return {
    week: state.week,
    creditLimit: state.creditLimit,
    currentClass: state.currentClass,
    requiredSeededClass: state.requiredSeededClass,
    lockedKeys: [...state.lockedKeys],
    selectedKeys: [...state.selectedKeys],
    selectedRowIds: [...state.selectedRowIds],
    hiddenPendingRowIds: [...state.hiddenPendingRowIds],
    pendingKeys: [...state.pendingKeys],
    selectedMooc: [...state.selectedMooc],
    backups: cloneBackups(state.backups),
    done: state.done.map((d) => ({ ...d })),
    req: { ...state.req },
  };
}

export function pushUndo(state: UserState): readonly UserStateSnapshot[] {
  const next = [...state.history, takeSnapshot(state)];
  return next.length > 30 ? next.slice(next.length - 30) : next;
}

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
    const displayBlock = rowBlock(item);
    const row: IndexedScheduleRow = {
      ...item,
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
        exam: row.exam || '',
        classText: row.classText,
        searchText: '',
        rows: [],
        campus: new Set(),
        places: new Set(),
        times: new Set(),
      };
      offerMap.set(row.offerKey, offer);
    }

    offer.rows.push(row);
    offer.searchText += ` ${row.searchText || ''}`;
    if (row.campus) offer.campus.add(row.campus);
    if (row.place) offer.places.add(row.place);
    if (row.periodRaw) offer.times.add(`${row.weeksRaw || ''} ${row.periodRaw}`.trim());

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

  const meta: DatasetMeta = raw.meta ?? {
    label: schedule.length ? `已加载 ${schedule.length} 条排课` : '未导入课表',
    source: schedule.length ? 'local-json' : 'empty',
    updatedAt: new Date().toISOString(),
  };

  return {
    raw,
    meta,
    schedule,
    general: raw.generalCourses,
    classes: raw.classes,
    blocks,
    offerMap: finalOfferMap,
    offerings,
    campuses: uniq(schedule.map((r) => r.campus)),
    exams: uniq(schedule.map((r) => r.exam)),
  };
}

export function activeClassQuery(state: UserState): string {
  return state.currentClass.trim();
}

export function activeMajorQuery(state: UserState): string {
  return classMajorToken(activeClassQuery(state));
}

export function activeGradeQuery(state: UserState): string {
  return classGradeToken(activeClassQuery(state));
}

/** 判定是否为当届大一普通本科班（排除 26 级专升本 S/UC 班与少数民族预科班，按通知专升本须参加两轮选课） */
export function isFreshmanRegularUndergradClass(className: string): boolean {
  const s = String(className || '').trim();
  if (!s) return false;
  if (s.includes('预科')) return false;
  if (/^\d{2}.+(?:S|UC)\d+班$/i.test(s)) return false;
  return parseClassMeta(s).grade === SEMESTER_CONFIG.freshman.grade;
}

export function weekOK(row: ScheduleRow, week: number): boolean {
  return !row.weeks.length || row.weeks.includes(week);
}

export function rowMatchesActiveClass(row: ScheduleRow, state: UserState): boolean {
  const q = activeClassQuery(state);
  if (!q) return true;
  if (!rowClassBlob(row).trim()) return true;
  return rowMatchesClassQuery(row, q);
}

const rowByIdCache = new WeakMap<IndexedDataset, Map<string, IndexedScheduleRow>>();
const offersByCourseIdCache = new WeakMap<IndexedDataset, Map<string, CourseOffering[]>>();
const keysForClassCache = new WeakMap<IndexedDataset, Map<string, string[]>>();
const campusInferenceCache = new WeakMap<
  IndexedDataset,
  {
    classToCampus: Map<string, string>;
    majorToCampus: Map<string, string>;
  }
>();

function getCampusInferenceMaps(dataset: IndexedDataset) {
  let cached = campusInferenceCache.get(dataset);
  if (cached) return cached;

  const classVotes = new Map<string, Map<string, number>>();
  for (const row of dataset.schedule) {
    const campus = String(row.campus || '').trim();
    if (!campus || isMinorTextRow(row)) continue;
    const tokens = splitClassTokens(row.adminClass || row.classText);
    if (tokens.length === 0 || tokens.length > 12) continue;
    for (const tok of tokens) {
      let votes = classVotes.get(tok);
      if (!votes) {
        votes = new Map();
        classVotes.set(tok, votes);
      }
      votes.set(campus, (votes.get(campus) ?? 0) + 1);
    }
  }

  const classToCampus = new Map<string, string>();
  const majorVotes = new Map<string, Map<string, number>>();
  for (const [cls, votes] of classVotes) {
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!best) continue;
    classToCampus.set(cls, best);
    const major = parseClassMeta(cls).major;
    for (const key of new Set([major, baseMajorName(major)].filter(Boolean))) {
      let mVotes = majorVotes.get(key);
      if (!mVotes) {
        mVotes = new Map();
        majorVotes.set(key, mVotes);
      }
      mVotes.set(best, (mVotes.get(best) ?? 0) + 1);
    }
  }

  const majorToCampus = new Map<string, string>();
  for (const [major, votes] of majorVotes) {
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (best) majorToCampus.set(major, best);
  }

  cached = { classToCampus, majorToCampus };
  campusInferenceCache.set(dataset, cached);
  return cached;
}

/** 通过窄合班排课表反推 15* 校级慕课教学班所属校区（#001/#002/#003 分别对应不同校区） */
export function inferMoocRowCampus(dataset: IndexedDataset, row: ScheduleRow): string {
  const explicit = String(row.campus || '').trim();
  if (explicit) return explicit;
  const tokens = splitClassTokens(row.adminClass || row.classText);
  if (!tokens.length) return '';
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
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

function resolveUserCampus(dataset: IndexedDataset, state: UserState): string {
  const fromSelected = primaryCampusForState(dataset, state);
  if (fromSelected) return fromSelected;
  const cls = activeClassQuery(state);
  if (!cls) return '';
  const { classToCampus, majorToCampus } = getCampusInferenceMaps(dataset);
  const direct = classToCampus.get(cls);
  if (direct) return direct;
  const meta = parseClassMeta(cls);
  return majorToCampus.get(meta.major) || majorToCampus.get(baseMajorName(meta.major)) || '';
}

function getRowByIdMap(dataset: IndexedDataset): Map<string, IndexedScheduleRow> {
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
  rowId: string | number,
): IndexedScheduleRow | undefined {
  return getRowByIdMap(dataset).get(String(rowId));
}

export function getOffersByCourseIdMap(dataset: IndexedDataset): Map<string, CourseOffering[]> {
  let map = offersByCourseIdCache.get(dataset);
  if (!map) {
    map = new Map();
    for (const offer of dataset.offerings) {
      const id = courseIdentity(offer);
      const list = map.get(id);
      if (list) list.push(offer);
      else map.set(id, [offer]);
    }
    offersByCourseIdCache.set(dataset, map);
  }
  return map;
}

/** 当前行政班全部行政预选课的课程身份（code|name） */
export function adminPresetCourseIds(dataset: IndexedDataset, state: UserState): Set<string> {
  const ids = new Set<string>();
  for (const k of keysForClass(dataset, state.currentClass)) {
    const o = dataset.offerMap.get(k);
    if (o) ids.add(courseIdentity(o));
  }
  return ids;
}

/** 已解锁的行政预选课程（按 code|name 识别），放开该门课全部同课教学班供换班 */
export function unlockedAdminCourseIds(dataset: IndexedDataset, state: UserState): Set<string> {
  const lockedCourseIds = new Set<string>();
  for (const k of state.lockedKeys) {
    const o = dataset.offerMap.get(k);
    if (o) lockedCourseIds.add(courseIdentity(o));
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
): boolean {
  if (isCrossMajorMinorRequiredRow(row, activeMajorQuery(state))) return false;
  if (isFreshmanRegularUndergradClass(state.currentClass) && isFreshmanPresetPeCode(row.code)) {
    return false;
  }
  if (isExternalOnlineCode(row.code)) return true;
  if (isOpenGeneralElectiveRow(row)) {
    const userCampus = resolveUserCampus(dataset, state);
    const rowCampus = String(row.campus || '').trim();
    if (userCampus && rowCampus) return rowCampus === userCampus;
    return true;
  }
  if (isSchoolMoocCode(row.code)) {
    if (rowMatchesActiveClass(row, state)) return true;
    const userCampus = resolveUserCampus(dataset, state);
    const moocCampus = inferMoocRowCampus(dataset, row);
    if (userCampus && moocCampus) return moocCampus === userCampus;
    return true;
  }
  if (unlockedAdminIds && unlockedAdminIds.size > 0 && unlockedAdminIds.has(courseIdentity(row))) {
    return true;
  }
  return rowMatchesActiveClass(row, state);
}

export function rowAllowedForActiveClass(
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>,
): boolean {
  return !isMinorTextRow(row) && rowMatchesActiveScope(dataset, row, state, unlockedAdminIds);
}

export function rowsForOfferingScoped(
  dataset: IndexedDataset,
  offering: CourseOffering,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  weekOnly = false,
  unlockedAdminIds?: ReadonlySet<string>,
): IndexedScheduleRow[] {
  return offering.rows.filter(
    (row) =>
      !isMinorTextRow(row) &&
      (!filters.campus || row.campus === filters.campus) &&
      (!filters.exam || row.exam === filters.exam) &&
      (!weekOnly || weekOK(row, state.week)) &&
      rowMatchesActiveScope(dataset, row, state, unlockedAdminIds),
  );
}

/** 判断某行是否属于同年级同专业其他行政班的专业选修/学科开放班次（供第二轮“捡漏”模式展示） */
export function rowMatchesMajorOverflow(
  dataset: IndexedDataset,
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>,
): boolean {
  if (isMinorTextRow(row)) return false;
  if (!isMajorElectiveRow(row)) return false;
  if (rowMatchesActiveScope(dataset, row, state, unlockedAdminIds)) return false;
  return rowMatchesGradeMajorQuery(row, activeMajorQuery(state), activeGradeQuery(state));
}

export function rowsForOfferingMajorOverflow(
  dataset: IndexedDataset,
  offering: CourseOffering,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  unlockedAdminIds?: ReadonlySet<string>,
): IndexedScheduleRow[] {
  return offering.rows.filter(
    (row) =>
      (!filters.campus || row.campus === filters.campus) &&
      (!filters.exam || row.exam === filters.exam) &&
      rowMatchesMajorOverflow(dataset, row, state, unlockedAdminIds),
  );
}

/**
 * 一次性清理旧缓存中误选的非本班专业选修/学科开放教学班：
 * 仅移除「合班信息不含当前行政班」的 isMajorElectiveRow，保留本班有效课程、行政预选及跨年级重修必修课。
 */
export function pruneStaleMajorElectiveSelections(
  dataset: IndexedDataset,
  state: UserState,
): UserState {
  if (!state.currentClass.trim() || !dataset.schedule.length) return state;
  const lockedSet = new Set(state.lockedKeys);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);

  const isStaleMajorElectiveKey = (offerKey: string): boolean => {
    if (lockedSet.has(offerKey)) return false;
    const offer = dataset.offerMap.get(offerKey);
    if (!offer) return false;
    if (!offer.rows.some(isMajorElectiveRow)) return false;
    return !offerAllowedForActiveClass(dataset, offer, state, EMPTY_FILTERS, unlockedIds);
  };

  const staleKeys = new Set<string>();
  for (const k of state.selectedKeys) {
    if (isStaleMajorElectiveKey(k)) staleKeys.add(k);
  }
  for (const k of state.pendingKeys) {
    if (isStaleMajorElectiveKey(k)) staleKeys.add(k);
  }
  for (const list of Object.values(state.backups)) {
    for (const item of list) {
      if (item.kind === 'course' && isStaleMajorElectiveKey(item.key)) {
        staleKeys.add(item.key);
      }
    }
  }

  if (staleKeys.size === 0) return state;

  const rowMap = getRowByIdMap(dataset);
  const keepRowId = (rowId: string): boolean => {
    const row = rowMap.get(String(rowId));
    return !row || !staleKeys.has(row.offerKey);
  };

  const nextSelectedKeys = state.selectedKeys.filter((k) => !staleKeys.has(k));
  const nextPendingKeys = state.pendingKeys.filter((k) => !staleKeys.has(k));
  const nextSelectedRowIds = state.selectedRowIds.filter(keepRowId);
  const nextHiddenPendingRowIds = state.hiddenPendingRowIds.filter(keepRowId);

  const cleanedBackups: Record<string, BackupTarget[]> = {};
  for (const [primaryId, list] of Object.entries(state.backups)) {
    const filtered = list.filter((item) => !(item.kind === 'course' && staleKeys.has(item.key)));
    if (filtered.length > 0) cleanedBackups[primaryId] = filtered;
  }

  return {
    ...state,
    selectedKeys: nextSelectedKeys,
    pendingKeys: nextPendingKeys,
    selectedRowIds: nextSelectedRowIds,
    hiddenPendingRowIds: nextHiddenPendingRowIds,
    backups: pruneOrphanBackups(cleanedBackups, nextSelectedKeys, state.selectedMooc),
  };
}

export function offerAllowedForActiveClass(
  dataset: IndexedDataset,
  offering: CourseOffering | undefined,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  unlockedAdminIds?: ReadonlySet<string>,
): boolean {
  if (!offering) return false;
  return (
    rowsForOfferingScoped(dataset, offering, state, filters, false, unlockedAdminIds).length > 0
  );
}

export function classHits(dataset: IndexedDataset, query: string): ClassEntry[] {
  if (!norm(query)) return [];
  return dataset.classes
    .filter((c) => classMatchesSearch(c.name, query))
    .sort(
      (a, b) =>
        classHitRank(a.name, query) - classHitRank(b.name, query) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name, 'zh-Hans-CN'),
    )
    .slice(0, 30);
}

export function resolveClassInput(
  dataset: IndexedDataset,
  query: string,
): { resolved: string; ambiguous?: ClassEntry[] } {
  const exact = dataset.classes.find(
    (c) => norm(c.name) === norm(query) || classSearchNorm(c.name) === classSearchNorm(query),
  );
  if (exact) return { resolved: exact.name };
  const hits = classHits(dataset, query);
  if (hits.length === 1) return { resolved: hits[0].name };
  if (hits.length > 1) return { resolved: '', ambiguous: hits.slice(0, 8) };
  return { resolved: query.trim() };
}

export function selectedOfferings(dataset: IndexedDataset, state: UserState): CourseOffering[] {
  return state.selectedKeys
    .map((key) => dataset.offerMap.get(key))
    .filter((o): o is CourseOffering => Boolean(o && o.rows.some((r) => !isMinorTextRow(r))));
}

export function selectedRows(dataset: IndexedDataset, state: UserState): IndexedScheduleRow[] {
  if (!state.selectedKeys.length) return [];
  const rowMap = getRowByIdMap(dataset);
  const rowSet = new Set(state.selectedRowIds.map(String));
  const offersWithPickedRows = new Set<string>();
  for (const id of rowSet) {
    const row = rowMap.get(id);
    if (row) offersWithPickedRows.add(row.offerKey);
  }

  const seenOfferKeys = new Set<string>();
  const out: IndexedScheduleRow[] = [];
  for (const offerKey of state.selectedKeys) {
    if (seenOfferKeys.has(offerKey)) continue;
    seenOfferKeys.add(offerKey);
    const offer = dataset.offerMap.get(offerKey);
    if (!offer) continue;
    const filterByRowId = offersWithPickedRows.has(offerKey);
    for (const r of offer.rows) {
      if (isMinorTextRow(r)) continue;
      if (filterByRowId && !rowSet.has(String(r.id))) continue;
      out.push(r);
    }
  }
  return out;
}

export function pendingOfferKeys(dataset: IndexedDataset, state: UserState): string[] {
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  return uniq(
    state.pendingKeys.filter((key) => {
      const offer = dataset.offerMap.get(key);
      return Boolean(
        offer &&
          offerAllowedForActiveClass(dataset, offer, state, EMPTY_FILTERS, unlockedIds) &&
          !state.selectedKeys.includes(key),
      );
    }),
  );
}

export function selectedGeneral(dataset: IndexedDataset, state: UserState): GeneralCourse[] {
  const set = new Set(state.selectedMooc);
  return dataset.general.filter((g) => set.has(g.gid));
}

export function visibleRows(dataset: IndexedDataset, state: UserState): IndexedScheduleRow[] {
  return selectedRows(dataset, state).filter((r) => weekOK(r, state.week));
}

export function teachingClassRows(
  dataset: IndexedDataset,
  state: UserState,
  row: ScheduleRow,
): IndexedScheduleRow[] {
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const key = teachingClassKey(row);
  const courseOffers = getOffersByCourseIdMap(dataset).get(courseIdentity(row)) ?? [];
  const rows: IndexedScheduleRow[] = [];
  for (const offer of courseOffers) {
    for (const x of offer.rows) {
      if (teachingClassKey(x) === key && rowAllowedForActiveClass(dataset, x, state, unlockedIds)) {
        rows.push(x);
      }
    }
  }
  return rows.sort(
    (a, b) =>
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      String(a.periodRaw || '').localeCompare(String(b.periodRaw || ''), 'zh-Hans-CN'),
  );
}

export function keysForClass(dataset: IndexedDataset, query: string): string[] {
  const cacheKey = query.trim();
  let byQuery = keysForClassCache.get(dataset);
  if (!byQuery) {
    byQuery = new Map();
    keysForClassCache.set(dataset, byQuery);
  }
  const cached = byQuery.get(cacheKey);
  if (cached) return [...cached];

  const matched = dataset.schedule.filter(
    (r) => rowMatchesClassQuery(r, cacheKey) && isRequiredAutoCourse(r),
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
    if (isAmbiguousSameCourseGroup(rows)) continue;
    keys.push(...rows.map((r) => r.offerKey));
  }
  const result = uniq(keys);
  byQuery.set(cacheKey, result);
  return [...result];
}

export function requiredPendingKeysForClass(dataset: IndexedDataset, query: string): string[] {
  const matched = dataset.schedule.filter(
    (r) => rowMatchesClassQuery(r, query) && isRequiredCourse(r) && !isMinorTextRow(r),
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
  return uniq(keys);
}

export function selectedStats(
  dataset: IndexedDataset,
  state: UserState,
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
    const code = (o.code || '').trim();
    const name = (o.name || '').trim();
    if (!code && !name) continue;
    const key = `${code}|${name}`;
    if (seen.has(key)) continue;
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
    const rows = rowsForOfferingScoped(dataset, o, state, EMPTY_FILTERS, false, presetIds);
    if (isOnlineRows(rows)) online += 1;
    else offline += 1;
  }

  for (const g of mo) {
    const code = (g.code || '').trim();
    const name = (g.name || '').trim();
    const key = code || name ? `${code}|${name}` : `mooc|${g.gid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const c = Number(g.credit) || 0;
    credits += c;
    electiveCredits += c;
    count += 1;
    electiveCount += 1;
    if (g.online) online += 1;
    else offline += 1;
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

/** Detect the student's primary campus from their locked admin preset courses */
export function primaryCampusForState(dataset: IndexedDataset, state: UserState): string {
  const counts = new Map<string, number>();
  const lockedSet = new Set(state.lockedKeys);
  for (const r of selectedRows(dataset, state)) {
    if (!r.campus) continue;
    const weight = lockedSet.has(r.offerKey) ? 3 : 1;
    counts.set(r.campus, (counts.get(r.campus) ?? 0) + weight);
  }
  let best = '';
  let max = 0;
  for (const [campus, count] of counts) {
    if (count > max) {
      best = campus;
      max = count;
    }
  }
  return best;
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
    | undefined,
): boolean {
  if (!a || !b) return false;
  const idA = courseIdentity(a);
  const idB = courseIdentity(b);
  if (idA && idA !== '|' && idA === idB) return true;
  const blockA = a.displayBlock || a.block || '';
  const blockB = b.displayBlock || b.block || '';
  if (blockA === '体育' && blockB === '体育') return true;
  if (isFreshmanNationalSecurityCode(a.code) && isFreshmanNationalSecurityCode(b.code)) return true;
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
  },
): string[] {
  const conflicts = new Set<string>();

  for (const s of candidateSessions) {
    if (!s.weekday || !s.start || !s.end) continue;
    for (const r of selected) {
      if (exclude?.offerKey && r.offerKey === exclude.offerKey) continue;
      if (exclude && !exclude.lockedKeys?.has(r.offerKey) && isSameExclusiveCourse(r, exclude)) {
        continue;
      }
      if (r.weekday !== s.weekday || !r.start || !r.end) continue;
      if (s.start > r.end || r.start > s.end) continue;
      const weeksOverlap =
        !s.weekNumbers.length || !r.weeks.length || s.weekNumbers.some((w) => r.weeks.includes(w));
      if (!weeksOverlap) continue;
      conflicts.add(r.name);
    }
  }

  return [...conflicts];
}

export function dropCourseFrom(
  dataset: IndexedDataset,
  list: readonly string[],
  id: string,
): string[] {
  return list.filter((key) => {
    const offer = dataset.offerMap.get(key);
    return !offer || courseIdentity(offer) !== id;
  });
}

export function dropRowIdsForCourse(
  dataset: IndexedDataset,
  rowIds: readonly string[],
  id: string,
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
  lockedKeys: readonly string[],
): string[] {
  const lockedSet = new Set(lockedKeys);
  return list.filter((key) => {
    if (lockedSet.has(key)) return true;
    const offer = dataset.offerMap.get(key);
    return !offer || !isSameExclusiveCourse(offer, base);
  });
}

function dropRowIdsForExclusive(
  dataset: IndexedDataset,
  rowIds: readonly string[],
  base: CourseOffering,
  lockedKeys: readonly string[],
): string[] {
  const lockedSet = new Set(lockedKeys);
  const rowMap = getRowByIdMap(dataset);
  return rowIds.filter((rowId) => {
    const row = rowMap.get(String(rowId));
    if (!row || lockedSet.has(row.offerKey)) return true;
    const offer = dataset.offerMap.get(row.offerKey);
    return !offer || !isSameExclusiveCourse(offer, base);
  });
}

export function applyLoadClass(
  dataset: IndexedDataset,
  state: UserState,
  className: string,
  append: boolean,
): UserState {
  const keys = keysForClass(dataset, className);
  const pending = requiredPendingKeysForClass(dataset, className);
  const nextBase: UserState = {
    ...state,
    currentClass: className,
    requiredSeededClass: className,
    history: pushUndo(state),
  };

  const keep = append
    ? state.selectedKeys.filter((k) =>
        offerAllowedForActiveClass(dataset, dataset.offerMap.get(k), nextBase),
      )
    : [];
  const keepSet = new Set(keep);
  const keepPending = append ? pendingOfferKeys(dataset, nextBase) : [];
  const nextLocked = append
    ? uniq([...state.lockedKeys.filter((k) => keepSet.has(k)), ...keys])
    : keys;

  const nextSelectedKeys = append ? uniq([...keep, ...keys]) : keys;

  return {
    ...nextBase,
    lockedKeys: nextLocked,
    selectedKeys: nextSelectedKeys,
    pendingKeys: uniq([...(append ? keepPending : []), ...pending]),
    selectedRowIds: append
      ? state.selectedRowIds.filter((id) => {
          const row = getRowByIdMap(dataset).get(String(id));
          return Boolean(row && rowAllowedForActiveClass(dataset, row, nextBase));
        })
      : [],
    hiddenPendingRowIds: append ? state.hiddenPendingRowIds : [],
    backups: append ? pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc) : {},
  };
}

export function applySelectKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  rowId?: string | number,
  allowCrossScope = false,
): UserState {
  const base = dataset.offerMap.get(offerKey);
  if (!base) return state;
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  if (
    !allowCrossScope &&
    !offerAllowedForActiveClass(dataset, base, state, EMPTY_FILTERS, unlockedIds)
  ) {
    return state;
  }
  const picked = rowId !== undefined ? getRowByIdMap(dataset).get(String(rowId)) : undefined;
  if (rowId !== undefined && (!picked || courseIdentity(picked) !== courseIdentity(base))) {
    return state;
  }
  const groupRows = picked
    ? allowCrossScope
      ? (getOffersByCourseIdMap(dataset).get(courseIdentity(picked)) ?? [])
          .flatMap((o) => o.rows)
          .filter((x) => teachingClassKey(x) === teachingClassKey(picked) && !isMinorTextRow(x))
          .sort((a, b) => (a.weekday || 9) - (b.weekday || 9) || (a.start || 99) - (b.start || 99))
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
      ...dropRowIdsForExclusive(dataset, state.selectedRowIds, base, state.lockedKeys),
      ...rowIds,
    ]),
    hiddenPendingRowIds: dropRowIdsForExclusive(
      dataset,
      state.hiddenPendingRowIds,
      base,
      state.lockedKeys,
    ),
    pendingKeys: dropExclusiveFrom(dataset, state.pendingKeys, base, state.lockedKeys),
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
}

export function applyAddKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  allowCrossScope = false,
): UserState {
  const next = dataset.offerMap.get(offerKey);
  if (!next) return state;
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  if (
    !allowCrossScope &&
    !offerAllowedForActiveClass(dataset, next, state, EMPTY_FILTERS, unlockedIds)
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
    pendingKeys: dropExclusiveFrom(dataset, state.pendingKeys, next, state.lockedKeys),
    selectedRowIds: dropRowIdsForExclusive(dataset, state.selectedRowIds, next, state.lockedKeys),
    hiddenPendingRowIds: dropRowIdsForExclusive(
      dataset,
      state.hiddenPendingRowIds,
      next,
      state.lockedKeys,
    ),
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
}

export function applyRemoveKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
): UserState {
  if (state.lockedKeys.includes(offerKey)) return state;
  const base = dataset.offerMap.get(offerKey);
  if (!base) {
    const nextSelectedKeys = state.selectedKeys.filter((x) => x !== offerKey);
    return {
      ...state,
      history: pushUndo(state),
      selectedKeys: nextSelectedKeys,
      backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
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
    hiddenPendingRowIds: dropRowIdsForCourse(dataset, state.hiddenPendingRowIds, id),
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
}

export function applyRemoveSelectedRow(
  dataset: IndexedDataset,
  state: UserState,
  rowId: string | number,
): UserState {
  const row = getRowByIdMap(dataset).get(String(rowId));
  if (!row || state.lockedKeys.includes(row.offerKey)) return state;
  const base = dataset.offerMap.get(row.offerKey);
  const id = courseIdentity(base);
  const targetTcKey = teachingClassKey(row);
  const removeIds = new Set(
    (getOffersByCourseIdMap(dataset).get(id) ?? [])
      .flatMap((o) => o.rows)
      .filter((x) => teachingClassKey(x) === targetTcKey && !state.lockedKeys.includes(x.offerKey))
      .map((x) => String(x.id)),
  );
  const current = selectedRows(dataset, state).filter(
    (x) => courseIdentity(dataset.offerMap.get(x.offerKey)) === id,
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
    backups: pruneOrphanBackups(state.backups, nextSelectedKeys, state.selectedMooc),
  };
}

export function applyAddBackup(
  state: UserState,
  primaryId: string,
  target: BackupTarget,
): UserState {
  if (backupPrimaryId(target.kind, target.key) === primaryId) return state;
  const existing = state.backups[primaryId] ?? [];
  if (existing.length >= MAX_BACKUPS_PER_COURSE) return state;
  if (existing.some((b) => b.kind === target.kind && b.key === target.key)) return state;
  const nextBackups = cloneBackups(state.backups);
  nextBackups[primaryId] = [...existing, { kind: target.kind, key: target.key }];
  return {
    ...state,
    history: pushUndo(state),
    backups: nextBackups,
  };
}

export function applyRemoveBackup(
  state: UserState,
  primaryId: string,
  target: BackupTarget,
): UserState {
  const existing = state.backups[primaryId];
  if (!existing?.length) return state;
  const filtered = existing.filter((b) => !(b.kind === target.kind && b.key === target.key));
  if (filtered.length === existing.length) return state;
  const nextBackups = cloneBackups(state.backups);
  if (filtered.length > 0) {
    nextBackups[primaryId] = filtered;
  } else {
    delete nextBackups[primaryId];
  }
  return {
    ...state,
    history: pushUndo(state),
    backups: nextBackups,
  };
}

export function applyUndo(state: UserState): UserState {
  if (!state.history.length) return state;
  const prev = state.history[state.history.length - 1];
  return {
    ...prev,
    creditLimit: prev.creditLimit ?? state.creditLimit,
    lockedKeys: prev.lockedKeys ?? state.lockedKeys,
    backups: prev.backups ? cloneBackups(prev.backups) : {},
    priorExternalOnlineCredits: state.priorExternalOnlineCredits,
    priorSchoolMoocCredits: state.priorSchoolMoocCredits,
    completedModules: state.completedModules,
    history: state.history.slice(0, -1),
  };
}

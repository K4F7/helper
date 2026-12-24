import {
  blockUsesClassScope,
  classTokenCount,
  generalBlock,
  hasTimedRows,
  inferRowType,
  isExternalOnlineCode,
  isMajorElectiveRow,
  isMinorTextRow,
  isOnlineRows,
  isPeRow,
  isRequiredAutoCourse,
  isRequiredCourse,
  isSchoolMoocCode,
  isUnavailableGeneral,
  normalizeBlocks,
  optionLabel,
  rowBlock,
  rowOptionLabel,
} from './classification';
import {
  classFieldMatches,
  classGradeToken,
  classHitRank,
  classMajorToken,
  classMatchesSearch,
  classSearchNorm,
  rowClassBlob,
  rowMatchesClassQuery,
  rowMatchesGradeMajorQuery,
} from './classMatch';
import { DEFAULT_BLOCKS, DEFAULT_CREDIT_LIMIT, EQUIVALENT_COURSE_PAIRS } from './constants';
import {
  compactCandidateRows,
  courseIdentity,
  formatPeriod,
  isAmbiguousSameCourseGroup,
  sessionParts,
  teachingClassKey,
  teachingClassRawKey,
} from './courseMeta';
import { hasAllQ, norm, uniq } from './format';
import type {
  CandidateFilters,
  CandidateItem,
  ClassEntry,
  CourseDataset,
  CourseOffering,
  DatasetMeta,
  GeneralCourse,
  GridScheduleRow,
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
    done: [],
    req: {},
    history: [],
  };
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

export function weekOK(row: ScheduleRow, week: number): boolean {
  return !row.weeks.length || row.weeks.includes(week);
}

export function rowMatchesActiveClass(row: ScheduleRow, state: UserState): boolean {
  const q = activeClassQuery(state);
  if (!q) return true;
  if (!rowClassBlob(row).trim()) return true;
  return rowMatchesClassQuery(row, q);
}

/** 当前行政班全部行政预选课的课程身份（code|name），用于保证换班后重新锁定仍正常显示 */
export function adminPresetCourseIds(dataset: IndexedDataset, state: UserState): Set<string> {
  const ids = new Set<string>();
  for (const k of keysForClass(dataset, state.currentClass)) {
    const o = dataset.offerMap.get(k);
    if (o) ids.add(courseIdentity(o));
  }
  return ids;
}

/**
 * 已解锁的行政预选课程（按 code|name 识别）：
 * 一旦解锁，放开该门课全部同课教学班（不同老师/不同时间），便于退选后改选其他班。
 */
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
 * 严格年级与专业隔离规则（绝不混年级、绝不混专业）：
 * - 16 开头外校网络通识课：按附件3，全校普通本科生开放；
 * - 已解锁的本班行政预选课：放开同课（同 code|name）全部教学班供改选其他老师/时间；
 * - 专业方向 / 学科开放 / 专业限选：严格匹配「同年级 + 同专业」；
 * - 其余全部课程（必修、体育、公共外语、线下公选、15开头校级慕课）：严格匹配当前精确行政班（合班信息为空时全校开放）。
 */
export function rowMatchesActiveScope(
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>,
): boolean {
  if (isExternalOnlineCode(row.code)) return true;
  if (unlockedAdminIds && unlockedAdminIds.size > 0 && unlockedAdminIds.has(courseIdentity(row))) {
    return true;
  }
  if (isMajorElectiveRow(row)) {
    return rowMatchesGradeMajorQuery(row, activeMajorQuery(state), activeGradeQuery(state));
  }
  return rowMatchesActiveClass(row, state);
}

export function rowAllowedForActiveClass(
  row: ScheduleRow,
  state: UserState,
  unlockedAdminIds?: ReadonlySet<string>,
): boolean {
  return !isMinorTextRow(row) && rowMatchesActiveScope(row, state, unlockedAdminIds);
}

export function rowsForOfferingScoped(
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
      rowMatchesActiveScope(row, state, unlockedAdminIds),
  );
}

export function offerAllowedForActiveClass(
  offering: CourseOffering | undefined,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
  unlockedAdminIds?: ReadonlySet<string>,
): boolean {
  if (!offering) return false;
  return rowsForOfferingScoped(offering, state, filters, false, unlockedAdminIds).length > 0;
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

export function resolveClassInput(dataset: IndexedDataset, query: string): { resolved: string; ambiguous?: ClassEntry[] } {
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
    .filter((o): o is CourseOffering =>
      Boolean(o && o.rows.some((r) => !isMinorTextRow(r))),
    );
}

const rowByIdCache = new WeakMap<IndexedDataset, Map<string, IndexedScheduleRow>>();
const offersByCourseIdCache = new WeakMap<IndexedDataset, Map<string, CourseOffering[]>>();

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

function getOffersByCourseIdMap(dataset: IndexedDataset): Map<string, CourseOffering[]> {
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
          offerAllowedForActiveClass(offer, state, EMPTY_FILTERS, unlockedIds) &&
          !state.selectedKeys.includes(key),
      );
    }),
  );
}

export function pendingRows(dataset: IndexedDataset, state: UserState): GridScheduleRow[] {
  const set = new Set(pendingOfferKeys(dataset, state));
  const hidden = new Set(state.hiddenPendingRowIds.map(String));
  return dataset.schedule
    .filter((r) => set.has(r.offerKey) && !hidden.has(String(r.id)))
    .map((r) => ({ ...r, _pending: true }));
}

export function gridRows(dataset: IndexedDataset, state: UserState): GridScheduleRow[] {
  return [
    ...selectedRows(dataset, state).map((r) => ({ ...r, _pending: false })),
    ...pendingRows(dataset, state),
  ];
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
      if (teachingClassKey(x) === key && rowAllowedForActiveClass(x, state, unlockedIds)) {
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

export function teachingClassLabel(
  dataset: IndexedDataset,
  state: UserState,
  row: ScheduleRow,
): string {
  const raw = teachingClassRawKey(row);
  if (!raw) return '';
  const tail = raw.match(/(\d+)$/);
  if (tail) return `班${Number(tail[1])}`;
  const keys = uniq(
    dataset.schedule
      .filter((x) => x.code === row.code && x.name === row.name && rowAllowedForActiveClass(x, state))
      .map(teachingClassRawKey),
  );
  if (keys.length <= 1) return '';
  const idx = keys.indexOf(raw);
  return idx >= 0 ? `班${idx + 1}` : '';
}

const keysForClassCache = new WeakMap<IndexedDataset, Map<string, string[]>>();

export function keysForClass(dataset: IndexedDataset, query: string): string[] {
  const cacheKey = query.trim();
  let byQuery = keysForClassCache.get(dataset);
  if (!byQuery) {
    byQuery = new Map();
    keysForClassCache.set(dataset, byQuery);
  }
  const cached = byQuery.get(cacheKey);
  if (cached) return [...cached];

  const matched = dataset.schedule.filter((r) => rowMatchesClassQuery(r, cacheKey) && isRequiredAutoCourse(r));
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

export interface PendingCourseGroup {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly block: string;
  readonly keys: readonly string[];
  readonly options: number;
  readonly periods: readonly string[];
  readonly teachers: readonly string[];
  readonly kind: 'planned' | 'required';
}

export function pendingCourseGroups(dataset: IndexedDataset, state: UserState): PendingCourseGroup[] {
  const groups = new Map<
    string,
    { id: string; code: string; name: string; block: string; keys: string[]; periods: string[]; teachers: string[] }
  >();

  for (const key of pendingOfferKeys(dataset, state)) {
    const offer = dataset.offerMap.get(key);
    if (!offer) continue;
    const id = courseIdentity(offer);
    const group = groups.get(id) ?? {
      id,
      code: offer.code,
      name: offer.name,
      block: offer.block,
      keys: [],
      periods: [],
      teachers: [],
    };
    group.keys.push(key);
    group.teachers.push(offer.teacher);
    for (const row of rowsForOfferingScoped(offer, state)) {
      group.periods.push(formatPeriod(row));
    }
    groups.set(id, group);
  }

  return [...groups.values()].map((g) => ({
    ...g,
    options: uniq(g.keys).length,
    periods: uniq(g.periods).slice(0, 5),
    teachers: uniq(g.teachers).slice(0, 3),
    kind: 'planned',
  }));
}

export function ambiguousRequiredGroups(dataset: IndexedDataset, state: UserState): PendingCourseGroup[] {
  const q = activeClassQuery(state);
  if (!q) return [];
  const matched = dataset.schedule.filter(
    (r) =>
      [r.classText, r.adminClass, r.groupName].some((x) => classFieldMatches(x, q)) &&
      isRequiredCourse(r) &&
      !isMinorTextRow(r),
  );
  const groups = new Map<string, IndexedScheduleRow[]>();
  for (const row of matched) {
    const key = courseIdentity(row);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const out: PendingCourseGroup[] = [];
  const activePending = pendingOfferKeys(dataset, state);
  for (const [id, rows] of groups) {
    const offerKeys = uniq(rows.map((r) => r.offerKey));
    if (offerKeys.length <= 1) continue;
    const first = rows[0];
    const alreadyPicked = [...state.selectedKeys, ...activePending].some((key) => {
      const offer = dataset.offerMap.get(key);
      return offer && courseIdentity(offer) === id;
    });
    if (alreadyPicked) continue;
    out.push({
      id,
      code: first.code,
      name: first.name,
      block: rowBlock(first),
      keys: offerKeys,
      options: offerKeys.length,
      teachers: uniq(rows.map((r) => r.teacher)).slice(0, 3),
      periods: uniq(rows.map((r) => formatPeriod(r))).slice(0, 4),
      kind: 'required',
    });
  }
  return out;
}

export function selectedStats(dataset: IndexedDataset, state: UserState): {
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
    const rows = rowsForOfferingScoped(o, state, EMPTY_FILTERS, false, presetIds);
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
 * Check whether two courses are mutually exclusive single-pick siblings:
 * - Same course identity (same code & name, e.g. different teachers/sections of one course)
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
      if (
        exclude &&
        !exclude.lockedKeys?.has(r.offerKey) &&
        isSameExclusiveCourse(r, exclude)
      ) {
        continue;
      }
      if (r.weekday !== s.weekday || !r.start || !r.end) continue;
      const periodOverlap = s.start <= r.end && r.start <= s.end;
      if (!periodOverlap) continue;
      const weeksOverlap =
        !s.weekNumbers.length ||
        !r.weeks.length ||
        s.weekNumbers.some((w) => r.weeks.includes(w));
      if (!weeksOverlap) continue;
      conflicts.add(r.name);
    }
  }

  return [...conflicts];
}

export function directSelectOffering(
  offering: CourseOffering,
  state: UserState,
  filters: CandidateFilters = EMPTY_FILTERS,
): boolean {
  const rows = rowsForOfferingScoped(offering, state, filters);
  return rows.length > 0 && isOnlineRows(rows) && !hasTimedRows(rows);
}

export function directSelectCandidate(item: CandidateItem): boolean {
  return (
    item.kind === 'course' &&
    item.online &&
    !item.sessions.some((s) => s.weekday > 0 && s.start > 0 && s.end > 0)
  );
}

export type WorkflowTab = 'locked' | 'round1' | 'round2' | 'online' | 'retake' | 'open';

export function offeringWorkflowTab(offering: CourseOffering, lockedSet: ReadonlySet<string>): WorkflowTab {
  if (lockedSet.has(offering.offerKey)) return 'locked';
  if (isSchoolMoocCode(offering.code) || isExternalOnlineCode(offering.code)) return 'online';
  const rows = offering.rows;
  if (rows.some((r) => isOnlineRows([r]) && !hasTimedRows([r]))) return 'online';
  if (
    rows.some(isPeRow) ||
    rows.some(isMajorElectiveRow) ||
    rows.some((r) => isRequiredCourse(r))
  ) {
    return 'round1';
  }
  return 'round2';
}

/** 判断某门已选课程是否属于重修/跨年级选课（不在本班正常作用域内） */
export function isCrossScopeSelectedOffering(
  dataset: IndexedDataset,
  state: UserState,
  offer: CourseOffering,
): boolean {
  if (state.lockedKeys.includes(offer.offerKey)) return false;
  const presetIds = adminPresetCourseIds(dataset, state);
  return !offerAllowedForActiveClass(offer, state, EMPTY_FILTERS, presetIds);
}

/**
 * 重修选课候选（官方附件1/附件6：可跨年级/专业按课程名或代码搜索全校本学期开课）。
 * - 未输入关键词时：仅返回当前已选的跨年级/重修课程（保持列表干净）。
 * - 输入关键词后：搜索全校所有开课班级（不限年级与专业，仅排除辅修文本行）。
 */
export function retakeCandidates(
  dataset: IndexedDataset,
  state: UserState,
  query: string,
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

  if (!trimmed && selectedCrossIds.size === 0) return [];

  const grouped = new Map<
    string,
    { base: CourseOffering; rows: IndexedScheduleRow[]; teachers: string[]; keys: string[] }
  >();

  for (const offer of dataset.offerings) {
    if (lockedSet.has(offer.offerKey)) continue;
    const id = courseIdentity(offer);
    const rows = offer.rows.filter((r) => !isMinorTextRow(r));
    if (!rows.length) continue;

    if (!trimmed) {
      if (!selectedCrossIds.has(id)) continue;
    } else {
      const matched = hasAllQ(
        [
          offer.name,
          offer.code,
          offer.teacher,
          offer.category,
          offer.exam,
          ...rows.flatMap((r) => [r.classCode || '', r.place, r.unit, r.campus]),
        ],
        query,
      );
      if (!matched) continue;
    }

    const group = grouped.get(id) ?? { base: offer, rows: [], teachers: [], keys: [] };
    group.rows.push(...rows);
    group.teachers.push(offer.teacher);
    group.keys.push(offer.offerKey);
    grouped.set(id, group);
  }

  return [...grouped.values()]
    .map((group) => {
      const offer = group.base;
      const rows = compactCandidateRows(group.rows);
      const campus = uniq(rows.map((r) => r.campus));
      const places = uniq(rows.map((r) => r.place)).slice(0, 3);
      const isExt = isExternalOnlineCode(offer.code);
      const isMooc = isSchoolMoocCode(offer.code);
      const online = isExt || isMooc || isOnlineRows(rows);
      const opts = uniq(rows.map((r) => rowOptionLabel(r)));
      const id = courseIdentity(offer);

      return {
        kind: 'course' as const,
        key: offer.offerKey,
        code: offer.code,
        name: offer.name,
        teacher: uniq(group.teachers).join('、') || '未列教师',
        credit: offer.credit,
        block: offer.block,
        category: offer.category,
        exam: offer.exam,
        option: opts.length > 1 ? `${opts.length} 个项目/班` : optionLabel(offer, rows),
        online,
        webType: (isExt ? '校外网课' : isMooc || online ? '校内网课' : '') as '' | '校内网课' | '校外网课',
        sessions: rows.map(sessionParts),
        place: [campus.join('/'), places.join('、')].filter(Boolean).join(' · '),
        classText: uniq(rows.map((r) => r.classText)).join('；'),
        classScoped: false,
        pending: false,
        selected: state.selectedKeys.some((k) => courseIdentity(dataset.offerMap.get(k)) === id),
      };
    })
    .sort((a, b) => {
      const aSel = a.selected ? 0 : 1;
      const bSel = b.selected ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
}

/**
 * 第二轮底部折叠栏：全校跨班/外专业线下课程（排除网课 15/16、体育、已锁定及当前本班正常已列课程）。
 * 预排课表不含实时余位，供第二轮“外年级/专业”通道提前规划与冲突预览。
 */
export function round2ExtraCandidates(
  dataset: IndexedDataset,
  state: UserState,
  query: string,
): CandidateItem[] {
  const lockedSet = new Set(state.lockedKeys);
  const presetIds = adminPresetCourseIds(dataset, state);
  const scopedIds = new Set<string>();
  for (const offer of dataset.offerings) {
    if (lockedSet.has(offer.offerKey)) continue;
    if (offerAllowedForActiveClass(offer, state, EMPTY_FILTERS, presetIds)) {
      scopedIds.add(courseIdentity(offer));
    }
  }

  const grouped = new Map<
    string,
    { base: CourseOffering; rows: IndexedScheduleRow[]; teachers: string[]; keys: string[] }
  >();

  for (const offer of dataset.offerings) {
    if (lockedSet.has(offer.offerKey)) continue;
    if (isSchoolMoocCode(offer.code) || isExternalOnlineCode(offer.code)) continue;
    const id = courseIdentity(offer);
    if (presetIds.has(id) || scopedIds.has(id)) continue;

    const rows = offer.rows.filter(
      (r) => !isMinorTextRow(r) && !isPeRow(r) && !(isOnlineRows([r]) && !hasTimedRows([r])),
    );
    if (!rows.length) continue;

    if (
      query.trim() &&
      !hasAllQ(
        [
          offer.name,
          offer.code,
          offer.teacher,
          offer.category,
          offer.exam,
          ...rows.flatMap((r) => [r.classCode || '', r.place, r.unit, r.campus]),
        ],
        query,
      )
    ) {
      continue;
    }

    const group = grouped.get(id) ?? { base: offer, rows: [], teachers: [], keys: [] };
    group.rows.push(...rows);
    group.teachers.push(offer.teacher);
    group.keys.push(offer.offerKey);
    grouped.set(id, group);
  }

  return [...grouped.values()]
    .map((group) => {
      const offer = group.base;
      const rows = compactCandidateRows(group.rows);
      const campus = uniq(rows.map((r) => r.campus));
      const places = uniq(rows.map((r) => r.place)).slice(0, 3);
      const opts = uniq(rows.map((r) => rowOptionLabel(r)));
      const id = courseIdentity(offer);

      return {
        kind: 'course' as const,
        key: offer.offerKey,
        code: offer.code,
        name: offer.name,
        teacher: uniq(group.teachers).join('、') || '未列教师',
        credit: offer.credit,
        block: offer.block,
        category: offer.category,
        exam: offer.exam,
        option: opts.length > 1 ? `${opts.length} 个班` : optionLabel(offer, rows),
        online: false,
        webType: '' as '' | '校内网课' | '校外网课',
        sessions: rows.map(sessionParts),
        place: [campus.join('/'), places.join('、')].filter(Boolean).join(' · '),
        classText: uniq(rows.map((r) => r.classText)).join('；'),
        classScoped: false,
        pending: false,
        selected: state.selectedKeys.some((k) => courseIdentity(dataset.offerMap.get(k)) === id),
      };
    })
    .sort((a, b) => {
      const aSel = a.selected ? 0 : 1;
      const bSel = b.selected ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
}

export function workflowCandidates(
  dataset: IndexedDataset,
  state: UserState,
  tab: Exclude<WorkflowTab, 'locked' | 'retake' | 'open'>,
  query: string,
  filters: CandidateFilters = EMPTY_FILTERS,
): CandidateItem[] {
  const lockedSet = new Set(state.lockedKeys);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const grouped = new Map<
    string,
    { base: CourseOffering; rows: IndexedScheduleRow[]; teachers: string[]; keys: string[] }
  >();

  for (const offer of dataset.offerings) {
    if (lockedSet.has(offer.offerKey)) continue;
    if (offeringWorkflowTab(offer, lockedSet) !== tab) continue;
    const rows = rowsForOfferingScoped(offer, state, filters, false, unlockedIds);
    if (
      !(
        rows.length &&
        hasAllQ(
          [
            offer.name,
            offer.code,
            offer.teacher,
            offer.category,
            offer.block,
            offer.exam,
            ...rows.flatMap((r) => [r.classText, r.className, r.place, r.unit, r.campus]),
          ],
          query,
        )
      )
    ) {
      continue;
    }

    const id = courseIdentity(offer);
    const group = grouped.get(id) ?? { base: offer, rows: [], teachers: [], keys: [] };
    group.rows.push(...rows);
    group.teachers.push(offer.teacher);
    group.keys.push(offer.offerKey);
    grouped.set(id, group);
  }

  const pendingKeys = pendingOfferKeys(dataset, state);
  const courseItems: CandidateItem[] = [...grouped.values()].map((group) => {
    const offer = group.base;
    const rows = compactCandidateRows(group.rows);
    const campus = uniq(rows.map((r) => r.campus));
    const places = uniq(rows.map((r) => r.place)).slice(0, 3);
    const classTexts = uniq(rows.map((r) => r.classText));
    const isExt = isExternalOnlineCode(offer.code);
    const isMooc = isSchoolMoocCode(offer.code);
    const online = isExt || isMooc || isOnlineRows(rows);
    const opts = uniq(rows.map((r) => rowOptionLabel(r)));
    const id = courseIdentity(offer);

    return {
      kind: 'course',
      key: offer.offerKey,
      code: offer.code,
      name: offer.name,
      teacher: uniq(group.teachers).join('、') || '未列教师',
      credit: offer.credit,
      block: offer.block,
      category: offer.category,
      exam: offer.exam,
      option: opts.length > 1 ? `${opts.length} 个项目/班` : optionLabel(offer, rows),
      online,
      webType: isExt ? '校外网课' : isMooc || online ? '校内网课' : '',
      sessions: rows.map(sessionParts),
      place: [campus.join('/'), places.join('、')].filter(Boolean).join(' · '),
      classText: classTexts.join('；'),
      classScoped: blockUsesClassScope(offer.block),
      pending: pendingKeys.some((k) => courseIdentity(dataset.offerMap.get(k)) === id),
      selected: state.selectedKeys.some((k) => courseIdentity(dataset.offerMap.get(k)) === id),
    };
  });

  // Sort: PE first in round1, then selected, then alphabetical
  return courseItems.sort((a, b) => {
    const aPe = a.block === '体育' ? 0 : 1;
    const bPe = b.block === '体育' ? 0 : 1;
    if (aPe !== bPe) return aPe - bPe;
    return a.name.localeCompare(b.name, 'zh-Hans-CN');
  });
}

/** 计算已选的 16 开头外校网络通识课总学分（毕业学分不设上限，四年最高 2 学分计入加权） */
export function selectedExternalOnlineCredits(dataset: IndexedDataset, state: UserState): number {
  const seen = new Set<string>();
  let total = 0;
  for (const o of selectedOfferings(dataset, state)) {
    if (!isExternalOnlineCode(o.code)) continue;
    const id = courseIdentity(o);
    if (seen.has(id)) continue;
    seen.add(id);
    total += o.credit;
  }
  for (const g of selectedGeneral(dataset, state)) {
    if (!g.online) continue;
    const id = `${g.code}|${g.name}`;
    if (seen.has(id)) continue;
    seen.add(id);
    total += g.credit;
  }
  return total;
}

/** 对照附件5：检测某门课是否与当前已选（含行政预选）课程互斥重复 */
export function findEquivalentDuplicate(
  dataset: IndexedDataset,
  state: UserState,
  candidateCode: string,
): string | null {
  const code = candidateCode.trim();
  if (!code) return null;
  const pairedCodes = new Set<string>();
  for (const [a, b] of EQUIVALENT_COURSE_PAIRS) {
    if (a === code) pairedCodes.add(b);
    if (b === code) pairedCodes.add(a);
  }
  if (!pairedCodes.size) return null;

  for (const o of selectedOfferings(dataset, state)) {
    if (pairedCodes.has(o.code.trim())) {
      return o.name;
    }
  }
  return null;
}

export function blockCandidates(
  dataset: IndexedDataset,
  state: UserState,
  block: string,
  query: string,
  filters: CandidateFilters = EMPTY_FILTERS,
): CandidateItem[] {
  const grouped = new Map<
    string,
    { base: CourseOffering; rows: IndexedScheduleRow[]; teachers: string[]; keys: string[] }
  >();

  for (const offer of dataset.offerings) {
    const rows = rowsForOfferingScoped(offer, state, filters);
    if (
      !(
        offer.block === block &&
        rows.length &&
        hasAllQ(
          [
            offer.name,
            offer.code,
            offer.teacher,
            offer.category,
            offer.block,
            offer.exam,
            ...rows.flatMap((r) => [r.classText, r.className, r.place, r.unit, r.campus]),
          ],
          query,
        )
      )
    ) {
      continue;
    }

    const id = `${offer.block}|${courseIdentity(offer)}`;
    const group = grouped.get(id) ?? { base: offer, rows: [], teachers: [], keys: [] };
    group.rows.push(...rows);
    group.teachers.push(offer.teacher);
    group.keys.push(offer.offerKey);
    grouped.set(id, group);
  }

  const pendingKeys = pendingOfferKeys(dataset, state);
  const courseItems: CandidateItem[] = [...grouped.values()].map((group) => {
    const offer = group.base;
    const rows = compactCandidateRows(group.rows);
    const campus = uniq(rows.map((r) => r.campus));
    const places = uniq(rows.map((r) => r.place)).slice(0, 3);
    const classTexts = uniq(rows.map((r) => r.classText));
    const online = isOnlineRows(rows);
    const opts = uniq(rows.map((r) => rowOptionLabel(r)));
    const id = courseIdentity(offer);

    return {
      kind: 'course',
      key: offer.offerKey,
      code: offer.code,
      name: offer.name,
      teacher: uniq(group.teachers).join('、') || '未列教师',
      credit: offer.credit,
      block: offer.block,
      category: offer.category,
      exam: offer.exam,
      option: opts.length > 1 ? `${opts.length} 个项目/教学班` : optionLabel(offer, rows),
      online,
      webType: online ? '校内网课' : '',
      sessions: rows.map(sessionParts),
      place: [campus.join('/'), places.join('、')].filter(Boolean).join(' · '),
      classText: classTexts.join('；'),
      classScoped: blockUsesClassScope(offer.block),
      pending: pendingKeys.some((k) => courseIdentity(dataset.offerMap.get(k)) === id),
      selected: state.selectedKeys.some((k) => courseIdentity(dataset.offerMap.get(k)) === id),
    };
  });

  const generalItems: CandidateItem[] = dataset.general
    .filter(
      (g) =>
        g.online &&
        g.forGrade24 &&
        generalBlock(g) === block &&
        !isUnavailableGeneral(g) &&
        hasAllQ([g.searchText, g.name, g.code, g.owner], query),
    )
    .map((g) => ({
      kind: 'general',
      key: g.gid,
      code: g.code,
      name: g.name,
      teacher: g.owner || '校外网课/MOOC',
      credit: g.credit,
      block: generalBlock(g),
      category: '校外网课/MOOC',
      exam: '',
      option: '线上课程',
      online: true,
      webType: '校外网课',
      sessions: [],
      place: '',
      classText: '',
      added: state.selectedMooc.includes(g.gid),
    }));

  return [...courseItems, ...generalItems].sort((a, b) =>
    a.name.localeCompare(b.name, 'zh-Hans-CN'),
  );
}

export function quickCourseHits(
  dataset: IndexedDataset,
  state: UserState,
  query: string,
  filters: CandidateFilters = EMPTY_FILTERS,
) {
  if (!norm(query)) return [];
  const grouped = new Map<
    string,
    {
      name: string;
      offerKey: string;
      block: string;
      credit: number;
      teachers: string[];
      blocks: string[];
      count: number;
    }
  >();

  for (const offer of dataset.offerings) {
    const rows = rowsForOfferingScoped(offer, state, filters);
    if (!(rows.length && hasAllQ([offer.name, offer.code, offer.teacher], query))) continue;
    const key = norm(offer.name);
    const group = grouped.get(key) ?? {
      name: offer.name,
      offerKey: offer.offerKey,
      block: offer.block,
      credit: offer.credit,
      teachers: [],
      blocks: [],
      count: 0,
    };
    group.teachers.push(offer.teacher);
    group.blocks.push(offer.block);
    group.count += 1;
    grouped.set(key, group);
  }

  return [...grouped.values()]
    .map((group) => ({
      ...group,
      teacher: uniq(group.teachers).slice(0, 3).join('、') || '未列教师',
      block: uniq(group.blocks)[0] || '其他课程',
      blockCount: uniq(group.blocks).length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
    .slice(0, 12);
}

export function quickGeneralHits(dataset: IndexedDataset, query: string): GeneralCourse[] {
  if (!norm(query)) return [];
  return dataset.general
    .filter(
      (g) =>
        g.online &&
        g.forGrade24 &&
        !isUnavailableGeneral(g) &&
        hasAllQ([g.name, g.code, g.owner], query),
    )
    .slice(0, 8);
}

function dropCourseFrom(dataset: IndexedDataset, list: readonly string[], id: string): string[] {
  return list.filter((key) => {
    const offer = dataset.offerMap.get(key);
    return !offer || courseIdentity(offer) !== id;
  });
}

function dropRowIdsForCourse(dataset: IndexedDataset, rowIds: readonly string[], id: string): string[] {
  const rowMap = getRowByIdMap(dataset);
  return rowIds.filter((rowId) => {
    const row = rowMap.get(String(rowId));
    const offer = row ? dataset.offerMap.get(row.offerKey) : undefined;
    return !offer || courseIdentity(offer) !== id;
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
    ? state.selectedKeys.filter((k) => offerAllowedForActiveClass(dataset.offerMap.get(k), nextBase))
    : [];
  const keepSet = new Set(keep);
  const keepPending = append ? pendingOfferKeys(dataset, nextBase) : [];
  const nextLocked = append
    ? uniq([...state.lockedKeys.filter((k) => keepSet.has(k)), ...keys])
    : keys;

  return {
    ...nextBase,
    lockedKeys: nextLocked,
    selectedKeys: append ? uniq([...keep, ...keys]) : keys,
    pendingKeys: uniq([...(append ? keepPending : []), ...pending]),
    selectedRowIds: append
      ? state.selectedRowIds.filter((id) => {
          const row = getRowByIdMap(dataset).get(String(id));
          return Boolean(row && rowAllowedForActiveClass(row, nextBase));
        })
      : [],
    hiddenPendingRowIds: append ? state.hiddenPendingRowIds : [],
  };
}

export function applyAddPendingCourse(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
): UserState {
  const base = dataset.offerMap.get(offerKey);
  if (!base || !offerAllowedForActiveClass(base, state)) return state;
  if (directSelectOffering(base, state)) {
    return applyAddKey(dataset, state, offerKey);
  }
  const id = courseIdentity(base);
  const sameKeys = (getOffersByCourseIdMap(dataset).get(id) ?? [])
    .filter((o) => o.block === base.block && rowsForOfferingScoped(o, state).length > 0)
    .map((o) => o.offerKey);

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: dropCourseFrom(dataset, state.selectedKeys, id),
    selectedRowIds: dropRowIdsForCourse(dataset, state.selectedRowIds, id),
    hiddenPendingRowIds: dropRowIdsForCourse(dataset, state.hiddenPendingRowIds, id),
    pendingKeys: uniq([...dropCourseFrom(dataset, state.pendingKeys, id), ...sameKeys]),
  };
}

export function applyRemovePendingCourse(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
): UserState {
  const base = dataset.offerMap.get(offerKey);
  if (!base) return state;
  const id = courseIdentity(base);
  return {
    ...state,
    history: pushUndo(state),
    pendingKeys: dropCourseFrom(dataset, state.pendingKeys, id),
    hiddenPendingRowIds: dropRowIdsForCourse(dataset, state.hiddenPendingRowIds, id),
  };
}

export function applyHidePendingRow(
  dataset: IndexedDataset,
  state: UserState,
  rowId: string | number,
): UserState {
  const row = getRowByIdMap(dataset).get(String(rowId));
  if (!row) return state;
  const groupIds = teachingClassRows(dataset, state, row).map((x) => String(x.id));
  return {
    ...state,
    history: pushUndo(state),
    hiddenPendingRowIds: uniq([...state.hiddenPendingRowIds.map(String), ...groupIds]),
  };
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

/** 获取某门行政预选课的同课全部教学班候选（不同老师、不同时间），用于解锁/退选后直接改选 */
export function adminCourseCandidate(
  dataset: IndexedDataset,
  state: UserState,
  baseOffer: CourseOffering,
): CandidateItem {
  const id = courseIdentity(baseOffer);
  const allOffers = getOffersByCourseIdMap(dataset).get(id) ?? [];
  const allRows = compactCandidateRows(
    allOffers.flatMap((o) => o.rows.filter((r) => !isMinorTextRow(r))),
  );
  const campus = uniq(allRows.map((r) => r.campus));
  const places = uniq(allRows.map((r) => r.place)).slice(0, 3);
  const classTexts = uniq(allRows.map((r) => r.classText));
  const isExt = isExternalOnlineCode(baseOffer.code);
  const isMooc = isSchoolMoocCode(baseOffer.code);
  const online = isExt || isMooc || isOnlineRows(allRows);
  const opts = uniq(allRows.map((r) => rowOptionLabel(r)));

  return {
    kind: 'course',
    key: baseOffer.offerKey,
    code: baseOffer.code,
    name: baseOffer.name,
    teacher: uniq(allOffers.map((o) => o.teacher)).join('、') || '未列教师',
    credit: baseOffer.credit,
    block: baseOffer.block,
    category: baseOffer.category,
    exam: baseOffer.exam,
    option: opts.length > 1 ? `${opts.length} 个项目/班` : optionLabel(baseOffer, allRows),
    online,
    webType: isExt ? '校外网课' : isMooc || online ? '校内网课' : '',
    sessions: allRows.map(sessionParts),
    place: [campus.join('/'), places.join('、')].filter(Boolean).join(' · '),
    classText: classTexts.join('；'),
    classScoped: false,
    pending: false,
    selected: state.selectedKeys.some((k) => courseIdentity(dataset.offerMap.get(k)) === id),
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
  if (!allowCrossScope && !offerAllowedForActiveClass(base, state, EMPTY_FILTERS, unlockedIds)) {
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
          .sort(
            (a, b) =>
              (a.weekday || 9) - (b.weekday || 9) ||
              (a.start || 99) - (b.start || 99),
          )
      : teachingClassRows(dataset, state, picked)
    : [];
  const rowIds = picked ? groupRows.map((x) => String(x.id)) : [];
  const keys = picked ? uniq(groupRows.map((x) => x.offerKey)) : [offerKey];

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: uniq([...dropExclusiveFrom(dataset, state.selectedKeys, base, state.lockedKeys), ...keys]),
    selectedRowIds: uniq([...dropRowIdsForExclusive(dataset, state.selectedRowIds, base, state.lockedKeys), ...rowIds]),
    hiddenPendingRowIds: dropRowIdsForExclusive(dataset, state.hiddenPendingRowIds, base, state.lockedKeys),
    pendingKeys: dropExclusiveFrom(dataset, state.pendingKeys, base, state.lockedKeys),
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
  if (!allowCrossScope && !offerAllowedForActiveClass(next, state, EMPTY_FILTERS, unlockedIds)) {
    return state;
  }
  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: uniq([...dropExclusiveFrom(dataset, state.selectedKeys, next, state.lockedKeys), offerKey]),
    pendingKeys: dropExclusiveFrom(dataset, state.pendingKeys, next, state.lockedKeys),
    selectedRowIds: dropRowIdsForExclusive(dataset, state.selectedRowIds, next, state.lockedKeys),
    hiddenPendingRowIds: dropRowIdsForExclusive(dataset, state.hiddenPendingRowIds, next, state.lockedKeys),
  };
}

export function applyRemoveKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
): UserState {
  // 行政预选课默认锁定，不可误删
  if (state.lockedKeys.includes(offerKey)) return state;
  const base = dataset.offerMap.get(offerKey);
  if (!base) {
    return {
      ...state,
      history: pushUndo(state),
      selectedKeys: state.selectedKeys.filter((x) => x !== offerKey),
    };
  }
  const id = courseIdentity(base);
  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: dropCourseFrom(dataset, state.selectedKeys, id),
    selectedRowIds: dropRowIdsForCourse(dataset, state.selectedRowIds, id),
    pendingKeys: dropCourseFrom(dataset, state.pendingKeys, id),
    hiddenPendingRowIds: dropRowIdsForCourse(dataset, state.hiddenPendingRowIds, id),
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

  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: uniq([...dropCourseFrom(dataset, state.selectedKeys, id), ...rest.map((x) => x.offerKey)]),
    selectedRowIds: uniq([...dropRowIdsForCourse(dataset, state.selectedRowIds, id), ...rest.map((x) => String(x.id))]),
  };
}

const PRACTICE_NAME_RE = /(实践|实验|实训|上机|排练)(?:[IVX\d]+|（.*?）|\(.*?\))?$/i;

function isPracticeCourseName(name: string): boolean {
  return PRACTICE_NAME_RE.test(name.trim());
}

function commonPrefixLength(a: string, b: string): number {
  const s1 = a.trim();
  const s2 = b.trim();
  const len = Math.min(s1.length, s2.length);
  let i = 0;
  while (i < len && s1[i] === s2[i]) i += 1;
  return i;
}

function offerClassCode(offer: CourseOffering): string {
  return String(offer.rows[0]?.classCode || '').trim();
}

function offerClassTokens(offer: CourseOffering): string[] {
  const raw = offer.rows.map((r) => r.adminClass || r.classText || '').join(',');
  return raw
    .split(/[,，;；、\s]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s !== '无');
}

export interface PairedPartnerInfo {
  readonly partnerPreset: CourseOffering;
  readonly partnerIsPractice: boolean;
  readonly matchedOffering: CourseOffering | null;
  readonly partnerCurrentOffering: CourseOffering | null;
  readonly isMatched: boolean;
}

/**
 * 查找某门行政预选课的配套课程（如：
 * 《需求工程》↔《需求工程建模实践》、
 * 《数据库系统原理》↔《数据库设计实践》、
 * 《大学物理I》↔《大学物理实验I》、
 * 《ERP-财务管理》↔《ERP实验》、
 * 《合唱II》↔《合唱排练II》等）
 *
 * 注意：部分学校排课中理论与实践的上课班号（classCode）并不一致，
 * 因此按「合班行政班一致 + 任课教师一致 + 公共前缀 + 理论/实践后缀区分」配对，避免漏配。
 */
export function findPairedAdminCourse(
  dataset: IndexedDataset,
  state: UserState,
  basePreset: CourseOffering,
  currentOffer: CourseOffering | null,
): PairedPartnerInfo | null {
  const baseId = courseIdentity(basePreset);
  const baseIsPractice = isPracticeCourseName(basePreset.name);
  const baseTokens = new Set(offerClassTokens(basePreset));

  const presets = keysForClass(dataset, state.currentClass)
    .map((k) => dataset.offerMap.get(k))
    .filter((o): o is CourseOffering => Boolean(o));

  const partnerPreset = presets.find((p) => {
    if (courseIdentity(p) === baseId) return false;
    if (isPracticeCourseName(p.name) === baseIsPractice) return false;
    const pfxLen = commonPrefixLength(basePreset.name, p.name);
    const minPfx = /^[A-Za-z0-9]/.test(basePreset.name.trim()) ? 2 : 3;
    if (pfxLen < minPfx) return false;
    if (basePreset.teacher && p.teacher && p.teacher !== basePreset.teacher) return false;
    const pTokens = offerClassTokens(p);
    if (baseTokens.size > 0 && pTokens.length > 0 && !pTokens.some((t) => baseTokens.has(t))) {
      return false;
    }
    return true;
  });

  if (!partnerPreset) return null;

  const partnerId = courseIdentity(partnerPreset);
  const partnerCurrentKey = state.selectedKeys.find((k) => {
    const o = dataset.offerMap.get(k);
    return Boolean(o && courseIdentity(o) === partnerId);
  });
  const partnerCurrentOffering = partnerCurrentKey
    ? dataset.offerMap.get(partnerCurrentKey) ?? null
    : null;

  const matchedOffering = currentOffer
    ? findMatchingPartnerOffering(dataset, currentOffer, partnerPreset)
    : null;

  const isMatched = Boolean(
    matchedOffering &&
      partnerCurrentOffering &&
      matchedOffering.offerKey === partnerCurrentOffering.offerKey,
  );

  return {
    partnerPreset,
    partnerIsPractice: isPracticeCourseName(partnerPreset.name),
    matchedOffering,
    partnerCurrentOffering,
    isMatched,
  };
}

/** 依据上课班号 / 合班信息 / 任课教师，找出与已选班同班的配套课程教学班 */
export function findMatchingPartnerOffering(
  dataset: IndexedDataset,
  chosenOffer: CourseOffering,
  partnerPreset: CourseOffering,
): CourseOffering | null {
  const partnerId = courseIdentity(partnerPreset);
  const candidates = getOffersByCourseIdMap(dataset).get(partnerId) ?? [];
  if (!candidates.length) return null;

  const chosenCode = offerClassCode(chosenOffer);
  const chosenTokens = new Set(offerClassTokens(chosenOffer));
  const chosenTeacher = (chosenOffer.teacher || '').trim();

  let best: CourseOffering | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    let score = 0;
    const candCode = offerClassCode(cand);
    const candTokens = offerClassTokens(cand);
    const candTeacher = (cand.teacher || '').trim();

    const sameClassToken =
      chosenTokens.size > 0 && candTokens.length > 0 && candTokens.some((t) => chosenTokens.has(t));
    const sameCode = Boolean(chosenCode && candCode && chosenCode === candCode);
    const sameTeacher = Boolean(chosenTeacher && candTeacher && chosenTeacher === candTeacher);

    if (sameClassToken) score += 100;
    if (sameCode) score += 60;
    if (sameTeacher) score += 25;

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return bestScore >= 60 ? best : null;
}

/** 一键解锁并切换配套课程到对应的同班教学班（单步可撤销） */
export function applySelectAdminPartner(
  dataset: IndexedDataset,
  state: UserState,
  partnerOfferKey: string,
  rowId?: string | number,
): UserState {
  const base = dataset.offerMap.get(partnerOfferKey);
  if (!base) return state;
  const id = courseIdentity(base);
  const unlockedKeys = state.lockedKeys.filter((k) => {
    const o = dataset.offerMap.get(k);
    return !o || courseIdentity(o) !== id;
  });
  const unlockedState: UserState = {
    ...state,
    lockedKeys: unlockedKeys,
  };
  const next = applySelectKey(dataset, unlockedState, partnerOfferKey, rowId);
  return {
    ...next,
    history: pushUndo(state),
  };
}

/** 单步恢复某门行政预选课至原预设教学班并重新加入 lockedKeys */
export function applyRestoreAdminPreset(
  dataset: IndexedDataset,
  state: UserState,
  presetOfferKey: string,
): UserState {
  const base = dataset.offerMap.get(presetOfferKey);
  if (!base) return state;
  const id = courseIdentity(base);
  return {
    ...state,
    history: pushUndo(state),
    selectedKeys: uniq([...dropCourseFrom(dataset, state.selectedKeys, id), presetOfferKey]),
    selectedRowIds: dropRowIdsForCourse(dataset, state.selectedRowIds, id),
    pendingKeys: dropCourseFrom(dataset, state.pendingKeys, id),
    hiddenPendingRowIds: dropRowIdsForCourse(dataset, state.hiddenPendingRowIds, id),
    lockedKeys: uniq([
      ...state.lockedKeys.filter((k) => {
        const o = dataset.offerMap.get(k);
        return !o || courseIdentity(o) !== id;
      }),
      presetOfferKey,
    ]),
  };
}

export function applyToggleLockKey(
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
): UserState {
  const base = dataset.offerMap.get(offerKey);
  const id = base ? courseIdentity(base) : '';
  const isLocked = id
    ? state.lockedKeys.some((k) => {
        const o = dataset.offerMap.get(k);
        return k === offerKey || (o ? courseIdentity(o) === id : false);
      })
    : state.lockedKeys.includes(offerKey);

  if (isLocked) {
    return {
      ...state,
      history: pushUndo(state),
      lockedKeys: state.lockedKeys.filter((k) => {
        if (k === offerKey) return false;
        if (!id) return true;
        const o = dataset.offerMap.get(k);
        return !o || courseIdentity(o) !== id;
      }),
    };
  }

  // Re-lock whichever offering of this course is currently selected (or the preset offerKey)
  const activeKey = id
    ? state.selectedKeys.find((k) => {
        const o = dataset.offerMap.get(k);
        return Boolean(o && courseIdentity(o) === id);
      }) ?? offerKey
    : offerKey;

  return {
    ...state,
    history: pushUndo(state),
    lockedKeys: uniq([...state.lockedKeys, activeKey]),
  };
}

export function applyToggleLockAllAdmin(dataset: IndexedDataset, state: UserState): UserState {
  if (state.lockedKeys.length > 0) {
    return {
      ...state,
      history: pushUndo(state),
      lockedKeys: [],
    };
  }
  const presetIds = new Set(
    keysForClass(dataset, state.currentClass)
      .map((k) => dataset.offerMap.get(k))
      .filter((o): o is CourseOffering => Boolean(o))
      .map((o) => courseIdentity(o)),
  );
  const toRelock = state.selectedKeys.filter((k) => {
    const o = dataset.offerMap.get(k);
    return Boolean(o && presetIds.has(courseIdentity(o)));
  });
  return {
    ...state,
    history: pushUndo(state),
    lockedKeys: uniq(toRelock),
  };
}

export function applyUndo(state: UserState): UserState {
  if (!state.history.length) return state;
  const prev = state.history[state.history.length - 1];
  return {
    ...prev,
    creditLimit: prev.creditLimit ?? state.creditLimit,
    lockedKeys: prev.lockedKeys ?? state.lockedKeys,
    history: state.history.slice(0, -1),
  };
}

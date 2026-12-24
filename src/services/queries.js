import { getDataset } from '../data/loader.js';
import {
  blockScopeMode,
  blockUsesClassScope,
  generalBlock,
  hasTimedRows,
  isAuxiliaryRow,
  isMinorTextRow,
  isOnlineRows,
  isPeRow,
  isRequiredAutoCourse,
  isRequiredCourse,
  isUnavailableGeneral,
  optionLabel,
  rowBlock,
  rowOptionLabel,
  classTokenCount,
} from '../domain/classification.js';
import {
  classFieldMatches,
  classHitRank,
  classMajorToken,
  classMatchesSearch,
  classSearchNorm,
  rowClassBlob,
  rowMatchesClassQuery,
  rowMatchesMajorQuery,
} from '../domain/classMatch.js';
import {
  candidateIdentity,
  compactCandidateRows,
  courseIdentity,
  formatPeriod,
  isAmbiguousSameCourseGroup,
  sessionParts,
  teachingClassKey,
  teachingClassRawKey,
} from '../domain/courseMeta.js';
import { state } from '../state/store.js';
import { getCandidateFilters, getSearchQuery } from '../utils/dom.js';
import { arr, esc, hasAllQ, norm, uniq } from '../utils/format.js';

export function activeClassQuery() {
  return String(state.currentClass || '').trim();
}

export function activeMajorQuery() {
  return classMajorToken(activeClassQuery());
}

export function weekOK(row) {
  return !row.weeks || !row.weeks.length || row.weeks.includes(state.week);
}

export function rowMatchesActiveClass(row) {
  const q = activeClassQuery();
  if (!q) return true;
  if (!rowClassBlob(row).trim()) return true;
  return rowMatchesClassQuery(row, q);
}

export function rowMatchesActiveMajor(row) {
  return rowMatchesMajorQuery(row, activeMajorQuery());
}

export function rowMatchesActiveScope(row, scope = blockScopeMode(rowBlock(row))) {
  if (scope === 'open') return true;
  if (scope === 'major') return rowMatchesActiveMajor(row);
  return rowMatchesActiveClass(row);
}

export function rowAllowedForActiveClass(row) {
  return !isMinorTextRow(row) && rowMatchesActiveScope(row);
}

export function filterRows(rows, { week = false, classScoped = true, filters = getCandidateFilters() } = {}) {
  const { campus, exam } = filters;
  return (rows || []).filter(
    (row) =>
      (!campus || row.campus === campus) &&
      (!exam || row.exam === exam) &&
      (!week || weekOK(row)) &&
      (!classScoped || rowMatchesActiveClass(row)),
  );
}

export function rowsForOffering(offering, { week = false, classScoped = true, filters } = {}) {
  return filterRows(offering?.rows || [], { week, classScoped, filters });
}

export function rowsForOfferingScoped(
  offering,
  { week = false, scope = blockScopeMode(offering?.block), filters = getCandidateFilters() } = {},
) {
  const { campus, exam } = filters;
  return (offering?.rows || []).filter(
    (row) =>
      !isMinorTextRow(row) &&
      (!campus || row.campus === campus) &&
      (!exam || row.exam === exam) &&
      (!week || weekOK(row)) &&
      rowMatchesActiveScope(row, scope),
  );
}

export function offerAllowedForActiveClass(offering) {
  if (!offering) return false;
  return rowsForOfferingScoped(offering).length > 0;
}

export function rowsForCandidateOffering(offering, { week = false } = {}) {
  return rowsForOfferingScoped(offering, { week });
}

export function offeringMatchesFilters(offering) {
  return rowsForOffering(offering).length > 0;
}

export function generalMatchesFilters(course) {
  return !isUnavailableGeneral(course);
}

export function classHits(query) {
  const nq = norm(query);
  if (!nq) return [];
  const { classes } = getDataset();
  return classes
    .filter((c) => classMatchesSearch(c.name, query))
    .sort(
      (a, b) =>
        classHitRank(a.name, query) - classHitRank(b.name, query) ||
        String(a.name).length - String(b.name).length ||
        String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'),
    )
    .slice(0, 30);
}

export function resolveClassInput(query, { alertFn = globalThis.alert } = {}) {
  const { classes } = getDataset();
  const exact = classes.find(
    (c) => norm(c.name) === norm(query) || classSearchNorm(c.name) === classSearchNorm(query),
  );
  if (exact) return exact.name;
  const hits = classHits(query);
  if (hits.length === 1) return hits[0].name;
  if (hits.length > 1) {
    alertFn?.(
      `匹配到多个班级，请从下拉建议里点选一个具体班级：\n${hits
        .slice(0, 8)
        .map((c) => c.name)
        .join('\n')}`,
    );
    return '';
  }
  return query;
}

export function selectedOfferings() {
  const { offerMap } = getDataset();
  return state.selectedKeys
    .map((key) => offerMap.get(key))
    .filter((o) => o && offerAllowedForActiveClass(o))
    .map((o) => ({
      ...o,
      campus: arr(o.campus).filter(Boolean),
      places: arr(o.places).filter(Boolean),
      times: arr(o.times).filter(Boolean),
    }));
}

export function selectedRows() {
  const { schedule } = getDataset();
  const keySet = new Set(state.selectedKeys);
  const rowSet = new Set(arr(state.selectedRowIds).map(String));
  const offersWithPickedRows = new Set(
    schedule.filter((r) => rowSet.has(String(r.id))).map((r) => r.offerKey),
  );
  return schedule.filter(
    (r) =>
      keySet.has(r.offerKey) &&
      rowAllowedForActiveClass(r) &&
      (!offersWithPickedRows.has(r.offerKey) || rowSet.has(String(r.id))),
  );
}

export function pendingOfferKeys() {
  const { offerMap } = getDataset();
  return uniq(
    arr(state.pendingKeys).filter((key) => {
      const offer = offerMap.get(key);
      return offer && offerAllowedForActiveClass(offer) && !state.selectedKeys.includes(key);
    }),
  );
}

export function pendingRows() {
  const { schedule } = getDataset();
  const set = new Set(pendingOfferKeys());
  const hidden = new Set(arr(state.hiddenPendingRowIds).map(String));
  return schedule
    .filter((r) => set.has(r.offerKey) && !hidden.has(String(r.id)))
    .map((r) => ({ ...r, _pending: true }));
}

export function gridRows() {
  return [...selectedRows().map((r) => ({ ...r, _pending: false })), ...pendingRows()];
}

export function selectedGeneral() {
  const { general } = getDataset();
  const set = new Set(state.selectedMooc);
  return general.filter((g) => set.has(g.gid));
}

export function visibleRows() {
  return selectedRows().filter((r) => weekOK(r));
}

export function teachingClassRows(row) {
  const { schedule } = getDataset();
  const key = teachingClassKey(row);
  return schedule
    .filter((x) => teachingClassKey(x) === key && rowAllowedForActiveClass(x))
    .sort(
      (a, b) =>
        (a.weekday || 9) - (b.weekday || 9) ||
        (a.start || 99) - (b.start || 99) ||
        String(a.periodRaw || '').localeCompare(String(b.periodRaw || ''), 'zh-Hans-CN'),
    );
}

export function teachingClassRowIds(row) {
  return teachingClassRows(row).map((x) => String(x.id));
}

export function teachingClassLabel(row) {
  const raw = teachingClassRawKey(row);
  if (!raw) return '';
  const tail = String(raw).match(/(\d+)$/);
  if (tail) return `班${Number(tail[1])}`;
  const { schedule } = getDataset();
  const keys = uniq(
    schedule
      .filter((x) => x.code === row.code && x.name === row.name && rowAllowedForActiveClass(x))
      .map(teachingClassRawKey)
      .filter(Boolean),
  );
  if (keys.length <= 1) return '';
  const idx = keys.indexOf(raw);
  return idx >= 0 ? `班${idx + 1}` : '';
}

export function teachingClassBadge(row) {
  const label = teachingClassLabel(row);
  return label ? `<em class="class-badge">${esc(label)}</em>` : '';
}

export function keysForClass(query) {
  const { schedule } = getDataset();
  const matched = schedule.filter((r) => rowMatchesClassQuery(r, query) && isRequiredAutoCourse(r));
  const groups = new Map();
  for (const row of matched) {
    const key = courseIdentity(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const keys = [];
  for (const rows of groups.values()) {
    if (isAmbiguousSameCourseGroup(rows)) continue;
    keys.push(...rows.map((r) => r.offerKey));
  }
  return uniq(keys);
}

export function requiredPendingKeysForClass(query) {
  const { schedule } = getDataset();
  const matched = schedule.filter(
    (r) => rowMatchesClassQuery(r, query) && isRequiredCourse(r) && !isMinorTextRow(r),
  );
  const groups = new Map();
  for (const row of matched) {
    const key = courseIdentity(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const keys = [];
  for (const rows of groups.values()) {
    const broad = rows.some((r) => classTokenCount(r.classText) > 12);
    if (rows.some(isPeRow) || isAmbiguousSameCourseGroup(rows) || broad) {
      keys.push(...rows.map((r) => r.offerKey));
    }
  }
  return uniq(keys);
}

export function ambiguousRequiredGroups() {
  const q = activeClassQuery();
  if (!q) return [];
  const { schedule, offerMap } = getDataset();
  const matched = schedule.filter(
    (r) =>
      [r.classText, r.adminClass, r.groupName].some((x) => classFieldMatches(x, q)) &&
      isRequiredCourse(r) &&
      !isMinorTextRow(r),
  );
  const groups = new Map();
  for (const row of matched) {
    const key = courseIdentity(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const out = [];
  const activePending = pendingOfferKeys();
  for (const [id, rows] of groups) {
    const offerKeys = uniq(rows.map((r) => r.offerKey));
    if (offerKeys.length <= 1) continue;
    const first = rows[0];
    const selected = [...state.selectedKeys, ...activePending].some((key) => {
      const offer = offerMap.get(key);
      return offer && courseIdentity(offer) === id;
    });
    if (selected) continue;
    out.push({
      id,
      code: first.code,
      name: first.name,
      block: rowBlock(first),
      options: offerKeys.length,
      teachers: uniq(rows.map((r) => r.teacher)).slice(0, 3),
      periods: uniq(rows.map((r) => formatPeriod(r))).slice(0, 4),
      kind: 'required',
    });
  }
  return out;
}

export function selectedCreditStats(off, mo) {
  const seen = new Set();
  let credits = 0;
  let count = 0;

  for (const o of off) {
    const key = `${o.code || ''}|${o.name || ''}`;
    if (!key.trim() || seen.has(key)) continue;
    seen.add(key);
    credits += Number(o.credit) || 0;
    count += 1;
  }

  for (const g of mo) {
    const key = `mooc|${g.code || g.gid || ''}|${g.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    credits += Number(g.credit) || 0;
    count += 1;
  }

  return { credits, count };
}

export function selectedDeliveryStats(off, mo) {
  let offline = 0;
  let online = 0;
  const seen = new Set();

  for (const o of off) {
    const key = `${o.code || ''}|${o.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rows = rowsForCandidateOffering(o);
    if (isOnlineRows(rows)) online += 1;
    else offline += 1;
  }

  for (const g of mo) {
    const key = `mooc|${g.code || g.gid || ''}|${g.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (g.online) online += 1;
    else offline += 1;
  }

  return { offline, online };
}

export function sumPickedCredits(items) {
  const seen = new Set();
  let credits = 0;
  for (const x of items) {
    const key = `${x.kind || ''}|${x.code || x.key || ''}|${x.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    credits += Number(x.credit) || 0;
  }
  return credits;
}

export function sameCourseKeys(key) {
  const { offerMap, offerings } = getDataset();
  const base = offerMap.get(key);
  if (!base) return [];
  const id = courseIdentity(base);
  return offerings
    .filter((o) => o.block === base.block && courseIdentity(o) === id && rowsForCandidateOffering(o).length)
    .map((o) => o.offerKey);
}

export function coursePendingByKey(key) {
  const { offerMap } = getDataset();
  const base = offerMap.get(key);
  if (!base) return false;
  const id = courseIdentity(base);
  return pendingOfferKeys().some((x) => {
    const offer = offerMap.get(x);
    return offer && courseIdentity(offer) === id;
  });
}

export function courseSelectedByKey(key) {
  const { offerMap } = getDataset();
  const base = offerMap.get(key);
  if (!base) return false;
  const id = courseIdentity(base);
  return state.selectedKeys.some((x) => {
    const offer = offerMap.get(x);
    return offer && courseIdentity(offer) === id;
  });
}

export function directSelectOffering(offering) {
  const rows = rowsForCandidateOffering(offering);
  return Boolean(rows.length && isOnlineRows(rows) && !hasTimedRows(rows));
}

export function directSelectCandidate(item) {
  return Boolean(
    item.kind === 'course' &&
      item.online &&
      !(item.sessions || []).some((s) => Number(s.weekday) && Number(s.start) && Number(s.end)),
  );
}

export function preferredTableModeForKeys(keys) {
  const { schedule } = getDataset();
  const rows = schedule.filter((r) => keys.includes(r.offerKey));
  if (rows.some((r) => !isAuxiliaryRow(r) && Number(r.weekday) <= 5)) return 'main';
  if (rows.some((r) => isAuxiliaryRow(r))) return 'minor';
  return state.tableMode || 'main';
}

export function pendingCourseGroups() {
  const { offerMap } = getDataset();
  const groups = new Map();
  for (const key of pendingOfferKeys()) {
    const offer = offerMap.get(key);
    if (!offer) continue;
    const id = courseIdentity(offer);
    if (!groups.has(id)) {
      groups.set(id, {
        id,
        code: offer.code,
        name: offer.name,
        block: offer.block,
        keys: [],
        periods: [],
        teachers: [],
      });
    }
    const group = groups.get(id);
    group.keys.push(key);
    group.teachers.push(offer.teacher);
    for (const row of rowsForCandidateOffering(offer)) {
      group.periods.push(formatPeriod(row));
    }
  }

  return [...groups.values()].map((g) => ({
    ...g,
    options: uniq(g.keys).length,
    periods: uniq(g.periods).slice(0, 5),
    teachers: uniq(g.teachers).slice(0, 3),
    kind: 'planned',
  }));
}

export function blockCandidates(block, queryOverride) {
  const query = queryOverride ?? getSearchQuery();
  const { offerings, general } = getDataset();
  const grouped = new Map();

  for (const offer of offerings) {
    const rows = rowsForCandidateOffering(offer);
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
            ...rows.flatMap((r) => [r.classText, r.place, r.unit, r.campus]),
          ],
          query,
        )
      )
    ) {
      continue;
    }

    const id = `${offer.block}|${courseIdentity(offer)}`;
    if (!grouped.has(id)) grouped.set(id, { base: offer, rows: [], teachers: [], keys: [] });
    const group = grouped.get(id);
    group.rows.push(...rows);
    group.teachers.push(offer.teacher);
    group.keys.push(offer.offerKey);
  }

  const courseItems = [...grouped.values()].map((group) => {
    const offer = group.base;
    const rows = compactCandidateRows(group.rows);
    const campus = uniq(rows.map((r) => r.campus));
    const places = uniq(rows.map((r) => r.place)).slice(0, 3);
    const classTexts = uniq(rows.map((r) => r.classText).filter(Boolean));
    const online = isOnlineRows(rows);
    const opts = uniq(rows.map((r) => rowOptionLabel(r))).filter(Boolean);
    const classScoped = blockUsesClassScope(offer.block);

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
      classScoped,
      pending: coursePendingByKey(offer.offerKey),
      selected: courseSelectedByKey(offer.offerKey),
    };
  });

  const generalItems = general
    .filter(
      (g) =>
        g.online &&
        g.forGrade24 &&
        generalBlock(g) === block &&
        generalMatchesFilters(g) &&
        hasAllQ([g.searchText], query),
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
    String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'),
  );
}

export function quickCourseHits(query) {
  const nq = norm(query);
  if (!nq) return [];
  const { offerings } = getDataset();
  const grouped = new Map();

  for (const offer of offerings) {
    const rows = rowsForCandidateOffering(offer);
    if (!(rows.length && hasAllQ([offer.name, offer.code, offer.teacher], query))) continue;
    const key = norm(offer.name);
    if (!grouped.has(key)) {
      grouped.set(key, {
        name: offer.name,
        offerKey: offer.offerKey,
        block: offer.block,
        credit: offer.credit,
        teachers: [],
        blocks: [],
        count: 0,
      });
    }
    const group = grouped.get(key);
    group.teachers.push(offer.teacher);
    group.blocks.push(offer.block);
    group.count += 1;
  }

  return [...grouped.values()]
    .map((group) => ({
      ...group,
      teacher: uniq(group.teachers.filter(Boolean)).slice(0, 3).join('、') || '未列教师',
      block: uniq(group.blocks.filter(Boolean))[0] || '其他课程',
      blockCount: uniq(group.blocks.filter(Boolean)).length,
    }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'))
    .slice(0, 12);
}

export function quickGeneralHits(query) {
  const nq = norm(query);
  if (!nq) return [];
  const { general } = getDataset();
  return general
    .filter(
      (g) =>
        g.online &&
        g.forGrade24 &&
        generalMatchesFilters(g) &&
        hasAllQ([g.name, g.code, g.owner], query),
    )
    .slice(0, 8);
}

export function hasSameCourseSelected(item) {
  if (item.kind !== 'course') return false;
  return selectedOfferings().some(
    (o) => o.offerKey !== item.key && courseIdentity(o) === candidateIdentity(item),
  );
}

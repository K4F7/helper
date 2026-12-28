import {
  isCrossMajorMinorRequiredRow,
  isExternalOnlineCode,
  isMinorTextRow,
  isOnlineRows,
  isPhysicalCampusRow,
  isSchoolMoocCode,
} from "../classification";
import {
  baseMajorName,
  getRowClassTokenSet,
  parseClassMeta,
  splitClassTokens,
} from "../classMatch";
import { courseIdentity } from "../courseMeta";
import { norm } from "../format";
import { SEMESTER_CONFIG } from "../semesterConfig";
import type { CourseOffering, IndexedDataset, IndexedScheduleRow, ScheduleRow } from "../types";
import { firstNonEmptyOptional, nonEmptyString, pickTopVote } from "./dataset";

const rowByIdCache = new WeakMap<IndexedDataset, Map<string, IndexedScheduleRow>>();

const offersByCourseIdCache = new WeakMap<IndexedDataset, Map<string, CourseOffering[]>>();

const rowsByClassNormCache = new WeakMap<IndexedDataset, Map<string, IndexedScheduleRow[]>>();

const moocRowCampusCache = new WeakMap<IndexedDataset, WeakMap<ScheduleRow, string>>();

const minorFlagsCache = new WeakMap<
  IndexedDataset,
  {
    minorTextRows: WeakSet<ScheduleRow>;
    crossMajorMinorRows: WeakSet<ScheduleRow>;
  }
>();

const campusInferenceCache = new WeakMap<
  IndexedDataset,
  {
    classToCampus: Map<string, string>;
    wideClassToCampus: Map<string, string>;
    majorToCampus: Map<string, string>;
  }
>();

export const getRowByIdMap = (dataset: IndexedDataset) => {
  let map = rowByIdCache.get(dataset);

  if (!map) {
    map = new Map();

    for (const row of dataset.schedule) {
      map.set(String(row.id), row);
    }

    rowByIdCache.set(dataset, map);
  }

  return map;
};

export const findScheduleRowById = (dataset: IndexedDataset, rowId: string | number) =>
  getRowByIdMap(dataset).get(String(rowId));

export const getOffersByCourseIdMap = (dataset: IndexedDataset) => {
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
};

export const getMinorFlags = (dataset: IndexedDataset) => {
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
};

export const getRowsForNormalizedClass = (dataset: IndexedDataset, classQuery: string) => {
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
};

const inferMoocPlaceholderCampus = (className = "") => {
  if (!className) {
    return "";
  }

  if (className.includes("蛟桥")) {
    return "蛟桥校区";
  }

  if (className.includes("麦庐")) {
    return "麦庐校区";
  }

  if (className.includes("枫林")) {
    return "枫林校区";
  }

  return "";
};

const addCampusVote = (
  votesMap: Map<string, Map<string, number>>,
  token: string,
  campus: string
) => {
  let votes = votesMap.get(token);

  if (!votes) {
    votes = new Map();
    votesMap.set(token, votes);
  }

  votes.set(campus, (votes.get(campus) ?? 0) + 1);
};

const recordExplicitCampusVotes = (
  row: IndexedScheduleRow,
  tokens: readonly string[],
  explicitCampus: string,
  classVotes: Map<string, Map<string, number>>,
  wideClassVotes: Map<string, Map<string, number>>
) => {
  const nonOnline =
    !isSchoolMoocCode(row.code) &&
    !isExternalOnlineCode(row.code) &&
    row.code.trim() !== SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode &&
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
};

const recordRowCampusVotes = (
  row: IndexedScheduleRow,
  classVotes: Map<string, Map<string, number>>,
  wideClassVotes: Map<string, Map<string, number>>
) => {
  if (isMinorTextRow(row)) {
    return;
  }

  const tokens = splitClassTokens(nonEmptyString(row.adminClass, row.classText));

  if (tokens.length === 0) {
    return;
  }

  const explicitCampus = row.campus.trim();

  if (explicitCampus) {
    recordExplicitCampusVotes(row, tokens, explicitCampus, classVotes, wideClassVotes);

    return;
  }

  if (isSchoolMoocCode(row.code)) {
    const moocCampus = inferMoocPlaceholderCampus(row.className);

    if (moocCampus) {
      for (const tok of tokens) {
        addCampusVote(wideClassVotes, tok, moocCampus);
      }
    }
  }
};

const buildTopCampusMap = (votesMap: ReadonlyMap<string, Map<string, number>>) => {
  const result = new Map<string, string>();

  for (const [key, votes] of votesMap) {
    const best = pickTopVote(votes);

    if (best) {
      result.set(key, best);
    }
  }

  return result;
};

export const getCampusInferenceMaps = (dataset: IndexedDataset) => {
  let cached = campusInferenceCache.get(dataset);

  if (cached) {
    return cached;
  }

  const classVotes = new Map<string, Map<string, number>>();
  const wideClassVotes = new Map<string, Map<string, number>>();

  for (const row of dataset.schedule) {
    recordRowCampusVotes(row, classVotes, wideClassVotes);
  }

  const classToCampus = new Map<string, string>();
  const majorVotes = new Map<string, Map<string, number>>();

  for (const [cls, votes] of classVotes) {
    const best = pickTopVote(votes);

    if (!best) {
      continue;
    }

    classToCampus.set(cls, best);
    const { major } = parseClassMeta(cls);

    for (const key of new Set([major, baseMajorName(major)].filter(Boolean))) {
      addCampusVote(majorVotes, key, best);
    }
  }

  const wideClassToCampus = buildTopCampusMap(wideClassVotes);
  const majorToCampus = buildTopCampusMap(majorVotes);

  cached = { classToCampus, wideClassToCampus, majorToCampus };
  campusInferenceCache.set(dataset, cached);

  return cached;
};

/** 通过窄合班排课表反推 15* 校级慕课教学班所属校区（#001/#002/#003 分别对应不同校区） */
export const inferMoocRowCampus = (dataset: IndexedDataset, row: ScheduleRow) => {
  const explicit = row.campus.trim();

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

  const tokens = splitClassTokens(firstNonEmptyOptional(row.adminClass, row.classText));

  if (!tokens.length) {
    perDataset.set(row, "");

    return "";
  }

  const { classToCampus, majorToCampus } = getCampusInferenceMaps(dataset);
  const votes = new Map<string, number>();

  for (const tok of tokens) {
    const meta = parseClassMeta(tok);

    const campus =
      firstNonEmptyOptional(classToCampus.get(tok), majorToCampus.get(meta.major)) ||
      majorToCampus.get(baseMajorName(meta.major));

    if (campus !== undefined && campus !== "") {
      votes.set(campus, (votes.get(campus) ?? 0) + 1);
    }
  }

  const inferred = pickTopVote(votes);

  perDataset.set(row, inferred);

  return inferred;
};

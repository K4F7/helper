import { isFreshmanNationalSecurityCode } from "../classification";
import { courseIdentity } from "../courseMeta";
import type { CourseOffering, IndexedDataset, IndexedScheduleRow, SessionPart } from "../types";
import { firstNonEmptyOptional } from "./dataset";
import { getRowByIdMap } from "./indexes";

/**
 * Mutually exclusive single-pick siblings:
 * - Same course identity (same code & name)
 * - Same single-pick category: public PE (体育)
 */
export const isSameExclusiveCourse = (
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
) => {
  if (!a || !b) {
    return false;
  }

  const idA = courseIdentity(a);
  const idB = courseIdentity(b);

  if (idA && idA !== "|" && idA === idB) {
    return true;
  }

  const blockA = firstNonEmptyOptional(a.displayBlock, a.block);
  const blockB = firstNonEmptyOptional(b.displayBlock, b.block);

  if (blockA === "体育" && blockB === "体育") {
    return true;
  }

  if (isFreshmanNationalSecurityCode(a.code) && isFreshmanNationalSecurityCode(b.code)) {
    return true;
  }

  return false;
};

interface SessionConflictExclude {
  readonly offerKey?: string;
  readonly code?: string;
  readonly name?: string;
  readonly block?: string;
  readonly lockedKeys?: ReadonlySet<string>;
}

const sessionsCollide = (
  s: SessionPart,
  r: IndexedScheduleRow,
  exclude?: SessionConflictExclude
) => {
  if (
    exclude?.offerKey !== undefined &&
    exclude.offerKey !== "" &&
    r.offerKey === exclude.offerKey
  ) {
    return false;
  }

  if (
    exclude &&
    exclude.lockedKeys?.has(r.offerKey) !== true &&
    isSameExclusiveCourse(r, exclude)
  ) {
    return false;
  }

  if (r.weekday !== s.weekday || !r.start || !r.end) {
    return false;
  }

  if (s.start > r.end || r.start > s.end) {
    return false;
  }

  if (!s.weekNumbers.length || !r.weeks.length) {
    return true;
  }

  const rowWeeks = new Set(r.weeks);

  return s.weekNumbers.some((w) => rowWeeks.has(w));
};

/** Check whether a candidate's sessions collide with currently selected courses (all weeks overlap) */
export const findSessionConflicts = (
  selected: readonly IndexedScheduleRow[],
  candidateSessions: readonly SessionPart[],
  exclude?: SessionConflictExclude
) => {
  const conflicts = new Set<string>();

  for (const s of candidateSessions) {
    if (!s.weekday || !s.start || !s.end) {
      continue;
    }

    for (const r of selected) {
      if (sessionsCollide(s, r, exclude)) {
        conflicts.add(r.name);
      }
    }
  }

  return [...conflicts];
};

export const dropCourseFrom = (dataset: IndexedDataset, list: readonly string[], id: string) =>
  list.filter((key) => {
    const offer = dataset.offerMap.get(key);

    return !offer || courseIdentity(offer) !== id;
  });

export const dropRowIdsForCourse = (
  dataset: IndexedDataset,
  rowIds: readonly string[],
  id: string
) => {
  const rowMap = getRowByIdMap(dataset);

  return rowIds.filter((rowId) => {
    const row = rowMap.get(rowId);
    const offer = row ? dataset.offerMap.get(row.offerKey) : undefined;

    return !offer || courseIdentity(offer) !== id;
  });
};

export const dropExclusiveFrom = (
  dataset: IndexedDataset,
  list: readonly string[],
  base: CourseOffering,
  lockedKeys: readonly string[]
) => {
  const lockedSet = new Set(lockedKeys);

  return list.filter((key) => {
    if (lockedSet.has(key)) {
      return true;
    }

    const offer = dataset.offerMap.get(key);

    return !offer || !isSameExclusiveCourse(offer, base);
  });
};

export const dropRowIdsForExclusive = (
  dataset: IndexedDataset,
  rowIds: readonly string[],
  base: CourseOffering,
  lockedKeys: readonly string[]
) => {
  const lockedSet = new Set(lockedKeys);
  const rowMap = getRowByIdMap(dataset);

  return rowIds.filter((rowId) => {
    const row = rowMap.get(rowId);

    if (!row || lockedSet.has(row.offerKey)) {
      return true;
    }

    const offer = dataset.offerMap.get(row.offerKey);

    return !offer || !isSameExclusiveCourse(offer, base);
  });
};

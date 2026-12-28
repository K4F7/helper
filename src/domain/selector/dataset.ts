import { generalBlock, inferRowType, normalizeBlocks, rowBlock } from "../classification";
import {
  classGradeToken,
  classMajorToken,
  collectPhantomClassMap,
  getRowClassTokenSet,
  splitClassTokens,
} from "../classMatch";
import { classifyClassCohort } from "../cohortPolicy";
import { norm, uniq } from "../format";
import type {
  ClassEntry,
  CourseDataset,
  CourseOffering,
  DatasetMeta,
  IndexedDataset,
  IndexedScheduleRow,
  ScheduleRow,
  UserState,
} from "../types";

export const nonEmptyString = (primary: string | undefined, fallback: string) =>
  primary !== undefined && primary !== "" ? primary : fallback;

export const firstNonEmptyOptional = (a: string | undefined, b: string | undefined) => {
  if (a !== undefined && a !== "") {
    return a;
  }

  return b ?? "";
};

const collectRawClassCandidates = (
  rawClasses: readonly ClassEntry[],
  schedule: readonly Pick<ScheduleRow, "adminClass">[]
) => {
  const names = new Set<string>(rawClasses.map((c) => c.name));

  for (const row of schedule) {
    for (const token of splitClassTokens(row.adminClass)) {
      if (token.length >= 2 && token !== "无") {
        names.add(token);
      }
    }
  }

  return names;
};

export const pickTopVote = (votes: ReadonlyMap<string, number>) => {
  const [top] = [...votes.entries()].sort((a, b) => b[1] - a[1]);

  return top?.[0] ?? "";
};

export const buildIndexedDataset = (raw: CourseDataset) => {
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
    const rawSearchText = (item.searchText ?? "").trim();

    const searchText =
      rawSearchText === ""
        ? [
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
            .join(" ")
        : rawSearchText;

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
        credit: Number.isFinite(row.credit) ? row.credit : 0,
        teacher: row.teacher,
        category: row.category,
        block: displayBlock,
        type: row.type,
        exam: row.exam ?? "",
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
    offer.searchText += ` ${row.searchText}`;

    if (row.campus) {
      offer.campus.add(row.campus);
    }

    if (row.place) {
      offer.places.add(row.place);
    }

    if (row.periodRaw) {
      offer.times.add(`${row.weeksRaw} ${row.periodRaw}`.trim());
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
};

const phantomMapCache = new WeakMap<IndexedDataset, Map<string, string>>();

const getPhantomMap = (dataset: IndexedDataset) => {
  let map = phantomMapCache.get(dataset);

  if (!map) {
    map = collectPhantomClassMap(
      dataset.schedule,
      collectRawClassCandidates(dataset.raw.classes, dataset.schedule)
    );
    phantomMapCache.set(dataset, map);
  }

  return map;
};

/** 将占位 `-0` / `-1` 班名（如 `会计学(国际会计)241-0`、`网络空间安全231-1`）归一化为真实行政班 */
export const normalizePhantomClassName = (dataset: IndexedDataset, className: string) => {
  const trimmed = className.trim();
  const mapped = getPhantomMap(dataset).get(norm(trimmed));

  if (mapped !== undefined && mapped !== "") {
    return mapped;
  }

  return trimmed;
};

export const activeClassQuery = (state: UserState, dataset?: IndexedDataset) => {
  const trimmed = state.currentClass.trim();

  return dataset ? normalizePhantomClassName(dataset, trimmed) : trimmed;
};

export const activeMajorQuery = (state: UserState) => classMajorToken(activeClassQuery(state));

export const activeGradeQuery = (state: UserState) => classGradeToken(activeClassQuery(state));

/** 判定是否为少数民族预科班 */
export const isYukeClass = (className: string) => classifyClassCohort(className) === "yuke";

/** 判定是否为当届大一普通本科班（排除来华留学、26 级专升本 S/UC 班与少数民族预科班） */
export const isFreshmanRegularUndergradClass = (className: string) =>
  classifyClassCohort(className) === "regular_freshman";

export const weekOK = (row: ScheduleRow, week: number) =>
  !row.weeks.length || row.weeks.includes(week);

export const rowMatchesActiveClass = (
  row: ScheduleRow,
  state: UserState,
  dataset?: IndexedDataset,
  normalizedActiveClassNorm?: string
) => {
  const target = normalizedActiveClassNorm ?? norm(activeClassQuery(state, dataset));

  if (!target) {
    return true;
  }

  const tokenSet = getRowClassTokenSet(row);

  if (tokenSet.size === 0) {
    return true;
  }

  return tokenSet.has(target);
};

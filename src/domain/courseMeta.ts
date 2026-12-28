import { isMinorCourseRow, isPeRow, rowOptionLabel } from "./classification";
import { DAYS } from "./constants";
import { uniq } from "./format";
import type {
  GridScheduleRow,
  IndexedScheduleRow,
  ScheduleRow,
  SessionPart,
} from "./types";

const ZH_COLLATOR = new Intl.Collator("zh-Hans-CN");

const PERIOD_RE =
  /(?<day>[一二三四五六日])\[(?<start>\d+)(?:-(?<end>\d+))?节?\]/u;

const sessionPartsCache = new WeakMap<ScheduleRow, SessionPart>();

const firstNonEmpty = (...values: (string | undefined)[]) =>
  values.find((v) => v !== undefined && v !== "") ?? "";

export const courseIdentity = (
  course: { readonly code?: string; readonly name?: string } | undefined
) => [(course?.code ?? "").trim(), (course?.name ?? "").trim()].join("|");

export const teachingClassRawKey = (row: ScheduleRow) =>
  firstNonEmpty(row.classGroup, row.classCode, row.offerKey).trim();

export const teachingClassKey = (row: ScheduleRow) => {
  const rawKey = teachingClassRawKey(row);

  if (rawKey) {
    return [row.code.trim(), row.name.trim(), rawKey].join("|");
  }

  return row.offerKey;
};

export const isAmbiguousSameCourseGroup = (rows: readonly ScheduleRow[]) =>
  uniq(rows.map(teachingClassKey)).length > 1;

export const formatPeriod = (
  row: Pick<ScheduleRow, "periodRaw" | "weekday"> &
    Partial<Pick<ScheduleRow, "start" | "end">>
) => {
  const day = DAYS[row.weekday] || "";

  if (
    day &&
    row.start !== undefined &&
    row.start > 0 &&
    row.end !== undefined &&
    row.end > 0
  ) {
    return row.start === row.end
      ? `${day} 第${row.start}节`
      : `${day} 第${row.start}-${row.end}节`;
  }

  const raw = row.periodRaw.trim();

  if (!raw) {
    return day || "无固定";
  }

  const match = PERIOD_RE.exec(raw);

  if (match?.groups) {
    const { day: d, start: s, end: e } = match.groups;

    return e !== undefined && e !== "" && e !== s
      ? `周${d} 第${s}-${e}节`
      : `周${d} 第${s}节`;
  }

  return day ? `${day} ${raw}` : raw;
};

export const compactCandidateRows = (rows: readonly IndexedScheduleRow[]) => {
  if (rows.length <= 1) {
    return [...rows];
  }

  const map = new Map<string, IndexedScheduleRow>();

  for (const row of rows) {
    const key = [
      row.offerKey,
      row.teacher,
      row.weekday,
      row.periodRaw,
      row.weeksRaw,
      row.campus,
      row.place,
      isPeRow(row) ? rowOptionLabel(row) : "",
    ].join("|");

    map.set(key, row);
  }

  return [...map.values()].sort(
    (a, b) =>
      ZH_COLLATOR.compare(a.teacher, b.teacher) ||
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      ZH_COLLATOR.compare(a.place, b.place)
  );
};

export const compactRows = (rows: readonly IndexedScheduleRow[]) => {
  if (rows.length <= 1) {
    return [...rows];
  }

  const map = new Map<string, IndexedScheduleRow>();

  for (const row of rows) {
    map.set(
      [row.weekday, row.periodRaw, row.weeksRaw, row.campus, row.place].join(
        "|"
      ),
      row
    );
  }

  return [...map.values()].sort(
    (a, b) =>
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      ZH_COLLATOR.compare(a.name, b.name)
  );
};

export const sessionParts = (row: ScheduleRow) => {
  const cached = sessionPartsCache.get(row);

  if (cached) {
    return cached;
  }

  const basePart = {
    rowId: row.id,
    offerKey: row.offerKey,
    teacher: row.teacher || "未列教师",
    option: rowOptionLabel(row),
    period: formatPeriod(row),
    weeks: row.weeksRaw ? `${row.weeksRaw}周` : "周次待定",
    weekNumbers: row.weeks,
    place: [row.campus, row.place || "地点待定"].filter(Boolean).join(" · "),
    campus: row.campus,
    weekday: Number.isFinite(row.weekday) ? row.weekday : 0,
    start: Number.isFinite(row.start) ? row.start : 0,
    end: Number.isFinite(row.end) ? row.end : 0,
  };

  const part: SessionPart = isMinorCourseRow(row)
    ? { ...basePart, isMinor: true }
    : basePart;

  sessionPartsCache.set(row, part);

  return part;
};

export const assignBlockStacks = (blocks: readonly GridScheduleRow[]) => {
  const byDay = new Map<number, GridScheduleRow[]>();

  for (const row of blocks) {
    const list = byDay.get(row.weekday) ?? [];
    list.push(row);
    byDay.set(row.weekday, list);
  }

  const stackInfo = new Map<
    GridScheduleRow,
    { stack: number; total: number }
  >();

  for (const dayRows of byDay.values()) {
    const sorted = [...dayRows].sort(
      (a, b) =>
        (a.start || 0) - (b.start || 0) ||
        (b.end || 0) - (a.end || 0) ||
        (rowOptionLabel(a) || a.name).localeCompare(
          rowOptionLabel(b) || b.name,
          "zh-Hans-CN"
        )
    );

    const clusters: GridScheduleRow[][] = [];
    let currentCluster: GridScheduleRow[] = [];
    let clusterMaxEnd = -1;

    for (const row of sorted) {
      if (currentCluster.length === 0 || row.start <= clusterMaxEnd) {
        currentCluster.push(row);
        clusterMaxEnd = Math.max(clusterMaxEnd, row.end);
      } else {
        clusters.push(currentCluster);
        currentCluster = [row];
        clusterMaxEnd = row.end;
      }
    }

    if (currentCluster.length > 0) {
      clusters.push(currentCluster);
    }

    for (const cluster of clusters) {
      const colEnds: number[] = [];
      const assignedCols = new Map<GridScheduleRow, number>();

      for (const row of cluster) {
        let col = colEnds.findIndex((end) => end < row.start);

        if (col === -1) {
          col = colEnds.length;
          colEnds.push(row.end);
        } else {
          colEnds[col] = row.end;
        }

        assignedCols.set(row, col);
      }

      const total = colEnds.length;

      for (const row of cluster) {
        stackInfo.set(row, { stack: assignedCols.get(row) ?? 0, total });
      }
    }
  }

  return blocks.map((row) => {
    const info = stackInfo.get(row);

    return info ? { ...row, _stack: info.stack, _stackTotal: info.total } : row;
  });
};

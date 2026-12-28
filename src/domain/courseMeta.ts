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
const sessionPartsCache = new WeakMap<ScheduleRow, SessionPart>();

export function courseIdentity(
  course: { readonly code?: string; readonly name?: string } | undefined
): string {
  return [(course?.code || "").trim(), (course?.name || "").trim()].join("|");
}

export function teachingClassRawKey(row: ScheduleRow): string {
  return String(row.classGroup || row.classCode || row.offerKey || "").trim();
}

export function teachingClassKey(row: ScheduleRow): string {
  const rawKey = teachingClassRawKey(row);

  if (rawKey) {
    return [(row.code || "").trim(), (row.name || "").trim(), rawKey].join("|");
  }

  return row.offerKey || "";
}

export function isAmbiguousSameCourseGroup(
  rows: readonly ScheduleRow[]
): boolean {
  const teachingGroups = uniq(rows.map(teachingClassKey));

  return teachingGroups.length > 1;
}

export function formatPeriod(
  row: Pick<ScheduleRow, "periodRaw" | "weekday"> &
    Partial<Pick<ScheduleRow, "start" | "end">>
): string {
  const day = DAYS[row.weekday] || "";

  if (day && row.start && row.end) {
    return row.start === row.end
      ? `${day} 第${row.start}节`
      : `${day} 第${row.start}-${row.end}节`;
  }

  const raw = String(row.periodRaw || "").trim();

  if (!raw) {
    return day || "无固定";
  }

  const match = raw.match(/([一二三四五六日])\[(\d+)(?:-(\d+))?节?\]/);

  if (match) {
    const [, d, s, e] = match;

    return e && e !== s ? `周${d} 第${s}-${e}节` : `周${d} 第${s}节`;
  }

  return day ? `${day} ${raw}` : raw;
}

export function compactCandidateRows(
  rows: readonly IndexedScheduleRow[]
): IndexedScheduleRow[] {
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
      ZH_COLLATOR.compare(String(a.teacher || ""), String(b.teacher || "")) ||
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      ZH_COLLATOR.compare(String(a.place || ""), String(b.place || ""))
  );
}

export function compactRows(
  rows: readonly IndexedScheduleRow[]
): IndexedScheduleRow[] {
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
      ZH_COLLATOR.compare(String(a.name), String(b.name))
  );
}

export function sessionParts(row: ScheduleRow): SessionPart {
  const cached = sessionPartsCache.get(row);

  if (cached) {
    return cached;
  }

  const part: SessionPart = {
    rowId: row.id,
    offerKey: row.offerKey,
    teacher: row.teacher || "未列教师",
    option: rowOptionLabel(row),
    period: formatPeriod(row),
    weeks: row.weeksRaw ? `${row.weeksRaw}周` : "周次待定",
    weekNumbers: row.weeks,
    place: [row.campus, row.place || "地点待定"].filter(Boolean).join(" · "),
    campus: row.campus || "",
    weekday: Number(row.weekday) || 0,
    start: Number(row.start) || 0,
    end: Number(row.end) || 0,
    ...(isMinorCourseRow(row) ? { isMinor: true } : {}),
  };

  sessionPartsCache.set(row, part);

  return part;
}

export function assignBlockStacks(
  blocks: readonly GridScheduleRow[]
): GridScheduleRow[] {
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
        String(rowOptionLabel(a) || a.name).localeCompare(
          String(rowOptionLabel(b) || b.name),
          "zh-Hans-CN"
        )
    );

    // Split into connected overlap clusters so non-overlapping slots stay full-width
    // while staggered overlapping slots (e.g. 2-5 vs 3-5) split cleanly into columns.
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
}

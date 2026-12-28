import type { CourseDataset, ScheduleRow } from "@/domain/types";

const WEEKDAY_LABELS: Readonly<Record<number, string>> = {
  1: "周一",
  2: "周二",
  3: "周三",
  4: "周四",
  5: "周五",
  6: "周六",
  7: "周日",
};

export interface OfferingDigest {
  readonly offerKey: string;
  readonly code: string;
  readonly classCode: string;
  readonly name: string;
  readonly teacher: string;
  readonly credit: number;
  readonly campus: string;
  readonly adminClass: string;
  readonly scheduleSummary: string;
}

export interface ModifiedOfferingDiff {
  readonly offerKey: string;
  readonly code: string;
  readonly classCode: string;
  readonly name: string;
  readonly changes: readonly string[];
}

export interface DatasetDiffReport {
  readonly prevRowCount: number;
  readonly nextRowCount: number;
  readonly prevOfferingCount: number;
  readonly nextOfferingCount: number;
  readonly prevClassCount: number;
  readonly nextClassCount: number;
  readonly prevGeneralCount: number;
  readonly nextGeneralCount: number;
  readonly addedOfferings: readonly OfferingDigest[];
  readonly removedOfferings: readonly OfferingDigest[];
  readonly modifiedOfferings: readonly ModifiedOfferingDiff[];
}

function formatRowSession(row: ScheduleRow): string {
  if (row.weekday <= 0) {
    return row.weeksRaw ? `${row.weeksRaw}(无固定节次)` : "线上/无固定节次";
  }

  const day = WEEKDAY_LABELS[row.weekday] ?? `周${row.weekday}`;

  const period =
    row.start > 0
      ? row.end > row.start
        ? `[${row.start}-${row.end}节]`
        : `[${row.start}节]`
      : row.periodRaw;

  const weeks =
    row.weeksRaw || (row.weeks.length > 0 ? `${row.weeks.join(",")}周` : "");

  return [weeks, `${day}${period}`, row.place].filter(Boolean).join(" ");
}

function buildOfferingDigestMap(
  rows: readonly ScheduleRow[]
): Map<string, OfferingDigest> {
  const grouped = new Map<string, ScheduleRow[]>();

  for (const row of rows) {
    const list = grouped.get(row.offerKey);

    if (list) {
      list.push(row);
    } else {
      grouped.set(row.offerKey, [row]);
    }
  }

  const digests = new Map<string, OfferingDigest>();

  for (const [offerKey, list] of grouped) {
    const first = list[0];

    const sessions = [...new Set(list.map(formatRowSession))].sort((a, b) =>
      a.localeCompare(b, "zh-Hans-CN", { numeric: true })
    );

    const adminClasses = [
      ...new Set(list.map((r) => (r.adminClass ?? "").trim()).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b, "zh-Hans-CN", { numeric: true }));

    digests.set(offerKey, {
      offerKey,
      code: first.code,
      classCode: first.classCode ?? "",
      name: first.name,
      teacher: first.teacher,
      credit: first.credit,
      campus: first.campus,
      adminClass: adminClasses.join(" / "),
      scheduleSummary: sessions.join("；"),
    });
  }

  return digests;
}

function formatCodeWithSection(
  item: Pick<OfferingDigest, "code" | "classCode">
): string {
  return item.classCode ? `${item.code}-${item.classCode}` : item.code;
}

export function diffCourseDatasets(
  prev: CourseDataset,
  next: CourseDataset
): DatasetDiffReport {
  const prevMap = buildOfferingDigestMap(prev.schedule);
  const nextMap = buildOfferingDigestMap(next.schedule);

  const addedOfferings: OfferingDigest[] = [];
  const removedOfferings: OfferingDigest[] = [];
  const modifiedOfferings: ModifiedOfferingDiff[] = [];

  for (const [offerKey, nextItem] of nextMap) {
    const prevItem = prevMap.get(offerKey);

    if (!prevItem) {
      addedOfferings.push(nextItem);
      continue;
    }

    const changes: string[] = [];

    if (prevItem.scheduleSummary !== nextItem.scheduleSummary) {
      changes.push(
        `时间地点: ${prevItem.scheduleSummary} → ${nextItem.scheduleSummary}`
      );
    }

    if (prevItem.teacher !== nextItem.teacher) {
      changes.push(
        `教师: ${prevItem.teacher || "无"} → ${nextItem.teacher || "无"}`
      );
    }

    if (prevItem.credit !== nextItem.credit) {
      changes.push(`学分: ${prevItem.credit} → ${nextItem.credit}`);
    }

    if (prevItem.campus !== nextItem.campus) {
      changes.push(
        `校区: ${prevItem.campus || "线上"} → ${nextItem.campus || "线上"}`
      );
    }

    if (prevItem.adminClass !== nextItem.adminClass) {
      changes.push(
        `合班范围: ${prevItem.adminClass || "空"} → ${nextItem.adminClass || "空"}`
      );
    }

    if (changes.length > 0) {
      modifiedOfferings.push({
        offerKey,
        code: nextItem.code,
        classCode: nextItem.classCode,
        name: nextItem.name,
        changes,
      });
    }
  }

  for (const [offerKey, prevItem] of prevMap) {
    if (!nextMap.has(offerKey)) {
      removedOfferings.push(prevItem);
    }
  }

  const byCode = <T extends { code: string; classCode: string }>(a: T, b: T) =>
    formatCodeWithSection(a).localeCompare(
      formatCodeWithSection(b),
      "zh-Hans-CN",
      {
        numeric: true,
      }
    );

  addedOfferings.sort(byCode);
  removedOfferings.sort(byCode);
  modifiedOfferings.sort(byCode);

  return {
    prevRowCount: prev.schedule.length,
    nextRowCount: next.schedule.length,
    prevOfferingCount: prevMap.size,
    nextOfferingCount: nextMap.size,
    prevClassCount: prev.classes.length,
    nextClassCount: next.classes.length,
    prevGeneralCount: prev.generalCourses.length,
    nextGeneralCount: next.generalCourses.length,
    addedOfferings,
    removedOfferings,
    modifiedOfferings,
  };
}

function fmtDelta(prev: number, next: number): string {
  const diff = next - prev;
  const sign = diff > 0 ? `+${diff}` : String(diff);

  return `${prev} → ${next} (${sign})`;
}

export function formatDatasetDiffReport(
  report: DatasetDiffReport,
  maxItemsPerSection = 20
): string {
  const lines: string[] = [
    "=== 课表数据集变更对比 (Diff) ===",
    `排课记录行: ${fmtDelta(report.prevRowCount, report.nextRowCount)}`,
    `教学班总数: ${fmtDelta(report.prevOfferingCount, report.nextOfferingCount)}`,
    `行政班数量: ${fmtDelta(report.prevClassCount, report.nextClassCount)}`,
  ];

  if (report.prevGeneralCount > 0 || report.nextGeneralCount > 0) {
    lines.push(
      `通识网课表: ${fmtDelta(report.prevGeneralCount, report.nextGeneralCount)}`
    );
  }

  if (
    report.addedOfferings.length === 0 &&
    report.removedOfferings.length === 0 &&
    report.modifiedOfferings.length === 0
  ) {
    lines.push("教学班内容完全一致（无新增、停开或调课）。");

    return lines.join("\n");
  }

  if (report.removedOfferings.length > 0) {
    lines.push(`\n[-] 停开/移除教学班 (${report.removedOfferings.length})：`);

    for (const item of report.removedOfferings.slice(0, maxItemsPerSection)) {
      lines.push(
        `  - [${formatCodeWithSection(item)}] ${item.name}（${item.teacher || "未定"} · ${item.scheduleSummary}）`
      );
    }

    if (report.removedOfferings.length > maxItemsPerSection) {
      lines.push(
        `  ... 其余 ${report.removedOfferings.length - maxItemsPerSection} 个已省略`
      );
    }
  }

  if (report.addedOfferings.length > 0) {
    lines.push(`\n[+] 新增教学班 (${report.addedOfferings.length})：`);

    for (const item of report.addedOfferings.slice(0, maxItemsPerSection)) {
      lines.push(
        `  + [${formatCodeWithSection(item)}] ${item.name}（${item.teacher || "未定"} · ${item.scheduleSummary}）`
      );
    }

    if (report.addedOfferings.length > maxItemsPerSection) {
      lines.push(
        `  ... 其余 ${report.addedOfferings.length - maxItemsPerSection} 个已省略`
      );
    }
  }

  if (report.modifiedOfferings.length > 0) {
    lines.push(`\n[~] 调课/变更教学班 (${report.modifiedOfferings.length})：`);

    for (const item of report.modifiedOfferings.slice(0, maxItemsPerSection)) {
      lines.push(
        `  ~ [${formatCodeWithSection(item)}] ${item.name}：${item.changes.join(" ｜ ")}`
      );
    }

    if (report.modifiedOfferings.length > maxItemsPerSection) {
      lines.push(
        `  ... 其余 ${report.modifiedOfferings.length - maxItemsPerSection} 个已省略`
      );
    }
  }

  return lines.join("\n");
}

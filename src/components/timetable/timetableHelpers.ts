import type { SelfPickedEntry } from "@/domain/selectionSummary";
import { isSameExclusiveCourse } from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { GridScheduleRow, IndexedScheduleRow } from "@/domain/types";

import type { TimetablePreview } from "../catalog/catalogHelpers";

export interface PreviewBlock {
  weekday: number;
  start: number;
  end: number;
  name: string;
  collides: boolean;
}

export const roundBadgeMeta = (item: SelfPickedEntry) => {
  if (item.isOverflow === true) {
    return {
      label: "二轮捡漏",
      tip: "外班班次：第一轮不对本班开放，需第二轮有余位时捡漏",
      className: "border-orange-300/90 bg-orange-100/90 text-orange-800",
    };
  }

  switch (item.roundTag) {
    case "大一": {
      return {
        label: "大一",
        tip: `大一专属选课：${SEMESTER_CONFIG.schedule.freshman} 在教务系统二选一`,
        className: "border-brand-border bg-brand-soft text-brand",
      };
    }

    case "一轮": {
      return {
        label: "一轮",
        tip: "第一轮直接对本班开放：进「选课(按开课计划)」选定",
        className: "border-brand-border bg-brand-soft text-brand",
      };
    }

    case "辅修": {
      return {
        label: "辅修",
        tip: "辅修专班：第一轮进「选课(按开课计划)」切「辅修」范围选定",
        className: "border-violet-200 bg-violet-50 text-violet-700",
      };
    }

    case "网课": {
      return {
        label: "网课",
        tip:
          item.isCrossScope === true
            ? "非本班/本校区对应网课班号：请核对所属校区与年级开放范围（第二轮在「选课(外年级/专业)」选定）"
            : "网络课程：第二轮进「选课(外年级/专业)」输课程代码选定",
        className: "border-line-strong/80 bg-subtle text-stone-700",
      };
    }

    case "二轮": {
      return {
        label: "二轮",
        tip:
          item.isCrossScope === true
            ? "非本班第一轮直开课：第二轮在「选课(外年级/专业)」搜代码选（挂科重修也可在一轮先看「重修选课」通道；辅修打通课在一轮切「辅修」范围）"
            : "第二轮通识选修：进「选课(外年级/专业)」搜代码选（勿选年级/专业下拉框）",
        className: "border-orange-300/90 bg-orange-100/90 text-orange-800",
      };
    }

    case undefined: {
      return null;
    }

    default: {
      return null;
    }
  }
};

export const blockSlotKey = (
  row: Pick<GridScheduleRow, "offerKey" | "weekday" | "start" | "end">
) => `${row.offerKey}|${row.weekday}|${row.start}|${row.end}`;

export const resolveBlockClassName = (
  isCurrentConflict: boolean,
  isOtherWeekConflict: boolean,
  isCurrentWeek: boolean,
  isLocked: boolean
) => {
  if (isCurrentConflict) {
    return "border-danger bg-danger-soft text-danger border";
  }

  if (isOtherWeekConflict) {
    return "border-danger/75 bg-danger-soft/60 text-danger border border-dashed";
  }

  if (!isCurrentWeek) {
    return "text-muted border border-dashed border-stone-300 bg-stone-100/80 opacity-65 hover:opacity-95";
  }

  if (isLocked) {
    return "border border-stone-300 bg-stone-200/75 text-stone-700 hover:bg-stone-200";
  }

  return "border-brand-border bg-brand-soft text-brand border hover:brightness-95";
};

export const resolveSelfCardClassName = (isPickingThis: boolean, isRound2Card: boolean) => {
  if (isPickingThis) {
    return "bg-amber-50/75";
  }

  if (isRound2Card) {
    return "border-l-2 border-l-orange-400 bg-orange-50/45 pl-2.5";
  }

  return "";
};

export const resolveBackupButtonClassName = (isPickingThis: boolean, backupCount: number) => {
  if (isPickingThis) {
    return "bg-amber-600 text-white";
  }

  if (backupCount > 0) {
    return "border border-amber-300/90 bg-amber-50 text-amber-800 hover:bg-amber-100/70";
  }

  return "border-line bg-surface text-muted border hover:border-amber-400 hover:text-amber-800";
};

export const resolveBackupButtonTitle = (
  isPickingThis: boolean,
  backupCount: number,
  name: string,
  maxBackups: number
) => {
  if (isPickingThis) {
    return "结束挑选备选";
  }

  if (backupCount > 0) {
    return `管理备选（${backupCount}/${maxBackups}）`;
  }

  return `为《${name}》添加备选（最多 ${maxBackups} 个）`;
};

const doesSessionCollideWithSelected = (
  session: TimetablePreview["sessions"][number],
  allSelectedRows: readonly IndexedScheduleRow[],
  lockedSet: ReadonlySet<string>,
  excluded: ReadonlySet<string> | null,
  strictConflict: boolean,
  previewTarget: { code: string; name: string; block: string }
) => {
  for (const r of allSelectedRows) {
    if (!r.weekday || !r.start || !r.end || excluded?.has(r.offerKey) === true) {
      continue;
    }

    if (!strictConflict && !lockedSet.has(r.offerKey) && isSameExclusiveCourse(r, previewTarget)) {
      continue;
    }

    if (
      r.weekday !== session.weekday ||
      Math.max(session.start, r.start) > Math.min(session.end, r.end)
    ) {
      continue;
    }

    const weeksOverlap =
      session.weekNumbers.length === 0 ||
      r.weeks.length === 0 ||
      session.weekNumbers.some((w) => r.weeks.includes(w));

    if (weeksOverlap) {
      return true;
    }
  }

  return false;
};

export const buildPreviewBlocks = (
  preview: TimetablePreview | null,
  weekdaySet: ReadonlySet<number>,
  allSelectedRows: readonly IndexedScheduleRow[],
  lockedSet: ReadonlySet<string>
): PreviewBlock[] => {
  if (!preview) {
    return [];
  }

  const previewTarget = {
    code: preview.code,
    name: preview.courseName,
    block: preview.block,
  };

  const excluded = preview.excludeOfferKeys ? new Set(preview.excludeOfferKeys) : null;

  const strictConflict = preview.strictConflict === true;

  const bySlot = new Map<string, PreviewBlock>();

  for (const s of preview.sessions) {
    if (!weekdaySet.has(s.weekday) || !s.start || !s.end) {
      continue;
    }

    const key = `${s.weekday}-${s.start}-${s.end}`;

    const collides = doesSessionCollideWithSelected(
      s,
      allSelectedRows,
      lockedSet,
      excluded,
      strictConflict,
      previewTarget
    );

    const existing = bySlot.get(key);

    if (existing) {
      if (collides) {
        existing.collides = true;
      }
    } else {
      bySlot.set(key, {
        weekday: s.weekday,
        start: s.start,
        end: s.end,
        name: preview.name,
        collides,
      });
    }
  }

  return [...bySlot.values()];
};

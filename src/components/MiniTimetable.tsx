import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Plus,
  Share2,
  Undo2,
  X,
} from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";

import { rowOptionLabel } from "@/domain/classification";
import { DAYS, MAX_BACKUPS_PER_COURSE } from "@/domain/constants";
import { assignBlockStacks, formatPeriod } from "@/domain/courseMeta";
import { fmtCredit } from "@/domain/format";
import {
  conflictWarnings,
  crossCampusWarnings,
  currentConflictKeys,
} from "@/domain/risks";
import {
  buildSelectionSummary,
  formatCourseCode,
} from "@/domain/selectionSummary";
import type { SelfPickedEntry } from "@/domain/selectionSummary";
import {
  findSessionConflicts,
  isSameExclusiveCourse,
  selectedRows,
  selectedStats,
  weekOK,
} from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type {
  BackupTarget,
  GridScheduleRow,
  IndexedDataset,
  IndexedScheduleRow,
  UserState,
} from "@/domain/types";
import { trackFeatureUsed } from "@/services/telemetry";

import { formatPeriodRangeLabel } from "./catalog/catalogHelpers";
import type { SlotFilter, TimetablePreview } from "./catalog/catalogHelpers";
import { CopyCodeChip } from "./CopyCodeChip";
import { QuickTip } from "./ui/tooltip";

const LazyShareDialog = lazy(async () => {
  const mod = await import("./ShareDialog");

  return { default: mod.ShareDialog };
});

const roundBadgeMeta = (item: SelfPickedEntry) => {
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

const blockSlotKey = (
  row: Pick<GridScheduleRow, "offerKey" | "weekday" | "start" | "end">
) => `${row.offerKey}|${row.weekday}|${row.start}|${row.end}`;

const resolveBlockClassName = (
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

const resolveSelfCardClassName = (
  isPickingThis: boolean,
  isRound2Card: boolean
) => {
  if (isPickingThis) {
    return "bg-amber-50/75";
  }

  if (isRound2Card) {
    return "border-l-2 border-l-orange-400 bg-orange-50/45 pl-2.5";
  }

  return "";
};

const resolveBackupButtonClassName = (
  isPickingThis: boolean,
  backupCount: number
) => {
  if (isPickingThis) {
    return "bg-amber-600 text-white";
  }

  if (backupCount > 0) {
    return "border border-amber-300/90 bg-amber-50 text-amber-800 hover:bg-amber-100/70";
  }

  return "border-line bg-surface text-muted border hover:border-amber-400 hover:text-amber-800";
};

const resolveBackupButtonTitle = (
  isPickingThis: boolean,
  backupCount: number,
  name: string
) => {
  if (isPickingThis) {
    return "结束挑选备选";
  }

  if (backupCount > 0) {
    return `管理备选（${backupCount}/${MAX_BACKUPS_PER_COURSE}）`;
  }

  return `为《${name}》添加备选（最多 ${MAX_BACKUPS_PER_COURSE} 个）`;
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
    if (
      !r.weekday ||
      !r.start ||
      !r.end ||
      excluded?.has(r.offerKey) === true
    ) {
      continue;
    }

    if (
      !strictConflict &&
      !lockedSet.has(r.offerKey) &&
      isSameExclusiveCourse(r, previewTarget)
    ) {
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

const buildPreviewBlocks = (
  preview: TimetablePreview | null,
  weekdaySet: ReadonlySet<number>,
  allSelectedRows: readonly IndexedScheduleRow[],
  lockedSet: ReadonlySet<string>
) => {
  if (!preview) {
    return [];
  }

  const previewTarget = {
    code: preview.code,
    name: preview.courseName,
    block: preview.block,
  };

  const excluded = preview.excludeOfferKeys
    ? new Set(preview.excludeOfferKeys)
    : null;

  const strictConflict = preview.strictConflict === true;

  const bySlot = new Map<
    string,
    {
      weekday: number;
      start: number;
      end: number;
      name: string;
      collides: boolean;
    }
  >();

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

interface MiniTimetableProps {
  dataset: IndexedDataset;
  state: UserState;
  preview: TimetablePreview | null;
  slotFilter: SlotFilter | null;
  backupTargetPrimary: string | null;
  onSetWeek: (week: number) => void;
  onUndo: () => void;
  onSelectSlotFilter: (slot: SlotFilter | null) => void;
  onOpenRow: (rowId: string | number) => void;
  onRemoveKey: (offerKey: string) => void;
  onRemoveMooc: (gid: string) => void;
  onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  onTogglePickBackup: (primaryId: string) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

interface TimetableAlertsProps {
  readonly overLimit: boolean;
  readonly overCredits: number;
  readonly conflicts: readonly string[];
  readonly cross: readonly string[];
  readonly droppedAdmin: ReturnType<
    typeof buildSelectionSummary
  >["droppedAdmin"];
}

const TimetableAlerts = ({
  overLimit,
  overCredits,
  conflicts,
  cross,
  droppedAdmin,
}: TimetableAlertsProps) => {
  if (
    !overLimit &&
    conflicts.length === 0 &&
    cross.length === 0 &&
    droppedAdmin.length === 0
  ) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {droppedAdmin.length > 0 ? (
        <div className="border-warn-border bg-warn-soft text-warn flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>行政课未选回：</strong>
            {droppedAdmin.map((d) => d.name).join("、")}
          </span>
        </div>
      ) : null}
      {overLimit ? (
        <div className="border-danger-border bg-danger-soft text-danger flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="font-semibold">
            超上限 {fmtCredit(overCredits)} 分（多余不计入）
          </span>
        </div>
      ) : null}
      {conflicts.length > 0 ? (
        <div className="border-danger-border bg-danger-soft text-danger flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>时间冲突：</strong>
            {conflicts.join("；")}
          </span>
        </div>
      ) : null}
      {cross.length > 0 ? (
        <div className="border-warn-border bg-warn-soft text-warn flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>跨校区：</strong>
            {cross.join("；")}
          </span>
        </div>
      ) : null}
    </div>
  );
};

interface TimetableGridCardProps {
  readonly week: number;
  readonly weekdays: readonly number[];
  readonly periods: readonly number[];
  readonly slotFilter: SlotFilter | null;
  readonly blocks: readonly GridScheduleRow[];
  readonly inCurrentWeekByKey: ReadonlyMap<string, boolean>;
  readonly previewBlocks: ReturnType<typeof buildPreviewBlocks>;
  readonly previewHiddenWeekendLabels: readonly string[];
  readonly lockedSet: ReadonlySet<string>;
  readonly conflictKeys: ReadonlySet<string>;
  readonly allConflictKeys: ReadonlySet<string>;
  readonly onSetWeek: (week: number) => void;
  readonly onSelectSlotFilter: (slot: SlotFilter | null) => void;
  readonly onOpenRow: (rowId: string | number) => void;
}

const TimetableGridCard = ({
  week,
  weekdays,
  periods,
  slotFilter,
  blocks,
  inCurrentWeekByKey,
  previewBlocks,
  previewHiddenWeekendLabels,
  lockedSet,
  conflictKeys,
  allConflictKeys,
  onSetWeek,
  onSelectSlotFilter,
  onOpenRow,
}: TimetableGridCardProps) => (
  <div className="border-line bg-surface shrink-0 overflow-hidden rounded-xl border shadow-2xs">
    <div className="border-line bg-subtle/70 flex items-center justify-between border-b px-2.5 py-1 text-[11px]">
      <div className="inline-flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => {
            onSetWeek(week - 1);
          }}
          aria-label="上一周"
          className="text-muted hover:bg-surface hover:text-ink grid h-5 w-5 cursor-pointer place-items-center rounded transition"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="text-ink min-w-[44px] text-center font-semibold tabular-nums">
          第 {week} 周
        </span>
        <button
          type="button"
          onClick={() => {
            onSetWeek(week + 1);
          }}
          aria-label="下一周"
          className="text-muted hover:bg-surface hover:text-ink grid h-5 w-5 cursor-pointer place-items-center rounded transition"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="text-muted flex items-center gap-2">
        {slotFilter ? (
          <QuickTip content="点击清除节次筛选">
            <button
              type="button"
              onClick={() => {
                onSelectSlotFilter(null);
              }}
              className="border-brand-border bg-brand-soft text-brand inline-flex h-5 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-[10px] font-semibold transition hover:brightness-95"
            >
              <span>
                {slotFilter.weekday > 0 ? DAYS[slotFilter.weekday] : ""}
                {slotFilter.start > 0
                  ? `${slotFilter.weekday > 0 ? " " : ""}${formatPeriodRangeLabel(
                      slotFilter.start,
                      slotFilter.end
                    )}`
                  : ""}
              </span>
              <X className="h-2.5 w-2.5" />
            </button>
          </QuickTip>
        ) : (
          <span className="text-muted/80 text-[10px]">点空档筛课</span>
        )}
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-xs bg-stone-400" />
          预选
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="bg-brand h-2 w-2 rounded-xs" />
          自选
        </span>
      </div>
    </div>

    <div
      className="mini-timetable-grid"
      style={{
        gridTemplateColumns: `24px repeat(${weekdays.length}, minmax(0, 1fr))`,
      }}
    >
      <div
        className="border-line bg-subtle/50 text-muted grid place-items-center border-r border-b text-[10px]"
        style={{ gridColumn: 1, gridRow: 1 }}
      />
      {weekdays.map((day, idx) => (
        <div
          key={day}
          className="border-line bg-subtle/50 text-ink grid place-items-center border-r border-b text-[11px] font-semibold last:border-r-0"
          style={{ gridColumn: idx + 2, gridRow: 1 }}
        >
          {DAYS[day].replace("周", "")}
        </div>
      ))}

      {periods.map((period) => {
        const sep = period === 5 || period === 9;

        return (
          <div
            key={`mp-${period}`}
            className={`border-line bg-subtle/35 text-muted grid place-items-center border-r text-[10px] tabular-nums ${
              sep
                ? "border-b-line-strong/80 border-b-2"
                : "border-b-line/60 border-b"
            }`}
            style={{ gridColumn: 1, gridRow: period + 1 }}
          >
            {period}
          </div>
        );
      })}

      {periods.flatMap((period) => {
        const sep = period === 5 || period === 9;

        return weekdays.map((day, idx) => {
          const isSlotActive =
            slotFilter !== null &&
            (slotFilter.weekday === 0 || slotFilter.weekday === day) &&
            slotFilter.start > 0 &&
            slotFilter.end > 0 &&
            period >= slotFilter.start &&
            period <= slotFilter.end;

          const isExactClicked =
            slotFilter !== null &&
            slotFilter.weekday === day &&
            slotFilter.start === period &&
            slotFilter.end === period;

          return (
            <button
              key={`mc-${day}-${period}`}
              type="button"
              aria-label={`筛选${DAYS[day]}第${period}节课程`}
              title={`点击筛选 ${DAYS[day]} 第${period}节课程`}
              onClick={() => {
                onSelectSlotFilter(
                  isExactClicked
                    ? null
                    : { weekday: day, start: period, end: period }
                );
              }}
              style={{ gridColumn: idx + 2, gridRow: period + 1 }}
              className={`border-line/50 cursor-pointer border-r transition ${
                idx === weekdays.length - 1 ? "border-r-0" : ""
              } ${sep ? "border-b-line-strong/70 border-b-2" : "border-b-line/45 border-b"} ${
                isSlotActive
                  ? "bg-brand-soft/80 ring-brand/60 ring-1 ring-inset"
                  : "hover:bg-brand-soft/35"
              }`}
            />
          );
        });
      })}

      {blocks.map((row) => {
        const isLocked = lockedSet.has(row.offerKey);

        const isCurrentWeek =
          inCurrentWeekByKey.get(blockSlotKey(row)) ?? false;

        const isCurrentConflict =
          isCurrentWeek && conflictKeys.has(row.offerKey);

        const isAnyConflict = allConflictKeys.has(row.offerKey);
        const isOtherWeekConflict = !isCurrentConflict && isAnyConflict;
        const opt = rowOptionLabel(row);
        const label = opt ? `${row.name}·${opt}` : row.name;

        const rawTotal =
          row._stackTotal !== undefined && row._stackTotal > 0
            ? row._stackTotal
            : 1;

        const total = Math.min(rawTotal, 4);
        const idx = Math.min(row._stack ?? 0, total - 1);

        const stackStyle =
          total > 1
            ? {
                width: `calc(${100 / total}% - 2px)`,
                justifySelf: "start" as const,
                margin: `1px 0 1px calc(${(idx * 100) / total}% + 1px)`,
              }
            : { margin: "1px" };

        return (
          <button
            key={`mb-${row.id}-${row.weekday}-${row.start}`}
            type="button"
            onClick={() => {
              onOpenRow(row.id);
            }}
            title={`${isCurrentWeek ? "" : "[非本周] "}${label} · ${row.teacher || "—"} · ${formatPeriod(row)}${row.weeksRaw ? `（${row.weeksRaw}周）` : ""}`}
            style={{
              gridColumn: weekdays.indexOf(row.weekday) + 2,
              gridRow: `${row.start + 1} / ${row.end + 2}`,
              ...stackStyle,
            }}
            className={`z-10 flex cursor-pointer flex-col justify-center overflow-hidden rounded px-1 py-0.5 text-left transition ${resolveBlockClassName(
              isCurrentConflict,
              isOtherWeekConflict,
              isCurrentWeek,
              isLocked
            )}`}
          >
            {isCurrentWeek ? null : (
              <div className="truncate text-[8px] leading-none font-medium tracking-tight opacity-85">
                非本周
              </div>
            )}
            <div className="line-clamp-2 text-[10px] leading-tight font-semibold break-words">
              {label}
            </div>
            {row.end - row.start >= 1 && isCurrentWeek ? (
              <div className="truncate text-[9px] opacity-80">
                {row.teacher}
              </div>
            ) : null}
          </button>
        );
      })}

      {previewBlocks.map((p) => (
        <div
          key={`mpv-${p.weekday}-${p.start}-${p.end}`}
          style={{
            gridColumn: weekdays.indexOf(p.weekday) + 2,
            gridRow: `${p.start + 1} / ${p.end + 2}`,
          }}
          className={`pointer-events-none z-20 m-px flex items-center justify-center overflow-hidden rounded border-2 border-dashed px-1 text-[10px] font-bold ${
            p.collides
              ? "border-danger bg-danger-soft/90 text-danger"
              : "border-brand bg-brand-soft/90 text-brand"
          }`}
        >
          <span className="truncate">
            {p.collides ? `撞 · ${p.name}` : p.name}
          </span>
        </div>
      ))}
    </div>

    {previewHiddenWeekendLabels.length > 0 ? (
      <div className="border-line bg-subtle/40 text-brand border-t px-2.5 py-1.5 text-[10px] font-semibold tabular-nums">
        预览周末时段：{previewHiddenWeekendLabels.join(" / ")}
      </div>
    ) : null}
  </div>
);

interface SelfPickedItemCardProps {
  readonly dataset: IndexedDataset;
  readonly allSelectedRows: readonly IndexedScheduleRow[];
  readonly item: SelfPickedEntry;
  readonly backupTargetPrimary: string | null;
  readonly onRemoveKey: (offerKey: string) => void;
  readonly onRemoveMooc: (gid: string) => void;
  readonly onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  readonly onTogglePickBackup: (primaryId: string) => void;
  readonly onHoverPreview: (preview: TimetablePreview | null) => void;
}

const SelfPickedItemCard = ({
  dataset,
  allSelectedRows,
  item,
  backupTargetPrimary,
  onRemoveKey,
  onRemoveMooc,
  onRemoveBackup,
  onTogglePickBackup,
  onHoverPreview,
}: SelfPickedItemCardProps) => {
  const codeStr = formatCourseCode(item.code, item.classCode);
  const isPickingThis = backupTargetPrimary === item.primaryId;
  const backupCount = item.backups.length;
  const roundBadge = roundBadgeMeta(item);
  const isRound2Card = item.isOverflow === true || item.roundTag === "二轮";

  return (
    <div
      className={`px-3 py-2 text-xs transition ${resolveSelfCardClassName(
        isPickingThis,
        isRound2Card
      )}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {roundBadge ? (
              <QuickTip content={roundBadge.tip}>
                <span
                  className={`inline-flex h-[18px] shrink-0 items-center justify-center rounded border px-1 text-[10px] font-bold ${roundBadge.className}`}
                >
                  {roundBadge.label}
                </span>
              </QuickTip>
            ) : null}
            <div className="text-ink truncate font-semibold">
              {item.option ? `${item.name}（${item.option}）` : item.name}{" "}
              <span className="text-muted font-normal">· {item.teacher}</span>
            </div>
          </div>
          {codeStr !== "" ||
          (item.dimensionLabel !== undefined && item.dimensionLabel !== "") ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {codeStr ? (
                <CopyCodeChip code={codeStr} copyValue={item.code} />
              ) : null}
              {item.dimensionLabel !== undefined &&
              item.dimensionLabel !== "" ? (
                <span className="bg-subtle text-muted inline-flex h-[18px] shrink-0 items-center rounded px-1.5 text-[10px] font-medium">
                  {item.dimensionLabel}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onTogglePickBackup(item.primaryId);
            }}
            title={resolveBackupButtonTitle(
              isPickingThis,
              backupCount,
              item.name
            )}
            className={`inline-flex h-5 cursor-pointer items-center gap-0.5 rounded px-1.5 text-[10px] font-semibold transition ${resolveBackupButtonClassName(
              isPickingThis,
              backupCount
            )}`}
          >
            {isPickingThis ? (
              "挑选中"
            ) : (
              <>
                <Plus className="h-2.5 w-2.5" />
                <span>
                  备选
                  {backupCount > 0
                    ? ` ${backupCount}/${MAX_BACKUPS_PER_COURSE}`
                    : ""}
                </span>
              </>
            )}
          </button>
          <span className="text-muted w-8 text-right text-[11px] whitespace-nowrap tabular-nums">
            {fmtCredit(item.credit)}分
          </span>
          <QuickTip content={`退选《${item.name}》`}>
            <button
              type="button"
              aria-label={`退选 ${item.name}`}
              onClick={() => {
                if (item.kind === "general") {
                  onRemoveMooc(item.key);
                } else {
                  onRemoveKey(item.key);
                }
              }}
              className="text-muted hover:bg-danger-soft hover:text-danger grid h-5 w-5 cursor-pointer place-items-center rounded transition"
            >
              ×
            </button>
          </QuickTip>
        </div>
      </div>

      {item.backups.length > 0 ? (
        <div className="mt-1.5 space-y-1 border-l-2 border-amber-300/80 pl-2">
          {item.backups.map((b, idx) => {
            const bCodeStr = formatCourseCode(b.code, b.classCode);

            const bOffer =
              b.kind === "course" ? dataset.offerMap.get(b.key) : undefined;

            const bSessions = bOffer
              ? bOffer.rows.map((r) => ({
                  rowId: r.id,
                  offerKey: r.offerKey,
                  teacher: r.teacher,
                  option: rowOptionLabel(r),
                  period: formatPeriod(r),
                  weeks: r.weeksRaw,
                  weekNumbers: r.weeks,
                  place: r.place,
                  campus: r.campus,
                  weekday: r.weekday,
                  start: r.start,
                  end: r.end,
                }))
              : [];

            const bConflicts =
              bOffer && bSessions.length > 0
                ? findSessionConflicts(
                    item.kind === "course"
                      ? allSelectedRows.filter((r) => r.offerKey !== item.key)
                      : allSelectedRows,
                    bSessions
                  )
                : [];

            return (
              <div
                key={`${b.kind}-${b.key}`}
                onMouseEnter={() => {
                  if (bOffer && bSessions.some((s) => s.weekday > 0)) {
                    onHoverPreview({
                      code: bOffer.code,
                      courseName: bOffer.name,
                      block: bOffer.block,
                      name: b.option ? `${b.name} · ${b.option}` : b.name,
                      teacher: b.teacher,
                      sessions: bSessions,
                      excludeOfferKeys:
                        item.kind === "course" ? [item.key] : undefined,
                      strictConflict: true,
                    });
                  }
                }}
                onMouseLeave={() => {
                  onHoverPreview(null);
                }}
                className="flex items-center justify-between gap-1.5 text-[11px] leading-snug"
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="inline-flex h-[16px] shrink-0 items-center justify-center rounded bg-amber-100/90 px-1 text-[10px] font-bold text-amber-800">
                    备{idx + 1}
                  </span>
                  {b.isOverflow === true ? (
                    <QuickTip content="外班班次：需第二轮捡漏">
                      <span className="inline-flex h-[16px] shrink-0 items-center justify-center rounded bg-orange-100 px-1 text-[9px] font-bold text-orange-800">
                        捡漏
                      </span>
                    </QuickTip>
                  ) : null}
                  <span
                    className="text-ink truncate"
                    title={`${b.name} · ${b.teacher} · ${b.time}`}
                  >
                    {b.name}
                    <span className="text-muted"> · {b.teacher}</span>
                  </span>
                  {bConflicts.length > 0 ? (
                    <QuickTip
                      content={`与其他已选课冲突：${bConflicts.join("、")}`}
                    >
                      <span className="text-danger shrink-0 text-[10px] font-semibold">
                        撞课
                      </span>
                    </QuickTip>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {bCodeStr ? (
                    <CopyCodeChip code={bCodeStr} copyValue={b.code} />
                  ) : null}
                  <QuickTip content={`移除备选《${b.name}》`}>
                    <button
                      type="button"
                      aria-label={`移除备选 ${b.name}`}
                      onClick={() => {
                        onRemoveBackup(item.primaryId, {
                          kind: b.kind,
                          key: b.key,
                        });
                      }}
                      className="text-muted hover:bg-danger-soft hover:text-danger grid h-5 w-5 cursor-pointer place-items-center rounded transition"
                    >
                      ×
                    </button>
                  </QuickTip>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

interface SelectionListPanelProps {
  readonly dataset: IndexedDataset;
  readonly allSelectedRows: readonly IndexedScheduleRow[];
  readonly selfPicked: ReturnType<typeof buildSelectionSummary>["selfPicked"];
  readonly swappedAdmin: ReturnType<
    typeof buildSelectionSummary
  >["swappedAdmin"];
  readonly droppedAdmin: ReturnType<
    typeof buildSelectionSummary
  >["droppedAdmin"];
  readonly selfPickedCredits: number;
  readonly historyLength: number;
  readonly backupTargetPrimary: string | null;
  readonly onUndo: () => void;
  readonly onOpenShare: () => void;
  readonly onRemoveKey: (offerKey: string) => void;
  readonly onRemoveMooc: (gid: string) => void;
  readonly onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  readonly onTogglePickBackup: (primaryId: string) => void;
  readonly onRestoreAdminPreset: (presetOfferKey: string) => void;
  readonly onHoverPreview: (preview: TimetablePreview | null) => void;
}

const SelectionListPanel = ({
  dataset,
  allSelectedRows,
  selfPicked,
  swappedAdmin,
  droppedAdmin,
  selfPickedCredits,
  historyLength,
  backupTargetPrimary,
  onUndo,
  onOpenShare,
  onRemoveKey,
  onRemoveMooc,
  onRemoveBackup,
  onTogglePickBackup,
  onRestoreAdminPreset,
  onHoverPreview,
}: SelectionListPanelProps) => {
  const hasAdminChanges = swappedAdmin.length > 0 || droppedAdmin.length > 0;

  let selfPickedContent = null;

  if (selfPicked.length > 0) {
    selfPickedContent = (
      <div>
        {hasAdminChanges ? (
          <div className="border-line/60 mx-3 border-t" />
        ) : null}
        <div className="divide-line/45 divide-y">
          {selfPicked.map((item) => (
            <SelfPickedItemCard
              key={`${item.kind}-${item.key}`}
              dataset={dataset}
              allSelectedRows={allSelectedRows}
              item={item}
              backupTargetPrimary={backupTargetPrimary}
              onRemoveKey={onRemoveKey}
              onRemoveMooc={onRemoveMooc}
              onRemoveBackup={onRemoveBackup}
              onTogglePickBackup={onTogglePickBackup}
              onHoverPreview={onHoverPreview}
            />
          ))}
        </div>
      </div>
    );
  } else if (!hasAdminChanges) {
    selfPickedContent = (
      <div className="text-muted px-3 py-5 text-center text-xs">
        尚未自选课程
      </div>
    );
  }

  return (
    <div className="border-line bg-surface flex min-h-[120px] flex-1 flex-col overflow-hidden rounded-xl border shadow-2xs">
      <div className="border-line bg-subtle/70 flex items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px]">
        <span className="text-ink font-semibold">
          {hasAdminChanges ? "选课清单" : "本次自选"}
        </span>
        <div className="flex items-center gap-2">
          {hasAdminChanges ? (
            <span className="text-muted font-semibold tabular-nums">
              {droppedAdmin.length > 0 ? (
                <>
                  未补 <span className="text-warn">{droppedAdmin.length}</span>
                  {swappedAdmin.length > 0 || selfPicked.length > 0 ? (
                    <span className="text-line-strong mx-1">·</span>
                  ) : null}
                </>
              ) : null}
              {swappedAdmin.length > 0 ? (
                <>
                  换班 <span className="text-ink">{swappedAdmin.length}</span>
                  {selfPicked.length > 0 ? (
                    <span className="text-line-strong mx-1">·</span>
                  ) : null}
                </>
              ) : null}
              {selfPicked.length > 0 ? (
                <>
                  自选 <span className="text-brand">{selfPicked.length}</span>
                </>
              ) : null}
            </span>
          ) : (
            <span className="text-brand font-semibold tabular-nums">
              {selfPicked.length} 门 · {fmtCredit(selfPickedCredits)} 分
            </span>
          )}
          <QuickTip
            content={
              historyLength > 0
                ? "撤销上一步 (⌘Z / Ctrl+Z)"
                : "暂无可撤销操作 (⌘Z / Ctrl+Z)"
            }
          >
            <span className="inline-flex">
              <button
                type="button"
                disabled={historyLength === 0}
                onClick={onUndo}
                aria-label="撤销上一步"
                className="border-line bg-surface text-ink hover:border-brand hover:text-brand inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3 w-3" />
              </button>
            </span>
          </QuickTip>
          <button
            type="button"
            onClick={onOpenShare}
            className="border-line bg-surface text-ink hover:border-brand hover:text-brand inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition"
          >
            <Share2 className="h-3 w-3" />
            导出
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {droppedAdmin.length > 0 ? (
          <div className="divide-line/45 bg-warn-soft/30 divide-y">
            {droppedAdmin.map((item) => (
              <div
                key={`drop-${item.key}`}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="bg-warn-soft text-warn inline-flex h-[18px] shrink-0 items-center justify-center rounded px-1 text-[10px] font-bold">
                      未补
                    </span>
                    <span className="text-ink truncate font-semibold">
                      {item.name}
                    </span>
                  </div>
                  <div className="text-muted mt-0.5 truncate text-[11px]">
                    原：{item.teacher} · {item.time}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreAdminPreset(item.key);
                  }}
                  className="border-warn-border bg-surface text-warn hover:bg-warn-soft h-6 shrink-0 cursor-pointer rounded-md border px-2 text-[11px] font-semibold transition"
                >
                  恢复原班
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {swappedAdmin.length > 0 ? (
          <div className="divide-line/45 divide-y">
            {droppedAdmin.length > 0 ? (
              <div className="border-line/60 mx-3 border-t" />
            ) : null}
            {swappedAdmin.map((item) => {
              const oldCodeStr = formatCourseCode(
                item.oldCode,
                item.oldClassCode
              );

              const newCodeStr = formatCourseCode(item.code, item.classCode);

              return (
                <div key={`swap-${item.key}`} className="px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink truncate font-semibold">
                      {item.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-muted text-[11px] tabular-nums">
                        {fmtCredit(item.credit)}分
                      </span>
                      <QuickTip content="移除此换班（可在行政预选恢复原班）">
                        <button
                          type="button"
                          aria-label={`移除 ${item.name} 换班`}
                          onClick={() => {
                            onRemoveKey(item.key);
                          }}
                          className="text-muted hover:bg-danger-soft hover:text-danger grid h-5 w-5 cursor-pointer place-items-center rounded transition"
                        >
                          ×
                        </button>
                      </QuickTip>
                    </div>
                  </div>

                  <div className="mt-1.5 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] leading-snug">
                      <span className="bg-danger-soft text-danger inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded text-[10px] font-bold">
                        退
                      </span>
                      <span className="text-muted decoration-danger/40 min-w-0 flex-1 truncate line-through">
                        {item.oldTeacher} · {item.oldTime}
                      </span>
                      {oldCodeStr ? (
                        <span className="text-muted decoration-danger/40 shrink-0 font-mono text-[11.5px] tabular-nums line-through">
                          {oldCodeStr}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] leading-snug">
                      <span className="bg-brand-soft text-brand inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded text-[10px] font-bold">
                        选
                      </span>
                      <span className="text-ink min-w-0 flex-1 truncate">
                        <span className="font-semibold">{item.teacher}</span>
                        <span className="text-brand font-medium tabular-nums">
                          {" "}
                          · {item.time}
                        </span>
                      </span>
                      {newCodeStr ? (
                        <CopyCodeChip code={newCodeStr} copyValue={item.code} />
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {selfPickedContent}
      </div>
    </div>
  );
};

export const MiniTimetable = ({
  dataset,
  state,
  preview,
  slotFilter,
  backupTargetPrimary,
  onSetWeek,
  onUndo,
  onSelectSlotFilter,
  onOpenRow,
  onRemoveKey,
  onRemoveMooc,
  onRemoveBackup,
  onTogglePickBackup,
  onRestoreAdminPreset,
  onHoverPreview,
}: MiniTimetableProps) => {
  const [shareOpen, setShareOpen] = useState(false);

  const lockedSet = useMemo(
    () => new Set(state.lockedKeys),
    [state.lockedKeys]
  );

  const allSelectedRows = useMemo(
    () => selectedRows(dataset, state),
    [dataset, state]
  );

  const currentWeekRows = useMemo(
    () => allSelectedRows.filter((r) => weekOK(r, state.week)),
    [allSelectedRows, state.week]
  );

  const conflictKeys = useMemo(
    () => currentConflictKeys(currentWeekRows),
    [currentWeekRows]
  );

  const allConflictKeys = useMemo(
    () => currentConflictKeys(allSelectedRows),
    [allSelectedRows]
  );

  const conflicts = useMemo(
    () => conflictWarnings(allSelectedRows, state.week),
    [allSelectedRows, state.week]
  );

  const cross = useMemo(
    () => crossCampusWarnings(allSelectedRows),
    [allSelectedRows]
  );

  const hasSat = useMemo(
    () =>
      allSelectedRows.some((r) => r.weekday === 6 && r.start > 0 && r.end > 0),
    [allSelectedRows]
  );

  const hasSun = useMemo(
    () =>
      allSelectedRows.some((r) => r.weekday === 7 && r.start > 0 && r.end > 0),
    [allSelectedRows]
  );

  const weekdays = useMemo(() => {
    const days = [1, 2, 3, 4, 5];

    if (hasSat) {
      days.push(6);
    }

    if (hasSun) {
      days.push(7);
    }

    return days;
  }, [hasSat, hasSun]);

  const weekdaySet = useMemo(() => new Set(weekdays), [weekdays]);

  const previewHiddenWeekendLabels = useMemo(() => {
    if (!preview) {
      return [];
    }

    const labels = new Set<string>();

    for (const s of preview.sessions) {
      if (
        (s.weekday === 6 || s.weekday === 7) &&
        !weekdaySet.has(s.weekday) &&
        s.period !== ""
      ) {
        labels.add(s.period);
      }
    }

    return [...labels];
  }, [preview, weekdaySet]);

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);

  const overLimit = state.creditLimit > 0 && stats.credits > state.creditLimit;

  const { blocks, inCurrentWeekByKey } = useMemo(() => {
    const byKey = new Map<string, GridScheduleRow>();
    const currentWeekMap = new Map<string, boolean>();

    for (const r of allSelectedRows) {
      if (!weekdaySet.has(r.weekday) || r.start <= 0 || r.end <= 0) {
        continue;
      }

      const key = blockSlotKey(r);
      const inCurrent = weekOK(r, state.week);
      const existing = currentWeekMap.get(key);

      if (existing === undefined) {
        byKey.set(key, { ...r, _pending: false });
        currentWeekMap.set(key, inCurrent);
      } else if (inCurrent && !existing) {
        byKey.set(key, { ...r, _pending: false });
        currentWeekMap.set(key, true);
      }
    }

    return {
      blocks: assignBlockStacks([...byKey.values()]),
      inCurrentWeekByKey: currentWeekMap,
    };
  }, [allSelectedRows, state.week, weekdaySet]);

  const previewBlocks = useMemo(
    () => buildPreviewBlocks(preview, weekdaySet, allSelectedRows, lockedSet),
    [allSelectedRows, lockedSet, preview, weekdaySet]
  );

  const { selfPicked, swappedAdmin, droppedAdmin, selfPickedCredits } = useMemo(
    () => buildSelectionSummary(dataset, state),
    [dataset, state]
  );

  const periods = Array.from({ length: 13 }, (_, idx) => idx + 1);

  return (
    <aside className="flex flex-col gap-2.5 min-[1180px]:h-full min-[1180px]:min-h-0 min-[1180px]:overflow-y-auto">
      <TimetableAlerts
        overLimit={overLimit}
        overCredits={stats.credits - state.creditLimit}
        conflicts={conflicts}
        cross={cross}
        droppedAdmin={droppedAdmin}
      />

      <TimetableGridCard
        week={state.week}
        weekdays={weekdays}
        periods={periods}
        slotFilter={slotFilter}
        blocks={blocks}
        inCurrentWeekByKey={inCurrentWeekByKey}
        previewBlocks={previewBlocks}
        previewHiddenWeekendLabels={previewHiddenWeekendLabels}
        lockedSet={lockedSet}
        conflictKeys={conflictKeys}
        allConflictKeys={allConflictKeys}
        onSetWeek={onSetWeek}
        onSelectSlotFilter={onSelectSlotFilter}
        onOpenRow={onOpenRow}
      />

      <SelectionListPanel
        dataset={dataset}
        allSelectedRows={allSelectedRows}
        selfPicked={selfPicked}
        swappedAdmin={swappedAdmin}
        droppedAdmin={droppedAdmin}
        selfPickedCredits={selfPickedCredits}
        historyLength={state.history.length}
        backupTargetPrimary={backupTargetPrimary}
        onUndo={onUndo}
        onOpenShare={() => {
          trackFeatureUsed("share_dialog");
          setShareOpen(true);
        }}
        onRemoveKey={onRemoveKey}
        onRemoveMooc={onRemoveMooc}
        onRemoveBackup={onRemoveBackup}
        onTogglePickBackup={onTogglePickBackup}
        onRestoreAdminPreset={onRestoreAdminPreset}
        onHoverPreview={onHoverPreview}
      />

      {shareOpen ? (
        <Suspense fallback={null}>
          <LazyShareDialog
            open={shareOpen}
            dataset={dataset}
            state={state}
            onClose={() => {
              setShareOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </aside>
  );
};

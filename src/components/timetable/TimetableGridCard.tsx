import { ChevronLeft, ChevronRight, X } from "lucide-react";

import { rowOptionLabel } from "@/domain/classification";
import { DAYS } from "@/domain/constants";
import { formatPeriod } from "@/domain/courseMeta";
import type { GridScheduleRow } from "@/domain/types";

import { formatPeriodRangeLabel } from "../catalog/catalogHelpers";
import type { SlotFilter } from "../catalog/catalogHelpers";
import { QuickTip } from "../ui/tooltip";
import { blockSlotKey, resolveBlockClassName } from "./timetableHelpers";
import type { PreviewBlock } from "./timetableHelpers";

interface TimetableGridCardProps {
  readonly week: number;
  readonly weekdays: readonly number[];
  readonly periods: readonly number[];
  readonly slotFilter: SlotFilter | null;
  readonly blocks: readonly GridScheduleRow[];
  readonly inCurrentWeekByKey: ReadonlyMap<string, boolean>;
  readonly previewBlocks: readonly PreviewBlock[];
  readonly previewHiddenWeekendLabels: readonly string[];
  readonly lockedSet: ReadonlySet<string>;
  readonly conflictKeys: ReadonlySet<string>;
  readonly allConflictKeys: ReadonlySet<string>;
  readonly onSetWeek: (week: number) => void;
  readonly onSelectSlotFilter: (slot: SlotFilter | null) => void;
  readonly onOpenRow: (rowId: string | number) => void;
}

export const TimetableGridCard = ({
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
              sep ? "border-b-line-strong/80 border-b-2" : "border-b-line/60 border-b"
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
                  isExactClicked ? null : { weekday: day, start: period, end: period }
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

        const isCurrentWeek = inCurrentWeekByKey.get(blockSlotKey(row)) ?? false;

        const isCurrentConflict = isCurrentWeek && conflictKeys.has(row.offerKey);

        const isAnyConflict = allConflictKeys.has(row.offerKey);
        const isOtherWeekConflict = !isCurrentConflict && isAnyConflict;
        const opt = rowOptionLabel(row);
        const label = opt ? `${row.name}·${opt}` : row.name;

        const rawTotal = row._stackTotal !== undefined && row._stackTotal > 0 ? row._stackTotal : 1;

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
              <div className="truncate text-[9px] opacity-80">{row.teacher}</div>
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
          <span className="truncate">{p.collides ? `撞 · ${p.name}` : p.name}</span>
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

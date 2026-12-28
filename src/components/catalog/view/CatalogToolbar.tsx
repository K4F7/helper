import { Search, X } from "lucide-react";

import type { WorkflowTab } from "@/domain/candidates";
import { DAYS } from "@/domain/constants";
import { fmtCredit } from "@/domain/format";

import { Input } from "../../ui/input";
import { formatPeriodRangeLabel } from "../catalogHelpers";
import type { CreditFilter, ExamFilter, SlotFilter, SlotPreset } from "../catalogHelpers";
import { CompactSelect } from "../CompactSelect";
import { resolveOnlineFilterClass, resolveToolbarBasisClass } from "./catalogTypes";
import type { OnlineFilter } from "./catalogTypes";

interface SlotFilterSelectsProps {
  readonly activeSlotFilter: SlotFilter | null;
  readonly activeSlotPreset: SlotPreset;
  readonly onSlotFilterChange: (slot: SlotFilter | null) => void;
}

const SlotFilterSelects = ({
  activeSlotFilter,
  activeSlotPreset,
  onSlotFilterChange,
}: SlotFilterSelectsProps) => (
  <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
    <CompactSelect
      ariaLabel="按星期筛选"
      value={String(activeSlotFilter?.weekday ?? 0)}
      active={(activeSlotFilter?.weekday ?? 0) > 0}
      options={[
        { value: "0", label: "全部星期", displayLabel: "星期" },
        ...[1, 2, 3, 4, 5, 6, 7].map((d) => ({
          value: String(d),
          label: DAYS[d],
        })),
      ]}
      onChange={(raw) => {
        const day = Number(raw);

        if (day === 0 && (!activeSlotFilter || activeSlotFilter.start === 0)) {
          onSlotFilterChange(null);
        } else {
          onSlotFilterChange({
            weekday: day,
            start: activeSlotFilter?.start ?? 0,
            end: activeSlotFilter?.end ?? 0,
          });
        }
      }}
    />
    <CompactSelect
      ariaLabel="按时段筛选"
      value={activeSlotPreset}
      active={activeSlotPreset !== "all"}
      options={[
        { value: "all", label: "全部时段", displayLabel: "时段" },
        { value: "am", label: "上午 (1-5节)", displayLabel: "上午" },
        { value: "pm", label: "下午 (6-9节)", displayLabel: "下午" },
        { value: "eve", label: "晚上 (10-13节)", displayLabel: "晚上" },
        ...(activeSlotFilter && activeSlotPreset === "custom"
          ? [
              {
                value: "custom" as const,
                label: formatPeriodRangeLabel(activeSlotFilter.start, activeSlotFilter.end),
              },
            ]
          : []),
      ]}
      onChange={(val) => {
        const day = activeSlotFilter?.weekday ?? 0;

        if (val === "all") {
          onSlotFilterChange(day > 0 ? { weekday: day, start: 0, end: 0 } : null);
        } else if (val === "am") {
          onSlotFilterChange({ weekday: day, start: 1, end: 5 });
        } else if (val === "pm") {
          onSlotFilterChange({ weekday: day, start: 6, end: 9 });
        } else if (val === "eve") {
          onSlotFilterChange({ weekday: day, start: 10, end: 13 });
        }
      }}
    />
    {activeSlotFilter ? (
      <button
        type="button"
        onClick={() => {
          onSlotFilterChange(null);
        }}
        title="清除时段筛选"
        className="border-brand-border bg-brand-soft text-brand inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition hover:brightness-95"
      >
        <span>
          {activeSlotFilter.weekday > 0 ? DAYS[activeSlotFilter.weekday] : ""}
          {activeSlotFilter.start > 0
            ? `${activeSlotFilter.weekday > 0 ? " " : ""}${formatPeriodRangeLabel(
                activeSlotFilter.start,
                activeSlotFilter.end
              )}`
            : ""}
        </span>
        <X className="h-3 w-3" />
      </button>
    ) : null}
  </div>
);

interface CourseCatalogToolbarProps {
  readonly activeTab: WorkflowTab;
  readonly allowOverflow: boolean;
  readonly searchQuery: string;
  readonly searchInputRef: React.RefObject<HTMLInputElement | null>;
  readonly activeSlotFilter: SlotFilter | null;
  readonly activeSlotPreset: SlotPreset;
  readonly creditFilter: CreditFilter;
  readonly effectiveRemainingCredits: number;
  readonly hasExamData: boolean;
  readonly effectiveExamFilter: ExamFilter;
  readonly onlineFilter: OnlineFilter;
  readonly tabCounts: {
    readonly online: number;
    readonly online15: number;
    readonly onlineErya: number;
    readonly onlineZhs: number;
  };
  readonly hideConflicts: boolean;
  readonly hideEarlyEight: boolean;
  readonly includeOverflow: boolean;
  readonly priorProgressControl: (showOnlineQuotas: boolean) => React.ReactNode;
  readonly onSearchChange: (q: string) => void;
  readonly onSlotFilterChange: (slot: SlotFilter | null) => void;
  readonly onCreditFilterChange: (val: CreditFilter) => void;
  readonly onExamFilterChange: (val: ExamFilter) => void;
  readonly onOnlineFilterChange: (val: OnlineFilter) => void;
  readonly onHideConflictsChange: (checked: boolean) => void;
  readonly onHideEarlyEightChange: (checked: boolean) => void;
  readonly onOpenOverflowDialog: () => void;
  readonly onDisableOverflow: () => void;
}

export const CourseCatalogToolbar = ({
  activeTab,
  allowOverflow,
  searchQuery,
  searchInputRef,
  activeSlotFilter,
  activeSlotPreset,
  creditFilter,
  effectiveRemainingCredits,
  hasExamData,
  effectiveExamFilter,
  onlineFilter,
  tabCounts,
  hideConflicts,
  hideEarlyEight,
  includeOverflow,
  priorProgressControl,
  onSearchChange,
  onSlotFilterChange,
  onCreditFilterChange,
  onExamFilterChange,
  onOnlineFilterChange,
  onHideConflictsChange,
  onHideEarlyEightChange,
  onOpenOverflowDialog,
  onDisableOverflow,
}: CourseCatalogToolbarProps) => {
  const toggleCheckboxes = (
    <>
      <label className="text-ink inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap select-none @[960px]:gap-1.5">
        <input
          type="checkbox"
          checked={hideConflicts}
          onChange={(e) => {
            onHideConflictsChange(e.target.checked);
          }}
          className="accent-brand"
        />
        只看无冲突
      </label>
      <label className="text-ink inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap select-none @[960px]:gap-1.5">
        <input
          type="checkbox"
          checked={hideEarlyEight}
          onChange={(e) => {
            onHideEarlyEightChange(e.target.checked);
          }}
          className="accent-brand"
        />
        不看早八
      </label>
      {activeTab === "round1" && allowOverflow ? (
        <label
          title="显示同年级同专业其他行政班的专业选修班次，供第二轮选课捡漏"
          className="text-ink inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap select-none @[960px]:gap-1.5"
        >
          <input
            type="checkbox"
            checked={includeOverflow}
            onChange={(e) => {
              if (e.target.checked) {
                onOpenOverflowDialog();
              } else {
                onDisableOverflow();
              }
            }}
            className="accent-brand"
          />
          捡漏
        </label>
      ) : null}
    </>
  );

  if (activeTab === "locked") {
    return (
      <div className="border-line flex flex-wrap items-center justify-end gap-3 border-b px-4 py-2 text-xs">
        {toggleCheckboxes}
      </div>
    );
  }

  const onlineOptions = [
    ["all", `全部 ${tabCounts.online}`, `全部 ${tabCounts.online}`],
    ["15", `校慕 ${tabCounts.online15}`, `校级慕课 ${tabCounts.online15}`],
    ["erya", `尔雅 ${tabCounts.onlineErya}`, `尔雅 ${tabCounts.onlineErya}`],
    ["zhihuishu", `智慧树 ${tabCounts.onlineZhs}`, `智慧树 ${tabCounts.onlineZhs}`],
  ] as const;

  return (
    <div className="border-line @container flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b px-4 py-2">
      <div
        className={`flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:flex-nowrap ${resolveToolbarBasisClass(
          activeTab,
          activeSlotFilter
        )}`}
      >
        <div className="relative max-w-64 min-w-[132px] flex-1">
          <Search className="text-muted pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
          <Input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => {
              onSearchChange(e.target.value);
            }}
            title="随时按键盘上的斜杠键 / 可直接跳转到搜索框"
            placeholder={
              activeTab === "retake" ? "搜重修/跨专业/辅修（/）" : "搜课程/老师（按 / 搜索）"
            }
            className={searchQuery ? "h-7 pr-7 pl-8" : "h-7 pl-8"}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                onSearchChange("");
                searchInputRef.current?.focus();
              }}
              aria-label="清空搜索"
              className="text-muted hover:bg-subtle hover:text-ink absolute top-1/2 right-1.5 grid h-5 w-5 -translate-y-1/2 cursor-pointer place-items-center rounded"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {activeTab === "online" ? null : (
          <SlotFilterSelects
            activeSlotFilter={activeSlotFilter}
            activeSlotPreset={activeSlotPreset}
            onSlotFilterChange={onSlotFilterChange}
          />
        )}

        <CompactSelect
          ariaLabel="按学分筛选"
          value={creditFilter}
          active={creditFilter !== "all"}
          options={[
            { value: "all", label: "全部学分", displayLabel: "学分" },
            {
              value: "fit",
              label: `≤ 余分 (${fmtCredit(effectiveRemainingCredits)}分)`,
              displayLabel: `≤${fmtCredit(effectiveRemainingCredits)}分`,
            },
            { value: "le1", label: "≤ 1 分", displayLabel: "≤1分" },
            { value: "2", label: "2 分", displayLabel: "2分" },
            { value: "ge3", label: "≥ 3 分", displayLabel: "≥3分" },
          ]}
          onChange={(val) => {
            onCreditFilterChange(val);
          }}
        />

        {hasExamData ? (
          <CompactSelect
            ariaLabel="按考核方式筛选"
            value={effectiveExamFilter}
            active={effectiveExamFilter !== "all"}
            options={[
              { value: "all", label: "全部考核", displayLabel: "考核" },
              { value: "考查", label: "只看考查", displayLabel: "考查" },
              { value: "考试", label: "只看考试", displayLabel: "考试" },
            ]}
            onChange={(val) => {
              onExamFilterChange(val);
            }}
          />
        ) : null}
      </div>

      {activeTab === "online" ? (
        <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 text-xs whitespace-nowrap">
          <div className="border-line bg-subtle inline-flex h-7 max-w-full shrink-0 items-center rounded-lg border p-0.5">
            {onlineOptions.map(([val, compactText, fullText]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  onOnlineFilterChange(val);
                }}
                className={`inline-flex h-full cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap transition @[960px]:px-2 ${resolveOnlineFilterClass(
                  onlineFilter === val,
                  val
                )}`}
              >
                <span className="@[960px]:hidden">{compactText}</span>
                <span className="hidden @[960px]:inline">{fullText}</span>
              </button>
            ))}
          </div>
          {priorProgressControl(true)}
        </div>
      ) : (
        <div className="flex max-w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-xs whitespace-nowrap @[960px]:gap-x-2.5">
          {toggleCheckboxes}
          {(activeTab === "round1" && allowOverflow) || activeTab === "round2"
            ? priorProgressControl(false)
            : null}
        </div>
      )}
    </div>
  );
};

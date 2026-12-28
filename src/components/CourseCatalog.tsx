import { AlertTriangle, Check, Info, Search, X } from "lucide-react";
import {
  memo,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactElement } from "react";
import { toast } from "sonner";

import {
  isCrossScopeSelectedOffering,
  retakeCandidates,
  selectedExternalOnlineCredits,
  selectedSchoolMoocCredits,
  workflowCandidates,
} from "@/domain/candidates";
import type { WorkflowTab } from "@/domain/candidates";
import {
  buildEquivalentDupMap,
  examLabel,
  externalPlatformOf,
  GENERAL_MODULE_OPTIONS,
  isSchoolMoocCode,
  ROUND1_DIMENSION_OPTIONS,
  stripOnlinePlatformSuffix,
} from "@/domain/classification";
import { getCohortPolicy } from "@/domain/cohortPolicy";
import {
  DAYS,
  DEFAULT_CREDIT_LIMIT,
  MAX_BACKUPS_PER_COURSE,
} from "@/domain/constants";
import { courseIdentity } from "@/domain/courseMeta";
import { computeCreditDimensionLedger } from "@/domain/creditDimensions";
import { fmtCredit } from "@/domain/format";
import {
  backupPrimaryId,
  EMPTY_FILTERS,
  keysForClass,
  parseBackupPrimaryId,
  primaryCampusForState,
  selectedOfferings,
  selectedRows,
  selectedStats,
} from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type {
  BackupTarget,
  IndexedDataset,
  PriorProgressPatch,
  UserState,
} from "@/domain/types";
import { sanitizeSearchQueryForEvent, trackEvent } from "@/services/telemetry";

import { AdminPresetList } from "./catalog/AdminPresetList";
import {
  creditMatchesFilter,
  filterVisibleOfferGroups,
  formatPeriodRangeLabel,
  groupByOffer,
  sessionMatchesSlot,
  slotPresetOf,
  TABLE_GRID_COLS,
} from "./catalog/catalogHelpers";
import type {
  BackupPickingContext,
  CreditFilter,
  ExamFilter,
  SlotFilter,
  SlotPreset,
  TimetablePreview,
} from "./catalog/catalogHelpers";
import { CompactSelect } from "./catalog/CompactSelect";
import { CourseRow } from "./catalog/CourseRow";
import { PriorProgressPopover } from "./catalog/PriorProgressPopover";
import { useCardMarks } from "./catalog/useCardMarks";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Input } from "./ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

type OnlineFilter = "all" | "15" | "erya" | "zhihuishu";

type TabInfoKey = "round1" | "round2" | "online" | "retake";

interface CatalogTabItem {
  readonly id: WorkflowTab;
  readonly label: string;
  readonly meta: string;
  readonly infoKey?: TabInfoKey;
}

interface BackupContextState {
  readonly ctx: BackupPickingContext;
  readonly count: number;
  readonly primarySlot: SlotFilter | null;
}

interface VisibleCatalogEntry {
  readonly item: ReturnType<typeof workflowCandidates>[number];
  readonly visibleGroups: ReturnType<typeof groupByOffer>;
}

const resolveOverflowClearMessage = (primary: number, backups: number) => {
  if (primary > 0 && backups > 0) {
    return `已移除 ${primary} 门捡漏班次（含 ${backups} 个备选）`;
  }

  if (primary > 0) {
    return `已移除 ${primary} 门捡漏班次`;
  }

  return `已移除 ${backups} 个捡漏备选`;
};

const resolveOnlineFilterClass = (isActive: boolean, val: OnlineFilter) => {
  if (!isActive) {
    return "text-muted hover:text-ink";
  }

  if (val === "erya") {
    return "bg-emerald-50 font-semibold text-emerald-700 shadow-2xs";
  }

  if (val === "zhihuishu") {
    return "bg-warn-soft text-warn font-semibold shadow-2xs";
  }

  if (val === "15") {
    return "bg-brand-soft text-brand font-semibold shadow-2xs";
  }

  return "bg-surface text-ink font-semibold shadow-2xs";
};

const resolveToolbarBasisClass = (
  activeTab: WorkflowTab,
  activeSlotFilter: SlotFilter | null
) => {
  if (activeTab === "online") {
    return "basis-[260px]";
  }

  if (activeSlotFilter) {
    return "basis-[476px]";
  }

  return "basis-[380px]";
};

const useSlashSearchShortcut = (
  activeTab: WorkflowTab,
  searchInputRef: React.RefObject<HTMLInputElement | null>
) => {
  const slashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.isComposing ||
        e.key !== "/" ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      ) {
        return;
      }

      if (document.querySelector('[role="dialog"]')) {
        return;
      }

      const el = document.activeElement;
      const tag = (el?.tagName ?? "").toUpperCase();
      const isEditable = el instanceof HTMLElement && el.isContentEditable;

      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || isEditable) {
        return;
      }

      if (activeTab === "locked" || !searchInputRef.current) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      const input = searchInputRef.current;

      if (slashTimerRef.current !== null) {
        window.clearTimeout(slashTimerRef.current);
      }

      slashTimerRef.current = window.setTimeout(() => {
        input.focus();
        input.select();
      }, 0);
    };

    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);

      if (slashTimerRef.current !== null) {
        window.clearTimeout(slashTimerRef.current);
      }
    };
  }, [activeTab, searchInputRef]);
};

const useBackupEscShortcut = (
  backupTargetPrimary: string | null,
  onCancelPickBackup: () => void
) => {
  const handleCancelEvent = useEffectEvent(() => {
    onCancelPickBackup();
  });

  useEffect(() => {
    const shouldListen =
      backupTargetPrimary !== null && backupTargetPrimary !== "";

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) {
        handleCancelEvent();
      }
    };

    if (shouldListen) {
      window.addEventListener("keydown", onEsc);
    }

    return () => {
      if (shouldListen) {
        window.removeEventListener("keydown", onEsc);
      }
    };
  }, [backupTargetPrimary]);
};

interface ZeroResultTrackingOptions {
  readonly activeTab: WorkflowTab;
  readonly includeOverflow: boolean;
  readonly searchQuery: string;
  readonly visibleCount: number;
  readonly hasSlotFilter: boolean;
  readonly hasSubFilters: boolean;
}

const useZeroResultTracking = ({
  activeTab,
  includeOverflow,
  searchQuery,
  visibleCount,
  hasSlotFilter,
  hasSubFilters,
}: ZeroResultTrackingOptions) => {
  const lastZeroQuerySigRef = useRef<string>("");

  useEffect(() => {
    const trimmed = searchQuery.trim();
    const sig = `${activeTab}::${includeOverflow ? "1" : "0"}::${trimmed.toLowerCase()}`;
    let timer: number | undefined;

    if (
      activeTab !== "locked" &&
      trimmed.length >= 2 &&
      visibleCount === 0 &&
      lastZeroQuerySigRef.current !== sig
    ) {
      timer = window.setTimeout(() => {
        lastZeroQuerySigRef.current = sig;
        trackEvent("catalog_search_zero_results", {
          active_tab: activeTab,
          include_overflow: includeOverflow,
          query_length: trimmed.length,
          query_redacted: sanitizeSearchQueryForEvent(trimmed),
          has_slot_filter: hasSlotFilter,
          has_sub_filters: hasSubFilters,
        });
      }, 750);
    }

    return () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [
    activeTab,
    hasSlotFilter,
    hasSubFilters,
    includeOverflow,
    searchQuery,
    visibleCount,
  ]);
};

const TabInfoPopoverBody = ({
  infoKey,
  isFreshman,
}: {
  readonly infoKey: TabInfoKey;
  readonly isFreshman: boolean;
}) => {
  if (infoKey === "round1") {
    return (
      <div className="space-y-1.5">
        <div className="text-ink font-semibold">
          {isFreshman
            ? `${SEMESTER_CONFIG.freshman.grade} 级大一选课：《国家安全教育》二选一`
            : "第一轮：选「培养方案课」"}
        </div>
        {isFreshman ? (
          <>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">时间：</strong>
              {SEMESTER_CONFIG.schedule.freshman}（不分校区）
            </p>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">说明：</strong>
              在线下《国家安全教育》（
              {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
              ）和线上《当代大学生国家安全教育》（
              {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
              ）里选一门就行（点另一个会自动换掉）。《体育2》（1
              学分）教务已经按人分好班，不用再选，但会占{" "}
              {SEMESTER_CONFIG.defaultCreditLimit}{" "}
              分上限；通识和网课这轮不对大一开。
            </p>
          </>
        ) : (
          <>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">时间：</strong>
              麦庐 / 枫林 {SEMESTER_CONFIG.schedule.round1.mailuFenglin}
              （蛟桥 {SEMESTER_CONFIG.schedule.round1.jiaoqiao}）
            </p>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">入口：</strong>
              <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
            </p>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">选什么：</strong>
              系统会自动列出来本班的体育、专业方向选修、学科开放选修、公共外语选修和必修课，直接点对应教学班提交就行。
            </p>
          </>
        )}
      </div>
    );
  }

  if (infoKey === "round2") {
    return (
      <div className="space-y-1.5">
        <div className="text-ink font-semibold">
          第二轮：选「通识选修 / 外专业课」
        </div>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">时间：</strong>
          麦庐 / 枫林 {SEMESTER_CONFIG.schedule.round2.mailuFenglin}
          （蛟桥 {SEMESTER_CONFIG.schedule.round2.jiaoqiao}）
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">入口：</strong>
          <strong className="text-ink">网上选课 → 选课(外年级/专业)</strong>
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">怎么搜：</strong>
          复制右侧清单的课程代码或课名去搜（
          <strong className="text-danger">
            别选年级和专业下拉框，选了反而搜不到
          </strong>
          ）。四大通识模块（历史政治 / 哲学语言 / 科学技术 / 美育）一般各修满 2
          分就行。
        </p>
      </div>
    );
  }

  if (infoKey === "online") {
    return (
      <div className="space-y-1.5">
        <div className="text-ink font-semibold">
          网课：校级慕课（15）与外校网课（16）
        </div>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">怎么选：</strong>
          网课也在<strong className="text-ink">第二轮</strong>
          进教务系统「
          <strong className="text-ink">选课(外年级/专业)</strong>
          」输 15/16 课程代码选（
          <strong className="text-danger">不是</strong>
          直接去学习通或智慧树里选）。
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">开学后：</strong>
          15 校级慕课去「中国大学MOOC」认证进慕课堂（别用 163 邮箱，≥
          {SEMESTER_CONFIG.schoolMoocOfflineExamCredit}{" "}
          分的一般要线下期末考）；16 外校网课用
          <strong className="text-ink">10 位一卡通号</strong>
          绑学习通/知到，按时间把网课和线上考试做完（没补考）。
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">学分与加权：</strong>
          网课选修学分不限，所选都会计入学分；所有智慧树/尔雅网课先计算加权后以最高{" "}
          {SEMESTER_CONFIG.externalOnlineCreditLimit}{" "}
          学分计入总加权，校级慕课先计算加权后以最高{" "}
          {SEMESTER_CONFIG.schoolMoocCreditLimit} 学分计入总课程加权、以最高{" "}
          {SEMESTER_CONFIG.schoolMoocPostgradCreditLimit} 学分计入推免加权。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="text-ink font-semibold">重修 / 跨专业 / 辅修全校搜索</div>
      <p className="text-muted text-[11px]">
        <strong className="text-ink">重修 / 外专业：</strong>
        重修先在「<strong className="text-ink">网上选课 → 重修选课</strong>
        」里搜；搜不到就改去「
        <strong className="text-ink">选课(外年级/专业)</strong>」，
        <strong className="text-ink">只输课名或代码</strong>
        就能跨年级插班搜到。
      </p>
      <p className="text-muted text-[11px]">
        <strong className="text-ink">辅修选课：</strong>
        辅修和主修打通，先在教务「培养方案」看好这学期要修的辅修课（包括周末「辅修班」和插班主修课），把顶栏学分上限调成扩分额度后在这里搜课排表；正选在
        <strong className="text-ink">第一轮</strong>进「
        <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
        」，把上面的范围从「主修」切成
        <strong className="text-ink">「辅修」</strong>
        再选。
      </p>
      <p className="text-muted text-[11px]">
        <strong className="text-ink">提醒：</strong>
        这些课都算进本学期学分上限（常规 {
          SEMESTER_CONFIG.defaultCreditLimit
        }{" "}
        分，辅修由系统自动扩分），线下课不能跨校区选。
      </p>
    </div>
  );
};

interface CourseCatalogTabsProps {
  readonly tabs: readonly CatalogTabItem[];
  readonly activeTab: WorkflowTab;
  readonly isFreshman: boolean;
  readonly onSelectTab: (tabId: WorkflowTab) => void;
}

const CourseCatalogTabs = ({
  tabs,
  activeTab,
  isFreshman,
  onSelectTab,
}: CourseCatalogTabsProps) => (
  <div className="border-line bg-subtle/60 flex flex-wrap items-center gap-1.5 border-b px-3 py-2">
    {tabs.map((t) => {
      const active = activeTab === t.id;

      return (
        <div key={t.id} className="flex shrink-0 items-center gap-1.5">
          {t.id === "retake" ? (
            <span
              aria-hidden="true"
              className="bg-line-strong/80 mx-0.5 h-4 w-px shrink-0"
            />
          ) : null}
          <div
            className={`inline-flex shrink-0 items-center rounded-lg border text-xs font-semibold transition ${
              active
                ? "border-brand bg-brand text-white"
                : "border-line bg-surface text-ink hover:border-brand/60"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onSelectTab(t.id);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 py-1.5 ${
                t.infoKey ? "pr-1 pl-2.5" : "px-2.5"
              }`}
            >
              <span>{t.label}</span>
              {t.meta ? (
                <span
                  className={`text-[11px] tabular-nums ${active ? "opacity-80" : "text-muted"}`}
                >
                  {t.meta}
                </span>
              ) : null}
            </button>
            {t.infoKey ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={`${t.label}说明`}
                    title={`查看${t.label}选课说明`}
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                    className={`mr-1 grid h-5 w-5 cursor-pointer place-items-center rounded transition ${
                      active
                        ? "text-white/80 hover:bg-white/15 hover:text-white data-[state=open]:bg-white/25 data-[state=open]:text-white"
                        : "text-muted hover:bg-subtle hover:text-ink data-[state=open]:bg-brand-soft data-[state=open]:text-brand"
                    }`}
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-80 max-w-[calc(100vw-24px)] p-3 leading-relaxed"
                >
                  <TabInfoPopoverBody
                    infoKey={t.infoKey}
                    isFreshman={isFreshman}
                  />
                </PopoverContent>
              </Popover>
            ) : null}
          </div>
        </div>
      );
    })}
  </div>
);

interface BackupModeBannerProps {
  readonly backupContext: BackupContextState;
  readonly activeTab: WorkflowTab;
  readonly slotFilter: SlotFilter | null;
  readonly onSlotFilterChange: (slot: SlotFilter | null) => void;
  readonly onCancelPickBackup: () => void;
}

const BackupModeBanner = ({
  backupContext,
  activeTab,
  slotFilter,
  onSlotFilterChange,
  onCancelPickBackup,
}: BackupModeBannerProps) => {
  const { primarySlot } = backupContext;

  const canFilterSameSlot =
    primarySlot !== null && activeTab !== "online" && activeTab !== "locked";

  const isSameSlot =
    primarySlot !== null &&
    slotFilter !== null &&
    slotFilter.weekday === primarySlot.weekday &&
    slotFilter.start === primarySlot.start &&
    slotFilter.end === primarySlot.end;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/80 bg-amber-50/85 px-4 py-2 text-xs text-amber-900">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
          备选模式
        </span>
        <span>
          正在为 <strong>《{backupContext.ctx.primaryName}》</strong> 挑选备选（
          <span className="font-semibold tabular-nums">
            {backupContext.count}/{MAX_BACKUPS_PER_COURSE}
          </span>
          ）
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        {canFilterSameSlot ? (
          <button
            type="button"
            onClick={() => {
              onSlotFilterChange(isSameSlot ? null : primarySlot);
            }}
            className="h-6 cursor-pointer rounded-md border border-amber-400/80 bg-white px-2 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-100/60"
          >
            {isSameSlot ? "取消同时段筛选" : "只看同时段"}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onCancelPickBackup}
          className="h-6 cursor-pointer rounded-md bg-amber-600 px-2.5 text-[11px] font-semibold text-white transition hover:bg-amber-700"
        >
          完成
        </button>
      </div>
    </div>
  );
};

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
                label: formatPeriodRangeLabel(
                  activeSlotFilter.start,
                  activeSlotFilter.end
                ),
              },
            ]
          : []),
      ]}
      onChange={(val) => {
        const day = activeSlotFilter?.weekday ?? 0;

        if (val === "all") {
          onSlotFilterChange(
            day > 0 ? { weekday: day, start: 0, end: 0 } : null
          );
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

const CourseCatalogToolbar = ({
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
    [
      "zhihuishu",
      `智慧树 ${tabCounts.onlineZhs}`,
      `智慧树 ${tabCounts.onlineZhs}`,
    ],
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
              activeTab === "retake"
                ? "搜重修/跨专业/辅修（/）"
                : "搜课程/老师（按 / 搜索）"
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

interface DimensionFilterBarProps {
  readonly activeTab: WorkflowTab;
  readonly options: readonly {
    readonly block: string;
    readonly short: string;
  }[];
  readonly totalCount: number;
  readonly moduleCounts: Readonly<Record<string, number>>;
  readonly effectiveModuleFilter: string;
  readonly satisfiedBlockSet: ReadonlySet<string>;
  readonly onSelectModule: (block: string) => void;
}

const resolveDimensionPillClass = (active: boolean, done: boolean) => {
  if (active) {
    return "border-brand bg-brand text-white";
  }

  if (done) {
    return "border-brand/40 bg-brand-soft/60 text-brand hover:border-brand";
  }

  return "border-line bg-surface text-ink hover:border-brand/60";
};

const DimensionFilterBar = ({
  activeTab,
  options,
  totalCount,
  moduleCounts,
  effectiveModuleFilter,
  satisfiedBlockSet,
  onSelectModule,
}: DimensionFilterBarProps) => {
  if (options.length === 0) {
    return null;
  }

  return (
    <div className="border-line/70 bg-subtle/30 flex flex-wrap items-center gap-1.5 border-b px-4 py-1.5 text-[11px]">
      <span className="text-muted mr-0.5">
        {activeTab === "round1" ? "维度" : "模块"}
      </span>
      <button
        type="button"
        onClick={() => {
          onSelectModule("");
        }}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition ${
          effectiveModuleFilter === ""
            ? "border-brand bg-brand text-white"
            : "border-line bg-surface text-muted hover:border-brand/60 hover:text-ink"
        }`}
      >
        <span>全部</span>
        <span
          className={effectiveModuleFilter === "" ? "opacity-80" : "text-muted"}
        >
          {totalCount}
        </span>
      </button>
      {options.map((opt) => {
        const count = moduleCounts[opt.block] || 0;
        const active = effectiveModuleFilter === opt.block;
        const done = satisfiedBlockSet.has(opt.block);

        return (
          <button
            key={opt.block}
            type="button"
            title={done ? "该维度已满足/已修" : undefined}
            onClick={() => {
              onSelectModule(active ? "" : opt.block);
            }}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition ${resolveDimensionPillClass(
              active,
              done
            )}`}
          >
            {done ? <Check className="h-3 w-3 shrink-0" /> : null}
            <span>{opt.short}</span>
            <span className={active ? "opacity-80" : "text-muted"}>
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
};

interface OverflowConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
}

const OverflowConfirmDialog = ({
  open,
  onOpenChange,
  onConfirm,
}: OverflowConfirmDialogProps) => (
  <Dialog
    open={open}
    onOpenChange={onOpenChange}
    title="开启「捡漏」模式（第二轮选专业课）"
    className="w-[min(460px,calc(100vw-24px))]"
  >
    <div className="text-ink space-y-3 p-4 text-xs leading-relaxed">
      <p>
        该模式用于<strong>第二轮选课（外专业课阶段）</strong>
        选专业课：开启后会同时显示同年级同专业
        <strong>其他行政班</strong>的专业选修班次。
      </p>
      <p className="text-muted">
        这些外班班次在第一轮不对本班开放，仅在第一轮未选满且第二轮开放给外班时才能捡漏；页面中会用
        <span className="mx-1 inline-flex rounded border border-orange-400 bg-orange-50 px-1.5 py-px font-semibold text-orange-800">
          捡漏
        </span>
        橙色标签单独区分。
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <Button
          variant="default"
          size="sm"
          onClick={() => {
            onOpenChange(false);
          }}
        >
          取消
        </Button>
        <Button
          size="sm"
          className="border-orange-500 bg-orange-500 text-white hover:bg-orange-600"
          onClick={onConfirm}
        >
          确认开启捡漏
        </Button>
      </div>
    </div>
  </Dialog>
);

interface CourseCatalogProps {
  dataset: IndexedDataset;
  state: UserState;
  activeTab: WorkflowTab;
  searchQuery: string;
  slotFilter: SlotFilter | null;
  backupTargetPrimary: string | null;
  includeOverflow: boolean;
  onTabChange: (tab: WorkflowTab) => void;
  onSearchChange: (q: string) => void;
  onSlotFilterChange: (slot: SlotFilter | null) => void;
  onSetIncludeOverflow: (enabled: boolean) => void;
  onSetPriorProgress: (patch: PriorProgressPatch) => void;
  onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onAddBackup: (primaryId: string, target: BackupTarget) => void;
  onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  onCancelPickBackup: () => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onClearMajorOverflow: () => {
    readonly primary: number;
    readonly backups: number;
  };
  onUndo: () => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const CourseCatalogBody = ({
  activeTab,
  adminPresetList,
  visibleEntries,
  listLimit,
  searchQuery,
  hasActiveFilters,
  renderCourseItem,
  onLoadMore,
  onResetFilters,
}: {
  readonly activeTab: WorkflowTab;
  readonly adminPresetList: ReactElement;
  readonly visibleEntries: readonly VisibleCatalogEntry[];
  readonly listLimit: number;
  readonly searchQuery: string;
  readonly hasActiveFilters: boolean;
  readonly renderCourseItem: (entry: VisibleCatalogEntry) => ReactElement;
  readonly onLoadMore: () => void;
  readonly onResetFilters: () => void;
}) => {
  if (activeTab === "locked") {
    return adminPresetList;
  }

  if (visibleEntries.length > 0) {
    return (
      <>
        {visibleEntries
          .slice(0, listLimit)
          .map((entry) => renderCourseItem(entry))}
        {visibleEntries.length > listLimit ? (
          <div className="px-4 py-2.5 text-center">
            <button
              type="button"
              onClick={onLoadMore}
              className="border-line bg-subtle text-ink hover:border-brand hover:text-brand cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition"
            >
              加载更多（剩余 {visibleEntries.length - listLimit} 门）
            </button>
          </div>
        ) : null}
      </>
    );
  }

  if (activeTab === "retake" && searchQuery.trim() === "") {
    return (
      <div className="text-muted py-12 text-center text-xs">
        输入课程名、代码或「辅修」搜索全校重修 / 外专业 / 辅修课程
      </div>
    );
  }

  if (hasActiveFilters) {
    return (
      <div className="text-muted flex flex-col items-center justify-center gap-2.5 py-12 text-center text-xs">
        <span>当前筛选条件下无匹配课程</span>
        <button
          type="button"
          onClick={onResetFilters}
          className="border-line bg-surface text-ink hover:border-brand hover:text-brand cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
        >
          重置筛选条件
        </button>
      </div>
    );
  }

  return (
    <div className="text-muted py-12 text-center text-xs">本阶段无匹配课程</div>
  );
};

const useCatalogBackupContext = (
  dataset: IndexedDataset,
  state: UserState,
  backupTargetPrimary: string | null,
  onAddBackup: (primaryId: string, target: BackupTarget) => void,
  onRemoveBackup: (primaryId: string, target: BackupTarget) => void,
  onCancelPickBackup: () => void
) =>
  useMemo<BackupContextState | null>(() => {
    if (backupTargetPrimary === null || backupTargetPrimary === "") {
      return null;
    }

    const parsed = parseBackupPrimaryId(backupTargetPrimary);

    if (!parsed) {
      return null;
    }

    const offer =
      parsed.kind === "course" ? dataset.offerMap.get(parsed.key) : undefined;

    const general =
      parsed.kind === "general"
        ? dataset.general.find((g) => g.gid === parsed.key)
        : undefined;

    if (!offer && !general) {
      return null;
    }

    const existingList = state.backups[backupTargetPrimary] ?? [];

    const existingBackupKeys = new Set(
      existingList.map((b) => backupPrimaryId(b.kind, b.key))
    );

    const firstTimedRow = offer?.rows.find(
      (r) => r.weekday > 0 && r.start > 0 && r.end > 0
    );

    const primarySlot: SlotFilter | null = firstTimedRow
      ? {
          weekday: firstTimedRow.weekday,
          start: firstTimedRow.start,
          end: firstTimedRow.end,
        }
      : null;

    const ctx: BackupPickingContext = {
      primaryId: backupTargetPrimary,
      primaryOfferKey: offer ? offer.offerKey : null,
      primaryName: offer ? offer.name : (general?.name ?? ""),
      primaryCredit: offer ? offer.credit : (general?.credit ?? 0),
      existingBackupKeys,
      isFull: existingList.length >= MAX_BACKUPS_PER_COURSE,
      onToggleBackup: (target) => {
        const targetId = backupPrimaryId(target.kind, target.key);

        if (existingBackupKeys.has(targetId)) {
          onRemoveBackup(backupTargetPrimary, target);
        } else {
          onAddBackup(backupTargetPrimary, target);

          if (existingList.length + 1 >= MAX_BACKUPS_PER_COURSE) {
            const pName = offer ? offer.name : (general?.name ?? "");
            toast(`《${pName}》已选满 ${MAX_BACKUPS_PER_COURSE} 个备选`, {
              action: {
                label: "完成退出",
                onClick: () => {
                  onCancelPickBackup();
                },
              },
            });
          }
        }
      },
    };

    return { ctx, count: existingList.length, primarySlot };
  }, [
    backupTargetPrimary,
    dataset,
    onAddBackup,
    onCancelPickBackup,
    onRemoveBackup,
    state.backups,
  ]);

const useCatalogTabStats = (dataset: IndexedDataset, state: UserState) => {
  const staticTabCounts = useMemo(() => {
    const r1 = workflowCandidates(dataset, state, "round1", "", EMPTY_FILTERS);
    const r2 = workflowCandidates(dataset, state, "round2", "", EMPTY_FILTERS);
    const on = workflowCandidates(dataset, state, "online", "", EMPTY_FILTERS);

    return {
      round1: r1.length,
      round2: r2.length,
      online: on.length,
      online15: on.filter((item) => isSchoolMoocCode(item.code)).length,
      onlineErya: on.filter(
        (item) => externalPlatformOf(item.code, item.name) === "erya"
      ).length,
      onlineZhs: on.filter(
        (item) => externalPlatformOf(item.code, item.name) === "zhihuishu"
      ).length,
    };
  }, [dataset, state]);

  const retakeCount = useMemo(() => {
    const ids = new Set<string>();

    for (const k of state.selectedKeys) {
      const o = dataset.offerMap.get(k);

      if (o && isCrossScopeSelectedOffering(dataset, state, o)) {
        ids.add(courseIdentity(o));
      }
    }

    return ids.size;
  }, [dataset, state]);

  return { ...staticTabCounts, retake: retakeCount };
};

const SLOT_PRESET_MAP = new Map<string, SlotPreset>([
  ["all", "all"],
  ["am", "am"],
  ["pm", "pm"],
  ["eve", "eve"],
  ["custom", "custom"],
]);

const resolveSlotPreset = (slot: SlotFilter | null) =>
  SLOT_PRESET_MAP.get(slotPresetOf(slot)) ?? ("all" as const);

const collectCatalogModuleCounts = (
  activeTab: WorkflowTab,
  baseTabList: readonly ReturnType<typeof workflowCandidates>[number][]
) => {
  const counts: Record<string, number> = {};

  if (
    activeTab !== "round1" &&
    activeTab !== "round2" &&
    activeTab !== "online"
  ) {
    return counts;
  }

  for (const item of baseTabList) {
    counts[item.block] = (counts[item.block] || 0) + 1;
  }

  return counts;
};

const resolveDimensionBarOptions = (
  activeTab: WorkflowTab,
  isFreshman: boolean,
  moduleCounts: Readonly<Record<string, number>>,
  effectiveModuleFilter: string
) => {
  if (activeTab === "round1") {
    if (isFreshman) {
      return [];
    }

    const available = ROUND1_DIMENSION_OPTIONS.filter(
      (opt) => (moduleCounts[opt.block] || 0) > 0
    );

    return available.length >= 2 || effectiveModuleFilter !== ""
      ? available
      : [];
  }

  if (activeTab === "round2" || activeTab === "online") {
    return [
      ...GENERAL_MODULE_OPTIONS,
      { block: "公共任选课", short: "公共任选" },
    ].filter((opt) => (moduleCounts[opt.block] || 0) > 0);
  }

  return [];
};

const filterCatalogCandidates = (
  rawTabCandidates: readonly ReturnType<typeof workflowCandidates>[number][],
  options: {
    readonly activeTab: WorkflowTab;
    readonly effectiveModuleFilter: string;
    readonly activeSlotFilter: SlotFilter | null;
    readonly creditFilter: CreditFilter;
    readonly effectiveExamFilter: ExamFilter;
    readonly effectiveRemainingCredits: number;
  }
) => {
  let list = rawTabCandidates;

  if (
    (options.activeTab === "round1" ||
      options.activeTab === "round2" ||
      options.activeTab === "online") &&
    options.effectiveModuleFilter !== ""
  ) {
    list = list.filter((item) => item.block === options.effectiveModuleFilter);
  }

  if (options.activeSlotFilter) {
    const slot = options.activeSlotFilter;
    list = list.filter((item) =>
      item.sessions.some((s) => sessionMatchesSlot(s, slot))
    );
  }

  if (options.creditFilter !== "all") {
    list = list.filter((item) =>
      creditMatchesFilter(
        item.credit,
        options.creditFilter,
        options.effectiveRemainingCredits
      )
    );
  }

  if (options.effectiveExamFilter !== "all") {
    list = list.filter(
      (item) => examLabel(item) === options.effectiveExamFilter
    );
  }

  return list;
};

const collectDupOnlineNames = (
  activeTab: WorkflowTab,
  visibleEntries: readonly VisibleCatalogEntry[]
) => {
  const dups = new Set<string>();

  if (activeTab !== "online") {
    return dups;
  }

  const seen = new Set<string>();

  for (const { item: c } of visibleEntries) {
    const display = externalPlatformOf(c.code, c.name)
      ? stripOnlinePlatformSuffix(c.name)
      : c.name;

    if (seen.has(display)) {
      dups.add(display);
    } else {
      seen.add(display);
    }
  }

  return dups;
};

const buildCatalogTabs = (
  isFreshman: boolean,
  lockedCredits: number,
  allowRound2: boolean,
  allowOnline: boolean,
  tabCounts: ReturnType<typeof useCatalogTabStats>
) =>
  [
    {
      id: "locked",
      label: "行政预选",
      meta: `${fmtCredit(lockedCredits)}分`,
    },
    {
      id: "round1",
      label: isFreshman ? "大一选课 · 国安二选一" : "培养方案课",
      meta: String(tabCounts.round1),
      infoKey: "round1",
    },
    ...(allowRound2
      ? [
          {
            id: "round2" as const,
            label: "通识选修课",
            meta: String(tabCounts.round2),
            infoKey: "round2" as const,
          },
        ]
      : []),
    ...(allowOnline
      ? [
          {
            id: "online" as const,
            label: "网课 · 慕课/外校",
            meta: String(tabCounts.online),
            infoKey: "online" as const,
          },
        ]
      : []),
    {
      id: "retake",
      label: "重修 / 跨专业 / 辅修",
      meta: tabCounts.retake > 0 ? String(tabCounts.retake) : "",
      infoKey: "retake",
    },
  ] satisfies CatalogTabItem[];

const collectAdminPresetOfferings = (
  dataset: IndexedDataset,
  state: UserState
) => {
  const presetKeys = keysForClass(dataset, state.currentClass);
  const allKeys = [...new Set([...state.lockedKeys, ...presetKeys])];
  const seen = new Set<string>();

  return allKeys.flatMap((k) => {
    const o = dataset.offerMap.get(k);

    if (!o) {
      return [];
    }

    const id = `${o.code}|${o.name}`;

    if (seen.has(id)) {
      return [];
    }

    seen.add(id);

    return [o];
  });
};

const collectBaseTabList = (
  dataset: IndexedDataset,
  state: UserState,
  activeTab: WorkflowTab,
  searchQuery: string,
  allowOverflow: boolean,
  includeOverflow: boolean,
  onlineFilter: OnlineFilter
) => {
  if (activeTab === "locked" || activeTab === "retake") {
    return [];
  }

  const list = workflowCandidates(
    dataset,
    state,
    activeTab,
    searchQuery,
    EMPTY_FILTERS,
    activeTab === "round1" && allowOverflow && includeOverflow
  );

  if (activeTab === "online" && onlineFilter !== "all") {
    return list.filter((item) => {
      if (onlineFilter === "15") {
        return isSchoolMoocCode(item.code);
      }

      return externalPlatformOf(item.code, item.name) === onlineFilter;
    });
  }

  return list;
};

const computeHasSubFilters = (options: {
  readonly hideConflicts: boolean;
  readonly hideEarlyEight: boolean;
  readonly creditFilter: CreditFilter;
  readonly effectiveExamFilter: ExamFilter;
  readonly effectiveModuleFilter: string;
  readonly activeTab: WorkflowTab;
  readonly onlineFilter: OnlineFilter;
}) =>
  options.hideConflicts ||
  options.hideEarlyEight ||
  options.creditFilter !== "all" ||
  options.effectiveExamFilter !== "all" ||
  options.effectiveModuleFilter !== "" ||
  (options.activeTab === "online" && options.onlineFilter !== "all");

const buildFilterScrollKey = (options: {
  readonly activeTab: WorkflowTab;
  readonly onlineFilter: OnlineFilter;
  readonly effectiveModuleFilter: string;
  readonly creditFilter: CreditFilter;
  readonly effectiveExamFilter: ExamFilter;
  readonly hideConflicts: boolean;
  readonly hideEarlyEight: boolean;
  readonly activeSlotFilter: SlotFilter | null;
  readonly searchQuery: string;
}) =>
  [
    options.activeTab,
    options.onlineFilter,
    options.effectiveModuleFilter,
    options.creditFilter,
    options.effectiveExamFilter,
    options.hideConflicts ? "1" : "0",
    options.hideEarlyEight ? "1" : "0",
    options.activeSlotFilter === null
      ? ""
      : `${options.activeSlotFilter.weekday}-${options.activeSlotFilter.start}-${options.activeSlotFilter.end}`,
    options.searchQuery,
  ].join("|");

const useCatalogModel = (props: CourseCatalogProps) => {
  const {
    dataset,
    state,
    activeTab,
    searchQuery,
    slotFilter,
    backupTargetPrimary,
    includeOverflow,
    onTabChange,
    onSearchChange,
    onSlotFilterChange,
    onAddBackup,
    onRemoveBackup,
    onCancelPickBackup,
    onClearMajorOverflow,
    onUndo,
    onHoverPreview,
  } = props;

  const [hideConflicts, setHideConflicts] = useState(false);
  const [hideEarlyEight, setHideEarlyEight] = useState(false);
  const [overflowDialogOpen, setOverflowDialogOpen] = useState(false);
  const [onlineFilter, setOnlineFilter] = useState<OnlineFilter>("all");
  const [moduleFilter, setModuleFilter] = useState("");
  const [creditFilter, setCreditFilter] = useState<CreditFilter>("all");
  const [examFilter, setExamFilter] = useState<ExamFilter>("all");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const [focusedTeacherKey, setFocusedTeacherKey] = useState<string | null>(
    null
  );

  const [sportFilter, setSportFilter] = useState("");
  const [teacherDayFilter, setTeacherDayFilter] = useState(0);
  const [listLimit, setListLimit] = useState(150);

  const cardMarks = useCardMarks();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const lastScrollKeyRef = useRef("");

  useSlashSearchShortcut(activeTab, searchInputRef);
  useBackupEscShortcut(backupTargetPrimary, onCancelPickBackup);

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);

  const lockedSet = useMemo(
    () => new Set(state.lockedKeys),
    [state.lockedKeys]
  );

  const pickedRows = useMemo(
    () => selectedRows(dataset, state),
    [dataset, state]
  );

  const selectedKeySet = useMemo(
    () => new Set(state.selectedKeys),
    [state.selectedKeys]
  );

  const selectedMoocSet = useMemo(
    () => new Set(state.selectedMooc),
    [state.selectedMooc]
  );

  const equivalentDupMap = useMemo(
    () => buildEquivalentDupMap(selectedOfferings(dataset, state), false),
    [dataset, state]
  );

  const mainCampus = useMemo(
    () => primaryCampusForState(dataset, state),
    [dataset, state]
  );

  const remainingCredits = Math.max(
    0,
    (state.creditLimit || DEFAULT_CREDIT_LIMIT) - stats.credits
  );

  const backupContext = useCatalogBackupContext(
    dataset,
    state,
    backupTargetPrimary,
    onAddBackup,
    onRemoveBackup,
    onCancelPickBackup
  );

  const effectivePickedRows = useMemo(() => {
    const excludeKey = backupContext?.ctx.primaryOfferKey;

    if (excludeKey === null || excludeKey === undefined || excludeKey === "") {
      return pickedRows;
    }

    return pickedRows.filter((r) => r.offerKey !== excludeKey);
  }, [backupContext?.ctx.primaryOfferKey, pickedRows]);

  const effectiveRemainingCredits = backupContext
    ? Math.max(
        0,
        (state.creditLimit || DEFAULT_CREDIT_LIMIT) -
          (stats.credits - backupContext.ctx.primaryCredit)
      )
    : remainingCredits;

  const extOnlineCredits = useMemo(
    () => selectedExternalOnlineCredits(dataset, state),
    [dataset, state]
  );

  const schoolMoocCredits = useMemo(
    () => selectedSchoolMoocCredits(dataset, state),
    [dataset, state]
  );

  const creditLedger = useMemo(
    () => computeCreditDimensionLedger(dataset, state),
    [dataset, state]
  );

  const satisfiedBlockSet = useMemo(() => {
    const set = new Set<string>();

    for (const row of creditLedger.rows) {
      if (row.satisfied) {
        set.add(row.block);
      }
    }

    return set;
  }, [creditLedger.rows]);

  const cohortPolicy = getCohortPolicy(state.currentClass);
  const isFreshman = cohortPolicy.kind === "regular_freshman";

  const adminPresetOfferings = useMemo(
    () => collectAdminPresetOfferings(dataset, state),
    [dataset, state]
  );

  const tabCounts = useCatalogTabStats(dataset, state);

  const activeSlotFilter =
    activeTab !== "online" && activeTab !== "locked" ? slotFilter : null;

  const activeSlotPreset = resolveSlotPreset(activeSlotFilter);

  const baseTabList = useMemo(
    () =>
      collectBaseTabList(
        dataset,
        state,
        activeTab,
        searchQuery,
        cohortPolicy.allowOverflow,
        includeOverflow,
        onlineFilter
      ),
    [
      activeTab,
      cohortPolicy.allowOverflow,
      dataset,
      includeOverflow,
      onlineFilter,
      searchQuery,
      state,
    ]
  );

  const moduleCounts = useMemo(
    () => collectCatalogModuleCounts(activeTab, baseTabList),
    [activeTab, baseTabList]
  );

  const effectiveModuleFilter =
    moduleFilter !== "" && (moduleCounts[moduleFilter] || 0) > 0
      ? moduleFilter
      : "";

  const dimensionBarOptions = useMemo(
    () =>
      resolveDimensionBarOptions(
        activeTab,
        isFreshman,
        moduleCounts,
        effectiveModuleFilter
      ),
    [activeTab, effectiveModuleFilter, isFreshman, moduleCounts]
  );

  const retakeList = useMemo(
    () =>
      activeTab === "retake"
        ? retakeCandidates(dataset, state, searchQuery)
        : [],
    [activeTab, dataset, searchQuery, state]
  );

  const rawTabCandidates = activeTab === "retake" ? retakeList : baseTabList;

  const hasExamData = useMemo(
    () =>
      rawTabCandidates.some((item) => {
        const label = examLabel(item);

        return label === "考试" || label === "考查";
      }),
    [rawTabCandidates]
  );

  const effectiveExamFilter: ExamFilter = hasExamData ? examFilter : "all";

  const candidates = useMemo(
    () =>
      filterCatalogCandidates(rawTabCandidates, {
        activeTab,
        effectiveModuleFilter,
        activeSlotFilter,
        creditFilter,
        effectiveExamFilter,
        effectiveRemainingCredits,
      }),
    [
      activeSlotFilter,
      activeTab,
      creditFilter,
      effectiveExamFilter,
      effectiveModuleFilter,
      effectiveRemainingCredits,
      rawTabCandidates,
    ]
  );

  const hasSubFilters = computeHasSubFilters({
    hideConflicts,
    hideEarlyEight,
    creditFilter,
    effectiveExamFilter,
    effectiveModuleFilter,
    activeTab,
    onlineFilter,
  });

  const hasActiveFilters =
    searchQuery.trim() !== "" || activeSlotFilter !== null || hasSubFilters;

  const handleResetFilters = () => {
    setHideConflicts(false);
    setHideEarlyEight(false);
    setCreditFilter("all");
    setExamFilter("all");
    setModuleFilter("");

    if (activeTab === "online") {
      setOnlineFilter("all");
    }

    if (activeSlotFilter) {
      onSlotFilterChange(null);
    }

    if (searchQuery) {
      onSearchChange("");
    }
  };

  const filterScrollKey = buildFilterScrollKey({
    activeTab,
    onlineFilter,
    effectiveModuleFilter,
    creditFilter,
    effectiveExamFilter,
    hideConflicts,
    hideEarlyEight,
    activeSlotFilter,
    searchQuery,
  });

  useEffect(() => {
    if (lastScrollKeyRef.current !== filterScrollKey) {
      lastScrollKeyRef.current = filterScrollKey;

      if (listScrollRef.current) {
        listScrollRef.current.scrollTop = 0;
      }
    }
  }, [filterScrollKey]);

  const visibleEntries = useMemo(() => {
    const strictConflict = Boolean(backupContext);
    const out: VisibleCatalogEntry[] = [];

    for (const item of candidates) {
      const allGroups = groupByOffer(
        item,
        effectivePickedRows,
        mainCampus,
        lockedSet,
        strictConflict
      );

      const visibleGroups = filterVisibleOfferGroups(allGroups, {
        activeTab,
        selectedKeySet,
        hideConflicts,
        hideEarlyEight,
        slotFilter: activeSlotFilter,
      });

      if (allGroups.length > 0 && visibleGroups.length === 0) {
        continue;
      }

      out.push({ item, visibleGroups });
    }

    return out;
  }, [
    activeSlotFilter,
    activeTab,
    backupContext,
    candidates,
    effectivePickedRows,
    hideConflicts,
    hideEarlyEight,
    lockedSet,
    mainCampus,
    selectedKeySet,
  ]);

  const dupOnlineNames = useMemo(
    () => collectDupOnlineNames(activeTab, visibleEntries),
    [activeTab, visibleEntries]
  );

  useZeroResultTracking({
    activeTab,
    includeOverflow,
    searchQuery,
    visibleCount: visibleEntries.length,
    hasSlotFilter: activeSlotFilter !== null,
    hasSubFilters,
  });

  const handleToggleExpand = (key: string) => {
    setExpandedKey((prev) => (prev === key ? null : key));
    setFocusedTeacherKey(null);
    setSportFilter("");
    setTeacherDayFilter(0);
  };

  const handleSelectTab = (tabId: WorkflowTab) => {
    setExpandedKey(null);
    setFocusedTeacherKey(null);
    setSportFilter("");
    setModuleFilter("");
    setTeacherDayFilter(0);
    setListLimit(150);
    onHoverPreview(null);

    if (searchQuery) {
      onSearchChange("");
    }

    onTabChange(tabId);
  };

  const handleDisableOverflow = () => {
    const { primary, backups } = onClearMajorOverflow();

    if (primary > 0 || backups > 0) {
      toast(resolveOverflowClearMessage(primary, backups), {
        action: {
          label: "撤销",
          onClick: () => {
            onUndo();
          },
        },
      });
    }
  };

  const tabs = buildCatalogTabs(
    isFreshman,
    stats.lockedCredits,
    cohortPolicy.allowRound2,
    cohortPolicy.allowOnline,
    tabCounts
  );

  return {
    hideConflicts,
    hideEarlyEight,
    overflowDialogOpen,
    onlineFilter,
    creditFilter,
    expandedKey,
    focusedTeacherKey,
    sportFilter,
    teacherDayFilter,
    listLimit,
    cardMarks,
    searchInputRef,
    listScrollRef,
    lockedSet,
    pickedRows,
    selectedKeySet,
    selectedMoocSet,
    equivalentDupMap,
    mainCampus,
    backupContext,
    effectiveRemainingCredits,
    extOnlineCredits,
    schoolMoocCredits,
    creditLedger,
    satisfiedBlockSet,
    cohortPolicy,
    isFreshman,
    adminPresetOfferings,
    tabCounts,
    activeSlotFilter,
    activeSlotPreset,
    baseTabList,
    moduleCounts,
    effectiveModuleFilter,
    dimensionBarOptions,
    hasExamData,
    effectiveExamFilter,
    hasActiveFilters,
    visibleEntries,
    dupOnlineNames,
    tabs,
    handleSetHideConflicts: setHideConflicts,
    handleSetHideEarlyEight: setHideEarlyEight,
    handleSetOverflowDialogOpen: setOverflowDialogOpen,
    handleSetOnlineFilter: setOnlineFilter,
    handleSetModuleFilter: setModuleFilter,
    handleSetCreditFilter: setCreditFilter,
    handleSetExamFilter: setExamFilter,
    handleSetFocusedTeacherKey: setFocusedTeacherKey,
    handleSetSportFilter: setSportFilter,
    handleSetTeacherDayFilter: setTeacherDayFilter,
    handleSetListLimit: setListLimit,
    handleResetFilters,
    handleToggleExpand,
    handleSelectTab,
    handleDisableOverflow,
  };
};

export const CourseCatalog = memo((props: CourseCatalogProps) => {
  const {
    dataset,
    state,
    activeTab,
    searchQuery,
    slotFilter,
    includeOverflow,
    onSearchChange,
    onSlotFilterChange,
    onSetIncludeOverflow,
    onSetPriorProgress,
    onSelectKey,
    onAddKey,
    onRemoveKey,
    onAddMooc,
    onRemoveMooc,
    onCancelPickBackup,
    onSelectAdminPartner,
    onRestoreAdminPreset,
    onHoverPreview,
  } = props;

  const model = useCatalogModel(props);

  const renderCourseItem = (entry: VisibleCatalogEntry) => {
    const { item, visibleGroups } = entry;
    const extPlatform = externalPlatformOf(item.code, item.name);

    const displayName =
      activeTab === "online" && extPlatform
        ? stripOnlinePlatformSuffix(item.name)
        : item.name;

    return (
      <CourseRow
        key={`${item.kind}-${item.key}`}
        item={item}
        visibleGroups={visibleGroups}
        activeTab={activeTab}
        allowCrossScope={false}
        lockedSet={model.lockedSet}
        selectedKeySet={model.selectedKeySet}
        selectedMoocSet={model.selectedMoocSet}
        dupEquivalent={model.equivalentDupMap.get(item.code.trim()) ?? null}
        isDupOnlineName={model.dupOnlineNames.has(displayName)}
        remainingCredits={model.effectiveRemainingCredits}
        backupMode={model.backupContext?.ctx ?? null}
        isExpanded={model.expandedKey === `${item.kind}-${item.key}`}
        focusedTeacherKey={model.focusedTeacherKey}
        sportFilter={model.sportFilter}
        teacherDayFilter={model.teacherDayFilter}
        cardMarks={model.cardMarks}
        onToggleExpand={model.handleToggleExpand}
        onSetFocusedTeacherKey={model.handleSetFocusedTeacherKey}
        onSetSportFilter={model.handleSetSportFilter}
        onSetTeacherDayFilter={model.handleSetTeacherDayFilter}
        onSelectKey={onSelectKey}
        onAddKey={onAddKey}
        onRemoveKey={onRemoveKey}
        onAddMooc={onAddMooc}
        onRemoveMooc={onRemoveMooc}
        onSelectAdminPartner={onSelectAdminPartner}
        onHoverPreview={onHoverPreview}
      />
    );
  };

  const priorProgressControl = (showOnlineQuotas: boolean) => (
    <PriorProgressPopover
      ledger={model.creditLedger}
      priorExternalOnlineCredits={state.priorExternalOnlineCredits}
      priorSchoolMoocCredits={state.priorSchoolMoocCredits}
      currentExternalOnlineCredits={model.extOnlineCredits}
      currentSchoolMoocCredits={model.schoolMoocCredits}
      showOnlineQuotas={showOnlineQuotas}
      completedModules={state.completedModules}
      priorModuleCredits={state.priorModuleCredits}
      req={state.req}
      onChange={onSetPriorProgress}
    />
  );

  return (
    <section className="border-line bg-surface flex min-w-0 flex-col overflow-hidden rounded-xl border shadow-2xs min-[1180px]:h-full min-[1180px]:min-h-0">
      <CourseCatalogTabs
        tabs={model.tabs}
        activeTab={activeTab}
        isFreshman={model.isFreshman}
        onSelectTab={model.handleSelectTab}
      />

      {model.backupContext ? (
        <BackupModeBanner
          backupContext={model.backupContext}
          activeTab={activeTab}
          slotFilter={slotFilter}
          onSlotFilterChange={onSlotFilterChange}
          onCancelPickBackup={onCancelPickBackup}
        />
      ) : null}

      <CourseCatalogToolbar
        activeTab={activeTab}
        allowOverflow={model.cohortPolicy.allowOverflow}
        searchQuery={searchQuery}
        searchInputRef={model.searchInputRef}
        activeSlotFilter={model.activeSlotFilter}
        activeSlotPreset={model.activeSlotPreset}
        creditFilter={model.creditFilter}
        effectiveRemainingCredits={model.effectiveRemainingCredits}
        hasExamData={model.hasExamData}
        effectiveExamFilter={model.effectiveExamFilter}
        onlineFilter={model.onlineFilter}
        tabCounts={model.tabCounts}
        hideConflicts={model.hideConflicts}
        hideEarlyEight={model.hideEarlyEight}
        includeOverflow={includeOverflow}
        priorProgressControl={priorProgressControl}
        onSearchChange={onSearchChange}
        onSlotFilterChange={onSlotFilterChange}
        onCreditFilterChange={model.handleSetCreditFilter}
        onExamFilterChange={model.handleSetExamFilter}
        onOnlineFilterChange={(val) => {
          model.handleSetOnlineFilter(val);
          model.handleSetModuleFilter("");
        }}
        onHideConflictsChange={model.handleSetHideConflicts}
        onHideEarlyEightChange={model.handleSetHideEarlyEight}
        onOpenOverflowDialog={() => {
          model.handleSetOverflowDialogOpen(true);
        }}
        onDisableOverflow={model.handleDisableOverflow}
      />

      <DimensionFilterBar
        activeTab={activeTab}
        options={model.dimensionBarOptions}
        totalCount={model.baseTabList.length}
        moduleCounts={model.moduleCounts}
        effectiveModuleFilter={model.effectiveModuleFilter}
        satisfiedBlockSet={model.satisfiedBlockSet}
        onSelectModule={model.handleSetModuleFilter}
      />

      {model.isFreshman &&
      (activeTab === "round2" || activeTab === "online") ? (
        <div className="border-warn-border bg-warn-soft text-warn flex items-start gap-2 border-b px-4 py-2 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {SEMESTER_CONFIG.freshman.grade} 级大一本轮仅于{" "}
            {SEMESTER_CONFIG.schedule.freshman}{" "}
            在《国家安全教育》（线下/线上）中二选一，正选一二轮通识选修不对大一开放。
          </span>
        </div>
      ) : null}

      <div
        className={`grid ${TABLE_GRID_COLS} border-line bg-subtle/40 text-muted items-center gap-3 border-b px-4 py-1.5 text-[11px] font-medium`}
      >
        <span className="pl-5">课程</span>
        <span>教师</span>
        <span>{activeTab === "online" ? "类型" : "时间"}</span>
        <span className="text-right">状态</span>
      </div>

      <div
        ref={model.listScrollRef}
        className="divide-line/70 flex-1 divide-y overflow-y-auto"
      >
        <CourseCatalogBody
          activeTab={activeTab}
          adminPresetList={
            <AdminPresetList
              dataset={dataset}
              state={state}
              adminPresetOfferings={model.adminPresetOfferings}
              pickedRows={model.pickedRows}
              mainCampus={model.mainCampus}
              lockedSet={model.lockedSet}
              selectedKeySet={model.selectedKeySet}
              hideConflicts={model.hideConflicts}
              hideEarlyEight={model.hideEarlyEight}
              expandedKey={model.expandedKey}
              focusedTeacherKey={model.focusedTeacherKey}
              sportFilter={model.sportFilter}
              teacherDayFilter={model.teacherDayFilter}
              cardMarks={model.cardMarks}
              onToggleExpand={model.handleToggleExpand}
              onSetFocusedTeacherKey={model.handleSetFocusedTeacherKey}
              onSetSportFilter={model.handleSetSportFilter}
              onSetTeacherDayFilter={model.handleSetTeacherDayFilter}
              onSelectKey={onSelectKey}
              onRemoveKey={onRemoveKey}
              onSelectAdminPartner={onSelectAdminPartner}
              onRestoreAdminPreset={onRestoreAdminPreset}
              onHoverPreview={onHoverPreview}
            />
          }
          visibleEntries={model.visibleEntries}
          listLimit={model.listLimit}
          searchQuery={searchQuery}
          hasActiveFilters={model.hasActiveFilters}
          renderCourseItem={renderCourseItem}
          onLoadMore={() => {
            model.handleSetListLimit((n) => n + 100);
          }}
          onResetFilters={model.handleResetFilters}
        />
      </div>

      <OverflowConfirmDialog
        open={model.overflowDialogOpen}
        onOpenChange={model.handleSetOverflowDialogOpen}
        onConfirm={() => {
          onSetIncludeOverflow(true);
          model.handleSetOverflowDialogOpen(false);
        }}
      />
    </section>
  );
});

CourseCatalog.displayName = "CourseCatalog";

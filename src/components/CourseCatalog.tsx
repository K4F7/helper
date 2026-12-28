import { AlertTriangle, Check, Info, Search, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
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

export const CourseCatalog = memo(
  ({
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
    onSetIncludeOverflow,
    onSetPriorProgress,
    onSelectKey,
    onAddKey,
    onRemoveKey,
    onAddMooc,
    onRemoveMooc,
    onAddBackup,
    onRemoveBackup,
    onCancelPickBackup,
    onSelectAdminPartner,
    onRestoreAdminPreset,
    onClearMajorOverflow,
    onUndo,
    onHoverPreview,
  }: CourseCatalogProps) => {
    const [hideConflicts, setHideConflicts] = useState(false);
    const [hideEarlyEight, setHideEarlyEight] = useState(false);
    const [overflowDialogOpen, setOverflowDialogOpen] = useState(false);

    const [onlineFilter, setOnlineFilter] = useState<
      "all" | "15" | "erya" | "zhihuishu"
    >("all");

    const [moduleFilter, setModuleFilter] = useState<string>("");
    const [creditFilter, setCreditFilter] = useState<CreditFilter>("all");
    const [examFilter, setExamFilter] = useState<ExamFilter>("all");
    const [expandedKey, setExpandedKey] = useState<string | null>(null);

    const [focusedTeacherKey, setFocusedTeacherKey] = useState<string | null>(
      null
    );

    const [sportFilter, setSportFilter] = useState<string>("");
    const [teacherDayFilter, setTeacherDayFilter] = useState<number>(0);
    const [listLimit, setListLimit] = useState(150);

    const cardMarks = useCardMarks();
    const searchInputRef = useRef<HTMLInputElement>(null);
    const listScrollRef = useRef<HTMLDivElement>(null);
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

        const el = document.activeElement as HTMLElement | null;
        const tag = (el?.tagName || "").toUpperCase();

        if (
          ["INPUT", "TEXTAREA", "SELECT"].includes(tag) ||
          el?.isContentEditable
        ) {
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
    }, [activeTab]);

    const stats = useMemo(
      () => selectedStats(dataset, state),
      [
        dataset,
        state.currentClass,
        state.lockedKeys,
        state.selectedKeys,
        state.selectedRowIds,
        state.selectedMooc,
      ]
    );

    const lockedSet = useMemo(
      () => new Set(state.lockedKeys),
      [state.lockedKeys]
    );

    const pickedRows = useMemo(
      () => selectedRows(dataset, state),
      [dataset, state.selectedKeys, state.selectedRowIds]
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
      [dataset, state.selectedKeys]
    );

    const mainCampus = useMemo(
      () => primaryCampusForState(dataset, state),
      [dataset, state.lockedKeys, state.selectedKeys, state.selectedRowIds]
    );

    const remainingCredits = Math.max(
      0,
      (state.creditLimit || DEFAULT_CREDIT_LIMIT) - stats.credits
    );

    const backupContext = useMemo<{
      ctx: BackupPickingContext;
      count: number;
      primarySlot: SlotFilter | null;
    } | null>(() => {
      if (!backupTargetPrimary) {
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
                  onClick: () => onCancelPickBackup(),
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

    const effectivePickedRows = useMemo(() => {
      const excludeKey = backupContext?.ctx.primaryOfferKey;

      if (!excludeKey) {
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

    useEffect(() => {
      let cleanup: (() => void) | undefined;

      if (backupTargetPrimary) {
        const onEsc = (e: KeyboardEvent) => {
          if (
            e.key === "Escape" &&
            !document.querySelector('[role="dialog"]')
          ) {
            onCancelPickBackup();
          }
        };

        window.addEventListener("keydown", onEsc);
        cleanup = () => window.removeEventListener("keydown", onEsc);
      }

      return cleanup;
    }, [backupTargetPrimary, onCancelPickBackup]);

    const extOnlineCredits = useMemo(
      () => selectedExternalOnlineCredits(dataset, state),
      [dataset, state.selectedKeys, state.selectedMooc]
    );

    const schoolMoocCredits = useMemo(
      () => selectedSchoolMoocCredits(dataset, state),
      [dataset, state.selectedKeys, state.selectedMooc]
    );

    const creditLedger = useMemo(
      () => computeCreditDimensionLedger(dataset, state),
      [
        dataset,
        state.currentClass,
        state.lockedKeys,
        state.selectedKeys,
        state.selectedRowIds,
        state.selectedMooc,
        state.completedModules,
        state.priorModuleCredits,
        state.req,
      ]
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

    const adminPresetOfferings = useMemo(() => {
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
    }, [dataset, state.currentClass, state.lockedKeys]);

    const staticTabCounts = useMemo(() => {
      const r1 = workflowCandidates(
        dataset,
        state,
        "round1",
        "",
        EMPTY_FILTERS
      );

      const r2 = workflowCandidates(
        dataset,
        state,
        "round2",
        "",
        EMPTY_FILTERS
      );

      const on = workflowCandidates(
        dataset,
        state,
        "online",
        "",
        EMPTY_FILTERS
      );

      const on15 = on.filter((item) => isSchoolMoocCode(item.code)).length;

      const onErya = on.filter(
        (item) => externalPlatformOf(item.code, item.name) === "erya"
      ).length;

      const onZhs = on.filter(
        (item) => externalPlatformOf(item.code, item.name) === "zhihuishu"
      ).length;

      return {
        round1: r1.length,
        round2: r2.length,
        online: on.length,
        online15: on15,
        onlineErya: onErya,
        onlineZhs: onZhs,
      };
    }, [dataset, state.currentClass, state.lockedKeys]);

    const retakeCount = useMemo(() => {
      const ids = new Set<string>();

      for (const k of state.selectedKeys) {
        const o = dataset.offerMap.get(k);

        if (o && isCrossScopeSelectedOffering(dataset, state, o)) {
          ids.add(courseIdentity(o));
        }
      }

      return ids.size;
    }, [dataset, state.currentClass, state.lockedKeys, state.selectedKeys]);

    const tabCounts = { ...staticTabCounts, retake: retakeCount };

    const activeSlotFilter =
      activeTab !== "online" && activeTab !== "locked" ? slotFilter : null;

    const activeSlotPreset = slotPresetOf(activeSlotFilter);

    const baseTabList = useMemo(() => {
      if (activeTab === "locked" || activeTab === "retake") {
        return [];
      }

      const list = workflowCandidates(
        dataset,
        state,
        activeTab,
        searchQuery,
        EMPTY_FILTERS,
        activeTab === "round1" && cohortPolicy.allowOverflow && includeOverflow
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
    }, [
      activeTab,
      cohortPolicy.allowOverflow,
      dataset,
      includeOverflow,
      onlineFilter,
      searchQuery,
      state.currentClass,
      state.lockedKeys,
      state.selectedKeys,
    ]);

    const moduleCounts = useMemo(() => {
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
    }, [activeTab, baseTabList]);

    const effectiveModuleFilter =
      moduleFilter && (moduleCounts[moduleFilter] || 0) > 0 ? moduleFilter : "";

    const dimensionBarOptions = useMemo(() => {
      if (activeTab === "round1") {
        if (isFreshman) {
          return [];
        }

        const available = ROUND1_DIMENSION_OPTIONS.filter(
          (opt) => (moduleCounts[opt.block] || 0) > 0
        );

        return available.length >= 2 || effectiveModuleFilter ? available : [];
      }

      if (activeTab === "round2" || activeTab === "online") {
        const options = [
          ...GENERAL_MODULE_OPTIONS,
          { block: "公共任选课", short: "公共任选" },
        ].filter((opt) => (moduleCounts[opt.block] || 0) > 0);

        return options.length > 0 ? options : [];
      }

      return [];
    }, [activeTab, effectiveModuleFilter, isFreshman, moduleCounts]);

    const retakeList = useMemo(
      () =>
        activeTab === "retake"
          ? retakeCandidates(dataset, state, searchQuery)
          : [],
      [
        activeTab,
        dataset,
        searchQuery,
        state.currentClass,
        state.lockedKeys,
        state.selectedKeys,
      ]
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

    const candidates = useMemo(() => {
      let list = rawTabCandidates;

      if (
        (activeTab === "round1" ||
          activeTab === "round2" ||
          activeTab === "online") &&
        effectiveModuleFilter
      ) {
        list = list.filter((item) => item.block === effectiveModuleFilter);
      }

      if (activeSlotFilter) {
        list = list.filter((item) =>
          item.sessions.some((s) => sessionMatchesSlot(s, activeSlotFilter))
        );
      }

      if (creditFilter !== "all") {
        list = list.filter((item) =>
          creditMatchesFilter(
            item.credit,
            creditFilter,
            effectiveRemainingCredits
          )
        );
      }

      if (effectiveExamFilter !== "all") {
        list = list.filter((item) => examLabel(item) === effectiveExamFilter);
      }

      return list;
    }, [
      activeSlotFilter,
      activeTab,
      creditFilter,
      effectiveExamFilter,
      effectiveModuleFilter,
      effectiveRemainingCredits,
      rawTabCandidates,
    ]);

    const hasActiveFilters = Boolean(
      searchQuery.trim() ||
      hideConflicts ||
      hideEarlyEight ||
      activeSlotFilter ||
      creditFilter !== "all" ||
      effectiveExamFilter !== "all" ||
      effectiveModuleFilter ||
      (activeTab === "online" && onlineFilter !== "all")
    );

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

    useEffect(() => {
      if (listScrollRef.current) {
        listScrollRef.current.scrollTop = 0;
      }
    }, [
      activeTab,
      onlineFilter,
      effectiveModuleFilter,
      creditFilter,
      effectiveExamFilter,
      hideConflicts,
      hideEarlyEight,
      activeSlotFilter,
      searchQuery,
    ]);

    const visibleEntries = useMemo(() => {
      const strictConflict = Boolean(backupContext);

      const out: {
        item: (typeof candidates)[number];
        visibleGroups: ReturnType<typeof groupByOffer>;
      }[] = [];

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

    const dupOnlineNames = useMemo(() => {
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
    }, [activeTab, visibleEntries]);

    const lastZeroQuerySigRef = useRef<string>("");
    useEffect(() => {
      const trimmed = searchQuery.trim();
      const sig = `${activeTab}::${includeOverflow ? "1" : "0"}::${trimmed.toLowerCase()}`;
      let cleanup: (() => void) | undefined;

      if (
        activeTab !== "locked" &&
        trimmed.length >= 2 &&
        visibleEntries.length === 0 &&
        lastZeroQuerySigRef.current !== sig
      ) {
        const timer = window.setTimeout(() => {
          lastZeroQuerySigRef.current = sig;
          trackEvent("catalog_search_zero_results", {
            active_tab: activeTab,
            include_overflow: includeOverflow,
            query_length: trimmed.length,
            query_redacted: sanitizeSearchQueryForEvent(trimmed),
            has_slot_filter: Boolean(activeSlotFilter),
            has_sub_filters: Boolean(
              hideConflicts ||
              hideEarlyEight ||
              creditFilter !== "all" ||
              effectiveExamFilter !== "all" ||
              effectiveModuleFilter ||
              (activeTab === "online" && onlineFilter !== "all")
            ),
          });
        }, 750);

        cleanup = () => window.clearTimeout(timer);
      }

      return cleanup;
    }, [
      activeSlotFilter,
      activeTab,
      creditFilter,
      effectiveExamFilter,
      effectiveModuleFilter,
      hideConflicts,
      hideEarlyEight,
      includeOverflow,
      onlineFilter,
      searchQuery,
      visibleEntries.length,
    ]);

    const handleToggleExpand = (key: string) => {
      setExpandedKey((prev) => (prev === key ? null : key));
      setFocusedTeacherKey(null);
      setSportFilter("");
      setTeacherDayFilter(0);
    };

    const tabs: {
      id: WorkflowTab;
      label: string;
      meta: string;
      infoKey?: "round1" | "round2" | "online" | "retake";
    }[] = [
      {
        id: "locked",
        label: "行政预选",
        meta: `${fmtCredit(stats.lockedCredits)}分`,
      },
      {
        id: "round1",
        label: isFreshman ? "大一选课 · 国安二选一" : "培养方案课",
        meta: String(tabCounts.round1),
        infoKey: "round1",
      },
      ...(cohortPolicy.allowRound2
        ? [
            {
              id: "round2" as const,
              label: "通识选修课",
              meta: String(tabCounts.round2),
              infoKey: "round2" as const,
            },
          ]
        : []),
      ...(cohortPolicy.allowOnline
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
    ];

    const renderCourseItem = (
      entry: (typeof visibleEntries)[number],
      allowCrossScope = false
    ) => {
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
          allowCrossScope={allowCrossScope}
          lockedSet={lockedSet}
          selectedKeySet={selectedKeySet}
          selectedMoocSet={selectedMoocSet}
          dupEquivalent={equivalentDupMap.get(item.code.trim()) ?? null}
          isDupOnlineName={dupOnlineNames.has(displayName)}
          remainingCredits={effectiveRemainingCredits}
          backupMode={backupContext?.ctx ?? null}
          isExpanded={expandedKey === `${item.kind}-${item.key}`}
          focusedTeacherKey={focusedTeacherKey}
          sportFilter={sportFilter}
          teacherDayFilter={teacherDayFilter}
          cardMarks={cardMarks}
          onToggleExpand={handleToggleExpand}
          onSetFocusedTeacherKey={setFocusedTeacherKey}
          onSetSportFilter={setSportFilter}
          onSetTeacherDayFilter={setTeacherDayFilter}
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

    const priorProgressButton = (showOnlineQuotas: boolean) => (
      <PriorProgressPopover
        ledger={creditLedger}
        priorExternalOnlineCredits={state.priorExternalOnlineCredits}
        priorSchoolMoocCredits={state.priorSchoolMoocCredits}
        currentExternalOnlineCredits={extOnlineCredits}
        currentSchoolMoocCredits={schoolMoocCredits}
        showOnlineQuotas={showOnlineQuotas}
        completedModules={state.completedModules}
        priorModuleCredits={state.priorModuleCredits}
        req={state.req}
        onChange={onSetPriorProgress}
      />
    );

    const toggleFilterCheckboxes = (
      <>
        <label className="text-ink inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap select-none @[960px]:gap-1.5">
          <input
            type="checkbox"
            checked={hideConflicts}
            onChange={(e) => setHideConflicts(e.target.checked)}
            className="accent-brand"
          />
          只看无冲突
        </label>
        <label className="text-ink inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap select-none @[960px]:gap-1.5">
          <input
            type="checkbox"
            checked={hideEarlyEight}
            onChange={(e) => setHideEarlyEight(e.target.checked)}
            className="accent-brand"
          />
          不看早八
        </label>
        {activeTab === "round1" && cohortPolicy.allowOverflow ? (
          <label
            title="显示同年级同专业其他行政班的专业选修班次，供第二轮选课捡漏"
            className="text-ink inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap select-none @[960px]:gap-1.5"
          >
            <input
              type="checkbox"
              checked={includeOverflow}
              onChange={(e) => {
                if (e.target.checked) {
                  setOverflowDialogOpen(true);
                } else {
                  const { primary, backups } = onClearMajorOverflow();

                  if (primary > 0 || backups > 0) {
                    const msg =
                      primary > 0 && backups > 0
                        ? `已移除 ${primary} 门捡漏班次（含 ${backups} 个备选）`
                        : primary > 0
                          ? `已移除 ${primary} 门捡漏班次`
                          : `已移除 ${backups} 个捡漏备选`;

                    toast(msg, {
                      action: {
                        label: "撤销",
                        onClick: () => {
                          onUndo();
                        },
                      },
                    });
                  }
                }
              }}
              className="accent-brand"
            />
            捡漏
          </label>
        ) : null}
      </>
    );

    return (
      <section className="border-line bg-surface flex min-w-0 flex-col overflow-hidden rounded-xl border shadow-2xs min-[1180px]:h-full min-[1180px]:min-h-0">
        {/* Official Workflow Tabs */}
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

                      onTabChange(t.id);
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
                          onClick={(e) => e.stopPropagation()}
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
                        {t.infoKey === "round1" ? (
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
                                  {SEMESTER_CONFIG.schedule.freshman}
                                  （不分校区）
                                </p>
                                <p className="text-muted text-[11px]">
                                  <strong className="text-ink">说明：</strong>
                                  在线下《国家安全教育》（
                                  {
                                    SEMESTER_CONFIG.freshman
                                      .nationalSecurityOfflineCode
                                  }
                                  ）和线上《当代大学生国家安全教育》（
                                  {
                                    SEMESTER_CONFIG.freshman
                                      .nationalSecurityOnlineCode
                                  }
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
                                  麦庐 / 枫林{" "}
                                  {SEMESTER_CONFIG.schedule.round1.mailuFenglin}
                                  （蛟桥{" "}
                                  {SEMESTER_CONFIG.schedule.round1.jiaoqiao}）
                                </p>
                                <p className="text-muted text-[11px]">
                                  <strong className="text-ink">入口：</strong>
                                  <strong className="text-ink">
                                    网上选课 → 选课(按开课计划)
                                  </strong>
                                </p>
                                <p className="text-muted text-[11px]">
                                  <strong className="text-ink">选什么：</strong>
                                  系统会自动列出来本班的体育、专业方向选修、学科开放选修、公共外语选修和必修课，直接点对应教学班提交就行。
                                </p>
                              </>
                            )}
                          </div>
                        ) : t.infoKey === "round2" ? (
                          <div className="space-y-1.5">
                            <div className="text-ink font-semibold">
                              第二轮：选「通识选修 / 外专业课」
                            </div>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">时间：</strong>
                              麦庐 / 枫林{" "}
                              {SEMESTER_CONFIG.schedule.round2.mailuFenglin}
                              （蛟桥 {SEMESTER_CONFIG.schedule.round2.jiaoqiao}
                              ）
                            </p>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">入口：</strong>
                              <strong className="text-ink">
                                网上选课 → 选课(外年级/专业)
                              </strong>
                            </p>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">怎么搜：</strong>
                              复制右侧清单的课程代码或课名去搜（
                              <strong className="text-danger">
                                别选年级和专业下拉框，选了反而搜不到
                              </strong>
                              ）。四大通识模块（历史政治 / 哲学语言 / 科学技术 /
                              美育）一般各修满 2 分就行。
                            </p>
                          </div>
                        ) : t.infoKey === "online" ? (
                          <div className="space-y-1.5">
                            <div className="text-ink font-semibold">
                              网课：校级慕课（15）与外校网课（16）
                            </div>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">怎么选：</strong>
                              网课也在
                              <strong className="text-ink">第二轮</strong>
                              进教务系统「
                              <strong className="text-ink">
                                选课(外年级/专业)
                              </strong>
                              」输 15/16 课程代码选（
                              <strong className="text-danger">不是</strong>
                              直接去学习通或智慧树里选）。
                            </p>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">开学后：</strong>
                              15 校级慕课去「中国大学MOOC」认证进慕课堂（别用
                              163 邮箱，≥
                              {SEMESTER_CONFIG.schoolMoocOfflineExamCredit}{" "}
                              分的一般要线下期末考）；16 外校网课用
                              <strong className="text-ink">
                                10 位一卡通号
                              </strong>
                              绑学习通/知到，按时间把网课和线上考试做完（没补考）。
                            </p>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">学分与加权：</strong>
                              网课选修学分不限，所选都会计入学分；所有智慧树/尔雅网课先计算加权后以最高{" "}
                              {SEMESTER_CONFIG.externalOnlineCreditLimit}{" "}
                              学分计入总加权，校级慕课先计算加权后以最高{" "}
                              {SEMESTER_CONFIG.schoolMoocCreditLimit}{" "}
                              学分计入总课程加权、以最高{" "}
                              {SEMESTER_CONFIG.schoolMoocPostgradCreditLimit}{" "}
                              学分计入推免加权。
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="text-ink font-semibold">
                              重修 / 跨专业 / 辅修全校搜索
                            </div>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">
                                重修 / 外专业：
                              </strong>
                              重修先在「
                              <strong className="text-ink">
                                网上选课 → 重修选课
                              </strong>
                              」里搜；搜不到就改去「
                              <strong className="text-ink">
                                选课(外年级/专业)
                              </strong>
                              」，
                              <strong className="text-ink">
                                只输课名或代码
                              </strong>
                              就能跨年级插班搜到。
                            </p>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">辅修选课：</strong>
                              辅修和主修打通，先在教务「培养方案」看好这学期要修的辅修课（包括周末「辅修班」和插班主修课），把顶栏学分上限调成扩分额度后在这里搜课排表；正选在
                              <strong className="text-ink">第一轮</strong>进「
                              <strong className="text-ink">
                                网上选课 → 选课(按开课计划)
                              </strong>
                              」，把上面的范围从「主修」切成
                              <strong className="text-ink">「辅修」</strong>
                              再选。
                            </p>
                            <p className="text-muted text-[11px]">
                              <strong className="text-ink">提醒：</strong>
                              这些课都算进本学期学分上限（常规{" "}
                              {SEMESTER_CONFIG.defaultCreditLimit}{" "}
                              分，辅修由系统自动扩分），线下课不能跨校区选。
                            </p>
                          </div>
                        )}
                      </PopoverContent>
                    </Popover>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {/* Backup Picking Mode Banner */}
        {backupContext ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/80 bg-amber-50/85 px-4 py-2 text-xs text-amber-900">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                备选模式
              </span>
              <span>
                正在为 <strong>《{backupContext.ctx.primaryName}》</strong>{" "}
                挑选备选（
                <span className="font-semibold tabular-nums">
                  {backupContext.count}/{MAX_BACKUPS_PER_COURSE}
                </span>
                ）
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {backupContext.primarySlot &&
              activeTab !== "online" &&
              activeTab !== "locked" ? (
                <button
                  type="button"
                  onClick={() => {
                    const p = backupContext.primarySlot;

                    if (!p) {
                      return;
                    }

                    const isSame =
                      slotFilter !== null &&
                      slotFilter.weekday === p.weekday &&
                      slotFilter.start === p.start &&
                      slotFilter.end === p.end;

                    onSlotFilterChange(isSame ? null : p);
                  }}
                  className="h-6 cursor-pointer rounded-md border border-amber-400/80 bg-white px-2 text-[11px] font-semibold text-amber-800 transition hover:bg-amber-100/60"
                >
                  {slotFilter !== null &&
                  slotFilter.weekday === backupContext.primarySlot.weekday &&
                  slotFilter.start === backupContext.primarySlot.start &&
                  slotFilter.end === backupContext.primarySlot.end
                    ? "取消同时段筛选"
                    : "只看同时段"}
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
        ) : null}

        {/* Filter Toolbar */}
        {activeTab === "locked" ? (
          <div className="border-line flex flex-wrap items-center justify-end gap-3 border-b px-4 py-2 text-xs">
            {toggleFilterCheckboxes}
          </div>
        ) : (
          <div className="border-line @container flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b px-4 py-2">
            <div
              className={`flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:flex-nowrap ${
                activeTab === "online"
                  ? "basis-[260px]"
                  : activeSlotFilter
                    ? "basis-[476px]"
                    : "basis-[380px]"
              }`}
            >
              <div className="relative max-w-64 min-w-[132px] flex-1">
                <Search className="text-muted pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                <Input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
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

              {activeTab !== "online" ? (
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

                      if (
                        day === 0 &&
                        (!activeSlotFilter || activeSlotFilter.start === 0)
                      ) {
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
                      {
                        value: "am",
                        label: "上午 (1-5节)",
                        displayLabel: "上午",
                      },
                      {
                        value: "pm",
                        label: "下午 (6-9节)",
                        displayLabel: "下午",
                      },
                      {
                        value: "eve",
                        label: "晚上 (10-13节)",
                        displayLabel: "晚上",
                      },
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
                        onSlotFilterChange({
                          weekday: day,
                          start: 10,
                          end: 13,
                        });
                      }
                    }}
                  />
                  {activeSlotFilter ? (
                    <button
                      type="button"
                      onClick={() => onSlotFilterChange(null)}
                      title="清除时段筛选"
                      className="border-brand-border bg-brand-soft text-brand inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition hover:brightness-95"
                    >
                      <span>
                        {activeSlotFilter.weekday > 0
                          ? DAYS[activeSlotFilter.weekday]
                          : ""}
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
              ) : null}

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
                onChange={(val) => setCreditFilter(val)}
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
                  onChange={(val) => setExamFilter(val)}
                />
              ) : null}
            </div>

            {activeTab === "online" ? (
              <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 text-xs whitespace-nowrap">
                <div className="border-line bg-subtle inline-flex h-7 max-w-full shrink-0 items-center rounded-lg border p-0.5">
                  {(
                    [
                      [
                        "all",
                        `全部 ${tabCounts.online}`,
                        `全部 ${tabCounts.online}`,
                      ],
                      [
                        "15",
                        `校慕 ${tabCounts.online15}`,
                        `校级慕课 ${tabCounts.online15}`,
                      ],
                      [
                        "erya",
                        `尔雅 ${tabCounts.onlineErya}`,
                        `尔雅 ${tabCounts.onlineErya}`,
                      ],
                      [
                        "zhihuishu",
                        `智慧树 ${tabCounts.onlineZhs}`,
                        `智慧树 ${tabCounts.onlineZhs}`,
                      ],
                    ] as const
                  ).map(([val, compactText, fullText]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setOnlineFilter(val);
                        setModuleFilter("");
                      }}
                      className={`inline-flex h-full cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap transition @[960px]:px-2 ${
                        onlineFilter === val
                          ? val === "erya"
                            ? "bg-emerald-50 font-semibold text-emerald-700 shadow-2xs"
                            : val === "zhihuishu"
                              ? "bg-warn-soft text-warn font-semibold shadow-2xs"
                              : val === "15"
                                ? "bg-brand-soft text-brand font-semibold shadow-2xs"
                                : "bg-surface text-ink font-semibold shadow-2xs"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      <span className="@[960px]:hidden">{compactText}</span>
                      <span className="hidden @[960px]:inline">{fullText}</span>
                    </button>
                  ))}
                </div>
                {priorProgressButton(true)}
              </div>
            ) : (
              <div className="flex max-w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-xs whitespace-nowrap @[960px]:gap-x-2.5">
                {toggleFilterCheckboxes}
                {(activeTab === "round1" && cohortPolicy.allowOverflow) ||
                activeTab === "round2"
                  ? priorProgressButton(false)
                  : null}
              </div>
            )}
          </div>
        )}

        {/* Compact Dimension / General-Education Module Filter Bar (round1, round2 & online) */}
        {dimensionBarOptions.length > 0 ? (
          <div className="border-line/70 bg-subtle/30 flex flex-wrap items-center gap-1.5 border-b px-4 py-1.5 text-[11px]">
            <span className="text-muted mr-0.5">
              {activeTab === "round1" ? "维度" : "模块"}
            </span>
            <button
              type="button"
              onClick={() => setModuleFilter("")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition ${
                effectiveModuleFilter === ""
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-surface text-muted hover:border-brand/60 hover:text-ink"
              }`}
            >
              <span>全部</span>
              <span
                className={
                  effectiveModuleFilter === "" ? "opacity-80" : "text-muted"
                }
              >
                {baseTabList.length}
              </span>
            </button>
            {dimensionBarOptions.map((opt) => {
              const count = moduleCounts[opt.block] || 0;
              const active = effectiveModuleFilter === opt.block;
              const done = satisfiedBlockSet.has(opt.block);

              return (
                <button
                  key={opt.block}
                  type="button"
                  title={done ? "该维度已满足/已修" : undefined}
                  onClick={() => setModuleFilter(active ? "" : opt.block)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition ${
                    active
                      ? "border-brand bg-brand text-white"
                      : done
                        ? "border-brand/40 bg-brand-soft/60 text-brand hover:border-brand"
                        : "border-line bg-surface text-ink hover:border-brand/60"
                  }`}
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
        ) : null}

        {/* Freshman 26-grade notice when browsing non-freshman tabs */}
        {isFreshman && (activeTab === "round2" || activeTab === "online") ? (
          <div className="border-warn-border bg-warn-soft text-warn flex items-start gap-2 border-b px-4 py-2 text-xs">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {SEMESTER_CONFIG.freshman.grade} 级大一本轮仅于{" "}
              {SEMESTER_CONFIG.schedule.freshman}{" "}
              在《国家安全教育》（线下/线上）中二选一，正选一二轮通识选修不对大一开放。
            </span>
          </div>
        ) : null}

        {/* Column Header */}
        <div
          className={`grid ${TABLE_GRID_COLS} border-line bg-subtle/40 text-muted items-center gap-3 border-b px-4 py-1.5 text-[11px] font-medium`}
        >
          <span className="pl-5">课程</span>
          <span>教师</span>
          <span>{activeTab === "online" ? "类型" : "时间"}</span>
          <span className="text-right">状态</span>
        </div>

        {/* Scrollable List */}
        <div
          ref={listScrollRef}
          className="divide-line/70 flex-1 divide-y overflow-y-auto"
        >
          {activeTab === "locked" ? (
            <AdminPresetList
              dataset={dataset}
              state={state}
              adminPresetOfferings={adminPresetOfferings}
              pickedRows={pickedRows}
              mainCampus={mainCampus}
              lockedSet={lockedSet}
              selectedKeySet={selectedKeySet}
              hideConflicts={hideConflicts}
              hideEarlyEight={hideEarlyEight}
              expandedKey={expandedKey}
              focusedTeacherKey={focusedTeacherKey}
              sportFilter={sportFilter}
              teacherDayFilter={teacherDayFilter}
              cardMarks={cardMarks}
              onToggleExpand={handleToggleExpand}
              onSetFocusedTeacherKey={setFocusedTeacherKey}
              onSetSportFilter={setSportFilter}
              onSetTeacherDayFilter={setTeacherDayFilter}
              onSelectKey={onSelectKey}
              onRemoveKey={onRemoveKey}
              onSelectAdminPartner={onSelectAdminPartner}
              onRestoreAdminPreset={onRestoreAdminPreset}
              onHoverPreview={onHoverPreview}
            />
          ) : visibleEntries.length > 0 ? (
            <>
              {visibleEntries
                .slice(0, listLimit)
                .map((entry) => renderCourseItem(entry))}
              {visibleEntries.length > listLimit ? (
                <div className="px-4 py-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => setListLimit((n) => n + 100)}
                    className="border-line bg-subtle text-ink hover:border-brand hover:text-brand cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition"
                  >
                    加载更多（剩余 {visibleEntries.length - listLimit} 门）
                  </button>
                </div>
              ) : null}
            </>
          ) : activeTab === "retake" && !searchQuery.trim() ? (
            <div className="text-muted py-12 text-center text-xs">
              输入课程名、代码或「辅修」搜索全校重修 / 外专业 / 辅修课程
            </div>
          ) : hasActiveFilters ? (
            <div className="text-muted flex flex-col items-center justify-center gap-2.5 py-12 text-center text-xs">
              <span>当前筛选条件下无匹配课程</span>
              <button
                type="button"
                onClick={handleResetFilters}
                className="border-line bg-surface text-ink hover:border-brand hover:text-brand cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition"
              >
                重置筛选条件
              </button>
            </div>
          ) : (
            <div className="text-muted py-12 text-center text-xs">
              本阶段无匹配课程
            </div>
          )}
        </div>

        {/* Round 2 捡漏 Mode Confirmation Dialog */}
        <Dialog
          open={overflowDialogOpen}
          onOpenChange={setOverflowDialogOpen}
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
                onClick={() => setOverflowDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                size="sm"
                className="border-orange-500 bg-orange-500 text-white hover:bg-orange-600"
                onClick={() => {
                  onSetIncludeOverflow(true);
                  setOverflowDialogOpen(false);
                }}
              >
                确认开启捡漏
              </Button>
            </div>
          </div>
        </Dialog>
      </section>
    );
  }
);

CourseCatalog.displayName = "CourseCatalog";

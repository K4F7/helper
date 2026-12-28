import { AlertTriangle } from "lucide-react";
import { memo } from "react";
import type { ReactElement } from "react";

import type { WorkflowTab } from "@/domain/candidates";
import { externalPlatformOf, stripOnlinePlatformSuffix } from "@/domain/classification";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";

import { AdminPresetList } from "./catalog/AdminPresetList";
import { TABLE_GRID_COLS } from "./catalog/catalogHelpers";
import { CourseRow } from "./catalog/CourseRow";
import { PriorProgressPopover } from "./catalog/PriorProgressPopover";
import {
  BackupModeBanner,
  DimensionFilterBar,
  OverflowConfirmDialog,
} from "./catalog/view/CatalogBanners";
import { CourseCatalogTabs } from "./catalog/view/CatalogTabBar";
import { CourseCatalogToolbar } from "./catalog/view/CatalogToolbar";
import type { CourseCatalogProps, VisibleCatalogEntry } from "./catalog/view/catalogTypes";
import { useCatalogModel } from "./catalog/view/useCatalogModel";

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
        {visibleEntries.slice(0, listLimit).map((entry) => renderCourseItem(entry))}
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

  return <div className="text-muted py-12 text-center text-xs">本阶段无匹配课程</div>;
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
      activeTab === "online" && extPlatform ? stripOnlinePlatformSuffix(item.name) : item.name;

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

      {model.isFreshman && (activeTab === "round2" || activeTab === "online") ? (
        <div className="border-warn-border bg-warn-soft text-warn flex items-start gap-2 border-b px-4 py-2 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {SEMESTER_CONFIG.freshman.grade} 级大一本轮仅于 {SEMESTER_CONFIG.schedule.freshman}{" "}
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

      <div ref={model.listScrollRef} className="divide-line/70 flex-1 divide-y overflow-y-auto">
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

import { Check, ChevronDown, ChevronRight } from "lucide-react";

import { backupPrimaryId } from "@/domain/selector";

import {
  compactPeriodText,
  groupOffersByTeacher,
  ROW_ACTION_BTN,
  sharedTimeLabelOf,
  TABLE_GRID_COLS,
} from "../catalogHelpers";
import type { GroupedOfferRow } from "../catalogHelpers";
import { ExpandedClassPicker } from "../ExpandedClassPicker";
import type { CourseRowProps, SharedRowMeta } from "./courseRowHelpers";
import { CourseBadges, DupBadge, OverCapBadge } from "./CourseRowShared";

interface MultiTeacherCellProps {
  pickedGroup: GroupedOfferRow | undefined;
  teacherBuckets: ReturnType<typeof groupOffersByTeacher>;
  visibleGroups: GroupedOfferRow[];
}

const MultiTeacherCell = ({
  pickedGroup,
  teacherBuckets,
  visibleGroups,
}: MultiTeacherCellProps) => {
  if (pickedGroup !== undefined) {
    return (
      <span className="text-brand font-semibold">
        {pickedGroup.option === ""
          ? pickedGroup.teacher
          : `${pickedGroup.teacher}·${pickedGroup.option}`}
      </span>
    );
  }

  const [singleBucket] = teacherBuckets;

  if (teacherBuckets.length === 1 && singleBucket !== undefined) {
    return (
      <span className="text-ink font-medium">
        {singleBucket.option === ""
          ? singleBucket.teacher
          : `${singleBucket.teacher} · ${singleBucket.option}`}
        <span className="text-muted ml-1 font-normal">({visibleGroups.length}班)</span>
      </span>
    );
  }

  return (
    <span className="text-muted">
      {teacherBuckets.length} 位老师
      {visibleGroups.length > teacherBuckets.length ? ` (${visibleGroups.length}班)` : ""}
      {visibleGroups.every((g) => g.isMinor) ? " · 辅修班" : ""}
    </span>
  );
};

interface MultiTimeCellProps {
  pickedGroup: GroupedOfferRow | undefined;
  sharedTime: string | null;
  freeCount: number;
}

const MultiTimeCell = ({ pickedGroup, sharedTime, freeCount }: MultiTimeCellProps) => {
  if (pickedGroup !== undefined) {
    return (
      <span className="text-brand font-medium">{compactPeriodText(pickedGroup.sessions)}</span>
    );
  }

  if (sharedTime !== null) {
    return (
      <span className={freeCount > 0 ? "text-brand" : "text-danger"}>
        {freeCount > 0 ? sharedTime : `${sharedTime} · 冲突`}
      </span>
    );
  }

  if (freeCount > 0) {
    return <span className="text-muted">{freeCount} 个无冲突</span>;
  }

  return <span className="text-danger">均冲突</span>;
};

interface MultiStatusBadgeProps {
  backedUpGroupCount: number;
  pickedGroup: GroupedOfferRow | undefined;
  hasOverflowGroup: boolean;
}

const MultiStatusBadge = ({
  backedUpGroupCount,
  pickedGroup,
  hasOverflowGroup,
}: MultiStatusBadgeProps) => {
  if (backedUpGroupCount > 0) {
    return (
      <span className={`${ROW_ACTION_BTN} gap-1 border-amber-500 bg-amber-500 text-white`}>
        <Check className="h-3 w-3" />含{backedUpGroupCount}备
      </span>
    );
  }

  if (pickedGroup !== undefined) {
    return (
      <span
        className={`${ROW_ACTION_BTN} gap-1 ${
          pickedGroup.isOverflow
            ? "border-orange-500 bg-orange-500 text-white"
            : "border-brand bg-brand text-white"
        }`}
      >
        <Check className="h-3 w-3" />
        {pickedGroup.isOverflow ? "已捡漏" : "已选"}
      </span>
    );
  }

  if (hasOverflowGroup) {
    return (
      <span className="rounded border border-orange-300/80 bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
        含捡漏班
      </span>
    );
  }

  return null;
};

interface MultiOfferRowProps {
  props: CourseRowProps;
  meta: SharedRowMeta;
  rowIdKey: string;
  pickedGroup: GroupedOfferRow | undefined;
}

export const MultiOfferRow = ({ props, meta, rowIdKey, pickedGroup }: MultiOfferRowProps) => {
  const {
    item,
    visibleGroups,
    activeTab,
    lockedSet,
    selectedKeySet,
    dupEquivalent,
    backupMode,
    isExpanded,
    focusedTeacherKey,
    sportFilter,
    teacherDayFilter,
    cardMarks,
    onToggleExpand,
    onSetFocusedTeacherKey,
    onSetSportFilter,
    onSetTeacherDayFilter,
    onSelectKey,
    onRemoveKey,
    onSelectAdminPartner,
    onHoverPreview,
    onOpenDrawer,
  } = props;

  const teacherBuckets = groupOffersByTeacher(visibleGroups, selectedKeySet);

  const freeCount = visibleGroups.filter((g) => g.conflicts.length === 0).length;

  const sharedTime = sharedTimeLabelOf(visibleGroups);

  const backedUpGroupCount =
    backupMode === null
      ? 0
      : visibleGroups.filter((g) =>
          backupMode.existingBackupKeys.has(backupPrimaryId("course", g.offerKey))
        ).length;

  return (
    <div className={meta.alreadySelected ? "bg-brand-soft/35" : ""}>
      <button
        type="button"
        onClick={() => {
          onToggleExpand(rowIdKey);
        }}
        aria-expanded={isExpanded}
        className={`grid min-h-[48px] w-full ${TABLE_GRID_COLS} hover:bg-subtle/60 cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-xs transition @[600px]:gap-3 @[600px]:px-4`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {isExpanded ? (
            <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronRight className="text-muted h-3.5 w-3.5 shrink-0" />
          )}
          <CourseBadges
            item={item}
            displayName={meta.displayName}
            moduleShort={meta.moduleShort}
            isOfflineExamRisk={meta.isOfflineExamRisk}
            exam={meta.exam}
            isMooc={meta.isMooc}
            isExt={meta.isExt}
            extPlatform={meta.extPlatform}
            showOnlineOriginBadge={false}
          />
        </div>

        <div className="text-ink truncate">
          <MultiTeacherCell
            pickedGroup={pickedGroup}
            teacherBuckets={teacherBuckets}
            visibleGroups={visibleGroups}
          />
        </div>

        <div className="truncate tabular-nums">
          <MultiTimeCell pickedGroup={pickedGroup} sharedTime={sharedTime} freeCount={freeCount} />
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          <DupBadge dupEquivalent={dupEquivalent} isFreshmanGuoan={meta.isFreshmanGuoan} />
          <OverCapBadge exceedsCap={meta.exceedsCap} />
          <MultiStatusBadge
            backedUpGroupCount={backedUpGroupCount}
            pickedGroup={pickedGroup}
            hasOverflowGroup={visibleGroups.some((g) => g.isOverflow)}
          />
        </div>
      </button>

      {isExpanded ? (
        <ExpandedClassPicker
          item={item}
          visibleGroups={visibleGroups}
          activeTab={activeTab}
          selectedKeySet={selectedKeySet}
          lockedSet={lockedSet}
          allowCrossScope={meta.allowCross}
          excludeOfferKeys={
            backupMode !== null && backupMode.primaryOfferKey !== null
              ? [backupMode.primaryOfferKey]
              : undefined
          }
          backupMode={backupMode}
          focusedTeacherKey={focusedTeacherKey}
          sportFilter={sportFilter}
          teacherDayFilter={teacherDayFilter}
          cardMarks={cardMarks}
          onSetFocusedTeacherKey={onSetFocusedTeacherKey}
          onSetSportFilter={onSetSportFilter}
          onSetTeacherDayFilter={onSetTeacherDayFilter}
          onSelectKey={onSelectKey}
          onRemoveKey={onRemoveKey}
          onSelectAdminPartner={onSelectAdminPartner}
          onHoverPreview={onHoverPreview}
          onOpenDrawer={onOpenDrawer}
        />
      ) : null}
    </div>
  );
};

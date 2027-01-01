import { Check, ChevronDown, ChevronRight } from "lucide-react";

import type { sessionParts } from "@/domain/courseMeta";
import { fmtCredit } from "@/domain/format";
import type { CourseOffering } from "@/domain/types";

import type { DetailOpenSource } from "../../detailSheetHelpers";
import {
  compactPeriodText,
  ROW_ACTION_BTN,
  renderExamTag,
  TABLE_GRID_COLS,
} from "../catalogHelpers";
import type { TimetablePreview } from "../catalogHelpers";
import { ExpandedClassPicker } from "../ExpandedClassPicker";
import { CardInfoButton, CardInfoIndicator } from "../picker/ClassPickerControls";
import { computeAdminRowModel } from "./adminPresetHelpers";
import type { AdminPresetListProps } from "./adminPresetHelpers";

interface AdminRowTitleProps {
  name: string;
  credit: number;
  exam: string;
  canSwap: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}

const renderTitleLeadingIcon = (canSwap: boolean, isExpanded: boolean) => {
  if (!canSwap) {
    return <span aria-hidden="true" className="hidden h-3.5 w-3.5 shrink-0 @[600px]:block" />;
  }

  return isExpanded ? (
    <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
  ) : (
    <ChevronRight className="text-muted h-3.5 w-3.5 shrink-0" />
  );
};

const AdminRowTitle = ({
  name,
  credit,
  exam,
  canSwap,
  isExpanded,
}: Omit<AdminRowTitleProps, "onToggle">) => (
  <div className="pointer-events-none relative z-10 flex min-w-0 items-center gap-1.5">
    {renderTitleLeadingIcon(canSwap, isExpanded)}
    <span className="text-ink truncate text-[13px] font-semibold">{name}</span>
    <span className="text-muted shrink-0 text-[11px] tabular-nums">{fmtCredit(credit)}分</span>
    {renderExamTag(exam)}
  </div>
);

interface AdminRowActionsProps {
  hasCurrentOffer: boolean;
  isSwapped: boolean;
  hasPaired: boolean;
  needsPartnerSync: boolean;
  canSwap: boolean;
  isExpanded: boolean;
  onRestore: () => void;
  onToggle: () => void;
}

const AdminRowActions = ({
  hasCurrentOffer,
  isSwapped,
  hasPaired,
  needsPartnerSync,
  canSwap,
  isExpanded,
  onRestore,
  onToggle,
}: AdminRowActionsProps) => {
  const restoreBtn = (
    <button
      type="button"
      onClick={onRestore}
      className="border-line bg-surface text-muted hover:border-ink hover:text-ink h-7 shrink-0 cursor-pointer rounded-lg border px-2 text-xs font-medium transition"
    >
      恢复原班
    </button>
  );

  const currentSwapBtnClass = isExpanded
    ? "border-brand bg-brand-soft text-brand"
    : "border-line bg-subtle text-ink hover:border-brand hover:text-brand";

  const droppedSwapBtnClass = isExpanded
    ? "border-brand bg-brand text-white"
    : "border-brand bg-brand-soft text-brand hover:bg-brand hover:text-white";

  const swapBtn = canSwap ? (
    <button
      type="button"
      onClick={onToggle}
      className={`${ROW_ACTION_BTN} cursor-pointer ${
        hasCurrentOffer ? currentSwapBtnClass : droppedSwapBtnClass
      }`}
    >
      {isExpanded ? "收起" : "换班"}
    </button>
  ) : null;

  return (
    <div className="pointer-events-auto relative z-10 flex shrink-0 items-center justify-end gap-1.5">
      {isSwapped ? (
        <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
          已换班
        </span>
      ) : null}
      {hasPaired ? (
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
            needsPartnerSync ? "bg-warn-soft text-warn" : "bg-subtle text-muted"
          }`}
        >
          {needsPartnerSync ? "待配对" : "配套"}
        </span>
      ) : null}
      {hasCurrentOffer ? (
        <>
          {isSwapped ? restoreBtn : null}
          {swapBtn}
        </>
      ) : (
        <>
          {swapBtn}
          {restoreBtn}
        </>
      )}
    </div>
  );
};

interface PartnerSyncBannerProps {
  syncTargetOffer: CourseOffering;
  syncSessions: ReturnType<typeof sessionParts>[];
  syncConflicts: readonly string[];
  syncTimeStr: string;
  syncClassCode: string;
  selfKindLabel: string;
  currentOffer: CourseOffering | null;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
}

const PartnerSyncBanner = ({
  syncTargetOffer,
  syncSessions,
  syncConflicts,
  syncTimeStr,
  syncClassCode,
  selfKindLabel,
  currentOffer,
  onHoverPreview,
  onSelectAdminPartner,
}: PartnerSyncBannerProps) => (
  <div
    onMouseEnter={() => {
      if (syncSessions.some((s) => s.weekday > 0)) {
        onHoverPreview({
          code: syncTargetOffer.code,
          courseName: syncTargetOffer.name,
          block: syncTargetOffer.block,
          name: syncTargetOffer.name,
          teacher: syncTargetOffer.teacher,
          sessions: syncSessions,
          excludeOfferKeys: currentOffer === null ? undefined : [currentOffer.offerKey],
        });
      }
    }}
    onMouseLeave={() => {
      onHoverPreview(null);
    }}
    className="border-brand-border/50 bg-brand-soft/45 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs"
  >
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="text-brand font-semibold">同班{selfKindLabel}</span>
      <span className="text-ink font-medium">
        {syncTargetOffer.teacher || "—"}
        {syncClassCode ? `（${syncClassCode}）` : ""}
      </span>
      <span className="text-brand tabular-nums">{syncTimeStr}</span>
      {syncConflicts.length > 0 ? (
        <span
          title={`与 ${syncConflicts.join("、")} 冲突`}
          className="bg-danger-soft text-danger rounded px-1.5 py-0.5 text-[10px] font-semibold"
        >
          撞课
        </span>
      ) : null}
    </div>

    <button
      type="button"
      onClick={() => {
        onHoverPreview(null);
        onSelectAdminPartner(syncTargetOffer.offerKey, syncTargetOffer.rows[0]?.id);
      }}
      className="bg-brand hover:bg-brand-hover inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-white transition"
    >
      {currentOffer === null ? "选同班" : "切换同班"}
    </button>
  </div>
);

interface AdminPresetRowProps extends Omit<AdminPresetListProps, "adminPresetOfferings"> {
  offering: CourseOffering;
}

export const AdminPresetRow = ({
  offering,
  dataset,
  state,
  pickedRows,
  mainCampus,
  lockedSet,
  selectedKeySet,
  hideEarlyEight,
  expandedKey,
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
  onRestoreAdminPreset,
  onHoverPreview,
  onOpenDrawer,
}: AdminPresetRowProps) => {
  const {
    adminRowKey,
    currentOffer,
    isSwapped,
    syncInfo,
    siblingItem,
    siblingGroups,
    canSwap,
    exam,
    timeStr,
    excludeOfferKeys,
  } = computeAdminRowModel({
    offering,
    dataset,
    state,
    pickedRows,
    mainCampus,
    lockedSet,
    selectedKeySet,
    hideEarlyEight,
    compactPeriodTextFn: compactPeriodText,
  });

  const { paired, partnerCurrent, syncTargetOffer, needsPartnerSync } = syncInfo;

  const isExpanded = expandedKey === adminRowKey;

  const handleToggle = () => {
    onToggleExpand(adminRowKey);
  };

  const handleOpenDetail = (source: DetailOpenSource) => {
    onHoverPreview(null);
    onOpenDrawer({
      kind: "offer",
      offerKey: (currentOffer ?? offering).offerKey,
      source,
    });
  };

  const handleRestore = () => {
    onRestoreAdminPreset(offering.offerKey);
  };

  return (
    <div className={`scroll-mt-16 ${isSwapped ? "bg-brand-soft/30" : ""}`}>
      <div
        className={`relative grid min-h-[48px] ${TABLE_GRID_COLS} hover:bg-subtle/60 items-center gap-2 px-3 py-2.5 text-xs transition @[600px]:gap-3 @[600px]:px-4`}
      >
        {canSwap ? (
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? "收起" : "展开"} ${offering.name} 换班`}
            onClick={handleToggle}
            className="focus-visible:ring-brand/50 absolute inset-0 cursor-pointer focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
          />
        ) : (
          <button
            type="button"
            aria-label={`查看 ${offering.name} 详情`}
            onClick={() => {
              handleOpenDetail("admin_row");
            }}
            className="focus-visible:ring-brand/50 absolute inset-0 cursor-pointer focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
          />
        )}

        <AdminRowTitle
          name={offering.name}
          credit={offering.credit}
          exam={exam}
          canSwap={canSwap}
          isExpanded={isExpanded}
        />

        <div className="text-ink pointer-events-none relative z-10 flex min-w-0 items-center gap-1 font-medium">
          {currentOffer === null ? (
            <span className="text-muted">已退选</span>
          ) : (
            <>
              <span className="truncate">{currentOffer.teacher || "—"}</span>
              {canSwap ? (
                <CardInfoButton
                  detailAriaLabel={`查看 ${offering.name} ${currentOffer.teacher} 详情与风评`}
                  onOpenDetail={() => {
                    handleOpenDetail("admin_row_info");
                  }}
                />
              ) : (
                <CardInfoIndicator />
              )}
            </>
          )}
        </div>

        <div className="pointer-events-none relative z-10 truncate tabular-nums">
          <span className={currentOffer === null ? "text-muted" : "text-brand"}>{timeStr}</span>
        </div>

        <AdminRowActions
          hasCurrentOffer={currentOffer !== null}
          isSwapped={isSwapped}
          hasPaired={paired !== null}
          needsPartnerSync={needsPartnerSync}
          canSwap={canSwap}
          isExpanded={isExpanded}
          onRestore={handleRestore}
          onToggle={handleToggle}
        />
      </div>

      {needsPartnerSync && paired !== null && syncTargetOffer !== null ? (
        <PartnerSyncBanner
          syncTargetOffer={syncTargetOffer}
          syncSessions={syncInfo.syncSessions}
          syncConflicts={syncInfo.syncConflicts}
          syncTimeStr={syncInfo.syncTimeStr}
          syncClassCode={syncInfo.syncClassCode}
          selfKindLabel={syncInfo.selfKindLabel}
          currentOffer={currentOffer}
          onHoverPreview={onHoverPreview}
          onSelectAdminPartner={onSelectAdminPartner}
        />
      ) : null}

      {isExpanded && paired !== null && paired.isMatched && partnerCurrent !== null ? (
        <div className="border-line/60 bg-subtle/35 text-muted flex items-center gap-1.5 border-t px-4 py-1.5 text-[11px]">
          <Check className="text-brand h-3 w-3" />
          <span>
            已与《{partnerCurrent.name}》同班
            {syncInfo.partnerClassCode
              ? `（${syncInfo.partnerClassCode} · ${partnerCurrent.teacher}）`
              : ""}
          </span>
        </div>
      ) : null}

      {isExpanded && canSwap ? (
        <ExpandedClassPicker
          item={siblingItem}
          visibleGroups={siblingGroups}
          activeTab="locked"
          selectedKeySet={selectedKeySet}
          lockedSet={lockedSet}
          swapOnly
          excludeOfferKeys={excludeOfferKeys}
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

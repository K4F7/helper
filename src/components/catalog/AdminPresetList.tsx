import { Check, ChevronDown, ChevronRight } from "lucide-react";

import { adminCourseCandidate } from "@/domain/candidates";
import { examLabel, isOnlineRows } from "@/domain/classification";
import {
  compactRows,
  courseIdentity,
  formatPeriod,
  sessionParts,
} from "@/domain/courseMeta";
import { fmtCredit } from "@/domain/format";
import {
  findMatchingPartnerOffering,
  findPairedAdminCourse,
} from "@/domain/pairing";
import { findSessionConflicts } from "@/domain/selector";
import type {
  CourseOffering,
  IndexedDataset,
  IndexedScheduleRow,
  UserState,
} from "@/domain/types";

import {
  compactPeriodText,
  groupByOffer,
  ROW_ACTION_BTN,
  renderExamTag,
  TABLE_GRID_COLS,
} from "./catalogHelpers";
import type { GroupedOfferRow, TimetablePreview } from "./catalogHelpers";
import { ExpandedClassPicker } from "./ExpandedClassPicker";
import type { useCardMarks } from "./useCardMarks";

interface AdminPresetListProps {
  dataset: IndexedDataset;
  state: UserState;
  adminPresetOfferings: readonly CourseOffering[];
  pickedRows: readonly IndexedScheduleRow[];
  mainCampus: string;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  hideConflicts: boolean;
  hideEarlyEight: boolean;
  expandedKey: string | null;
  focusedTeacherKey: string | null;
  sportFilter: string;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
  onToggleExpand: (adminRowKey: string) => void;
  onSetFocusedTeacherKey: (key: string | null) => void;
  onSetSportFilter: (sport: string) => void;
  onSetTeacherDayFilter: (day: number) => void;
  onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const formatOfferPeriod = (
  rows: readonly IndexedScheduleRow[],
  online: boolean
) => {
  if (rows.length > 0) {
    return [...new Set(rows.map((r) => formatPeriod(r)))].join(" / ");
  }

  return online ? "线上" : "无固定";
};

const getTimeStr = (
  currentOffer: CourseOffering | null,
  rows: readonly IndexedScheduleRow[],
  online: boolean,
  siblingCount: number
) => {
  if (currentOffer === null) {
    return `${siblingCount} 个同类班可选`;
  }

  return formatOfferPeriod(rows, online);
};

const shouldSelfFollow = (params: {
  paired: ReturnType<typeof findPairedAdminCourse>;
  partnerCurrent: CourseOffering | null;
  currentOffer: CourseOffering | null;
  isSwapped: boolean;
  partnerIsSwapped: boolean;
  selfIdx: number;
  partnerIdx: number;
}) => {
  const {
    paired,
    partnerCurrent,
    currentOffer,
    isSwapped,
    partnerIsSwapped,
    selfIdx,
    partnerIdx,
  } = params;

  if (paired === null || paired.isMatched || partnerCurrent === null) {
    return false;
  }

  if (currentOffer === null) {
    return true;
  }

  if (!isSwapped && partnerIsSwapped) {
    return true;
  }

  return isSwapped && partnerIsSwapped && partnerIdx > selfIdx;
};

const EMPTY_SYNC_SESSIONS: ReturnType<typeof sessionParts>[] = [];

const EMPTY_SYNC_CONFLICTS: string[] = [];

const buildSyncTargetDetails = (
  syncTargetOffer: CourseOffering | null,
  currentOffer: CourseOffering | null,
  pickedRows: readonly IndexedScheduleRow[]
) => {
  if (syncTargetOffer === null) {
    return {
      syncSessions: EMPTY_SYNC_SESSIONS,
      syncConflicts: EMPTY_SYNC_CONFLICTS,
      syncTimeStr: "无固定",
      syncClassCode: "",
    };
  }

  const syncRows = compactRows(syncTargetOffer.rows);
  const syncSessions = syncRows.map(sessionParts);

  const syncConflicts = findSessionConflicts(
    pickedRows.filter((r) => r.offerKey !== currentOffer?.offerKey),
    syncSessions,
    {
      offerKey: syncTargetOffer.offerKey,
      code: syncTargetOffer.code,
      name: syncTargetOffer.name,
      block: syncTargetOffer.block,
    }
  );

  const syncTimeStr =
    syncRows.length > 0
      ? [...new Set(syncRows.map((r) => formatPeriod(r)))].join(" / ")
      : "无固定";

  return {
    syncSessions,
    syncConflicts,
    syncTimeStr,
    syncClassCode: (syncTargetOffer.rows[0]?.classCode ?? "").trim(),
  };
};

const buildPartnerSyncInfo = (params: {
  dataset: IndexedDataset;
  state: UserState;
  offering: CourseOffering;
  pickedRows: readonly IndexedScheduleRow[];
  currentPickedKey: string | undefined;
  currentOffer: CourseOffering | null;
  isSwapped: boolean;
}) => {
  const {
    dataset,
    state,
    offering,
    pickedRows,
    currentPickedKey,
    currentOffer,
    isSwapped,
  } = params;

  const paired = findPairedAdminCourse(dataset, state, offering, currentOffer);
  const partnerCurrent = paired?.partnerCurrentOffering ?? null;

  const partnerIsSwapped =
    paired !== null &&
    partnerCurrent !== null &&
    partnerCurrent.offerKey !== paired.partnerPreset.offerKey;

  const selfIdx =
    currentPickedKey === undefined
      ? -1
      : state.selectedKeys.indexOf(currentPickedKey);

  const partnerIdx =
    partnerCurrent === null
      ? -1
      : state.selectedKeys.indexOf(partnerCurrent.offerKey);

  const follow = shouldSelfFollow({
    paired,
    partnerCurrent,
    currentOffer,
    isSwapped,
    partnerIsSwapped,
    selfIdx,
    partnerIdx,
  });

  const syncTargetOffer =
    follow && partnerCurrent !== null
      ? findMatchingPartnerOffering(dataset, partnerCurrent, offering)
      : null;

  const details = buildSyncTargetDetails(
    syncTargetOffer,
    currentOffer,
    pickedRows
  );

  return {
    paired,
    partnerCurrent,
    syncTargetOffer,
    ...details,
    selfKindLabel:
      paired !== null && !paired.partnerIsPractice ? "实践" : "理论",
    partnerClassCode: (partnerCurrent?.rows[0]?.classCode ?? "").trim(),
    needsPartnerSync: follow && syncTargetOffer !== null,
  };
};

const enrichGroupWithPartner = (
  group: GroupedOfferRow,
  dataset: IndexedDataset,
  paired: NonNullable<ReturnType<typeof findPairedAdminCourse>>,
  swapBasePicked: readonly IndexedScheduleRow[]
) => {
  const candOffer = dataset.offerMap.get(group.offerKey);

  const matched =
    candOffer === undefined
      ? null
      : findMatchingPartnerOffering(dataset, candOffer, paired.partnerPreset);

  if (matched === null) {
    return group;
  }

  const mRows = compactRows(matched.rows);
  const mSessions = mRows.map(sessionParts);
  const mLabel = paired.partnerIsPractice ? "实践" : "理论";

  const pConflicts = findSessionConflicts(swapBasePicked, mSessions, {
    offerKey: matched.offerKey,
    code: matched.code,
    name: matched.name,
    block: matched.block,
  });

  return {
    ...group,
    partnerConflicts: pConflicts,
    partnerLabel: mLabel,
    partnerTime: compactPeriodText(mSessions),
  };
};

const matchesSiblingFilter = (
  group: GroupedOfferRow,
  selectedKeySet: ReadonlySet<string>,
  hideConflicts: boolean,
  hideEarlyEight: boolean
) => {
  if (selectedKeySet.has(group.offerKey)) {
    return true;
  }

  const hasAnyConflict =
    group.conflicts.length > 0 || (group.partnerConflicts?.length ?? 0) > 0;

  if (hideConflicts && hasAnyConflict) {
    return false;
  }

  if (hideEarlyEight && group.isEarlyEight) {
    return false;
  }

  return !group.isCrossCampus;
};

interface AdminRowTitleProps {
  name: string;
  credit: number;
  exam: string;
  canSwap: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}

const AdminRowTitle = ({
  name,
  credit,
  exam,
  canSwap,
  isExpanded,
  onToggle,
}: AdminRowTitleProps) => {
  const label = (
    <>
      <span className="text-ink truncate text-[13px] font-semibold">
        {name}
      </span>
      <span className="text-muted shrink-0 text-[11px] tabular-nums">
        {fmtCredit(credit)}分
      </span>
      {renderExamTag(exam)}
    </>
  );

  if (canSwap) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left"
      >
        {isExpanded ? (
          <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
        ) : (
          <ChevronRight className="text-muted h-3.5 w-3.5 shrink-0" />
        )}
        {label}
      </button>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {label}
    </div>
  );
};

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
    <div className="flex shrink-0 items-center justify-end gap-1.5">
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
          excludeOfferKeys:
            currentOffer === null ? undefined : [currentOffer.offerKey],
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
        onSelectAdminPartner(
          syncTargetOffer.offerKey,
          syncTargetOffer.rows[0]?.id
        );
      }}
      className="bg-brand hover:bg-brand-hover inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-white transition"
    >
      {currentOffer === null ? "选同班" : "切换同班"}
    </button>
  </div>
);

interface AdminPresetRowProps extends Omit<
  AdminPresetListProps,
  "adminPresetOfferings"
> {
  offering: CourseOffering;
}

const computeAdminRowModel = (params: {
  offering: CourseOffering;
  dataset: IndexedDataset;
  state: UserState;
  pickedRows: readonly IndexedScheduleRow[];
  mainCampus: string;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  hideConflicts: boolean;
  hideEarlyEight: boolean;
}) => {
  const {
    offering,
    dataset,
    state,
    pickedRows,
    mainCampus,
    lockedSet,
    selectedKeySet,
    hideConflicts,
    hideEarlyEight,
  } = params;

  const id = courseIdentity(offering);
  const adminRowKey = `admin-${id}`;

  const currentPickedKey = state.selectedKeys.find((k) => {
    const off = dataset.offerMap.get(k);

    return off !== undefined && courseIdentity(off) === id;
  });

  const currentOffer =
    currentPickedKey === undefined
      ? null
      : (dataset.offerMap.get(currentPickedKey) ?? offering);

  const isSwapped =
    currentPickedKey !== undefined && currentPickedKey !== offering.offerKey;

  const syncInfo = buildPartnerSyncInfo({
    dataset,
    state,
    offering,
    pickedRows,
    currentPickedKey,
    currentOffer,
    isSwapped,
  });

  const { paired, partnerCurrent } = syncInfo;
  const siblingItem = adminCourseCandidate(dataset, state, offering);

  const swapBasePicked = pickedRows.filter(
    (r) =>
      r.offerKey !== currentOffer?.offerKey &&
      r.offerKey !== partnerCurrent?.offerKey
  );

  const baseSiblingGroups = groupByOffer(
    siblingItem,
    swapBasePicked,
    mainCampus,
    lockedSet
  );

  const enrichedSiblingGroups =
    paired === null
      ? baseSiblingGroups
      : baseSiblingGroups.map((g) =>
          enrichGroupWithPartner(g, dataset, paired, swapBasePicked)
        );

  const siblingGroups = enrichedSiblingGroups.filter((g) =>
    matchesSiblingFilter(g, selectedKeySet, hideConflicts, hideEarlyEight)
  );

  const displayOffer = currentOffer ?? offering;
  const rows = compactRows(displayOffer.rows);
  const online = isOnlineRows(displayOffer.rows);

  const exam = examLabel({
    exam: displayOffer.exam,
    category: displayOffer.category,
    online,
  });

  const excludeOfferKeys: string[] = [];

  if (currentOffer !== null) {
    excludeOfferKeys.push(currentOffer.offerKey);
  }

  if (partnerCurrent !== null) {
    excludeOfferKeys.push(partnerCurrent.offerKey);
  }

  return {
    adminRowKey,
    currentOffer,
    isSwapped,
    syncInfo,
    siblingItem,
    siblingGroups,
    canSwap: siblingGroups.length > 1,
    exam,
    timeStr: getTimeStr(currentOffer, rows, online, siblingGroups.length),
    excludeOfferKeys,
  };
};

const AdminPresetRow = ({
  offering,
  dataset,
  state,
  pickedRows,
  mainCampus,
  lockedSet,
  selectedKeySet,
  hideConflicts,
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
    hideConflicts,
    hideEarlyEight,
  });

  const { paired, partnerCurrent, syncTargetOffer, needsPartnerSync } =
    syncInfo;

  const isExpanded = expandedKey === adminRowKey;

  const handleToggle = () => {
    onToggleExpand(adminRowKey);
  };

  const handleRestore = () => {
    onRestoreAdminPreset(offering.offerKey);
  };

  return (
    <div className={`scroll-mt-16 ${isSwapped ? "bg-brand-soft/30" : ""}`}>
      <div
        className={`grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-xs`}
      >
        <AdminRowTitle
          name={offering.name}
          credit={offering.credit}
          exam={exam}
          canSwap={canSwap}
          isExpanded={isExpanded}
          onToggle={handleToggle}
        />

        <div className="text-ink truncate font-medium">
          {currentOffer === null ? (
            <span className="text-muted">已退选</span>
          ) : (
            currentOffer.teacher || "—"
          )}
        </div>

        <div className="truncate tabular-nums">
          <span className={currentOffer === null ? "text-muted" : "text-brand"}>
            {timeStr}
          </span>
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

      {isExpanded &&
      paired !== null &&
      paired.isMatched &&
      partnerCurrent !== null ? (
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
        />
      ) : null}
    </div>
  );
};

export const AdminPresetList = ({
  adminPresetOfferings,
  ...rest
}: AdminPresetListProps) => {
  if (adminPresetOfferings.length === 0) {
    return (
      <div className="text-muted py-12 text-center text-xs">无行政预选课</div>
    );
  }

  return (
    <>
      {adminPresetOfferings.map((offering) => (
        <AdminPresetRow key={offering.offerKey} offering={offering} {...rest} />
      ))}
    </>
  );
};

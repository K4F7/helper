import { adminCourseCandidate } from "@/domain/candidates";
import { examLabel, isOnlineRows } from "@/domain/classification";
import { compactRows, courseIdentity, formatPeriod, sessionParts } from "@/domain/courseMeta";
import { findMatchingPartnerOffering, findPairedAdminCourse } from "@/domain/pairing";
import { findSessionConflicts } from "@/domain/selector";
import type { CourseOffering, IndexedDataset, IndexedScheduleRow, UserState } from "@/domain/types";

import { groupByOffer } from "../catalogHelpers";
import type { GroupedOfferRow, TimetablePreview } from "../catalogHelpers";
import type { useCardMarks } from "../useCardMarks";

export interface AdminPresetListProps {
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
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const formatOfferPeriod = (rows: readonly IndexedScheduleRow[], online: boolean) => {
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
  const { paired, partnerCurrent, currentOffer, isSwapped, partnerIsSwapped, selfIdx, partnerIdx } =
    params;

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
    syncRows.length > 0 ? [...new Set(syncRows.map((r) => formatPeriod(r)))].join(" / ") : "无固定";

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
  const { dataset, state, offering, pickedRows, currentPickedKey, currentOffer, isSwapped } =
    params;

  const paired = findPairedAdminCourse(dataset, state, offering, currentOffer);
  const partnerCurrent = paired?.partnerCurrentOffering ?? null;

  const partnerIsSwapped =
    paired !== null &&
    partnerCurrent !== null &&
    partnerCurrent.offerKey !== paired.partnerPreset.offerKey;

  const selfIdx =
    currentPickedKey === undefined ? -1 : state.selectedKeys.indexOf(currentPickedKey);

  const partnerIdx =
    partnerCurrent === null ? -1 : state.selectedKeys.indexOf(partnerCurrent.offerKey);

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

  const details = buildSyncTargetDetails(syncTargetOffer, currentOffer, pickedRows);

  return {
    paired,
    partnerCurrent,
    syncTargetOffer,
    ...details,
    selfKindLabel: paired !== null && !paired.partnerIsPractice ? "实践" : "理论",
    partnerClassCode: (partnerCurrent?.rows[0]?.classCode ?? "").trim(),
    needsPartnerSync: follow && syncTargetOffer !== null,
  };
};

const enrichGroupWithPartner = (
  group: GroupedOfferRow,
  dataset: IndexedDataset,
  paired: NonNullable<ReturnType<typeof findPairedAdminCourse>>,
  swapBasePicked: readonly IndexedScheduleRow[],
  compactPeriodTextFn: (sessions: GroupedOfferRow["sessions"]) => string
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
    partnerTime: compactPeriodTextFn(mSessions),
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

  const hasAnyConflict = group.conflicts.length > 0 || (group.partnerConflicts?.length ?? 0) > 0;

  if (hideConflicts && hasAnyConflict) {
    return false;
  }

  if (hideEarlyEight && group.isEarlyEight) {
    return false;
  }

  return !group.isCrossCampus;
};

export const computeAdminRowModel = (params: {
  offering: CourseOffering;
  dataset: IndexedDataset;
  state: UserState;
  pickedRows: readonly IndexedScheduleRow[];
  mainCampus: string;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  hideConflicts: boolean;
  hideEarlyEight: boolean;
  compactPeriodTextFn: (sessions: GroupedOfferRow["sessions"]) => string;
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
    compactPeriodTextFn,
  } = params;

  const id = courseIdentity(offering);
  const adminRowKey = `admin-${id}`;

  const currentPickedKey = state.selectedKeys.find((k) => {
    const off = dataset.offerMap.get(k);

    return off !== undefined && courseIdentity(off) === id;
  });

  const currentOffer =
    currentPickedKey === undefined ? null : (dataset.offerMap.get(currentPickedKey) ?? offering);

  const isSwapped = currentPickedKey !== undefined && currentPickedKey !== offering.offerKey;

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
    (r) => r.offerKey !== currentOffer?.offerKey && r.offerKey !== partnerCurrent?.offerKey
  );

  const baseSiblingGroups = groupByOffer(siblingItem, swapBasePicked, mainCampus, lockedSet);

  const enrichedSiblingGroups =
    paired === null
      ? baseSiblingGroups
      : baseSiblingGroups.map((g) =>
          enrichGroupWithPartner(g, dataset, paired, swapBasePicked, compactPeriodTextFn)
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

import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";
import { backupPrimaryId } from "@/domain/selector";

import type {
  BackupPickingContext,
  GroupedOfferRow,
  groupOffersByTeacher,
} from "../catalogHelpers";
import type { useCardMarks } from "../useCardMarks";

export type TeacherBucket = ReturnType<typeof groupOffersByTeacher>[number];

const DAY_LABELS = ["", "一", "二", "三", "四", "五", "六", "日"];

export const DAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export const getCardTitleRightPadClass = (showMarkButtons: boolean, hasReviewBadge: boolean) => {
  if (showMarkButtons) {
    return hasReviewBadge ? "pr-[68px]" : "pr-[54px]";
  }

  return hasReviewBadge ? "pr-9" : "pr-5";
};

export const collectDistinctOptions = (groups: readonly GroupedOfferRow[]) => {
  const options = new Set<string>();

  for (const group of groups) {
    if (group.option !== "") {
      options.add(group.option);
    }
  }

  return [...options].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
};

export const collectSortedWeekdays = (offers: readonly GroupedOfferRow[]) => {
  const days = new Set<number>();

  for (const offer of offers) {
    for (const session of offer.sessions) {
      if (session.weekday >= 1 && session.weekday <= 7) {
        days.add(session.weekday);
      }
    }
  }

  return [...days].sort((a, b) => a - b);
};

export const buildOfferTooltipText = (offer: GroupedOfferRow) => {
  const parts = new Set<string>();

  for (const session of offer.sessions) {
    if (session.place !== "") {
      parts.add(session.place);
    }
  }

  const label = offer.partnerLabel ?? "";

  if (offer.partnerTime !== undefined && offer.partnerTime !== "") {
    parts.add(`配套${label}：${offer.partnerTime}`);
  }

  if (offer.partnerConflicts !== undefined && offer.partnerConflicts.length > 0) {
    parts.add(`配套${label}冲突：${offer.partnerConflicts.join("、")}`);
  }

  return [...parts].join("；");
};

export const buildFullOfferPlace = (offer: GroupedOfferRow) => {
  const parts = new Set<string>();

  for (const session of offer.sessions) {
    if (session.place !== "") {
      parts.add(session.place);
    }
  }

  const label = offer.partnerLabel ?? "";

  if (offer.partnerTime !== undefined && offer.partnerTime !== "") {
    parts.add(`配套${label}：${offer.partnerTime}`);
  }

  if (offer.partnerConflicts !== undefined && offer.partnerConflicts.length > 0) {
    parts.add(`配套${label}与 ${offer.partnerConflicts.join("、")} 冲突`);
  }

  return [...parts].join("；");
};

export const getBucketTimeText = (
  bucket: TeacherBucket,
  activeOffer: GroupedOfferRow | null,
  bucketDays: readonly number[],
  hasTimedActive: boolean,
  compactPeriodTextFn: (sessions: GroupedOfferRow["sessions"]) => string
) => {
  if (activeOffer !== null) {
    return hasTimedActive ? compactPeriodTextFn(activeOffer.sessions) : "线上";
  }

  const dayPrefix =
    bucketDays.length > 0 && bucketDays.length <= 3
      ? `周${bucketDays.map((d) => DAY_LABELS[d]).join("/")} · `
      : "";

  let conflictSuffix = "";

  if (bucket.freeCount === 0) {
    conflictSuffix = " · 均冲突";
  } else if (bucket.freeCount < bucket.offers.length) {
    conflictSuffix = `(${bucket.freeCount}无冲突)`;
  }

  return `${dayPrefix}${bucket.offers.length}个时间${conflictSuffix}`;
};

export interface BucketCardState {
  isSingleOffer: boolean;
  singleOffer: GroupedOfferRow | null;
  activeOffer: GroupedOfferRow | null;
  isPicked: boolean;
  isOverflowBucket: boolean;
  isPickedOverflow: boolean;
  isFocused: boolean;
  isLocked: boolean;
  isPrimarySelf: boolean;
  isSingleBackedUp: boolean;
  isBackupFullBlocked: boolean;
  allConflict: boolean;
  isSingleBackupConflictBlocked: boolean;
  isSingleBackupAlreadyPicked: boolean;
  isSingleBackupDisabled: boolean;
  cardKey: string;
  isDismissed: boolean;
  isStarred: boolean;
  showCardActions: boolean;
}

export const computeBackupFlags = (params: {
  offerKey: string | null;
  isPicked: boolean;
  hasConflict: boolean;
  backupMode: BackupPickingContext | null;
}) => {
  const { offerKey, isPicked, hasConflict, backupMode } = params;

  if (backupMode === null || offerKey === null) {
    return {
      isPrimarySelf: false,
      isBackedUp: false,
      isFullBlocked: false,
      isConflictBlocked: false,
      isAlreadyPicked: false,
    };
  }

  const backupId = backupPrimaryId("course", offerKey);
  const isPrimarySelf = backupId === backupMode.primaryId;
  const isBackedUp = backupMode.existingBackupKeys.has(backupId);
  const canBlock = !isBackedUp && !isPrimarySelf;

  return {
    isPrimarySelf,
    isBackedUp,
    isFullBlocked: canBlock && backupMode.isFull,
    isConflictBlocked: canBlock && hasConflict,
    isAlreadyPicked: isPicked && !isPrimarySelf,
  };
};

const isDisabledByBackup = (
  isLocked: boolean,
  backupFlags: ReturnType<typeof computeBackupFlags>
) =>
  isLocked ||
  backupFlags.isPrimarySelf ||
  backupFlags.isAlreadyPicked ||
  backupFlags.isFullBlocked ||
  backupFlags.isConflictBlocked;

const computeBucketCoreFlags = (params: {
  bucket: TeacherBucket;
  effectiveTeacherBucket: TeacherBucket | null;
  swapOnly: boolean;
  lockedSet: ReadonlySet<string>;
}) => {
  const { bucket, effectiveTeacherBucket, swapOnly, lockedSet } = params;
  const isSingleOffer = bucket.offers.length === 1;
  const singleOffer = isSingleOffer ? (bucket.offers.at(0) ?? null) : null;
  const activeOffer = bucket.pickedOffer ?? singleOffer;
  const isPicked = bucket.pickedOffer !== null;

  const isOverflowBucket = singleOffer === null ? bucket.allOverflow : singleOffer.isOverflow;

  const isPickedOverflow = bucket.pickedOffer?.isOverflow ?? false;
  const isFocused = effectiveTeacherBucket?.bucketKey === bucket.bucketKey;

  const isLocked = !swapOnly && singleOffer !== null && lockedSet.has(singleOffer.offerKey);

  return {
    isSingleOffer,
    singleOffer,
    activeOffer,
    isPicked,
    isOverflowBucket,
    isPickedOverflow,
    isFocused,
    isLocked,
    allConflict: !isPicked && bucket.freeCount === 0,
  };
};

export const computeBucketCardState = (params: {
  bucket: TeacherBucket;
  itemId: string;
  effectiveTeacherBucket: TeacherBucket | null;
  swapOnly: boolean;
  lockedSet: ReadonlySet<string>;
  backupMode: BackupPickingContext | null;
  cardMarks: ReturnType<typeof useCardMarks>;
}) => {
  const { bucket, itemId, effectiveTeacherBucket, swapOnly, lockedSet, backupMode, cardMarks } =
    params;

  const core = computeBucketCoreFlags({
    bucket,
    effectiveTeacherBucket,
    swapOnly,
    lockedSet,
  });

  const backupFlags = computeBackupFlags({
    offerKey: core.singleOffer?.offerKey ?? null,
    isPicked: core.isPicked,
    hasConflict: core.allConflict,
    backupMode,
  });

  const cardKey = `${itemId}|${bucket.bucketKey}`;
  const isInteractiveUnpicked = !core.isPicked && !core.isLocked;

  return {
    ...core,
    isPrimarySelf: backupFlags.isPrimarySelf,
    isSingleBackedUp: backupFlags.isBackedUp,
    isBackupFullBlocked: backupFlags.isFullBlocked,
    isSingleBackupConflictBlocked: backupFlags.isConflictBlocked,
    isSingleBackupAlreadyPicked: backupFlags.isAlreadyPicked,
    isSingleBackupDisabled: isDisabledByBackup(core.isLocked, backupFlags),
    cardKey,
    isDismissed: isInteractiveUnpicked && cardMarks.dismissedCards.has(cardKey),
    isStarred: isInteractiveUnpicked && cardMarks.starredCards.has(cardKey),
    showCardActions: isInteractiveUnpicked && backupMode === null,
  } satisfies BucketCardState;
};

export const getBucketCardTitle = (state: BucketCardState, tooltipText: string) => {
  if (state.isSingleBackupConflictBlocked) {
    return `与课表内其他主选课冲突：${state.singleOffer?.conflicts.join("、")}`;
  }

  if (state.isSingleBackupAlreadyPicked) {
    return "已在当前主课表中";
  }

  if (state.isBackupFullBlocked) {
    return `每门课最多设 ${MAX_BACKUPS_PER_COURSE} 个备选`;
  }

  if (state.isPrimarySelf) {
    return "当前主选教学班";
  }

  return tooltipText === "" ? undefined : tooltipText;
};

export const getBucketCardToneClass = (state: BucketCardState) => {
  if (state.isSingleBackedUp) {
    return "border-amber-500 bg-amber-500 text-white shadow-2xs";
  }

  if (state.isPicked) {
    return state.isPickedOverflow
      ? "border-orange-500 bg-orange-500 text-white shadow-2xs"
      : "border-brand bg-brand text-white shadow-2xs";
  }

  if (state.isDismissed) {
    return "border-line/70 bg-subtle/40 text-muted hover:border-line-strong";
  }

  if (state.isFocused) {
    return "border-brand bg-brand-soft/80 text-ink ring-brand ring-1";
  }

  if (state.isStarred) {
    return "text-ink border-amber-300/90 bg-amber-50/45 hover:border-amber-400";
  }

  if (state.allConflict) {
    return "border-danger-border/80 bg-danger-soft/30 text-ink hover:border-danger hover:bg-danger-soft/55";
  }

  if (state.isOverflowBucket) {
    return "text-ink border-orange-300 bg-orange-50/55 hover:border-orange-500 hover:bg-orange-50";
  }

  return "border-line bg-surface text-ink hover:border-brand hover:bg-brand-soft/45";
};

export const getBucketTimeToneClass = (state: BucketCardState, hasTimedActive: boolean) => {
  if (state.isSingleBackedUp || state.isPicked) {
    return "text-white/95";
  }

  if (state.isDismissed) {
    return "text-muted";
  }

  if (state.allConflict) {
    return "text-danger/90";
  }

  if (hasTimedActive || !state.isSingleOffer) {
    return "text-brand font-medium";
  }

  return "text-muted";
};

export const getBucketConflictTip = (singleOffer: GroupedOfferRow | null) => {
  if (singleOffer?.partnerConflicts !== undefined && singleOffer.partnerConflicts.length > 0) {
    return `配套${singleOffer.partnerLabel ?? ""}与《${singleOffer.partnerConflicts.join("》《")}》冲突`;
  }

  if (singleOffer !== null && singleOffer.conflicts.length > 0) {
    return `与《${singleOffer.conflicts.join("》《")}》时间冲突`;
  }

  return "时间冲突";
};

export const resolveEffectiveTeacherBucket = (
  teacherBuckets: readonly TeacherBucket[],
  focusedTeacherKey: string | null
) => {
  const [singleBucket] = teacherBuckets;

  if (teacherBuckets.length === 1 && singleBucket !== undefined && singleBucket.offers.length > 1) {
    return singleBucket;
  }

  if (focusedTeacherKey !== null) {
    return (
      teacherBuckets.find((b) => b.bucketKey === focusedTeacherKey && b.offers.length > 1) ?? null
    );
  }

  return null;
};

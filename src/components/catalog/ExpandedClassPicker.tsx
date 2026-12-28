import { Check, ChevronDown, RotateCcw, Star, X } from "lucide-react";

import type { WorkflowTab } from "@/domain/candidates";
import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";
import { courseIdentity } from "@/domain/courseMeta";
import { backupPrimaryId } from "@/domain/selector";
import type { CandidateItem } from "@/domain/types";

import { QuickTip } from "../ui/tooltip";
import {
  compactPeriodText,
  groupOffersByTeacher,
  shortPlace,
} from "./catalogHelpers";
import type {
  BackupPickingContext,
  GroupedOfferRow,
  TimetablePreview,
} from "./catalogHelpers";
import type { useCardMarks } from "./useCardMarks";

type TeacherBucket = ReturnType<typeof groupOffersByTeacher>[number];

const DAY_LABELS = ["", "一", "二", "三", "四", "五", "六", "日"];

const DAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

const collectDistinctOptions = (groups: readonly GroupedOfferRow[]) => {
  const options = new Set<string>();

  for (const group of groups) {
    if (group.option !== "") {
      options.add(group.option);
    }
  }

  return [...options].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
};

const collectSortedWeekdays = (offers: readonly GroupedOfferRow[]) => {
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

const buildOfferTooltipText = (offer: GroupedOfferRow) => {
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

  if (
    offer.partnerConflicts !== undefined &&
    offer.partnerConflicts.length > 0
  ) {
    parts.add(`配套${label}冲突：${offer.partnerConflicts.join("、")}`);
  }

  return [...parts].join("；");
};

const buildFullOfferPlace = (offer: GroupedOfferRow) => {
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

  if (
    offer.partnerConflicts !== undefined &&
    offer.partnerConflicts.length > 0
  ) {
    parts.add(`配套${label}与 ${offer.partnerConflicts.join("、")} 冲突`);
  }

  return [...parts].join("；");
};

const getBucketTimeText = (
  bucket: TeacherBucket,
  activeOffer: GroupedOfferRow | null,
  bucketDays: readonly number[],
  hasTimedActive: boolean
) => {
  if (activeOffer !== null) {
    return hasTimedActive ? compactPeriodText(activeOffer.sessions) : "线上";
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

interface CardActionButtonsProps {
  isStarred: boolean;
  isDismissed: boolean;
  topClass: string;
  onToggleStar: () => void;
  onToggleDismiss: () => void;
}

const CardActionButtons = ({
  isStarred,
  isDismissed,
  topClass,
  onToggleStar,
  onToggleDismiss,
}: CardActionButtonsProps) => (
  <div
    className={`absolute right-1.5 ${topClass} z-10 flex items-center gap-0.5`}
  >
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggleStar();
      }}
      title={isStarred ? "取消星标置顶" : "星标置顶"}
      aria-label={isStarred ? "取消星标置顶" : "星标置顶"}
      className={`grid h-4 w-4 cursor-pointer place-items-center rounded transition ${
        isStarred
          ? "text-amber-500 hover:bg-amber-100/70"
          : "text-muted/35 hover:bg-subtle hover:text-amber-500"
      }`}
    >
      <Star className={`h-3 w-3 ${isStarred ? "fill-amber-400" : ""}`} />
    </button>
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggleDismiss();
      }}
      title={isDismissed ? "恢复显示" : "排除（移到末尾）"}
      aria-label={isDismissed ? "恢复显示" : "排除（移到末尾）"}
      className={`grid h-4 w-4 cursor-pointer place-items-center rounded transition ${
        isDismissed
          ? "text-muted hover:bg-surface hover:text-ink"
          : "text-muted/45 hover:bg-subtle hover:text-danger"
      }`}
    >
      {isDismissed ? (
        <RotateCcw className="h-3 w-3" />
      ) : (
        <X className="h-3 w-3" />
      )}
    </button>
  </div>
);

interface BucketCardState {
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

const computeBackupFlags = (params: {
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

  const isOverflowBucket =
    singleOffer === null ? bucket.allOverflow : singleOffer.isOverflow;

  const isPickedOverflow = bucket.pickedOffer?.isOverflow ?? false;
  const isFocused = effectiveTeacherBucket?.bucketKey === bucket.bucketKey;

  const isLocked =
    !swapOnly && singleOffer !== null && lockedSet.has(singleOffer.offerKey);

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

const computeBucketCardState = (params: {
  bucket: TeacherBucket;
  itemId: string;
  effectiveTeacherBucket: TeacherBucket | null;
  swapOnly: boolean;
  lockedSet: ReadonlySet<string>;
  backupMode: BackupPickingContext | null;
  cardMarks: ReturnType<typeof useCardMarks>;
}) => {
  const {
    bucket,
    itemId,
    effectiveTeacherBucket,
    swapOnly,
    lockedSet,
    backupMode,
    cardMarks,
  } = params;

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

const getBucketCardTitle = (state: BucketCardState, tooltipText: string) => {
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

const getBucketCardToneClass = (state: BucketCardState) => {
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

const getBucketTimeToneClass = (
  state: BucketCardState,
  hasTimedActive: boolean
) => {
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

const getBucketConflictTip = (singleOffer: GroupedOfferRow | null) => {
  if (
    singleOffer?.partnerConflicts !== undefined &&
    singleOffer.partnerConflicts.length > 0
  ) {
    return `配套${singleOffer.partnerLabel ?? ""}与《${singleOffer.partnerConflicts.join("》《")}》冲突`;
  }

  if (singleOffer !== null && singleOffer.conflicts.length > 0) {
    return `与《${singleOffer.conflicts.join("》《")}》时间冲突`;
  }

  return "时间冲突";
};

const BucketCornerBadge = ({
  state,
  activeTab,
}: {
  state: BucketCardState;
  activeTab: WorkflowTab;
}) => {
  if (state.isSingleBackedUp) {
    return <span className="shrink-0 text-[10px] font-bold">备选</span>;
  }

  if (state.isPicked) {
    return <Check className="h-3.5 w-3.5 shrink-0" />;
  }

  if (!state.isSingleOffer) {
    return (
      <ChevronDown
        className={`text-muted h-3.5 w-3.5 shrink-0 transition ${
          state.isFocused ? "text-brand rotate-180" : ""
        }`}
      />
    );
  }

  if (state.allConflict) {
    const onlyPartnerConflict =
      state.singleOffer !== null &&
      state.singleOffer.conflicts.length === 0 &&
      state.singleOffer.partnerConflicts !== undefined &&
      state.singleOffer.partnerConflicts.length > 0;

    return (
      <QuickTip content={getBucketConflictTip(state.singleOffer)}>
        <span className="text-danger shrink-0 text-[10px] font-semibold">
          {onlyPartnerConflict
            ? `${state.singleOffer?.partnerLabel ?? "配套"}撞`
            : "撞课"}
        </span>
      </QuickTip>
    );
  }

  if (state.singleOffer?.isCrossCampus === true && activeTab !== "online") {
    return (
      <span className="text-warn shrink-0 text-[10px] font-medium">跨区</span>
    );
  }

  return null;
};

interface OptionFilterBarProps {
  distinctOptions: readonly string[];
  totalBuckets: number;
  sportFilter: string;
  dismissedInCourseCount: number;
  coursePrefix: string;
  onSetSportFilter: (sport: string) => void;
  onRestoreAll: (prefix: string) => void;
}

const OptionFilterBar = ({
  distinctOptions,
  totalBuckets,
  sportFilter,
  dismissedInCourseCount,
  coursePrefix,
  onSetSportFilter,
  onRestoreAll,
}: OptionFilterBarProps) => (
  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
    <div className="flex flex-wrap items-center gap-1">
      {distinctOptions.length > 1 ? (
        <>
          <button
            type="button"
            onClick={() => {
              onSetSportFilter("");
            }}
            className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition ${
              sportFilter === ""
                ? "bg-brand text-white"
                : "border-line bg-surface text-muted hover:text-ink border"
            }`}
          >
            全部 ({totalBuckets})
          </button>
          {distinctOptions.map((optName) => (
            <button
              key={optName}
              type="button"
              onClick={() => {
                onSetSportFilter(sportFilter === optName ? "" : optName);
              }}
              className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition ${
                sportFilter === optName
                  ? "bg-brand text-white"
                  : "border-line bg-surface text-ink hover:border-brand/60 border"
              }`}
            >
              {optName}
            </button>
          ))}
        </>
      ) : null}
    </div>

    {dismissedInCourseCount > 0 ? (
      <button
        type="button"
        onClick={() => {
          onRestoreAll(coursePrefix);
        }}
        className="border-line bg-surface text-muted hover:border-brand hover:text-brand inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition"
      >
        <RotateCcw className="h-3 w-3" />
        <span>已排除 {dismissedInCourseCount} · 全部恢复</span>
      </button>
    ) : null}
  </div>
);

interface TeacherBucketCardProps {
  bucket: TeacherBucket;
  item: CandidateItem;
  itemId: string;
  activeTab: WorkflowTab;
  swapOnly: boolean;
  allowCross: boolean;
  lockedSet: ReadonlySet<string>;
  excludeOfferKeys: readonly string[] | undefined;
  backupMode: BackupPickingContext | null;
  effectiveTeacherBucket: TeacherBucket | null;
  focusedTeacherKey: string | null;
  cardMarks: ReturnType<typeof useCardMarks>;
  onSetFocusedTeacherKey: (key: string | null) => void;
  onSetTeacherDayFilter: (day: number) => void;
  onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const TeacherBucketCard = ({
  bucket,
  item,
  itemId,
  activeTab,
  swapOnly,
  allowCross,
  lockedSet,
  excludeOfferKeys,
  backupMode,
  effectiveTeacherBucket,
  focusedTeacherKey,
  cardMarks,
  onSetFocusedTeacherKey,
  onSetTeacherDayFilter,
  onSelectKey,
  onRemoveKey,
  onSelectAdminPartner,
  onHoverPreview,
}: TeacherBucketCardProps) => {
  const cardState = computeBucketCardState({
    bucket,
    itemId,
    effectiveTeacherBucket,
    swapOnly,
    lockedSet,
    backupMode,
    cardMarks,
  });

  const bucketDays = collectSortedWeekdays(bucket.offers);

  const hasTimedActive =
    cardState.activeOffer !== null &&
    cardState.activeOffer.sessions.some((s) => s.weekday > 0);

  const timeText = getBucketTimeText(
    bucket,
    cardState.activeOffer,
    bucketDays,
    hasTimedActive
  );

  const placeText =
    cardState.activeOffer !== null && timeText.length <= 16
      ? shortPlace(cardState.activeOffer.sessions)
      : "";

  const tooltipText =
    cardState.activeOffer === null
      ? `${bucket.teacher} 共 ${bucket.offers.length} 个时间段，点击筛选`
      : buildOfferTooltipText(cardState.activeOffer);

  const handleClick = () => {
    if (cardState.isSingleBackupDisabled) {
      return;
    }

    if (cardState.isSingleOffer && cardState.singleOffer !== null) {
      const offer = cardState.singleOffer;
      onHoverPreview(null);

      if (backupMode !== null) {
        backupMode.onToggleBackup({ kind: "course", key: offer.offerKey });

        return;
      }

      if (swapOnly) {
        if (!cardState.isPicked) {
          cardMarks.clearDismissCard(cardState.cardKey);
          onSelectAdminPartner(offer.offerKey, offer.sessions.at(0)?.rowId);
        }

        return;
      }

      if (cardState.isPicked) {
        onRemoveKey(offer.offerKey);

        return;
      }

      cardMarks.clearDismissCard(cardState.cardKey);
      onSelectKey(
        offer.offerKey,
        offer.sessions.at(0)?.rowId,
        allowCross || offer.isOverflow
      );

      return;
    }

    onSetFocusedTeacherKey(cardState.isFocused ? null : bucket.bucketKey);
    onSetTeacherDayFilter(0);
  };

  return (
    <div
      className={`relative rounded-lg transition ${
        cardState.isDismissed ? "opacity-45 hover:opacity-80" : ""
      }`}
    >
      <button
        type="button"
        disabled={cardState.isSingleBackupDisabled}
        title={getBucketCardTitle(cardState, tooltipText)}
        onMouseEnter={() => {
          const previewSessions = bucket.offers.flatMap((o) => o.sessions);

          if (previewSessions.some((s) => s.weekday > 0)) {
            onHoverPreview({
              code: item.code,
              courseName: item.name,
              block: item.block,
              name:
                bucket.option === ""
                  ? item.name
                  : `${item.name} · ${bucket.option}`,
              teacher: bucket.teacher,
              sessions: previewSessions,
              excludeOfferKeys,
              strictConflict: backupMode !== null,
            });
          }
        }}
        onMouseLeave={() => {
          onHoverPreview(null);
        }}
        onClick={handleClick}
        className={`flex h-full w-full flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors duration-75 ${
          cardState.isSingleBackupDisabled
            ? "cursor-default opacity-70"
            : "cursor-pointer"
        } ${getBucketCardToneClass(cardState)}`}
      >
        <div
          className={`flex items-center justify-between gap-1.5 ${
            cardState.showCardActions ? "pr-9" : ""
          }`}
        >
          {bucket.option === "" ? (
            <div className="flex min-w-0 items-center gap-1">
              <span className="truncate leading-tight font-bold">
                {bucket.teacher}
              </span>
              {cardState.isOverflowBucket ? (
                <span
                  className={`shrink-0 rounded px-1 py-px text-[9px] font-semibold ${
                    cardState.isPicked || cardState.isSingleBackedUp
                      ? "bg-white/20 text-white"
                      : "bg-orange-100 text-orange-700"
                  }`}
                >
                  捡漏
                </span>
              ) : null}
            </div>
          ) : (
            <div className="flex min-w-0 items-baseline gap-1.5">
              <span className="truncate leading-tight font-bold">
                {bucket.option}
              </span>
              <span
                className={`shrink-0 text-[11px] leading-tight font-medium ${
                  cardState.isPicked ? "text-white/85" : "text-muted"
                }`}
              >
                {bucket.teacher}
              </span>
            </div>
          )}
          <BucketCornerBadge state={cardState} activeTab={activeTab} />
        </div>

        <div
          className={`flex items-center justify-between gap-1.5 text-[11px] leading-tight tabular-nums ${getBucketTimeToneClass(
            cardState,
            hasTimedActive
          )}`}
        >
          <span className={placeText === "" ? "truncate" : "shrink-0"}>
            {timeText}
          </span>
          {placeText === "" ? null : (
            <span
              className={`truncate text-right text-[10px] font-normal ${
                cardState.isSingleBackedUp || cardState.isPicked
                  ? "text-white/75"
                  : "text-muted"
              }`}
            >
              {placeText}
            </span>
          )}
        </div>
      </button>

      {cardState.showCardActions ? (
        <CardActionButtons
          isStarred={cardState.isStarred}
          isDismissed={cardState.isDismissed}
          topClass="top-1.5"
          onToggleStar={() => {
            onHoverPreview(null);
            cardMarks.toggleStarCard(cardState.cardKey);
          }}
          onToggleDismiss={() => {
            onHoverPreview(null);

            if (
              !cardState.isDismissed &&
              focusedTeacherKey === bucket.bucketKey
            ) {
              onSetFocusedTeacherKey(null);
            }

            cardMarks.toggleDismissCard(cardState.cardKey);
          }}
        />
      ) : null}
    </div>
  );
};

interface OfferCardState {
  isPicked: boolean;
  hasSelfConflict: boolean;
  hasPartnerConflict: boolean;
  hasConflict: boolean;
  offerCardKey: string;
  isDismissed: boolean;
  isStarred: boolean;
  isOfferPrimarySelf: boolean;
  isOfferBackedUp: boolean;
  isOfferFullBlocked: boolean;
  isOfferConflictBlocked: boolean;
  isOfferAlreadyPicked: boolean;
  isOfferDisabled: boolean;
}

const computeOfferCardState = (
  offer: GroupedOfferRow,
  itemId: string,
  selectedKeySet: ReadonlySet<string>,
  backupMode: BackupPickingContext | null,
  cardMarks: ReturnType<typeof useCardMarks>
) => {
  const isPicked = selectedKeySet.has(offer.offerKey);
  const hasSelfConflict = offer.conflicts.length > 0;

  const hasPartnerConflict =
    offer.partnerConflicts !== undefined && offer.partnerConflicts.length > 0;

  const hasConflict = !isPicked && (hasSelfConflict || hasPartnerConflict);
  const offerCardKey = `${itemId}|offer|${offer.offerKey}`;
  const isDismissed = !isPicked && cardMarks.dismissedCards.has(offerCardKey);
  const isStarred = !isPicked && cardMarks.starredCards.has(offerCardKey);

  const backupFlags = computeBackupFlags({
    offerKey: offer.offerKey,
    isPicked,
    hasConflict,
    backupMode,
  });

  const isOfferDisabled =
    backupFlags.isPrimarySelf ||
    backupFlags.isAlreadyPicked ||
    backupFlags.isFullBlocked ||
    backupFlags.isConflictBlocked;

  return {
    isPicked,
    hasSelfConflict,
    hasPartnerConflict,
    hasConflict,
    offerCardKey,
    isDismissed,
    isStarred,
    isOfferPrimarySelf: backupFlags.isPrimarySelf,
    isOfferBackedUp: backupFlags.isBackedUp,
    isOfferFullBlocked: backupFlags.isFullBlocked,
    isOfferConflictBlocked: backupFlags.isConflictBlocked,
    isOfferAlreadyPicked: backupFlags.isAlreadyPicked,
    isOfferDisabled,
  } satisfies OfferCardState;
};

const getOfferCardTitle = (
  state: OfferCardState,
  offer: GroupedOfferRow,
  fullPlace: string
) => {
  if (state.isOfferConflictBlocked) {
    return `与课表内其他主选课冲突：${offer.conflicts.join("、")}`;
  }

  if (state.isOfferAlreadyPicked) {
    return "已在当前主课表中";
  }

  if (state.isOfferFullBlocked) {
    return `每门课最多设 ${MAX_BACKUPS_PER_COURSE} 个备选`;
  }

  if (state.isOfferPrimarySelf) {
    return "当前主选教学班";
  }

  return fullPlace === "" ? undefined : fullPlace;
};

const getOfferCardToneClass = (
  state: OfferCardState,
  offer: GroupedOfferRow
) => {
  if (state.isOfferBackedUp) {
    return "border-amber-500 bg-amber-500 text-white";
  }

  if (state.isPicked) {
    return offer.isOverflow
      ? "border-orange-500 bg-orange-500 text-white"
      : "border-brand bg-brand text-white";
  }

  if (state.isDismissed) {
    return "border-line/70 bg-subtle/40 text-muted hover:border-line-strong";
  }

  if (state.isStarred) {
    return "text-ink border-amber-300/90 bg-amber-50/45 hover:border-amber-400";
  }

  if (state.hasConflict) {
    return "border-danger-border bg-danger-soft/35 text-ink hover:border-danger";
  }

  if (offer.isOverflow) {
    return "text-ink border-orange-300 bg-orange-50/55 hover:border-orange-500 hover:bg-orange-50";
  }

  return "border-line bg-subtle/50 text-ink hover:border-brand hover:bg-brand-soft/45";
};

const getOfferTimeToneClass = (
  state: OfferCardState,
  offer: GroupedOfferRow
) => {
  if (state.isOfferBackedUp || state.isPicked) {
    return "text-white";
  }

  if (state.isDismissed) {
    return "text-muted";
  }

  return offer.isOverflow ? "text-orange-700" : "text-brand";
};

const OfferCornerBadge = ({
  state,
  offer,
}: {
  state: OfferCardState;
  offer: GroupedOfferRow;
}) => {
  if (state.isOfferBackedUp) {
    return <span className="shrink-0 text-[10px] font-bold">备选</span>;
  }

  if (state.isPicked) {
    return <Check className="h-3.5 w-3.5 shrink-0" />;
  }

  if (state.hasConflict) {
    const tipText = state.hasSelfConflict
      ? `与《${offer.conflicts.join("》《")}》时间冲突`
      : `配套${offer.partnerLabel ?? ""}与《${(offer.partnerConflicts ?? []).join("》《")}》冲突`;

    return (
      <QuickTip content={tipText}>
        <span className="text-danger shrink-0 text-[10px] font-semibold">
          {!state.hasSelfConflict && state.hasPartnerConflict
            ? `${offer.partnerLabel ?? "配套"}撞`
            : "撞课"}
        </span>
      </QuickTip>
    );
  }

  return null;
};

interface ExpandedOfferCardProps {
  offer: GroupedOfferRow;
  item: CandidateItem;
  itemId: string;
  swapOnly: boolean;
  allowCross: boolean;
  selectedKeySet: ReadonlySet<string>;
  excludeOfferKeys: readonly string[] | undefined;
  backupMode: BackupPickingContext | null;
  cardMarks: ReturnType<typeof useCardMarks>;
  onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const ExpandedOfferCard = ({
  offer,
  item,
  itemId,
  swapOnly,
  allowCross,
  selectedKeySet,
  excludeOfferKeys,
  backupMode,
  cardMarks,
  onSelectKey,
  onRemoveKey,
  onSelectAdminPartner,
  onHoverPreview,
}: ExpandedOfferCardProps) => {
  const cardState = computeOfferCardState(
    offer,
    itemId,
    selectedKeySet,
    backupMode,
    cardMarks
  );

  const placeShort = shortPlace(offer.sessions);
  const fullPlace = buildFullOfferPlace(offer);

  const handleClick = () => {
    if (cardState.isOfferDisabled) {
      return;
    }

    onHoverPreview(null);

    if (backupMode !== null) {
      backupMode.onToggleBackup({ kind: "course", key: offer.offerKey });

      return;
    }

    if (swapOnly) {
      if (!cardState.isPicked) {
        cardMarks.clearDismissCard(cardState.offerCardKey);
        onSelectAdminPartner(offer.offerKey, offer.sessions.at(0)?.rowId);
      }

      return;
    }

    if (cardState.isPicked) {
      onRemoveKey(offer.offerKey);

      return;
    }

    cardMarks.clearDismissCard(cardState.offerCardKey);
    onSelectKey(
      offer.offerKey,
      offer.sessions.at(0)?.rowId,
      allowCross || offer.isOverflow
    );
  };

  return (
    <div
      className={`relative rounded-lg transition ${
        cardState.isDismissed ? "opacity-45 hover:opacity-80" : ""
      }`}
    >
      <button
        type="button"
        disabled={cardState.isOfferDisabled}
        title={getOfferCardTitle(cardState, offer, fullPlace)}
        onMouseEnter={() => {
          if (offer.sessions.some((s) => s.weekday > 0)) {
            onHoverPreview({
              code: item.code,
              courseName: item.name,
              block: item.block,
              name:
                offer.option === ""
                  ? item.name
                  : `${item.name} · ${offer.option}`,
              teacher: offer.teacher,
              sessions: offer.sessions,
              excludeOfferKeys,
              strictConflict: backupMode !== null,
            });
          }
        }}
        onMouseLeave={() => {
          onHoverPreview(null);
        }}
        onClick={handleClick}
        className={`flex h-full w-full flex-col justify-between gap-0.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors duration-75 ${
          cardState.isOfferDisabled
            ? "cursor-default opacity-70"
            : "cursor-pointer"
        } ${getOfferCardToneClass(cardState, offer)}`}
      >
        <div
          className={`flex items-center justify-between gap-1 ${
            !cardState.isPicked && backupMode === null ? "pr-9" : ""
          }`}
        >
          <div className="flex min-w-0 items-center gap-1">
            <span
              className={`truncate font-semibold tabular-nums ${getOfferTimeToneClass(
                cardState,
                offer
              )}`}
            >
              {compactPeriodText(offer.sessions)}
            </span>
            {offer.isOverflow ? (
              <span
                className={`shrink-0 rounded px-1 py-px text-[9px] font-semibold ${
                  cardState.isPicked || cardState.isOfferBackedUp
                    ? "bg-white/20 text-white"
                    : "bg-orange-100 text-orange-700"
                }`}
              >
                捡漏
              </span>
            ) : null}
          </div>
          <OfferCornerBadge state={cardState} offer={offer} />
        </div>
        <div
          className={`truncate text-[10px] ${
            cardState.isOfferBackedUp || cardState.isPicked
              ? "text-white/85"
              : "text-muted"
          }`}
        >
          {placeShort || offer.campus || "—"}
        </div>
      </button>

      {!cardState.isPicked && backupMode === null ? (
        <CardActionButtons
          isStarred={cardState.isStarred}
          isDismissed={cardState.isDismissed}
          topClass="top-1"
          onToggleStar={() => {
            onHoverPreview(null);
            cardMarks.toggleStarCard(cardState.offerCardKey);
          }}
          onToggleDismiss={() => {
            onHoverPreview(null);
            cardMarks.toggleDismissCard(cardState.offerCardKey);
          }}
        />
      ) : null}
    </div>
  );
};

interface ExpandedTeacherPanelProps {
  bucket: TeacherBucket;
  item: CandidateItem;
  itemId: string;
  swapOnly: boolean;
  allowCross: boolean;
  selectedKeySet: ReadonlySet<string>;
  excludeOfferKeys: readonly string[] | undefined;
  backupMode: BackupPickingContext | null;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
  onSetTeacherDayFilter: (day: number) => void;
  onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const ExpandedTeacherPanel = ({
  bucket,
  item,
  itemId,
  swapOnly,
  allowCross,
  selectedKeySet,
  excludeOfferKeys,
  backupMode,
  teacherDayFilter,
  cardMarks,
  onSetTeacherDayFilter,
  onSelectKey,
  onRemoveKey,
  onSelectAdminPartner,
  onHoverPreview,
}: ExpandedTeacherPanelProps) => {
  const daysInBucket = collectSortedWeekdays(bucket.offers);

  const baseFilteredOffers =
    teacherDayFilter === 0
      ? bucket.offers
      : bucket.offers.filter((o) =>
          o.sessions.some((s) => s.weekday === teacherDayFilter)
        );

  const filteredOffers = [...baseFilteredOffers].sort((a, b) => {
    const aRank = cardMarks.cardRank(
      `${itemId}|offer|${a.offerKey}`,
      selectedKeySet.has(a.offerKey)
    );

    const bRank = cardMarks.cardRank(
      `${itemId}|offer|${b.offerKey}`,
      selectedKeySet.has(b.offerKey)
    );

    return aRank - bRank;
  });

  return (
    <div className="border-brand-border bg-surface space-y-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-ink flex items-center gap-1.5 font-semibold">
          <span>{bucket.teacher}</span>
          {bucket.option === "" ? null : (
            <span className="bg-brand-soft text-brand rounded px-1.5 py-px text-[11px]">
              {bucket.option}
            </span>
          )}
          <span className="text-muted font-normal tabular-nums">
            · {filteredOffers.length} 个时间段
          </span>
        </div>

        {daysInBucket.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onSetTeacherDayFilter(0);
              }}
              className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium ${
                teacherDayFilter === 0
                  ? "bg-brand text-white"
                  : "bg-subtle text-muted hover:text-ink"
              }`}
            >
              全部
            </button>
            {daysInBucket.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  onSetTeacherDayFilter(d);
                }}
                className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  teacherDayFilter === d
                    ? "bg-brand text-white"
                    : "bg-subtle text-muted hover:text-ink"
                }`}
              >
                {DAY_NAMES[d]}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {filteredOffers.map((offer) => (
          <ExpandedOfferCard
            key={offer.offerKey}
            offer={offer}
            item={item}
            itemId={itemId}
            swapOnly={swapOnly}
            allowCross={allowCross}
            selectedKeySet={selectedKeySet}
            excludeOfferKeys={excludeOfferKeys}
            backupMode={backupMode}
            cardMarks={cardMarks}
            onSelectKey={onSelectKey}
            onRemoveKey={onRemoveKey}
            onSelectAdminPartner={onSelectAdminPartner}
            onHoverPreview={onHoverPreview}
          />
        ))}
      </div>
    </div>
  );
};

interface ExpandedClassPickerProps {
  item: CandidateItem;
  visibleGroups: GroupedOfferRow[];
  activeTab: WorkflowTab;
  selectedKeySet: ReadonlySet<string>;
  lockedSet: ReadonlySet<string>;
  swapOnly?: boolean;
  allowCrossScope?: boolean;
  excludeOfferKeys?: readonly string[];
  backupMode?: BackupPickingContext | null;
  focusedTeacherKey: string | null;
  sportFilter: string;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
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
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const resolveEffectiveTeacherBucket = (
  teacherBuckets: readonly TeacherBucket[],
  focusedTeacherKey: string | null
) => {
  const [singleBucket] = teacherBuckets;

  if (
    teacherBuckets.length === 1 &&
    singleBucket !== undefined &&
    singleBucket.offers.length > 1
  ) {
    return singleBucket;
  }

  if (focusedTeacherKey !== null) {
    return (
      teacherBuckets.find(
        (b) => b.bucketKey === focusedTeacherKey && b.offers.length > 1
      ) ?? null
    );
  }

  return null;
};

export const ExpandedClassPicker = ({
  item,
  visibleGroups,
  activeTab,
  selectedKeySet,
  lockedSet,
  swapOnly = false,
  allowCrossScope = false,
  excludeOfferKeys,
  backupMode = null,
  focusedTeacherKey,
  sportFilter,
  teacherDayFilter,
  cardMarks,
  onSetFocusedTeacherKey,
  onSetSportFilter,
  onSetTeacherDayFilter,
  onSelectKey,
  onRemoveKey,
  onSelectAdminPartner,
  onHoverPreview,
}: ExpandedClassPickerProps) => {
  const allowCross = allowCrossScope || activeTab === "retake";
  const teacherBuckets = groupOffersByTeacher(visibleGroups, selectedKeySet);
  const distinctOptions = collectDistinctOptions(visibleGroups);

  const effectiveTeacherBucket = resolveEffectiveTeacherBucket(
    teacherBuckets,
    focusedTeacherKey
  );

  const itemId = courseIdentity(item);
  const coursePrefix = `${itemId}|`;

  const baseBuckets =
    sportFilter !== "" && distinctOptions.length > 0
      ? teacherBuckets.filter((b) => b.option === sportFilter)
      : teacherBuckets;

  const displayedBuckets = [...baseBuckets].sort((a, b) => {
    const aRank = cardMarks.cardRank(
      `${itemId}|${a.bucketKey}`,
      a.pickedOffer !== null
    );

    const bRank = cardMarks.cardRank(
      `${itemId}|${b.bucketKey}`,
      b.pickedOffer !== null
    );

    return aRank - bRank;
  });

  const dismissedInCourseCount = [...cardMarks.dismissedCards].filter((k) =>
    k.startsWith(coursePrefix)
  ).length;

  if (teacherBuckets.length === 0) {
    return (
      <div className="border-line/60 bg-subtle/45 text-muted border-t px-4 py-3 text-xs">
        当前筛选条件下无可选同类班（可取消勾选“只看无冲突”或“不看早八”查看全部）
      </div>
    );
  }

  const hideBucketGrid =
    teacherBuckets.length === 1 && effectiveTeacherBucket !== null;

  const handleRestoreAll = (prefix: string) => {
    cardMarks.restoreAllDismissedInCourse(prefix);
  };

  return (
    <div className="border-line/60 bg-subtle/45 space-y-2.5 border-t px-4 py-3">
      {distinctOptions.length > 1 || dismissedInCourseCount > 0 ? (
        <OptionFilterBar
          distinctOptions={distinctOptions}
          totalBuckets={teacherBuckets.length}
          sportFilter={sportFilter}
          dismissedInCourseCount={dismissedInCourseCount}
          coursePrefix={coursePrefix}
          onSetSportFilter={onSetSportFilter}
          onRestoreAll={handleRestoreAll}
        />
      ) : null}

      {hideBucketGrid ? null : (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
          {displayedBuckets.map((bucket) => (
            <TeacherBucketCard
              key={bucket.bucketKey}
              bucket={bucket}
              item={item}
              itemId={itemId}
              activeTab={activeTab}
              swapOnly={swapOnly}
              allowCross={allowCross}
              lockedSet={lockedSet}
              excludeOfferKeys={excludeOfferKeys}
              backupMode={backupMode}
              effectiveTeacherBucket={effectiveTeacherBucket}
              focusedTeacherKey={focusedTeacherKey}
              cardMarks={cardMarks}
              onSetFocusedTeacherKey={onSetFocusedTeacherKey}
              onSetTeacherDayFilter={onSetTeacherDayFilter}
              onSelectKey={onSelectKey}
              onRemoveKey={onRemoveKey}
              onSelectAdminPartner={onSelectAdminPartner}
              onHoverPreview={onHoverPreview}
            />
          ))}
        </div>
      )}

      {effectiveTeacherBucket === null ? null : (
        <ExpandedTeacherPanel
          bucket={effectiveTeacherBucket}
          item={item}
          itemId={itemId}
          swapOnly={swapOnly}
          allowCross={allowCross}
          selectedKeySet={selectedKeySet}
          excludeOfferKeys={excludeOfferKeys}
          backupMode={backupMode}
          teacherDayFilter={teacherDayFilter}
          cardMarks={cardMarks}
          onSetTeacherDayFilter={onSetTeacherDayFilter}
          onSelectKey={onSelectKey}
          onRemoveKey={onRemoveKey}
          onSelectAdminPartner={onSelectAdminPartner}
          onHoverPreview={onHoverPreview}
        />
      )}
    </div>
  );
};

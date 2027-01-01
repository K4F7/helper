import { Check, ChevronDown } from "lucide-react";

import type { WorkflowTab } from "@/domain/candidates";
import type { CandidateItem } from "@/domain/types";

import type { DetailDrawerState } from "../../DetailSheet";
import { QuickTip } from "../../ui/tooltip";
import { compactPeriodText, shortPlace } from "../catalogHelpers";
import type { BackupPickingContext, TimetablePreview } from "../catalogHelpers";
import type { useCardMarks } from "../useCardMarks";
import {
  buildOfferTooltipText,
  collectSortedWeekdays,
  computeBucketCardState,
  getBucketCardTitle,
  getBucketCardToneClass,
  getBucketConflictTip,
  getBucketTimeText,
  getBucketTimeToneClass,
  getCardTitleRightPadClass,
} from "./classPickerBucketHelpers";
import type { BucketCardState, TeacherBucket } from "./classPickerBucketHelpers";
import { CardActionButtons, CardInfoButton } from "./ClassPickerControls";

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
          {onlyPartnerConflict ? `${state.singleOffer?.partnerLabel ?? "配套"}撞` : "撞课"}
        </span>
      </QuickTip>
    );
  }

  if (state.singleOffer?.isCrossCampus === true && activeTab !== "online") {
    return <span className="text-warn shrink-0 text-[10px] font-medium">跨区</span>;
  }

  return null;
};

const BucketTitleLead = ({
  bucket,
  cardState,
  courseName,
  onOpenSingleDetail,
}: {
  readonly bucket: TeacherBucket;
  readonly cardState: BucketCardState;
  readonly courseName: string;
  readonly onOpenSingleDetail: () => void;
}) => {
  const showSingleInfo = cardState.isSingleOffer && cardState.singleOffer !== null;
  const isInverted = cardState.isPicked || cardState.isSingleBackedUp;

  if (bucket.option === "") {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <span className="truncate leading-tight font-bold">{bucket.teacher}</span>
        {showSingleInfo ? (
          <CardInfoButton
            detailAriaLabel={`查看 ${bucket.teacher} ${courseName} 详情与风评`}
            isInvertedTone={isInverted}
            onOpenDetail={onOpenSingleDetail}
          />
        ) : null}
        {cardState.isOverflowBucket ? (
          <span
            className={`shrink-0 rounded px-1 py-px text-[9px] font-semibold ${
              isInverted ? "bg-white/20 text-white" : "bg-orange-100 text-orange-700"
            }`}
          >
            捡漏
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="truncate leading-tight font-bold">{bucket.option}</span>
      <span
        className={`shrink-0 text-[11px] leading-tight font-medium ${
          cardState.isPicked ? "text-white/85" : "text-muted"
        }`}
      >
        {bucket.teacher}
      </span>
      {showSingleInfo ? (
        <CardInfoButton
          detailAriaLabel={`查看 ${bucket.teacher} ${courseName} 详情与风评`}
          isInvertedTone={isInverted}
          onOpenDetail={onOpenSingleDetail}
        />
      ) : null}
    </div>
  );
};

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
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onOpenDrawer: (drawer: DetailDrawerState) => void;
}

export const TeacherBucketCard = ({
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
  onOpenDrawer,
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
    cardState.activeOffer !== null && cardState.activeOffer.sessions.some((s) => s.weekday > 0);

  const timeText = getBucketTimeText(
    bucket,
    cardState.activeOffer,
    bucketDays,
    hasTimedActive,
    compactPeriodText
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
      onSelectKey(offer.offerKey, offer.sessions.at(0)?.rowId, allowCross || offer.isOverflow);

      return;
    }

    onSetFocusedTeacherKey(cardState.isFocused ? null : bucket.bucketKey);
    onSetTeacherDayFilter(0);
  };

  const handleOpenSingleDetail = () => {
    if (cardState.singleOffer === null) {
      return;
    }

    onHoverPreview(null);
    onOpenDrawer({
      kind: "offer",
      offerKey: cardState.singleOffer.offerKey,
      allowCrossScope: allowCross || cardState.singleOffer.isOverflow,
      source: "bucket_card_info",
    });
  };

  return (
    <div
      className={`relative rounded-lg transition ${
        cardState.isDismissed ? "opacity-45 hover:opacity-80" : ""
      }`}
    >
      <div
        className={`relative flex h-full w-full flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors duration-75 ${
          cardState.isSingleBackupDisabled ? "opacity-70" : ""
        } ${getBucketCardToneClass(cardState)}`}
      >
        <button
          type="button"
          disabled={cardState.isSingleBackupDisabled}
          aria-label={`${bucket.option === "" ? bucket.teacher : `${bucket.option} ${bucket.teacher}`} ${timeText}`.trim()}
          title={getBucketCardTitle(cardState, tooltipText)}
          onMouseEnter={() => {
            const previewSessions = bucket.offers.flatMap((o) => o.sessions);

            if (previewSessions.some((s) => s.weekday > 0)) {
              onHoverPreview({
                code: item.code,
                courseName: item.name,
                block: item.block,
                name: bucket.option === "" ? item.name : `${item.name} · ${bucket.option}`,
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
          className={`focus-visible:ring-brand/50 absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none ${
            cardState.isSingleBackupDisabled ? "cursor-default" : "cursor-pointer"
          }`}
        />

        <div
          className={`pointer-events-none relative z-10 flex items-center justify-between gap-1.5 ${getCardTitleRightPadClass(
            cardState.showCardActions
          )}`}
        >
          <BucketTitleLead
            bucket={bucket}
            cardState={cardState}
            courseName={item.name}
            onOpenSingleDetail={handleOpenSingleDetail}
          />
          <BucketCornerBadge state={cardState} activeTab={activeTab} />
        </div>

        <div
          className={`pointer-events-none relative z-10 flex items-center justify-between gap-1.5 text-[11px] leading-tight tabular-nums ${getBucketTimeToneClass(
            cardState,
            hasTimedActive
          )}`}
        >
          <span className={placeText === "" ? "truncate" : "shrink-0"}>{timeText}</span>
          {placeText === "" ? null : (
            <span
              className={`truncate text-right text-[10px] font-normal ${
                cardState.isSingleBackedUp || cardState.isPicked ? "text-white/75" : "text-muted"
              }`}
            >
              {placeText}
            </span>
          )}
        </div>
      </div>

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

            if (!cardState.isDismissed && focusedTeacherKey === bucket.bucketKey) {
              onSetFocusedTeacherKey(null);
            }

            cardMarks.toggleDismissCard(cardState.cardKey);
          }}
        />
      ) : null}
    </div>
  );
};

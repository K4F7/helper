import { Check } from "lucide-react";

import { getTeacherReviewBadge } from "@/data/teacherReviews";
import type { CandidateItem } from "@/domain/types";

import type { DetailDrawerState } from "../../DetailSheet";
import { QuickTip } from "../../ui/tooltip";
import { compactPeriodText, shortPlace } from "../catalogHelpers";
import type { BackupPickingContext, GroupedOfferRow, TimetablePreview } from "../catalogHelpers";
import type { useCardMarks } from "../useCardMarks";
import {
  buildFullOfferPlace,
  collectSortedWeekdays,
  DAY_NAMES,
  getCardTitleRightPadClass,
} from "./classPickerBucketHelpers";
import type { TeacherBucket } from "./classPickerBucketHelpers";
import { CardActionButtons, TeacherReviewSummaryBar } from "./ClassPickerControls";
import {
  computeOfferCardState,
  getOfferCardTitle,
  getOfferCardToneClass,
  getOfferTimeToneClass,
} from "./classPickerOfferHelpers";
import type { OfferCardState } from "./classPickerOfferHelpers";

const OfferCornerBadge = ({ state, offer }: { state: OfferCardState; offer: GroupedOfferRow }) => {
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
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onOpenDrawer: (drawer: DetailDrawerState) => void;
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
  onOpenDrawer,
}: ExpandedOfferCardProps) => {
  const cardState = computeOfferCardState(offer, itemId, selectedKeySet, backupMode, cardMarks);
  const showActions = !cardState.isPicked && backupMode === null;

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
    onSelectKey(offer.offerKey, offer.sessions.at(0)?.rowId, allowCross || offer.isOverflow);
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
              name: offer.option === "" ? item.name : `${item.name} · ${offer.option}`,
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
          cardState.isOfferDisabled ? "cursor-default opacity-70" : "cursor-pointer"
        } ${getOfferCardToneClass(cardState, offer)}`}
      >
        <div
          className={`flex items-center justify-between gap-1 ${getCardTitleRightPadClass(
            showActions,
            false
          )}`}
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
            cardState.isOfferBackedUp || cardState.isPicked ? "text-white/85" : "text-muted"
          }`}
        >
          {placeShort || offer.campus || "—"}
        </div>
      </button>

      <CardActionButtons
        isStarred={cardState.isStarred}
        isDismissed={cardState.isDismissed}
        showMarkButtons={showActions}
        isInvertedTone={cardState.isPicked || cardState.isOfferBackedUp}
        detailAriaLabel={`查看 ${offer.teacher} ${compactPeriodText(offer.sessions)} 班次详情`}
        topClass="top-1"
        onOpenDetail={() => {
          onHoverPreview(null);
          onOpenDrawer({
            kind: "offer",
            offerKey: offer.offerKey,
            allowCrossScope: allowCross || offer.isOverflow,
          });
        }}
        onToggleStar={() => {
          onHoverPreview(null);
          cardMarks.toggleStarCard(cardState.offerCardKey);
        }}
        onToggleDismiss={() => {
          onHoverPreview(null);
          cardMarks.toggleDismissCard(cardState.offerCardKey);
        }}
      />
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
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onOpenDrawer: (drawer: DetailDrawerState) => void;
}

export const ExpandedTeacherPanel = ({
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
  onOpenDrawer,
}: ExpandedTeacherPanelProps) => {
  const daysInBucket = collectSortedWeekdays(bucket.offers);
  const reviewBadge = getTeacherReviewBadge(bucket.teacher);

  const handleOpenTeacherDetail = () => {
    onHoverPreview(null);

    if (bucket.pickedOffer !== null) {
      onOpenDrawer({
        kind: "offer",
        offerKey: bucket.pickedOffer.offerKey,
        allowCrossScope: allowCross || bucket.pickedOffer.isOverflow,
      });

      return;
    }

    onOpenDrawer({
      kind: "offers",
      offerKeys: bucket.offers.map((o) => o.offerKey),
    });
  };

  const baseFilteredOffers =
    teacherDayFilter === 0
      ? bucket.offers
      : bucket.offers.filter((o) => o.sessions.some((s) => s.weekday === teacherDayFilter));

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
          {reviewBadge === null ? (
            <button
              type="button"
              onClick={handleOpenTeacherDetail}
              className="text-muted hover:text-brand cursor-pointer text-[11px] font-medium underline-offset-2 hover:underline"
            >
              班次详情
            </button>
          ) : null}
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

      {reviewBadge === null ? null : (
        <TeacherReviewSummaryBar badge={reviewBadge} onOpenDetail={handleOpenTeacherDetail} />
      )}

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
            onOpenDrawer={onOpenDrawer}
          />
        ))}
      </div>
    </div>
  );
};

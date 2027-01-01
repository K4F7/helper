import { Check } from "lucide-react";

import type { WorkflowTab } from "@/domain/candidates";
import type { CandidateItem } from "@/domain/types";

import type { DetailDrawerState } from "../../DetailSheet";
import { QuickTip } from "../../ui/tooltip";
import { compactPeriodText, shortPlace } from "../catalogHelpers";
import type { BackupPickingContext, GroupedOfferRow, TimetablePreview } from "../catalogHelpers";
import type { useCardMarks } from "../useCardMarks";
import { buildFullOfferPlace, getCardTitleRightPadClass } from "./classPickerBucketHelpers";
import { CardActionButtons, CardInfoButton } from "./ClassPickerControls";
import {
  computeOfferCardState,
  getOfferCardTitle,
  getOfferCardToneClass,
  getOfferTimeToneClass,
} from "./classPickerOfferHelpers";
import type { OfferCardState } from "./classPickerOfferHelpers";

export const FLAT_OFFER_THRESHOLD = 8;

const FlatOfferCornerBadge = ({
  state,
  offer,
  activeTab,
}: {
  readonly state: OfferCardState;
  readonly offer: GroupedOfferRow;
  readonly activeTab: WorkflowTab;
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

  if (offer.isCrossCampus && activeTab !== "online") {
    return <span className="text-warn shrink-0 text-[10px] font-medium">跨区</span>;
  }

  return null;
};

interface FlatOfferCardProps {
  readonly offer: GroupedOfferRow;
  readonly teacherOfferKeys: readonly string[] | null;
  readonly item: CandidateItem;
  readonly itemId: string;
  readonly activeTab: WorkflowTab;
  readonly swapOnly: boolean;
  readonly allowCross: boolean;
  readonly selectedKeySet: ReadonlySet<string>;
  readonly excludeOfferKeys: readonly string[] | undefined;
  readonly backupMode: BackupPickingContext | null;
  readonly cardMarks: ReturnType<typeof useCardMarks>;
  readonly onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  readonly onRemoveKey: (offerKey: string) => void;
  readonly onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  readonly onHoverPreview: (preview: TimetablePreview | null) => void;
  readonly onOpenDrawer: (drawer: DetailDrawerState) => void;
}

const FlatOfferCard = ({
  offer,
  teacherOfferKeys,
  item,
  itemId,
  activeTab,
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
}: FlatOfferCardProps) => {
  const cardState = computeOfferCardState(offer, itemId, selectedKeySet, backupMode, cardMarks);
  const placeShort = shortPlace(offer.sessions);
  const fullPlace = buildFullOfferPlace(offer);
  const timeText = offer.sessions.some((s) => s.weekday > 0)
    ? compactPeriodText(offer.sessions)
    : "线上";
  const showActions = !cardState.isPicked && backupMode === null;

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

  const handleOpenOfferDetail = () => {
    if (teacherOfferKeys === null) {
      return;
    }

    onHoverPreview(null);
    onOpenDrawer({
      kind: "offers",
      offerKeys: teacherOfferKeys,
      source: "flat_card_info",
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
          cardState.isOfferDisabled ? "opacity-70" : ""
        } ${getOfferCardToneClass(cardState, offer)}`}
      >
        <button
          type="button"
          disabled={cardState.isOfferDisabled}
          aria-label={`${offer.option === "" ? offer.teacher : `${offer.option} ${offer.teacher}`} ${timeText}`.trim()}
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
          className={`focus-visible:ring-brand/50 absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none ${
            cardState.isOfferDisabled ? "cursor-default" : "cursor-pointer"
          }`}
        />

        <div
          className={`pointer-events-none relative z-10 flex items-center justify-between gap-1.5 ${getCardTitleRightPadClass(
            showActions
          )}`}
        >
          <div className="flex min-w-0 items-center gap-1">
            {offer.option === "" ? (
              <span className="truncate leading-tight font-bold">{offer.teacher}</span>
            ) : (
              <>
                <span className="truncate leading-tight font-bold">{offer.option}</span>
                <span
                  className={`shrink-0 text-[11px] leading-tight font-medium ${
                    cardState.isPicked || cardState.isOfferBackedUp ? "text-white/85" : "text-muted"
                  }`}
                >
                  {offer.teacher}
                </span>
              </>
            )}
            {teacherOfferKeys === null ? null : (
              <CardInfoButton
                detailAriaLabel={`查看 ${offer.teacher} ${item.name} 详情与风评`}
                isInvertedTone={cardState.isPicked || cardState.isOfferBackedUp}
                onOpenDetail={handleOpenOfferDetail}
              />
            )}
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
          <FlatOfferCornerBadge state={cardState} offer={offer} activeTab={activeTab} />
        </div>

        <div className="pointer-events-none relative z-10 flex items-center justify-between gap-1.5 text-[11px] leading-tight tabular-nums">
          <span className={`truncate font-medium ${getOfferTimeToneClass(cardState, offer)}`}>
            {timeText}
          </span>
          <span
            className={`truncate text-right text-[10px] font-normal ${
              cardState.isOfferBackedUp || cardState.isPicked ? "text-white/80" : "text-muted"
            }`}
          >
            {placeShort || offer.campus || "—"}
          </span>
        </div>
      </div>

      {showActions ? (
        <CardActionButtons
          isStarred={cardState.isStarred}
          isDismissed={cardState.isDismissed}
          topClass="top-1.5"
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

interface FlatOfferGridProps {
  readonly offers: readonly GroupedOfferRow[];
  readonly item: CandidateItem;
  readonly itemId: string;
  readonly activeTab: WorkflowTab;
  readonly swapOnly: boolean;
  readonly allowCross: boolean;
  readonly selectedKeySet: ReadonlySet<string>;
  readonly excludeOfferKeys: readonly string[] | undefined;
  readonly backupMode: BackupPickingContext | null;
  readonly cardMarks: ReturnType<typeof useCardMarks>;
  readonly onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  readonly onRemoveKey: (offerKey: string) => void;
  readonly onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  readonly onHoverPreview: (preview: TimetablePreview | null) => void;
  readonly onOpenDrawer: (drawer: DetailDrawerState) => void;
}

export const FlatOfferGrid = ({
  offers,
  item,
  itemId,
  activeTab,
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
}: FlatOfferGridProps) => {
  const sortedOffers = [...offers].sort((a, b) => {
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

  const offerKeysByTeacher = new Map<string, string[]>();

  for (const offer of sortedOffers) {
    const teacherGroupKey = `${offer.teacher}|${offer.option}`;
    const bucket = offerKeysByTeacher.get(teacherGroupKey);

    if (bucket === undefined) {
      offerKeysByTeacher.set(teacherGroupKey, [offer.offerKey]);
    } else {
      bucket.push(offer.offerKey);
    }
  }

  const seenTeachers = new Set<string>();

  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
      {sortedOffers.map((offer) => {
        const teacherGroupKey = `${offer.teacher}|${offer.option}`;
        const isFirstForTeacher = !seenTeachers.has(teacherGroupKey);
        seenTeachers.add(teacherGroupKey);

        const teacherOfferKeys = isFirstForTeacher
          ? (offerKeysByTeacher.get(teacherGroupKey) ?? null)
          : null;

        return (
          <FlatOfferCard
            key={offer.offerKey}
            offer={offer}
            teacherOfferKeys={teacherOfferKeys}
            item={item}
            itemId={itemId}
            activeTab={activeTab}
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
        );
      })}
    </div>
  );
};

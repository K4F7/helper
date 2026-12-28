import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";

import type { BackupPickingContext, GroupedOfferRow } from "../catalogHelpers";
import type { useCardMarks } from "../useCardMarks";
import { computeBackupFlags } from "./classPickerBucketHelpers";

export interface OfferCardState {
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

export const computeOfferCardState = (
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

export const getOfferCardTitle = (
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

export const getOfferCardToneClass = (state: OfferCardState, offer: GroupedOfferRow) => {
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

export const getOfferTimeToneClass = (state: OfferCardState, offer: GroupedOfferRow) => {
  if (state.isOfferBackedUp || state.isPicked) {
    return "text-white";
  }

  if (state.isDismissed) {
    return "text-muted";
  }

  return offer.isOverflow ? "text-orange-700" : "text-brand";
};

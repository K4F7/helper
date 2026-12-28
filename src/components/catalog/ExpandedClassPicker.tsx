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

interface CardActionButtonsProps {
  isStarred: boolean;
  isDismissed: boolean;
  topClass: string;
  onToggleStar: () => void;
  onToggleDismiss: () => void;
}

function CardActionButtons({
  isStarred,
  isDismissed,
  topClass,
  onToggleStar,
  onToggleDismiss,
}: CardActionButtonsProps) {
  return (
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
}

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

export function ExpandedClassPicker({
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
}: ExpandedClassPickerProps) {
  const allowCross = allowCrossScope || activeTab === "retake";
  const teacherBuckets = groupOffersByTeacher(visibleGroups, selectedKeySet);

  const distinctOptions = [
    ...new Set(visibleGroups.map((g) => g.option).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));

  const effectiveTeacherBucket =
    teacherBuckets.length === 1 && teacherBuckets[0].offers.length > 1
      ? teacherBuckets[0]
      : focusedTeacherKey
        ? (teacherBuckets.find(
            (b) => b.bucketKey === focusedTeacherKey && b.offers.length > 1
          ) ?? null)
        : null;

  const itemId = courseIdentity(item);
  const coursePrefix = `${itemId}|`;

  const baseBuckets =
    sportFilter && distinctOptions.length > 0
      ? teacherBuckets.filter((b) => b.option === sportFilter)
      : teacherBuckets;

  const displayedBuckets = [...baseBuckets].sort((a, b) => {
    const aRank = cardMarks.cardRank(
      `${itemId}|${a.bucketKey}`,
      Boolean(a.pickedOffer)
    );

    const bRank = cardMarks.cardRank(
      `${itemId}|${b.bucketKey}`,
      Boolean(b.pickedOffer)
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

  return (
    <div className="border-line/60 bg-subtle/45 space-y-2.5 border-t px-4 py-3">
      {distinctOptions.length > 1 || dismissedInCourseCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            {distinctOptions.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => onSetSportFilter("")}
                  className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition ${
                    sportFilter === ""
                      ? "bg-brand text-white"
                      : "border-line bg-surface text-muted hover:text-ink border"
                  }`}
                >
                  全部 ({teacherBuckets.length})
                </button>
                {distinctOptions.map((optName) => (
                  <button
                    key={optName}
                    type="button"
                    onClick={() =>
                      onSetSportFilter(sportFilter === optName ? "" : optName)
                    }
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
              onClick={() =>
                cardMarks.restoreAllDismissedInCourse(coursePrefix)
              }
              className="border-line bg-surface text-muted hover:border-brand hover:text-brand inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition"
            >
              <RotateCcw className="h-3 w-3" />
              <span>已排除 {dismissedInCourseCount} · 全部恢复</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {!(teacherBuckets.length === 1 && effectiveTeacherBucket) ? (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
          {displayedBuckets.map((bucket) => {
            const isSingleOffer = bucket.offers.length === 1;
            const singleOffer = isSingleOffer ? bucket.offers[0] : null;
            const activeOffer = bucket.pickedOffer ?? singleOffer;
            const isPicked = Boolean(bucket.pickedOffer);

            const isOverflowBucket = isSingleOffer
              ? Boolean(singleOffer?.isOverflow)
              : bucket.allOverflow;

            const isPickedOverflow = Boolean(bucket.pickedOffer?.isOverflow);

            const isFocused =
              effectiveTeacherBucket?.bucketKey === bucket.bucketKey;

            const isLocked =
              !swapOnly &&
              Boolean(singleOffer && lockedSet.has(singleOffer.offerKey));

            const singleBackupId = singleOffer
              ? backupPrimaryId("course", singleOffer.offerKey)
              : "";

            const isPrimarySelf = Boolean(
              backupMode &&
              singleOffer &&
              singleBackupId === backupMode.primaryId
            );

            const isSingleBackedUp = Boolean(
              backupMode &&
              singleOffer &&
              backupMode.existingBackupKeys.has(singleBackupId)
            );

            const isBackupFullBlocked = Boolean(
              backupMode &&
              singleOffer &&
              !isSingleBackedUp &&
              !isPrimarySelf &&
              backupMode.isFull
            );

            const allConflict = !isPicked && bucket.freeCount === 0;

            const isSingleBackupConflictBlocked = Boolean(
              backupMode &&
              singleOffer &&
              !isSingleBackedUp &&
              !isPrimarySelf &&
              allConflict
            );

            const isSingleBackupAlreadyPicked = Boolean(
              backupMode && singleOffer && isPicked && !isPrimarySelf
            );

            const isSingleBackupDisabled =
              isLocked ||
              isPrimarySelf ||
              isSingleBackupAlreadyPicked ||
              isBackupFullBlocked ||
              isSingleBackupConflictBlocked;

            const cardKey = `${itemId}|${bucket.bucketKey}`;

            const isDismissed =
              !isPicked && !isLocked && cardMarks.dismissedCards.has(cardKey);

            const isStarred =
              !isPicked && !isLocked && cardMarks.starredCards.has(cardKey);

            const showCardActions = !isPicked && !isLocked && !backupMode;

            const dayLabels = ["", "一", "二", "三", "四", "五", "六", "日"];

            const bucketDays = [
              ...new Set(
                bucket.offers
                  .flatMap((o) => o.sessions.map((s) => s.weekday))
                  .filter((d) => d >= 1 && d <= 7)
              ),
            ].sort((a, b) => a - b);

            const hasTimedActive = Boolean(
              activeOffer && activeOffer.sessions.some((s) => s.weekday > 0)
            );

            const timeText = activeOffer
              ? hasTimedActive
                ? compactPeriodText(activeOffer.sessions)
                : "线上"
              : `${
                  bucketDays.length > 0 && bucketDays.length <= 3
                    ? `周${bucketDays.map((d) => dayLabels[d]).join("/")} · `
                    : ""
                }${bucket.offers.length}个时间${
                  bucket.freeCount === 0
                    ? " · 均冲突"
                    : bucket.freeCount < bucket.offers.length
                      ? `(${bucket.freeCount}无冲突)`
                      : ""
                }`;

            const placeText =
              activeOffer && timeText.length <= 16
                ? shortPlace(activeOffer.sessions)
                : "";

            const tooltipText = activeOffer
              ? [
                  ...new Set(
                    activeOffer.sessions.map((s) => s.place).filter(Boolean)
                  ),
                  activeOffer.partnerTime
                    ? `配套${activeOffer.partnerLabel || ""}：${activeOffer.partnerTime}`
                    : "",
                  activeOffer.partnerConflicts?.length
                    ? `配套${activeOffer.partnerLabel || ""}冲突：${activeOffer.partnerConflicts.join("、")}`
                    : "",
                ]
                  .filter(Boolean)
                  .join("；")
              : `${bucket.teacher} 共 ${bucket.offers.length} 个时间段，点击筛选`;

            return (
              <div
                key={bucket.bucketKey}
                className={`relative rounded-lg transition ${
                  isDismissed ? "opacity-45 hover:opacity-80" : ""
                }`}
              >
                <button
                  type="button"
                  disabled={isSingleBackupDisabled}
                  title={
                    isSingleBackupConflictBlocked
                      ? `与课表内其他主选课冲突：${singleOffer?.conflicts.join("、")}`
                      : isSingleBackupAlreadyPicked
                        ? "已在当前主课表中"
                        : isBackupFullBlocked
                          ? `每门课最多设 ${MAX_BACKUPS_PER_COURSE} 个备选`
                          : isPrimarySelf
                            ? "当前主选教学班"
                            : tooltipText || undefined
                  }
                  onMouseEnter={() => {
                    const previewSessions = bucket.offers.flatMap(
                      (o) => o.sessions
                    );

                    if (previewSessions.some((s) => s.weekday > 0)) {
                      onHoverPreview({
                        code: item.code,
                        courseName: item.name,
                        block: item.block,
                        name: bucket.option
                          ? `${item.name} · ${bucket.option}`
                          : item.name,
                        teacher: bucket.teacher,
                        sessions: previewSessions,
                        excludeOfferKeys,
                        strictConflict: Boolean(backupMode),
                      });
                    }
                  }}
                  onMouseLeave={() => onHoverPreview(null)}
                  onClick={() => {
                    if (isSingleBackupDisabled) {
                      return;
                    }

                    if (isSingleOffer && singleOffer) {
                      onHoverPreview(null);

                      if (backupMode) {
                        backupMode.onToggleBackup({
                          kind: "course",
                          key: singleOffer.offerKey,
                        });
                      } else if (swapOnly) {
                        if (!isPicked) {
                          cardMarks.clearDismissCard(cardKey);
                          onSelectAdminPartner(
                            singleOffer.offerKey,
                            singleOffer.sessions[0]?.rowId
                          );
                        }
                      } else if (isPicked) {
                        onRemoveKey(singleOffer.offerKey);
                      } else {
                        cardMarks.clearDismissCard(cardKey);
                        onSelectKey(
                          singleOffer.offerKey,
                          singleOffer.sessions[0]?.rowId,
                          allowCross || Boolean(singleOffer.isOverflow)
                        );
                      }
                    } else {
                      onSetFocusedTeacherKey(
                        isFocused ? null : bucket.bucketKey
                      );
                      onSetTeacherDayFilter(0);
                    }
                  }}
                  className={`flex h-full w-full flex-col justify-between gap-1 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors duration-75 ${
                    isSingleBackupDisabled
                      ? "cursor-default opacity-70"
                      : "cursor-pointer"
                  } ${
                    isSingleBackedUp
                      ? "border-amber-500 bg-amber-500 text-white shadow-2xs"
                      : isPicked
                        ? isPickedOverflow
                          ? "border-orange-500 bg-orange-500 text-white shadow-2xs"
                          : "border-brand bg-brand text-white shadow-2xs"
                        : isDismissed
                          ? "border-line/70 bg-subtle/40 text-muted hover:border-line-strong"
                          : isFocused
                            ? "border-brand bg-brand-soft/80 text-ink ring-brand ring-1"
                            : isStarred
                              ? "text-ink border-amber-300/90 bg-amber-50/45 hover:border-amber-400"
                              : allConflict
                                ? "border-danger-border/80 bg-danger-soft/30 text-ink hover:border-danger hover:bg-danger-soft/55"
                                : isOverflowBucket
                                  ? "text-ink border-orange-300 bg-orange-50/55 hover:border-orange-500 hover:bg-orange-50"
                                  : "border-line bg-surface text-ink hover:border-brand hover:bg-brand-soft/45"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-1.5 ${
                      showCardActions ? "pr-9" : ""
                    }`}
                  >
                    {bucket.option ? (
                      <div className="flex min-w-0 items-baseline gap-1.5">
                        <span className="truncate leading-tight font-bold">
                          {bucket.option}
                        </span>
                        <span
                          className={`shrink-0 text-[11px] leading-tight font-medium ${
                            isPicked ? "text-white/85" : "text-muted"
                          }`}
                        >
                          {bucket.teacher}
                        </span>
                      </div>
                    ) : (
                      <div className="flex min-w-0 items-center gap-1">
                        <span className="truncate leading-tight font-bold">
                          {bucket.teacher}
                        </span>
                        {isOverflowBucket ? (
                          <span
                            className={`shrink-0 rounded px-1 py-px text-[9px] font-semibold ${
                              isPicked || isSingleBackedUp
                                ? "bg-white/20 text-white"
                                : "bg-orange-100 text-orange-700"
                            }`}
                          >
                            捡漏
                          </span>
                        ) : null}
                      </div>
                    )}
                    {isSingleBackedUp ? (
                      <span className="shrink-0 text-[10px] font-bold">
                        备选
                      </span>
                    ) : isPicked ? (
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    ) : !isSingleOffer ? (
                      <ChevronDown
                        className={`text-muted h-3.5 w-3.5 shrink-0 transition ${
                          isFocused ? "text-brand rotate-180" : ""
                        }`}
                      />
                    ) : allConflict ? (
                      <QuickTip
                        content={
                          singleOffer?.partnerConflicts?.length
                            ? `配套${singleOffer.partnerLabel || ""}与《${singleOffer.partnerConflicts.join("》《")}》冲突`
                            : singleOffer?.conflicts.length
                              ? `与《${singleOffer.conflicts.join("》《")}》时间冲突`
                              : "时间冲突"
                        }
                      >
                        <span className="text-danger shrink-0 text-[10px] font-semibold">
                          {singleOffer &&
                          singleOffer.conflicts.length === 0 &&
                          singleOffer.partnerConflicts?.length
                            ? `${singleOffer.partnerLabel || "配套"}撞`
                            : "撞课"}
                        </span>
                      </QuickTip>
                    ) : singleOffer?.isCrossCampus && activeTab !== "online" ? (
                      <span className="text-warn shrink-0 text-[10px] font-medium">
                        跨区
                      </span>
                    ) : null}
                  </div>

                  <div
                    className={`flex items-center justify-between gap-1.5 text-[11px] leading-tight tabular-nums ${
                      isSingleBackedUp || isPicked
                        ? "text-white/95"
                        : isDismissed
                          ? "text-muted"
                          : allConflict
                            ? "text-danger/90"
                            : hasTimedActive || !isSingleOffer
                              ? "text-brand font-medium"
                              : "text-muted"
                    }`}
                  >
                    <span className={placeText ? "shrink-0" : "truncate"}>
                      {timeText}
                    </span>
                    {placeText ? (
                      <span
                        className={`truncate text-right text-[10px] font-normal ${
                          isSingleBackedUp || isPicked
                            ? "text-white/75"
                            : "text-muted"
                        }`}
                      >
                        {placeText}
                      </span>
                    ) : null}
                  </div>
                </button>

                {showCardActions ? (
                  <CardActionButtons
                    isStarred={isStarred}
                    isDismissed={isDismissed}
                    topClass="top-1.5"
                    onToggleStar={() => {
                      onHoverPreview(null);
                      cardMarks.toggleStarCard(cardKey);
                    }}
                    onToggleDismiss={() => {
                      onHoverPreview(null);

                      if (
                        !isDismissed &&
                        focusedTeacherKey === bucket.bucketKey
                      ) {
                        onSetFocusedTeacherKey(null);
                      }

                      cardMarks.toggleDismissCard(cardKey);
                    }}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {effectiveTeacherBucket
        ? (() => {
            const daysInBucket = [
              ...new Set(
                effectiveTeacherBucket.offers
                  .flatMap((o) => o.sessions.map((s) => s.weekday))
                  .filter((d) => d >= 1 && d <= 7)
              ),
            ].sort((a, b) => a - b);

            const dayNames = [
              "",
              "周一",
              "周二",
              "周三",
              "周四",
              "周五",
              "周六",
              "周日",
            ];

            const baseFilteredOffers = teacherDayFilter
              ? effectiveTeacherBucket.offers.filter((o) =>
                  o.sessions.some((s) => s.weekday === teacherDayFilter)
                )
              : effectiveTeacherBucket.offers;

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
                    <span>{effectiveTeacherBucket.teacher}</span>
                    {effectiveTeacherBucket.option ? (
                      <span className="bg-brand-soft text-brand rounded px-1.5 py-px text-[11px]">
                        {effectiveTeacherBucket.option}
                      </span>
                    ) : null}
                    <span className="text-muted font-normal tabular-nums">
                      · {filteredOffers.length} 个时间段
                    </span>
                  </div>

                  {daysInBucket.length > 1 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSetTeacherDayFilter(0)}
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
                          onClick={() => onSetTeacherDayFilter(d)}
                          className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            teacherDayFilter === d
                              ? "bg-brand text-white"
                              : "bg-subtle text-muted hover:text-ink"
                          }`}
                        >
                          {dayNames[d]}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {filteredOffers.map((g) => {
                    const isPicked = selectedKeySet.has(g.offerKey);
                    const hasSelfConflict = g.conflicts.length > 0;

                    const hasPartnerConflict = Boolean(
                      g.partnerConflicts?.length
                    );

                    const hasConflict =
                      !isPicked && (hasSelfConflict || hasPartnerConflict);

                    const placeShort = shortPlace(g.sessions);

                    const fullPlace = [
                      ...new Set(
                        g.sessions.map((s) => s.place).filter(Boolean)
                      ),
                      g.partnerTime
                        ? `配套${g.partnerLabel || ""}：${g.partnerTime}`
                        : "",
                      hasPartnerConflict && g.partnerConflicts
                        ? `配套${g.partnerLabel || ""}与 ${g.partnerConflicts.join("、")} 冲突`
                        : "",
                    ]
                      .filter(Boolean)
                      .join("；");

                    const offerCardKey = `${itemId}|offer|${g.offerKey}`;

                    const isDismissed =
                      !isPicked && cardMarks.dismissedCards.has(offerCardKey);

                    const isStarred =
                      !isPicked && cardMarks.starredCards.has(offerCardKey);

                    const offerBackupId = backupPrimaryId("course", g.offerKey);

                    const isOfferPrimarySelf = Boolean(
                      backupMode && offerBackupId === backupMode.primaryId
                    );

                    const isOfferBackedUp = Boolean(
                      backupMode &&
                      backupMode.existingBackupKeys.has(offerBackupId)
                    );

                    const isOfferFullBlocked = Boolean(
                      backupMode &&
                      !isOfferBackedUp &&
                      !isOfferPrimarySelf &&
                      backupMode.isFull
                    );

                    const isOfferConflictBlocked = Boolean(
                      backupMode &&
                      !isOfferBackedUp &&
                      !isOfferPrimarySelf &&
                      hasConflict
                    );

                    const isOfferAlreadyPicked = Boolean(
                      backupMode && isPicked && !isOfferPrimarySelf
                    );

                    const isOfferDisabled =
                      isOfferPrimarySelf ||
                      isOfferAlreadyPicked ||
                      isOfferFullBlocked ||
                      isOfferConflictBlocked;

                    return (
                      <div
                        key={g.offerKey}
                        className={`relative rounded-lg transition ${
                          isDismissed ? "opacity-45 hover:opacity-80" : ""
                        }`}
                      >
                        <button
                          type="button"
                          disabled={isOfferDisabled}
                          title={
                            isOfferConflictBlocked
                              ? `与课表内其他主选课冲突：${g.conflicts.join("、")}`
                              : isOfferAlreadyPicked
                                ? "已在当前主课表中"
                                : isOfferFullBlocked
                                  ? `每门课最多设 ${MAX_BACKUPS_PER_COURSE} 个备选`
                                  : isOfferPrimarySelf
                                    ? "当前主选教学班"
                                    : fullPlace || undefined
                          }
                          onMouseEnter={() => {
                            if (g.sessions.some((s) => s.weekday > 0)) {
                              onHoverPreview({
                                code: item.code,
                                courseName: item.name,
                                block: item.block,
                                name: g.option
                                  ? `${item.name} · ${g.option}`
                                  : item.name,
                                teacher: g.teacher,
                                sessions: g.sessions,
                                excludeOfferKeys,
                                strictConflict: Boolean(backupMode),
                              });
                            }
                          }}
                          onMouseLeave={() => onHoverPreview(null)}
                          onClick={() => {
                            if (isOfferDisabled) {
                              return;
                            }

                            onHoverPreview(null);

                            if (backupMode) {
                              backupMode.onToggleBackup({
                                kind: "course",
                                key: g.offerKey,
                              });
                            } else if (swapOnly) {
                              if (!isPicked) {
                                cardMarks.clearDismissCard(offerCardKey);
                                onSelectAdminPartner(
                                  g.offerKey,
                                  g.sessions[0]?.rowId
                                );
                              }
                            } else if (isPicked) {
                              onRemoveKey(g.offerKey);
                            } else {
                              cardMarks.clearDismissCard(offerCardKey);
                              onSelectKey(
                                g.offerKey,
                                g.sessions[0]?.rowId,
                                allowCross || Boolean(g.isOverflow)
                              );
                            }
                          }}
                          className={`flex h-full w-full flex-col justify-between gap-0.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors duration-75 ${
                            isOfferDisabled
                              ? "cursor-default opacity-70"
                              : "cursor-pointer"
                          } ${
                            isOfferBackedUp
                              ? "border-amber-500 bg-amber-500 text-white"
                              : isPicked
                                ? g.isOverflow
                                  ? "border-orange-500 bg-orange-500 text-white"
                                  : "border-brand bg-brand text-white"
                                : isDismissed
                                  ? "border-line/70 bg-subtle/40 text-muted hover:border-line-strong"
                                  : isStarred
                                    ? "text-ink border-amber-300/90 bg-amber-50/45 hover:border-amber-400"
                                    : hasConflict
                                      ? "border-danger-border bg-danger-soft/35 text-ink hover:border-danger"
                                      : g.isOverflow
                                        ? "text-ink border-orange-300 bg-orange-50/55 hover:border-orange-500 hover:bg-orange-50"
                                        : "border-line bg-subtle/50 text-ink hover:border-brand hover:bg-brand-soft/45"
                          }`}
                        >
                          <div
                            className={`flex items-center justify-between gap-1 ${
                              !isPicked && !backupMode ? "pr-9" : ""
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-1">
                              <span
                                className={`truncate font-semibold tabular-nums ${
                                  isOfferBackedUp || isPicked
                                    ? "text-white"
                                    : isDismissed
                                      ? "text-muted"
                                      : g.isOverflow
                                        ? "text-orange-700"
                                        : "text-brand"
                                }`}
                              >
                                {compactPeriodText(g.sessions)}
                              </span>
                              {g.isOverflow ? (
                                <span
                                  className={`shrink-0 rounded px-1 py-px text-[9px] font-semibold ${
                                    isPicked || isOfferBackedUp
                                      ? "bg-white/20 text-white"
                                      : "bg-orange-100 text-orange-700"
                                  }`}
                                >
                                  捡漏
                                </span>
                              ) : null}
                            </div>
                            {isOfferBackedUp ? (
                              <span className="shrink-0 text-[10px] font-bold">
                                备选
                              </span>
                            ) : isPicked ? (
                              <Check className="h-3.5 w-3.5 shrink-0" />
                            ) : hasConflict ? (
                              <QuickTip
                                content={
                                  hasSelfConflict
                                    ? `与《${g.conflicts.join("》《")}》时间冲突`
                                    : `配套${g.partnerLabel || ""}与《${(g.partnerConflicts ?? []).join("》《")}》冲突`
                                }
                              >
                                <span className="text-danger shrink-0 text-[10px] font-semibold">
                                  {!hasSelfConflict && hasPartnerConflict
                                    ? `${g.partnerLabel || "配套"}撞`
                                    : "撞课"}
                                </span>
                              </QuickTip>
                            ) : null}
                          </div>
                          <div
                            className={`truncate text-[10px] ${
                              isOfferBackedUp || isPicked
                                ? "text-white/85"
                                : "text-muted"
                            }`}
                          >
                            {placeShort || g.campus || "—"}
                          </div>
                        </button>

                        {!isPicked && !backupMode ? (
                          <CardActionButtons
                            isStarred={isStarred}
                            isDismissed={isDismissed}
                            topClass="top-1"
                            onToggleStar={() => {
                              onHoverPreview(null);
                              cardMarks.toggleStarCard(offerCardKey);
                            }}
                            onToggleDismiss={() => {
                              onHoverPreview(null);
                              cardMarks.toggleDismissCard(offerCardKey);
                            }}
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()
        : null}
    </div>
  );
}

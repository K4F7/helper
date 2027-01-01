import { Info, RotateCcw, Star, X } from "lucide-react";

import type { TeacherReviewBadge } from "@/data/teacherReviews";

const getReviewPillClass = (tone: TeacherReviewBadge["tone"], inverted: boolean) => {
  if (inverted) {
    return "border-white/30 bg-white/20 text-white hover:bg-white/30";
  }

  if (tone === "positive") {
    return "border-brand-border bg-brand-soft text-brand hover:border-brand hover:bg-brand hover:text-white";
  }

  if (tone === "negative") {
    return "border-danger-border bg-danger-soft text-danger hover:border-danger hover:bg-danger hover:text-white";
  }

  return "border-line-strong bg-subtle text-ink/80 hover:border-brand hover:bg-brand-soft hover:text-brand";
};

interface CardActionButtonsProps {
  isStarred?: boolean;
  isDismissed?: boolean;
  showMarkButtons?: boolean;
  isInvertedTone?: boolean;
  reviewBadge?: TeacherReviewBadge | null;
  detailAriaLabel: string;
  topClass: string;
  onOpenDetail: () => void;
  onToggleStar?: () => void;
  onToggleDismiss?: () => void;
}

export const CardActionButtons = ({
  isStarred = false,
  isDismissed = false,
  showMarkButtons = true,
  isInvertedTone = false,
  reviewBadge = null,
  detailAriaLabel,
  topClass,
  onOpenDetail,
  onToggleStar,
  onToggleDismiss,
}: CardActionButtonsProps) => (
  <div className={`absolute right-1.5 ${topClass} z-10 flex items-center gap-0.5`}>
    {reviewBadge === null ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenDetail();
        }}
        title={detailAriaLabel}
        aria-label={detailAriaLabel}
        className={`grid h-4 w-4 cursor-pointer place-items-center rounded transition ${
          isInvertedTone
            ? "text-white/75 hover:bg-white/20 hover:text-white"
            : "text-muted/45 hover:bg-subtle hover:text-brand"
        }`}
      >
        <Info className="h-3 w-3" />
      </button>
    ) : (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenDetail();
        }}
        title={`${reviewBadge.summary}（点击查看详情）`}
        aria-label={detailAriaLabel}
        className={`cursor-pointer rounded border px-1 py-0.5 text-[10px] leading-none font-semibold transition ${getReviewPillClass(
          reviewBadge.tone,
          isInvertedTone
        )}`}
      >
        {reviewBadge.label}
      </button>
    )}
    {showMarkButtons && onToggleStar !== undefined && onToggleDismiss !== undefined ? (
      <>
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
          {isDismissed ? <RotateCcw className="h-3 w-3" /> : <X className="h-3 w-3" />}
        </button>
      </>
    ) : null}
  </div>
);

export const TeacherReviewSummaryBar = ({
  badge,
  onOpenDetail,
}: {
  readonly badge: TeacherReviewBadge;
  readonly onOpenDetail: () => void;
}) => (
  <button
    type="button"
    onClick={onOpenDetail}
    className="border-line bg-subtle/70 hover:border-brand/50 hover:bg-brand-soft/35 flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition"
  >
    <div className="flex min-w-0 items-center gap-1.5">
      <span
        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] leading-none font-semibold ${getReviewPillClass(
          badge.tone,
          false
        )}`}
      >
        {badge.label}
      </span>
      <span className="text-ink truncate font-medium">{badge.summary}</span>
    </div>
    <span className="text-brand shrink-0 text-[11px] font-medium tabular-nums">
      细项 ({badge.factCount}) →
    </span>
  </button>
);

interface OptionFilterBarProps {
  distinctOptions: readonly string[];
  totalBuckets: number;
  sportFilter: string;
  dismissedInCourseCount: number;
  coursePrefix: string;
  onSetSportFilter: (sport: string) => void;
  onRestoreAll: (prefix: string) => void;
}

export const OptionFilterBar = ({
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

import { Info, RotateCcw, Star, X } from "lucide-react";

export const CardInfoIndicator = () => (
  <span
    aria-hidden="true"
    className="text-brand/65 group-hover:text-brand grid h-4 w-4 shrink-0 place-items-center rounded transition"
  >
    <Info className="h-3 w-3" />
  </span>
);

export const CardInfoButton = ({
  detailAriaLabel,
  isInvertedTone = false,
  onOpenDetail,
}: {
  readonly detailAriaLabel: string;
  readonly isInvertedTone?: boolean;
  readonly onOpenDetail: () => void;
}) => (
  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation();
      onOpenDetail();
    }}
    title={detailAriaLabel}
    aria-label={detailAriaLabel}
    className={`pointer-events-auto grid h-4 w-4 shrink-0 cursor-pointer place-items-center rounded transition ${
      isInvertedTone
        ? "text-white/85 hover:bg-white/20 hover:text-white"
        : "text-brand/65 hover:bg-brand-soft hover:text-brand"
    }`}
  >
    <Info className="h-3 w-3" />
  </button>
);

interface CardActionButtonsProps {
  isStarred?: boolean;
  isDismissed?: boolean;
  topClass: string;
  onToggleStar: () => void;
  onToggleDismiss: () => void;
}

export const CardActionButtons = ({
  isStarred = false,
  isDismissed = false,
  topClass,
  onToggleStar,
  onToggleDismiss,
}: CardActionButtonsProps) => (
  <div className={`absolute right-1.5 ${topClass} z-10 flex items-center gap-0.5`}>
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
  </div>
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

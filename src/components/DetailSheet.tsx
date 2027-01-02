import { ExternalLink } from "lucide-react";
import { useEffect, useRef } from "react";

import { useTeacherReview } from "@/data/teacherReviews";
import type { WorkflowTab } from "@/domain/candidates";
import type { IndexedDataset } from "@/domain/types";
import { trackEvent } from "@/services/telemetry";

import { CopyCodeChip } from "./CopyCodeChip";
import {
  buildDetailDrawerSignature,
  getReviewTagTone,
  resolveDetailSheetViewModel,
} from "./detailSheetHelpers";
import type { DetailDrawerState, DetailSheetViewModel } from "./detailSheetHelpers";
import { Sheet } from "./ui/sheet";

export type { DetailDrawerState } from "./detailSheetHelpers";

interface DetailSheetProps {
  drawer: DetailDrawerState;
  dataset: IndexedDataset;
  activeTab?: WorkflowTab;
  onClose: () => void;
}

const tagClassName = (tag: string) => {
  const tone = getReviewTagTone(tag);

  if (tone === "brand") {
    return "border-brand-border/80 bg-brand-soft text-brand border font-semibold";
  }

  if (tone === "danger") {
    return "border-danger-border/80 bg-danger-soft text-danger border font-semibold";
  }

  return "border-line bg-surface text-ink/80 border font-medium";
};

const formatFactLinkLabel = (label: string, date?: string) => {
  if (date === undefined) {
    return `查看${label}原文`;
  }

  return `查看${label}原文（${date}）`;
};

const formatFactLinkTitle = (date?: string) => {
  if (date === undefined) {
    return "查看频道原文";
  }

  return `查看频道原文（${date}）`;
};

const DetailMetadataSection = ({ vm }: { readonly vm: DetailSheetViewModel }) => {
  const hasMultiSlots = vm.slotEntries !== undefined && vm.slotEntries.length > 1;

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-xs">
        {hasMultiSlots ? null : (
          <>
            <dt className="text-muted">编号</dt>
            <dd className="m-0">
              {vm.codeStr ? (
                <CopyCodeChip
                  code={vm.codeStr}
                  copyValue={vm.rawCode}
                  telemetrySource="detail_sheet"
                />
              ) : (
                <span className="text-muted">—</span>
              )}
            </dd>
          </>
        )}

        <dt className="text-muted">教师</dt>
        <dd className="text-ink m-0 font-semibold">{vm.teacher}</dd>

        <dt className="text-muted">考核</dt>
        <dd className="text-ink m-0 font-semibold">{vm.exam}</dd>

        {hasMultiSlots ? null : (
          <>
            <dt className="text-muted">时间</dt>
            <dd className="text-brand m-0 font-semibold tabular-nums">{vm.timeText}</dd>
          </>
        )}

        <dt className="text-muted">周次</dt>
        <dd className="text-ink m-0 tabular-nums">{vm.weeksText}</dd>

        {hasMultiSlots ? null : (
          <>
            <dt className="text-muted">地点</dt>
            <dd className="text-ink m-0">{vm.placeText}</dd>
          </>
        )}

        <dt className="text-muted">板块</dt>
        <dd className="text-ink m-0">{vm.blockText}</dd>
      </dl>

      {hasMultiSlots && vm.slotEntries !== undefined ? (
        <div className="space-y-1.5">
          <div className="text-muted text-xs">可选班次（{vm.slotEntries.length}）</div>
          <div className="border-line divide-line/60 max-h-44 divide-y overflow-y-auto rounded-lg border text-xs">
            {vm.slotEntries.map((slot) => (
              <div
                key={slot.offerKey}
                className="flex items-center justify-between gap-2 px-3 py-1.5"
              >
                <div className="min-w-0">
                  <div className="text-brand font-semibold tabular-nums">{slot.timeText}</div>
                  <div className="text-muted truncate text-[11px]">{slot.placeText}</div>
                </div>
                {slot.codeStr ? (
                  <CopyCodeChip
                    code={slot.codeStr}
                    copyValue={slot.rawCode}
                    telemetrySource="detail_slot_list"
                  />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};

const useTrackDetailSheetOpen = ({
  drawer,
  vm,
  reviewsReady,
  hasReview,
  factCount,
  activeTab,
}: {
  readonly drawer: DetailDrawerState;
  readonly vm: DetailSheetViewModel | null;
  readonly reviewsReady: boolean;
  readonly hasReview: boolean;
  readonly factCount: number;
  readonly activeTab: WorkflowTab | undefined;
}) => {
  const lastTrackedSigRef = useRef("");
  const signature = buildDetailDrawerSignature(drawer);

  useEffect(() => {
    if (signature === "" || vm === null || drawer.kind === "closed") {
      lastTrackedSigRef.current = "";

      return;
    }

    if (!reviewsReady || lastTrackedSigRef.current === signature) {
      return;
    }

    lastTrackedSigRef.current = signature;
    trackEvent("detail_sheet_opened", {
      source: drawer.source ?? "unknown",
      active_tab: activeTab ?? "unknown",
      drawer_kind: drawer.kind,
      has_review: hasReview,
      fact_count: factCount,
      slot_count: vm.slotEntries?.length ?? 1,
      teacher: vm.teacher,
      course_code: vm.rawCode,
    });
  }, [activeTab, drawer, factCount, hasReview, reviewsReady, signature, vm]);
};

export const DetailSheet = ({ drawer, dataset, activeTab, onClose }: DetailSheetProps) => {
  const vm = resolveDetailSheetViewModel(drawer, dataset);
  const { ready: reviewsReady, review } = useTeacherReview(vm?.teacher ?? "", vm?.courseName);

  useTrackDetailSheetOpen({
    drawer,
    vm,
    reviewsReady,
    hasReview: review !== null,
    factCount: review?.facts.length ?? 0,
    activeTab,
  });

  if (!vm) {
    return null;
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => {
        if (!o) {
          onClose();
        }
      }}
      title={vm.title}
      subtitle={vm.subtitle}
    >
      <DetailMetadataSection vm={vm} />

      {review ? (
        <section
          aria-label="老师风评"
          className="border-line mt-5 flex flex-col gap-2.5 border-t pt-4"
        >
          <h3 className="text-ink m-0 text-xs font-semibold">老师风评</h3>

          <div className="border-line bg-subtle/65 flex flex-col gap-1.5 rounded-lg border px-3 py-2.5">
            {review.tags !== undefined && review.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {review.tags.map((tag) => (
                  <span
                    key={tag}
                    className={`rounded px-1.5 py-0.5 text-[10px] leading-none ${tagClassName(tag)}`}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}

            <p className="text-ink m-0 text-xs leading-relaxed font-medium">{review.summary}</p>
          </div>

          <dl className="divide-line/70 m-0 divide-y text-xs">
            {review.facts.map((fact) => (
              <div
                key={`${fact.label}-${fact.text}`}
                className="grid grid-cols-[40px_minmax(0,1fr)_20px] items-start gap-x-2.5 py-2 first:pt-0.5 last:pb-0.5"
              >
                <dt className="text-muted leading-5 font-medium">{fact.label}</dt>
                <dd className="text-ink m-0 leading-5">{fact.text}</dd>
                <a
                  href={fact.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    trackEvent("teacher_review_source_clicked", {
                      teacher: vm.teacher,
                      course_code: vm.rawCode,
                      fact_label: fact.label,
                      fact_date: fact.date ?? null,
                      active_tab: activeTab ?? "unknown",
                    });
                  }}
                  aria-label={formatFactLinkLabel(fact.label, fact.date)}
                  title={formatFactLinkTitle(fact.date)}
                  className="border-line/80 bg-surface text-muted hover:border-brand-border hover:bg-brand-soft hover:text-brand inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border transition"
                >
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            ))}
          </dl>

          <p className="text-muted m-0 pt-0.5 text-[11px] tabular-nums">
            评价更新于 {review.updatedAt}
          </p>
        </section>
      ) : null}
    </Sheet>
  );
};

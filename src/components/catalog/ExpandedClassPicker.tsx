import type { WorkflowTab } from "@/domain/candidates";
import { courseIdentity } from "@/domain/courseMeta";
import type { CandidateItem } from "@/domain/types";

import type { DetailDrawerState } from "../DetailSheet";
import { groupOffersByTeacher } from "./catalogHelpers";
import type { BackupPickingContext, GroupedOfferRow, TimetablePreview } from "./catalogHelpers";
import {
  collectDistinctOptions,
  resolveEffectiveTeacherBucket,
} from "./picker/classPickerBucketHelpers";
import { OptionFilterBar } from "./picker/ClassPickerControls";
import { ExpandedTeacherPanel } from "./picker/ExpandedTeacherPanel";
import { FLAT_OFFER_THRESHOLD, FlatOfferGrid } from "./picker/FlatOfferGrid";
import { TeacherBucketCard } from "./picker/TeacherBucketCard";
import type { useCardMarks } from "./useCardMarks";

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
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onOpenDrawer: (drawer: DetailDrawerState) => void;
}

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
  onOpenDrawer,
}: ExpandedClassPickerProps) => {
  const allowCross = allowCrossScope || activeTab === "retake";
  const teacherBuckets = groupOffersByTeacher(visibleGroups, selectedKeySet);
  const distinctOptions = collectDistinctOptions(visibleGroups);

  const effectiveTeacherBucket = resolveEffectiveTeacherBucket(teacherBuckets, focusedTeacherKey);

  const itemId = courseIdentity(item);
  const coursePrefix = `${itemId}|`;

  const baseBuckets =
    sportFilter !== "" && distinctOptions.length > 0
      ? teacherBuckets.filter((b) => b.option === sportFilter)
      : teacherBuckets;

  const flatOffers = baseBuckets.flatMap((b) => b.offers);
  const shouldFlattenOffers =
    baseBuckets.length > 1 &&
    baseBuckets.some((b) => b.offers.length > 1) &&
    flatOffers.length <= FLAT_OFFER_THRESHOLD;

  const displayedBuckets = [...baseBuckets].sort((a, b) => {
    const aRank = cardMarks.cardRank(`${itemId}|${a.bucketKey}`, a.pickedOffer !== null);

    const bRank = cardMarks.cardRank(`${itemId}|${b.bucketKey}`, b.pickedOffer !== null);

    return aRank - bRank;
  });

  const dismissedInCourseCount = [...cardMarks.dismissedCards].filter((k) =>
    k.startsWith(coursePrefix)
  ).length;

  if (teacherBuckets.length === 0) {
    return (
      <div className="border-line/60 bg-subtle/45 text-muted border-t px-4 py-3 text-xs">
        当前筛选条件下无可选同类班（可取消勾选“不看早八”查看全部）
      </div>
    );
  }

  const hideBucketGrid = teacherBuckets.length === 1 && effectiveTeacherBucket !== null;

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

      {shouldFlattenOffers ? (
        <FlatOfferGrid
          offers={flatOffers}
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
      ) : (
        <>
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
                  onOpenDrawer={onOpenDrawer}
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
              onOpenDrawer={onOpenDrawer}
            />
          )}
        </>
      )}
    </div>
  );
};

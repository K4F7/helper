import { backupPrimaryId } from "@/domain/selector";
import type { BackupTarget } from "@/domain/types";

import { QuickTip } from "../../ui/tooltip";
import { TABLE_GRID_COLS } from "../catalogHelpers";
import { CardInfoIndicator } from "../picker/ClassPickerControls";
import {
  buildPlaceInfo,
  getSingleRowBgClass,
  getSingleTeacherText,
  getSingleTimeText,
} from "./courseRowHelpers";
import type { CourseRowProps, SharedRowMeta } from "./courseRowHelpers";
import {
  CourseBadges,
  DupBadge,
  OverCapBadge,
  SingleActionButton,
  SingleTimeCell,
} from "./CourseRowShared";

const SingleTeacherCell = ({
  teacherText,
  code,
  showCodeSuffix,
}: {
  readonly teacherText: string;
  readonly code: string;
  readonly showCodeSuffix: boolean;
}) => (
  <div
    className="text-ink pointer-events-none relative z-10 flex min-w-0 items-center gap-1 font-medium"
    title={code === "" ? undefined : code}
  >
    <span className="truncate">
      {showCodeSuffix ? (
        <span>
          {teacherText}
          <span className="text-muted ml-1 font-mono text-[10px] font-normal">
            {code.slice(-4)}
          </span>
        </span>
      ) : (
        teacherText
      )}
    </span>
    {teacherText !== "" && teacherText !== "—" ? <CardInfoIndicator /> : null}
  </div>
);

interface SingleCourseRowProps {
  props: CourseRowProps;
  meta: SharedRowMeta;
}

export const SingleCourseRow = ({ props, meta }: SingleCourseRowProps) => {
  const {
    item,
    visibleGroups,
    activeTab,
    lockedSet,
    dupEquivalent,
    isDupOnlineName,
    backupMode,
    onSelectKey,
    onAddKey,
    onRemoveKey,
    onAddMooc,
    onRemoveMooc,
    onHoverPreview,
    onOpenDrawer,
  } = props;

  const [single] = visibleGroups;

  const hasConflict = single !== undefined && !meta.alreadySelected && single.conflicts.length > 0;

  const isLocked = single !== undefined && lockedSet.has(single.offerKey);
  const teacherText = getSingleTeacherText(single, item.teacher);
  const timeText = getSingleTimeText(single, meta.isExt, meta.isMooc);
  const { placeTooltip, shortPlace } = buildPlaceInfo(single);

  const singleTarget: BackupTarget =
    item.kind === "general"
      ? { kind: "general", key: item.key }
      : { kind: "course", key: single?.offerKey ?? item.key };

  const singleTargetId = backupPrimaryId(singleTarget.kind, singleTarget.key);

  const isBackupPrimarySelf = backupMode !== null && singleTargetId === backupMode.primaryId;

  const isBackedUp = backupMode !== null && backupMode.existingBackupKeys.has(singleTargetId);

  const handleSelectClick = () => {
    onHoverPreview(null);
    const canCross = meta.allowCross || (single?.isOverflow ?? false);

    if (item.kind === "general") {
      if (meta.isGeneralAdded) {
        onRemoveMooc(item.key);
      } else {
        onAddMooc(item.key);
      }

      return;
    }

    if (meta.isDirect) {
      if (meta.isDirectSelected) {
        onRemoveKey(item.key);
      } else {
        onAddKey(item.key, canCross);
      }

      return;
    }

    if (single !== undefined) {
      if (meta.alreadySelected) {
        onRemoveKey(single.offerKey);
      } else {
        onSelectKey(single.offerKey, single.sessions.at(0)?.rowId, canCross);
      }
    }
  };

  const handleOpenDetail = () => {
    onHoverPreview(null);

    if (item.kind === "general") {
      onOpenDrawer({ kind: "general", key: item.key, source: "single_row" });

      return;
    }

    onOpenDrawer({
      kind: "offer",
      offerKey: single?.offerKey ?? item.key,
      allowCrossScope: meta.allowCross || (single?.isOverflow ?? false),
      source: "single_row",
    });
  };

  return (
    <div
      title={placeTooltip === "" ? undefined : placeTooltip}
      onMouseEnter={() => {
        if (single !== undefined && single.sessions.some((s) => s.weekday > 0)) {
          onHoverPreview({
            code: item.code,
            courseName: item.name,
            block: item.block,
            name: single.option === "" ? item.name : `${item.name} · ${single.option}`,
            teacher: single.teacher,
            sessions: single.sessions,
            excludeOfferKeys:
              backupMode !== null && backupMode.primaryOfferKey !== null
                ? [backupMode.primaryOfferKey]
                : undefined,
            strictConflict: backupMode !== null,
          });
        }
      }}
      onMouseLeave={() => {
        onHoverPreview(null);
      }}
      className={`relative grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-2 px-3 py-2.5 text-xs transition @[600px]:gap-3 @[600px]:px-4 ${getSingleRowBgClass(
        isBackedUp,
        meta.alreadySelected,
        dupEquivalent,
        hasConflict
      )}`}
    >
      <button
        type="button"
        aria-label={`查看 ${item.name} 详情`}
        onClick={handleOpenDetail}
        className="focus-visible:ring-brand/50 absolute inset-0 cursor-pointer focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      />

      <div className="pointer-events-none relative z-10 flex min-w-0 items-center gap-1.5">
        <span aria-hidden="true" className="hidden h-3.5 w-3.5 shrink-0 @[600px]:block" />
        <CourseBadges
          item={item}
          displayName={meta.displayName}
          moduleShort={meta.moduleShort}
          isOfflineExamRisk={meta.isOfflineExamRisk}
          exam={meta.exam}
          isMooc={meta.isMooc}
          isExt={meta.isExt}
          extPlatform={meta.extPlatform}
          showOnlineOriginBadge={activeTab !== "online"}
        />
      </div>

      <SingleTeacherCell
        teacherText={teacherText}
        code={item.code}
        showCodeSuffix={activeTab === "online" && isDupOnlineName && item.code !== ""}
      />

      <div className="pointer-events-none relative z-10 truncate tabular-nums">
        <SingleTimeCell
          activeTab={activeTab}
          extPlatform={meta.extPlatform}
          isExt={meta.isExt}
          isMooc={meta.isMooc}
          shortPlace={shortPlace}
          placeTooltip={placeTooltip}
          timeText={timeText}
        />
      </div>

      <div className="pointer-events-none relative z-10 flex shrink-0 items-center justify-end gap-1.5 @[600px]:gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5 empty:hidden @[600px]:gap-2">
          <DupBadge dupEquivalent={dupEquivalent} isFreshmanGuoan={meta.isFreshmanGuoan} />
          {(single?.isCrossCampus ?? false) && activeTab !== "online" ? (
            <span className="text-warn text-[11px] font-medium">跨校区</span>
          ) : null}
          {hasConflict ? (
            <QuickTip content={`与《${single?.conflicts.join("》《")}》时间冲突`}>
              <span className="text-danger text-[11px] font-semibold">撞课</span>
            </QuickTip>
          ) : null}
          <OverCapBadge exceedsCap={meta.exceedsCap} />
        </div>
        <div className="pointer-events-auto">
          <SingleActionButton
            isLocked={isLocked}
            backupMode={backupMode}
            isBackupPrimarySelf={isBackupPrimarySelf}
            isBackedUp={isBackedUp}
            alreadySelected={meta.alreadySelected}
            hasConflict={hasConflict}
            dupEquivalent={dupEquivalent}
            single={single}
            onSelect={handleSelectClick}
            onToggleBackup={() => {
              onHoverPreview(null);
              backupMode?.onToggleBackup(singleTarget);
            }}
          />
        </div>
      </div>
    </div>
  );
};

import { Check, ChevronDown, ChevronRight } from "lucide-react";

import { directSelectCandidate } from "@/domain/candidates";
import type { WorkflowTab } from "@/domain/candidates";
import {
  dimensionShortLabel,
  examLabel,
  externalPlatformOf,
  isExternalOnlineCode,
  isFreshmanNationalSecurityCode,
  isSchoolMoocCode,
  stripOnlinePlatformSuffix,
} from "@/domain/classification";
import {
  MAX_BACKUPS_PER_COURSE,
  SCHOOL_MOOC_OFFLINE_EXAM_CREDIT,
} from "@/domain/constants";
import { fmtCredit } from "@/domain/format";
import { backupPrimaryId } from "@/domain/selector";
import type { BackupTarget, CandidateItem } from "@/domain/types";

import { QuickTip } from "../ui/tooltip";
import {
  compactPeriodText,
  groupOffersByTeacher,
  ROW_ACTION_BTN,
  renderExamTag,
  sharedTimeLabelOf,
  TABLE_GRID_COLS,
} from "./catalogHelpers";
import type {
  BackupPickingContext,
  GroupedOfferRow,
  TimetablePreview,
} from "./catalogHelpers";
import { ExpandedClassPicker } from "./ExpandedClassPicker";
import type { useCardMarks } from "./useCardMarks";

interface CourseRowProps {
  item: CandidateItem;
  visibleGroups: GroupedOfferRow[];
  activeTab: WorkflowTab;
  allowCrossScope: boolean;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  selectedMoocSet: ReadonlySet<string>;
  dupEquivalent: string | null;
  isDupOnlineName: boolean;
  remainingCredits: number;
  backupMode: BackupPickingContext | null;
  isExpanded: boolean;
  focusedTeacherKey: string | null;
  sportFilter: string;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
  onToggleExpand: (rowIdKey: string) => void;
  onSetFocusedTeacherKey: (key: string | null) => void;
  onSetSportFilter: (sport: string) => void;
  onSetTeacherDayFilter: (day: number) => void;
  onSelectKey: (
    offerKey: string,
    rowId?: string | number,
    allowCrossScope?: boolean
  ) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

const SHORT_PLACE_SUFFIX_RE = /[（(]\d+[)）]\s*$/u;

const extPlatformLabel = (platform: ReturnType<typeof externalPlatformOf>) => {
  if (platform === "erya") {
    return "尔雅";
  }

  if (platform === "zhihuishu") {
    return "智慧树";
  }

  return "外校";
};

const buildPlaceInfo = (single: GroupedOfferRow | undefined) => {
  if (single === undefined) {
    return { placeTooltip: "", shortPlace: "" };
  }

  const fullPlaces = new Set<string>();
  const shortPlaces = new Set<string>();

  for (const session of single.sessions) {
    if (session.place !== "") {
      fullPlaces.add(session.place);
    }

    const cleaned = session.place.replace(SHORT_PLACE_SUFFIX_RE, "").trim();

    if (cleaned !== "") {
      shortPlaces.add(cleaned);
    }
  }

  return {
    placeTooltip: [...fullPlaces].join("；"),
    shortPlace: [...shortPlaces].join(" / "),
  };
};

const getSingleTeacherText = (
  single: GroupedOfferRow | undefined,
  fallbackTeacher: string
) => {
  if (single === undefined) {
    return fallbackTeacher;
  }

  return single.option === ""
    ? single.teacher
    : `${single.teacher} · ${single.option}`;
};

const getSingleTimeText = (
  single: GroupedOfferRow | undefined,
  isExt: boolean,
  isMooc: boolean
) => {
  if (single !== undefined && single.sessions.some((s) => s.weekday > 0)) {
    return compactPeriodText(single.sessions);
  }

  if (isExt) {
    return "外校网课";
  }

  return isMooc ? "校级慕课" : "线上";
};

const getSingleRowBgClass = (
  isBackedUp: boolean,
  alreadySelected: boolean,
  dupEquivalent: string | null,
  hasConflict: boolean
) => {
  if (isBackedUp) {
    return "bg-amber-50/75";
  }

  if (alreadySelected) {
    return "bg-brand-soft/45";
  }

  if (dupEquivalent !== null || hasConflict) {
    return "bg-danger-soft/15 hover:bg-danger-soft/25";
  }

  return "hover:bg-subtle/60";
};

const getBackupButtonClass = (isBlocked: boolean, isBackedUp: boolean) => {
  if (isBlocked) {
    return "border-line bg-subtle text-muted/60 cursor-not-allowed";
  }

  if (isBackedUp) {
    return "cursor-pointer border-amber-500 bg-amber-500 text-white hover:bg-amber-600";
  }

  return "bg-surface cursor-pointer border-amber-400/80 text-amber-800 hover:border-amber-500 hover:bg-amber-50";
};

const getBackupButtonTitle = (
  isBackedUp: boolean,
  hasConflict: boolean,
  isFull: boolean,
  single: GroupedOfferRow | undefined
) => {
  if (isBackedUp) {
    return "";
  }

  if (hasConflict) {
    return `与课表内其他主选课冲突：${single?.conflicts.join("、")}`;
  }

  if (isFull) {
    return `每门课最多设 ${MAX_BACKUPS_PER_COURSE} 个备选`;
  }

  return "";
};

const getBackupButtonLabel = (isBackedUp: boolean, isFull: boolean) => {
  if (isBackedUp) {
    return "已备选";
  }

  return isFull ? `已满${MAX_BACKUPS_PER_COURSE}` : "设备选";
};

const getSelectButtonClass = (
  isOverflow: boolean,
  alreadySelected: boolean,
  hasWarning: boolean
) => {
  if (isOverflow) {
    if (alreadySelected) {
      return "border-orange-500 bg-orange-500 text-white hover:bg-orange-600";
    }

    if (hasWarning) {
      return "border-danger-border text-danger hover:bg-danger-soft bg-orange-50/60";
    }

    return "border-orange-400 bg-orange-50 text-orange-800 hover:border-orange-500 hover:bg-orange-100";
  }

  if (alreadySelected) {
    return "border-brand bg-brand hover:bg-brand-hover text-white";
  }

  if (hasWarning) {
    return "border-danger-border bg-surface text-danger hover:bg-danger-soft";
  }

  return "border-line-strong bg-surface text-ink hover:border-brand hover:text-brand";
};

const getSelectButtonLabel = (
  isOverflow: boolean,
  alreadySelected: boolean
) => {
  if (isOverflow) {
    return alreadySelected ? "已捡漏" : "捡漏";
  }

  return alreadySelected ? "已选" : "选课";
};

interface DupBadgeProps {
  dupEquivalent: string | null;
  isFreshmanGuoan: boolean;
}

const DupBadge = ({ dupEquivalent, isFreshmanGuoan }: DupBadgeProps) => {
  if (dupEquivalent === null) {
    return null;
  }

  if (isFreshmanGuoan) {
    return (
      <QuickTip content={`与已选《${dupEquivalent}》二选一，点选后将自动替换`}>
        <span className="text-brand text-[11px] font-medium">二选一</span>
      </QuickTip>
    );
  }

  return (
    <QuickTip content={`与已选《${dupEquivalent}》互斥，不可重复选修`}>
      <span className="text-danger text-[11px] font-semibold">重复课</span>
    </QuickTip>
  );
};

interface CourseBadgesProps {
  item: CandidateItem;
  displayName: string;
  moduleShort: string;
  isOfflineExamRisk: boolean;
  exam: string;
  isMooc: boolean;
  isExt: boolean;
  extPlatform: ReturnType<typeof externalPlatformOf>;
  showOnlineOriginBadge: boolean;
}

const CourseBadges = ({
  item,
  displayName,
  moduleShort,
  isOfflineExamRisk,
  exam,
  isMooc,
  isExt,
  extPlatform,
  showOnlineOriginBadge,
}: CourseBadgesProps) => (
  <>
    <span
      className="text-ink truncate text-[13px] font-semibold"
      title={item.name}
    >
      {displayName}
    </span>
    {moduleShort === "" ? null : (
      <span className="bg-subtle text-muted shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium">
        {moduleShort}
      </span>
    )}
    {showOnlineOriginBadge && isMooc ? (
      <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
        校级
      </span>
    ) : null}
    {showOnlineOriginBadge && !isMooc && isExt ? (
      <span className="bg-warn-soft text-warn shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
        {extPlatformLabel(extPlatform)}
      </span>
    ) : null}
    <span className="text-muted shrink-0 text-[11px] tabular-nums">
      {fmtCredit(item.credit)}分
    </span>
    {isOfflineExamRisk ? (
      <QuickTip
        content={`${SCHOOL_MOOC_OFFLINE_EXAM_CREDIT} 学分及以上校级慕课通常需线下期末考`}
      >
        <span className="bg-warn-soft text-warn shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
          常线下考
        </span>
      </QuickTip>
    ) : null}
    {renderExamTag(exam)}
  </>
);

interface SingleTimeCellProps {
  activeTab: WorkflowTab;
  extPlatform: ReturnType<typeof externalPlatformOf>;
  isExt: boolean;
  isMooc: boolean;
  shortPlace: string;
  placeTooltip: string;
  timeText: string;
}

const SingleTimeCell = ({
  activeTab,
  extPlatform,
  isExt,
  isMooc,
  shortPlace,
  placeTooltip,
  timeText,
}: SingleTimeCellProps) => {
  if (activeTab === "online") {
    if (extPlatform === "erya") {
      return (
        <span className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          尔雅
        </span>
      );
    }

    if (extPlatform === "zhihuishu") {
      return (
        <span className="bg-warn-soft text-warn inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
          智慧树
        </span>
      );
    }

    if (isExt) {
      return (
        <span className="bg-warn-soft text-warn inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
          外校网课
        </span>
      );
    }

    if (isMooc) {
      return (
        <span className="bg-brand-soft text-brand inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
          校级慕课
        </span>
      );
    }

    return <span className="text-muted">线上</span>;
  }

  if (shortPlace !== "") {
    return (
      <QuickTip content={placeTooltip === "" ? shortPlace : placeTooltip}>
        <div className="min-w-0">
          <div className="text-brand truncate">{timeText}</div>
          <div className="text-muted truncate text-[10px]">{shortPlace}</div>
        </div>
      </QuickTip>
    );
  }

  return <span className="text-brand">{timeText}</span>;
};

interface SingleActionButtonProps {
  isLocked: boolean;
  backupMode: BackupPickingContext | null;
  isBackupPrimarySelf: boolean;
  isBackedUp: boolean;
  alreadySelected: boolean;
  hasConflict: boolean;
  dupEquivalent: string | null;
  single: GroupedOfferRow | undefined;
  singleTarget: BackupTarget;
  onSelect: () => void;
  onToggleBackup: () => void;
}

const SingleActionButton = ({
  isLocked,
  backupMode,
  isBackupPrimarySelf,
  isBackedUp,
  alreadySelected,
  hasConflict,
  dupEquivalent,
  single,
  onSelect,
  onToggleBackup,
}: SingleActionButtonProps) => {
  if (isLocked) {
    return (
      <span
        className={`${ROW_ACTION_BTN} border-line bg-subtle text-muted font-medium`}
      >
        已预选
      </span>
    );
  }

  if (backupMode !== null) {
    if (isBackupPrimarySelf) {
      return (
        <span
          className={`${ROW_ACTION_BTN} border-brand-border bg-brand-soft text-brand font-medium`}
        >
          当前主选
        </span>
      );
    }

    if (alreadySelected) {
      return (
        <span
          title="已在当前主课表中"
          className={`${ROW_ACTION_BTN} border-line bg-subtle text-muted font-medium`}
        >
          已选
        </span>
      );
    }

    const isBlocked = !isBackedUp && (backupMode.isFull || hasConflict);

    const backupTitle = getBackupButtonTitle(
      isBackedUp,
      hasConflict,
      backupMode.isFull,
      single
    );

    return (
      <button
        type="button"
        disabled={isBlocked}
        title={backupTitle === "" ? undefined : backupTitle}
        onClick={onToggleBackup}
        className={`${ROW_ACTION_BTN} ${getBackupButtonClass(
          isBlocked,
          isBackedUp
        )}`}
      >
        {getBackupButtonLabel(isBackedUp, backupMode.isFull)}
      </button>
    );
  }

  const isOverflow = single?.isOverflow === true;

  return (
    <button
      type="button"
      title={
        isOverflow
          ? "外班班次：第一轮不对本班开放，需第二轮选课有余位时捡漏"
          : undefined
      }
      onClick={onSelect}
      className={`${ROW_ACTION_BTN} cursor-pointer ${getSelectButtonClass(
        isOverflow,
        alreadySelected,
        dupEquivalent !== null || hasConflict
      )}`}
    >
      {getSelectButtonLabel(isOverflow, alreadySelected)}
    </button>
  );
};

interface SharedRowMeta {
  allowCross: boolean;
  isDirect: boolean;
  isDirectSelected: boolean;
  isGeneralAdded: boolean;
  alreadySelected: boolean;
  exam: string;
  isExt: boolean;
  isMooc: boolean;
  isFreshmanGuoan: boolean;
  isOfflineExamRisk: boolean;
  extPlatform: ReturnType<typeof externalPlatformOf>;
  displayName: string;
  moduleShort: string;
  exceedsCap: boolean;
}

const OverCapBadge = ({ exceedsCap }: { exceedsCap: boolean }) =>
  exceedsCap ? (
    <QuickTip content="选修此课将超过本学期可修学分上限">
      <span className="text-danger text-[11px] font-medium whitespace-nowrap">
        超可修学分上限
      </span>
    </QuickTip>
  ) : null;

interface SingleCourseRowProps {
  props: CourseRowProps;
  meta: SharedRowMeta;
}

const SingleCourseRow = ({ props, meta }: SingleCourseRowProps) => {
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
  } = props;

  const [single] = visibleGroups;

  const hasConflict =
    single !== undefined &&
    !meta.alreadySelected &&
    single.conflicts.length > 0;

  const isLocked = single !== undefined && lockedSet.has(single.offerKey);
  const teacherText = getSingleTeacherText(single, item.teacher);
  const timeText = getSingleTimeText(single, meta.isExt, meta.isMooc);
  const { placeTooltip, shortPlace } = buildPlaceInfo(single);

  const singleTarget: BackupTarget =
    item.kind === "general"
      ? { kind: "general", key: item.key }
      : { kind: "course", key: single?.offerKey ?? item.key };

  const singleTargetId = backupPrimaryId(singleTarget.kind, singleTarget.key);

  const isBackupPrimarySelf =
    backupMode !== null && singleTargetId === backupMode.primaryId;

  const isBackedUp =
    backupMode !== null && backupMode.existingBackupKeys.has(singleTargetId);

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

  return (
    <div
      title={placeTooltip === "" ? undefined : placeTooltip}
      onMouseEnter={() => {
        if (
          single !== undefined &&
          single.sessions.some((s) => s.weekday > 0)
        ) {
          onHoverPreview({
            code: item.code,
            courseName: item.name,
            block: item.block,
            name:
              single.option === ""
                ? item.name
                : `${item.name} · ${single.option}`,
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
      className={`grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-xs transition ${getSingleRowBgClass(
        isBackedUp,
        meta.alreadySelected,
        dupEquivalent,
        hasConflict
      )}`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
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

      <div
        className="text-ink truncate font-medium"
        title={item.code === "" ? undefined : item.code}
      >
        {activeTab === "online" && isDupOnlineName && item.code !== "" ? (
          <span>
            {teacherText}
            <span className="text-muted ml-1 font-mono text-[10px] font-normal">
              {item.code.slice(-4)}
            </span>
          </span>
        ) : (
          teacherText
        )}
      </div>

      <div className="truncate tabular-nums">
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

      <div className="flex shrink-0 items-center justify-end gap-2">
        <DupBadge
          dupEquivalent={dupEquivalent}
          isFreshmanGuoan={meta.isFreshmanGuoan}
        />
        {(single?.isCrossCampus ?? false) && activeTab !== "online" ? (
          <span className="text-warn text-[11px] font-medium">跨校区</span>
        ) : null}
        {hasConflict ? (
          <QuickTip content={`与《${single?.conflicts.join("》《")}》时间冲突`}>
            <span className="text-danger text-[11px] font-semibold">撞课</span>
          </QuickTip>
        ) : null}
        <OverCapBadge exceedsCap={meta.exceedsCap} />
        <SingleActionButton
          isLocked={isLocked}
          backupMode={backupMode}
          isBackupPrimarySelf={isBackupPrimarySelf}
          isBackedUp={isBackedUp}
          alreadySelected={meta.alreadySelected}
          hasConflict={hasConflict}
          dupEquivalent={dupEquivalent}
          single={single}
          singleTarget={singleTarget}
          onSelect={handleSelectClick}
          onToggleBackup={() => {
            onHoverPreview(null);
            backupMode?.onToggleBackup(singleTarget);
          }}
        />
      </div>
    </div>
  );
};

interface MultiTeacherCellProps {
  pickedGroup: GroupedOfferRow | undefined;
  teacherBuckets: ReturnType<typeof groupOffersByTeacher>;
  visibleGroups: GroupedOfferRow[];
}

const MultiTeacherCell = ({
  pickedGroup,
  teacherBuckets,
  visibleGroups,
}: MultiTeacherCellProps) => {
  if (pickedGroup !== undefined) {
    return (
      <span className="text-brand font-semibold">
        {pickedGroup.option === ""
          ? pickedGroup.teacher
          : `${pickedGroup.teacher}·${pickedGroup.option}`}
      </span>
    );
  }

  const [singleBucket] = teacherBuckets;

  if (teacherBuckets.length === 1 && singleBucket !== undefined) {
    return (
      <span className="text-ink font-medium">
        {singleBucket.option === ""
          ? singleBucket.teacher
          : `${singleBucket.teacher} · ${singleBucket.option}`}
        <span className="text-muted ml-1 font-normal">
          ({visibleGroups.length}班)
        </span>
      </span>
    );
  }

  return (
    <span className="text-muted">
      {teacherBuckets.length} 位老师
      {visibleGroups.every((g) => g.isMinor) ? " · 辅修班" : ""}
    </span>
  );
};

interface MultiTimeCellProps {
  pickedGroup: GroupedOfferRow | undefined;
  sharedTime: string | null;
  freeCount: number;
}

const MultiTimeCell = ({
  pickedGroup,
  sharedTime,
  freeCount,
}: MultiTimeCellProps) => {
  if (pickedGroup !== undefined) {
    return (
      <span className="text-brand font-medium">
        {compactPeriodText(pickedGroup.sessions)}
      </span>
    );
  }

  if (sharedTime !== null) {
    return (
      <span className={freeCount > 0 ? "text-brand" : "text-danger"}>
        {freeCount > 0 ? sharedTime : `${sharedTime} · 冲突`}
      </span>
    );
  }

  if (freeCount > 0) {
    return <span className="text-muted">{freeCount} 个无冲突</span>;
  }

  return <span className="text-danger">均冲突</span>;
};

interface MultiStatusBadgeProps {
  backedUpGroupCount: number;
  pickedGroup: GroupedOfferRow | undefined;
  hasOverflowGroup: boolean;
}

const MultiStatusBadge = ({
  backedUpGroupCount,
  pickedGroup,
  hasOverflowGroup,
}: MultiStatusBadgeProps) => {
  if (backedUpGroupCount > 0) {
    return (
      <span
        className={`${ROW_ACTION_BTN} gap-1 border-amber-500 bg-amber-500 text-white`}
      >
        <Check className="h-3 w-3" />含{backedUpGroupCount}备
      </span>
    );
  }

  if (pickedGroup !== undefined) {
    return (
      <span
        className={`${ROW_ACTION_BTN} gap-1 ${
          pickedGroup.isOverflow
            ? "border-orange-500 bg-orange-500 text-white"
            : "border-brand bg-brand text-white"
        }`}
      >
        <Check className="h-3 w-3" />
        {pickedGroup.isOverflow ? "已捡漏" : "已选"}
      </span>
    );
  }

  if (hasOverflowGroup) {
    return (
      <span className="rounded border border-orange-300/80 bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
        含捡漏班
      </span>
    );
  }

  return null;
};

interface MultiOfferRowProps {
  props: CourseRowProps;
  meta: SharedRowMeta;
  rowIdKey: string;
  pickedGroup: GroupedOfferRow | undefined;
}

const MultiOfferRow = ({
  props,
  meta,
  rowIdKey,
  pickedGroup,
}: MultiOfferRowProps) => {
  const {
    item,
    visibleGroups,
    activeTab,
    lockedSet,
    selectedKeySet,
    dupEquivalent,
    backupMode,
    isExpanded,
    focusedTeacherKey,
    sportFilter,
    teacherDayFilter,
    cardMarks,
    onToggleExpand,
    onSetFocusedTeacherKey,
    onSetSportFilter,
    onSetTeacherDayFilter,
    onSelectKey,
    onRemoveKey,
    onSelectAdminPartner,
    onHoverPreview,
  } = props;

  const teacherBuckets = groupOffersByTeacher(visibleGroups, selectedKeySet);

  const freeCount = visibleGroups.filter(
    (g) => g.conflicts.length === 0
  ).length;

  const sharedTime = sharedTimeLabelOf(visibleGroups);

  const backedUpGroupCount =
    backupMode === null
      ? 0
      : visibleGroups.filter((g) =>
          backupMode.existingBackupKeys.has(
            backupPrimaryId("course", g.offerKey)
          )
        ).length;

  return (
    <div className={meta.alreadySelected ? "bg-brand-soft/35" : ""}>
      <button
        type="button"
        onClick={() => {
          onToggleExpand(rowIdKey);
        }}
        aria-expanded={isExpanded}
        className={`grid min-h-[48px] w-full ${TABLE_GRID_COLS} hover:bg-subtle/60 cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-xs transition`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {isExpanded ? (
            <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronRight className="text-muted h-3.5 w-3.5 shrink-0" />
          )}
          <CourseBadges
            item={item}
            displayName={meta.displayName}
            moduleShort={meta.moduleShort}
            isOfflineExamRisk={meta.isOfflineExamRisk}
            exam={meta.exam}
            isMooc={meta.isMooc}
            isExt={meta.isExt}
            extPlatform={meta.extPlatform}
            showOnlineOriginBadge={false}
          />
        </div>

        <div className="text-ink truncate">
          <MultiTeacherCell
            pickedGroup={pickedGroup}
            teacherBuckets={teacherBuckets}
            visibleGroups={visibleGroups}
          />
        </div>

        <div className="truncate tabular-nums">
          <MultiTimeCell
            pickedGroup={pickedGroup}
            sharedTime={sharedTime}
            freeCount={freeCount}
          />
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          <DupBadge
            dupEquivalent={dupEquivalent}
            isFreshmanGuoan={meta.isFreshmanGuoan}
          />
          <OverCapBadge exceedsCap={meta.exceedsCap} />
          <MultiStatusBadge
            backedUpGroupCount={backedUpGroupCount}
            pickedGroup={pickedGroup}
            hasOverflowGroup={visibleGroups.some((g) => g.isOverflow)}
          />
        </div>
      </button>

      {isExpanded ? (
        <ExpandedClassPicker
          item={item}
          visibleGroups={visibleGroups}
          activeTab={activeTab}
          selectedKeySet={selectedKeySet}
          lockedSet={lockedSet}
          allowCrossScope={meta.allowCross}
          excludeOfferKeys={
            backupMode !== null && backupMode.primaryOfferKey !== null
              ? [backupMode.primaryOfferKey]
              : undefined
          }
          backupMode={backupMode}
          focusedTeacherKey={focusedTeacherKey}
          sportFilter={sportFilter}
          teacherDayFilter={teacherDayFilter}
          cardMarks={cardMarks}
          onSetFocusedTeacherKey={onSetFocusedTeacherKey}
          onSetSportFilter={onSetSportFilter}
          onSetTeacherDayFilter={onSetTeacherDayFilter}
          onSelectKey={onSelectKey}
          onRemoveKey={onRemoveKey}
          onSelectAdminPartner={onSelectAdminPartner}
          onHoverPreview={onHoverPreview}
        />
      ) : null}
    </div>
  );
};

export const CourseRow = (props: CourseRowProps) => {
  const {
    item,
    visibleGroups,
    activeTab,
    allowCrossScope,
    selectedKeySet,
    selectedMoocSet,
    remainingCredits,
  } = props;

  const isDirect = directSelectCandidate(item);
  const isMooc = isSchoolMoocCode(item.code);
  const extPlatform = externalPlatformOf(item.code, item.name);
  const pickedGroup = visibleGroups.find((g) => selectedKeySet.has(g.offerKey));
  const isDirectSelected = isDirect && selectedKeySet.has(item.key);

  const isGeneralAdded =
    item.kind === "general" && selectedMoocSet.has(item.key);

  const alreadySelected =
    pickedGroup !== undefined || isDirectSelected || isGeneralAdded;

  const meta: SharedRowMeta = {
    allowCross: allowCrossScope || activeTab === "retake",
    isDirect,
    isDirectSelected,
    isGeneralAdded,
    alreadySelected,
    exam: examLabel(item),
    isExt: isExternalOnlineCode(item.code),
    isMooc,
    isFreshmanGuoan: isFreshmanNationalSecurityCode(item.code),
    isOfflineExamRisk: isMooc && item.credit >= SCHOOL_MOOC_OFFLINE_EXAM_CREDIT,
    extPlatform,
    displayName:
      activeTab === "online" && extPlatform !== null
        ? stripOnlinePlatformSuffix(item.name)
        : item.name,
    moduleShort: dimensionShortLabel(item.block),
    exceedsCap: !alreadySelected && item.credit > remainingCredits,
  };

  if (item.kind === "general" || isDirect || visibleGroups.length <= 1) {
    return <SingleCourseRow props={props} meta={meta} />;
  }

  return (
    <MultiOfferRow
      props={props}
      meta={meta}
      rowIdKey={`${item.kind}-${item.key}`}
      pickedGroup={pickedGroup}
    />
  );
};

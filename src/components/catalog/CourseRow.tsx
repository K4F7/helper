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
import type { CandidateItem } from "@/domain/types";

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

export function CourseRow({
  item,
  visibleGroups,
  activeTab,
  allowCrossScope,
  lockedSet,
  selectedKeySet,
  selectedMoocSet,
  dupEquivalent,
  isDupOnlineName,
  remainingCredits,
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
  onAddKey,
  onRemoveKey,
  onAddMooc,
  onRemoveMooc,
  onSelectAdminPartner,
  onHoverPreview,
}: CourseRowProps) {
  const allowCross = allowCrossScope || activeTab === "retake";
  const rowIdKey = `${item.kind}-${item.key}`;
  const isDirect = directSelectCandidate(item);
  const exam = examLabel(item);
  const isExt = isExternalOnlineCode(item.code);
  const isMooc = isSchoolMoocCode(item.code);
  const isFreshmanGuoan = isFreshmanNationalSecurityCode(item.code);

  const isOfflineExamRisk =
    isMooc && item.credit >= SCHOOL_MOOC_OFFLINE_EXAM_CREDIT;

  const extPlatform = externalPlatformOf(item.code, item.name);

  const displayName =
    activeTab === "online" && extPlatform
      ? stripOnlinePlatformSuffix(item.name)
      : item.name;

  const moduleShort = dimensionShortLabel(item.block);

  const offlineExamBadge = isOfflineExamRisk ? (
    <QuickTip
      content={`${SCHOOL_MOOC_OFFLINE_EXAM_CREDIT} 学分及以上校级慕课通常需线下期末考`}
    >
      <span className="bg-warn-soft text-warn shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
        常线下考
      </span>
    </QuickTip>
  ) : null;

  const dupBadge = dupEquivalent ? (
    isFreshmanGuoan ? (
      <QuickTip content={`与已选《${dupEquivalent}》二选一，点选后将自动替换`}>
        <span className="text-brand text-[11px] font-medium">二选一</span>
      </QuickTip>
    ) : (
      <QuickTip content={`与已选《${dupEquivalent}》互斥，不可重复选修`}>
        <span className="text-danger text-[11px] font-semibold">重复课</span>
      </QuickTip>
    )
  ) : null;

  const pickedGroup = visibleGroups.find((g) => selectedKeySet.has(g.offerKey));
  const isDirectSelected = isDirect && selectedKeySet.has(item.key);

  const isGeneralAdded =
    item.kind === "general" && selectedMoocSet.has(item.key);

  const alreadySelected = Boolean(
    pickedGroup || isDirectSelected || isGeneralAdded
  );

  const exceedsCap = !alreadySelected && item.credit > remainingCredits;

  const overCapBadge = exceedsCap ? (
    <QuickTip content="选修此课将超过本学期可修学分上限">
      <span className="text-danger text-[11px] font-medium whitespace-nowrap">
        超可修学分上限
      </span>
    </QuickTip>
  ) : null;

  if (item.kind === "general" || isDirect || visibleGroups.length <= 1) {
    const single = visibleGroups[0];

    const hasConflict = Boolean(
      single && !alreadySelected && single.conflicts.length > 0
    );

    const isLocked = Boolean(single && lockedSet.has(single.offerKey));

    const teacherText = single
      ? single.option
        ? `${single.teacher} · ${single.option}`
        : single.teacher
      : item.teacher;

    const timeText =
      single && single.sessions.some((s) => s.weekday > 0)
        ? compactPeriodText(single.sessions)
        : isExt
          ? "外校网课"
          : isMooc
            ? "校级慕课"
            : "线上";

    const placeTooltip = single
      ? [...new Set(single.sessions.map((s) => s.place).filter(Boolean))].join(
          "；"
        )
      : "";

    const shortPlace = single
      ? [
          ...new Set(
            single.sessions
              .map((s) => s.place.replace(/[（(]\d+[)）]\s*$/, "").trim())
              .filter(Boolean)
          ),
        ].join(" / ")
      : "";

    const singleTarget =
      item.kind === "general"
        ? { kind: "general" as const, key: item.key }
        : { kind: "course" as const, key: single?.offerKey ?? item.key };

    const singleTargetId = backupPrimaryId(singleTarget.kind, singleTarget.key);

    const isBackupPrimarySelf = Boolean(
      backupMode && singleTargetId === backupMode.primaryId
    );

    const isBackedUp = Boolean(
      backupMode && backupMode.existingBackupKeys.has(singleTargetId)
    );

    return (
      <div
        title={placeTooltip || undefined}
        onMouseEnter={() => {
          if (single && single.sessions.some((s) => s.weekday > 0)) {
            onHoverPreview({
              code: item.code,
              courseName: item.name,
              block: item.block,
              name: single.option
                ? `${item.name} · ${single.option}`
                : item.name,
              teacher: single.teacher,
              sessions: single.sessions,
              excludeOfferKeys: backupMode?.primaryOfferKey
                ? [backupMode.primaryOfferKey]
                : undefined,
              strictConflict: Boolean(backupMode),
            });
          }
        }}
        onMouseLeave={() => onHoverPreview(null)}
        className={`grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-xs transition ${
          isBackedUp
            ? "bg-amber-50/75"
            : alreadySelected
              ? "bg-brand-soft/45"
              : dupEquivalent || hasConflict
                ? "bg-danger-soft/15 hover:bg-danger-soft/25"
                : "hover:bg-subtle/60"
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span
            className="text-ink truncate text-[13px] font-semibold"
            title={item.name}
          >
            {displayName}
          </span>
          {moduleShort ? (
            <span className="bg-subtle text-muted shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium">
              {moduleShort}
            </span>
          ) : null}
          {activeTab !== "online" && isMooc ? (
            <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
              校级
            </span>
          ) : activeTab !== "online" && isExt ? (
            <span className="bg-warn-soft text-warn shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
              {extPlatform === "erya"
                ? "尔雅"
                : extPlatform === "zhihuishu"
                  ? "智慧树"
                  : "外校"}
            </span>
          ) : null}
          <span className="text-muted shrink-0 text-[11px] tabular-nums">
            {fmtCredit(item.credit)}分
          </span>
          {offlineExamBadge}
          {renderExamTag(exam)}
        </div>

        <div
          className="text-ink truncate font-medium"
          title={item.code || undefined}
        >
          {activeTab === "online" && isDupOnlineName && item.code ? (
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
          {activeTab === "online" ? (
            extPlatform === "erya" ? (
              <span className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                尔雅
              </span>
            ) : extPlatform === "zhihuishu" ? (
              <span className="bg-warn-soft text-warn inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
                智慧树
              </span>
            ) : isExt ? (
              <span className="bg-warn-soft text-warn inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
                外校网课
              </span>
            ) : isMooc ? (
              <span className="bg-brand-soft text-brand inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
                校级慕课
              </span>
            ) : (
              <span className="text-muted">线上</span>
            )
          ) : shortPlace ? (
            <QuickTip content={placeTooltip || shortPlace}>
              <div className="min-w-0">
                <div className="text-brand truncate">{timeText}</div>
                <div className="text-muted truncate text-[10px]">
                  {shortPlace}
                </div>
              </div>
            </QuickTip>
          ) : (
            <span className="text-brand">{timeText}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          {dupBadge}
          {single?.isCrossCampus && activeTab !== "online" ? (
            <span className="text-warn text-[11px] font-medium">跨校区</span>
          ) : null}
          {hasConflict ? (
            <QuickTip
              content={`与《${single?.conflicts.join("》《")}》时间冲突`}
            >
              <span className="text-danger text-[11px] font-semibold">
                撞课
              </span>
            </QuickTip>
          ) : null}
          {overCapBadge}

          {isLocked ? (
            <span
              className={`${ROW_ACTION_BTN} border-line bg-subtle text-muted font-medium`}
            >
              已预选
            </span>
          ) : backupMode ? (
            isBackupPrimarySelf ? (
              <span
                className={`${ROW_ACTION_BTN} border-brand-border bg-brand-soft text-brand font-medium`}
              >
                当前主选
              </span>
            ) : alreadySelected ? (
              <span
                title="已在当前主课表中"
                className={`${ROW_ACTION_BTN} border-line bg-subtle text-muted font-medium`}
              >
                已选
              </span>
            ) : (
              <button
                type="button"
                disabled={!isBackedUp && (backupMode.isFull || hasConflict)}
                title={
                  !isBackedUp && hasConflict
                    ? `与课表内其他主选课冲突：${single?.conflicts.join("、")}`
                    : !isBackedUp && backupMode.isFull
                      ? `每门课最多设 ${MAX_BACKUPS_PER_COURSE} 个备选`
                      : undefined
                }
                onClick={() => {
                  onHoverPreview(null);
                  backupMode.onToggleBackup(singleTarget);
                }}
                className={`${ROW_ACTION_BTN} ${
                  !isBackedUp && (backupMode.isFull || hasConflict)
                    ? "border-line bg-subtle text-muted/60 cursor-not-allowed"
                    : isBackedUp
                      ? "cursor-pointer border-amber-500 bg-amber-500 text-white hover:bg-amber-600"
                      : "bg-surface cursor-pointer border-amber-400/80 text-amber-800 hover:border-amber-500 hover:bg-amber-50"
                }`}
              >
                {isBackedUp
                  ? "已备选"
                  : backupMode.isFull
                    ? `已满${MAX_BACKUPS_PER_COURSE}`
                    : "设备选"}
              </button>
            )
          ) : (
            <button
              type="button"
              title={
                single?.isOverflow
                  ? "外班班次：第一轮不对本班开放，需第二轮选课有余位时捡漏"
                  : undefined
              }
              onClick={() => {
                onHoverPreview(null);
                const canCross = allowCross || Boolean(single?.isOverflow);

                if (item.kind === "general") {
                  if (isGeneralAdded) {
                    onRemoveMooc(item.key);
                  } else {
                    onAddMooc(item.key);
                  }
                } else if (isDirect) {
                  if (isDirectSelected) {
                    onRemoveKey(item.key);
                  } else {
                    onAddKey(item.key, canCross);
                  }
                } else if (single) {
                  if (alreadySelected) {
                    onRemoveKey(single.offerKey);
                  } else {
                    onSelectKey(
                      single.offerKey,
                      single.sessions[0]?.rowId,
                      canCross
                    );
                  }
                }
              }}
              className={`${ROW_ACTION_BTN} cursor-pointer ${
                single?.isOverflow
                  ? alreadySelected
                    ? "border-orange-500 bg-orange-500 text-white hover:bg-orange-600"
                    : dupEquivalent || hasConflict
                      ? "border-danger-border text-danger hover:bg-danger-soft bg-orange-50/60"
                      : "border-orange-400 bg-orange-50 text-orange-800 hover:border-orange-500 hover:bg-orange-100"
                  : alreadySelected
                    ? "border-brand bg-brand hover:bg-brand-hover text-white"
                    : dupEquivalent || hasConflict
                      ? "border-danger-border bg-surface text-danger hover:bg-danger-soft"
                      : "border-line-strong bg-surface text-ink hover:border-brand hover:text-brand"
              }`}
            >
              {single?.isOverflow
                ? alreadySelected
                  ? "已捡漏"
                  : "捡漏"
                : alreadySelected
                  ? "已选"
                  : "选课"}
            </button>
          )}
        </div>
      </div>
    );
  }

  const teacherBuckets = groupOffersByTeacher(visibleGroups, selectedKeySet);

  const freeCount = visibleGroups.filter(
    (g) => g.conflicts.length === 0
  ).length;

  const sharedTime = sharedTimeLabelOf(visibleGroups);

  const backedUpGroupCount = backupMode
    ? visibleGroups.filter((g) =>
        backupMode.existingBackupKeys.has(backupPrimaryId("course", g.offerKey))
      ).length
    : 0;

  return (
    <div className={alreadySelected ? "bg-brand-soft/35" : ""}>
      <button
        type="button"
        onClick={() => onToggleExpand(rowIdKey)}
        aria-expanded={isExpanded}
        className={`grid min-h-[48px] w-full ${TABLE_GRID_COLS} hover:bg-subtle/60 cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-xs transition`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {isExpanded ? (
            <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronRight className="text-muted h-3.5 w-3.5 shrink-0" />
          )}
          <span
            className="text-ink truncate text-[13px] font-semibold"
            title={item.name}
          >
            {displayName}
          </span>
          {moduleShort ? (
            <span className="bg-subtle text-muted shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium">
              {moduleShort}
            </span>
          ) : null}
          <span className="text-muted shrink-0 text-[11px] tabular-nums">
            {fmtCredit(item.credit)}分
          </span>
          {offlineExamBadge}
          {renderExamTag(exam)}
        </div>

        <div className="text-ink truncate">
          {pickedGroup ? (
            <span className="text-brand font-semibold">
              {pickedGroup.option
                ? `${pickedGroup.teacher}·${pickedGroup.option}`
                : pickedGroup.teacher}
            </span>
          ) : teacherBuckets.length === 1 ? (
            <span className="text-ink font-medium">
              {teacherBuckets[0].option
                ? `${teacherBuckets[0].teacher} · ${teacherBuckets[0].option}`
                : teacherBuckets[0].teacher}
              <span className="text-muted ml-1 font-normal">
                ({visibleGroups.length}班)
              </span>
            </span>
          ) : (
            <span className="text-muted">
              {teacherBuckets.length} 位老师
              {visibleGroups.every((g) => g.isMinor) ? " · 辅修班" : ""}
            </span>
          )}
        </div>

        <div className="truncate tabular-nums">
          {pickedGroup ? (
            <span className="text-brand font-medium">
              {compactPeriodText(pickedGroup.sessions)}
            </span>
          ) : sharedTime ? (
            <span className={freeCount > 0 ? "text-brand" : "text-danger"}>
              {freeCount > 0 ? sharedTime : `${sharedTime} · 冲突`}
            </span>
          ) : freeCount > 0 ? (
            <span className="text-muted">{freeCount} 个无冲突</span>
          ) : (
            <span className="text-danger">均冲突</span>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          {dupBadge}
          {overCapBadge}
          {backedUpGroupCount > 0 ? (
            <span
              className={`${ROW_ACTION_BTN} gap-1 border-amber-500 bg-amber-500 text-white`}
            >
              <Check className="h-3 w-3" />含{backedUpGroupCount}备
            </span>
          ) : pickedGroup ? (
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
          ) : visibleGroups.some((g) => g.isOverflow) ? (
            <span className="rounded border border-orange-300/80 bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
              含捡漏班
            </span>
          ) : null}
        </div>
      </button>

      {isExpanded ? (
        <ExpandedClassPicker
          item={item}
          visibleGroups={visibleGroups}
          activeTab={activeTab}
          selectedKeySet={selectedKeySet}
          lockedSet={lockedSet}
          allowCrossScope={allowCross}
          excludeOfferKeys={
            backupMode?.primaryOfferKey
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
}

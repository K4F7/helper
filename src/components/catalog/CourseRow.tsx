import { Check, ChevronDown, ChevronRight, MessageSquare } from 'lucide-react';
import { directSelectCandidate, type WorkflowTab } from '@/domain/candidates';
import {
  examLabel,
  externalPlatformOf,
  generalModuleShortLabel,
  isExternalOnlineCode,
  isSchoolMoocCode,
  stripOnlinePlatformSuffix,
} from '@/domain/classification';
import { SCHOOL_MOOC_OFFLINE_EXAM_CREDIT } from '@/domain/constants';
import { courseIdentity } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import type { CandidateItem, IndexedScheduleRow } from '@/domain/types';
import {
  compactPeriodText,
  groupByOffer,
  groupOffersByTeacher,
  ROW_ACTION_BTN,
  renderExamTag,
  type SlotFilter,
  sessionMatchesSlot,
  sharedTimeLabelOf,
  TABLE_GRID_COLS,
  type TimetablePreview,
} from './catalogHelpers';
import { ExpandedClassPicker } from './ExpandedClassPicker';
import type { useCardMarks } from './useCardMarks';

interface CourseRowProps {
  item: CandidateItem;
  activeTab: WorkflowTab;
  allowCrossScope: boolean;
  pickedRows: readonly IndexedScheduleRow[];
  mainCampus: string;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  selectedMoocSet: ReadonlySet<string>;
  dupEquivalent: string | null;
  isDupOnlineName: boolean;
  hideConflicts: boolean;
  sameCampusOnly: boolean;
  slotFilter: SlotFilter | null;
  remainingCredits: number;
  isExpanded: boolean;
  focusedTeacherKey: string | null;
  sportFilter: string;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
  onEditNote: (cardKey: string, title: string) => void;
  onToggleExpand: (rowIdKey: string) => void;
  onSetFocusedTeacherKey: (key: string | null) => void;
  onSetSportFilter: (sport: string) => void;
  onSetTeacherDayFilter: (day: number) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

export function CourseRow({
  item,
  activeTab,
  allowCrossScope,
  pickedRows,
  mainCampus,
  lockedSet,
  selectedKeySet,
  selectedMoocSet,
  dupEquivalent,
  isDupOnlineName,
  hideConflicts,
  sameCampusOnly,
  slotFilter,
  remainingCredits,
  isExpanded,
  focusedTeacherKey,
  sportFilter,
  teacherDayFilter,
  cardMarks,
  onEditNote,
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
  const allowCross = allowCrossScope || activeTab === 'retake' || activeTab === 'open';
  const rowIdKey = `${item.kind}-${item.key}`;
  const isDirect = directSelectCandidate(item);
  const exam = examLabel(item);
  const isExt = isExternalOnlineCode(item.code);
  const isMooc = isSchoolMoocCode(item.code);
  const isOfflineExamRisk = isMooc && item.credit >= SCHOOL_MOOC_OFFLINE_EXAM_CREDIT;
  const extPlatform = externalPlatformOf(item.code, item.name);
  const displayName =
    activeTab === 'online' && extPlatform ? stripOnlinePlatformSuffix(item.name) : item.name;
  const moduleShort =
    activeTab === 'round2' || activeTab === 'online' ? generalModuleShortLabel(item.block) : '';
  const courseNoteKey = `${courseIdentity(item)}|row`;
  const courseNote = cardMarks.getNote(courseNoteKey);
  const offlineExamBadge = isOfflineExamRisk ? (
    <span
      title={`${SCHOOL_MOOC_OFFLINE_EXAM_CREDIT} 学分及以上校级慕课通常需线下期末考`}
      className="shrink-0 rounded bg-warn-soft px-1.5 py-0.5 text-[10px] font-semibold text-warn"
    >
      常线下考
    </span>
  ) : null;
  const renderNoteBtn = (label: string) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onHoverPreview(null);
        onEditNote(courseNoteKey, label);
      }}
      title={courseNote ? `备注：${courseNote}` : '添加备注'}
      aria-label={courseNote ? `编辑备注：${courseNote}` : `给 ${displayName} 添加备注`}
      className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition cursor-pointer ${
        courseNote ? 'bg-brand-soft text-brand' : 'text-muted/40 hover:bg-subtle hover:text-brand'
      }`}
    >
      <MessageSquare className={`h-3.5 w-3.5 ${courseNote ? 'fill-brand/20' : ''}`} />
    </button>
  );

  const allGroups = groupByOffer(item, [...pickedRows], mainCampus, lockedSet);
  const visibleGroups = allGroups.filter((g) => {
    const isPicked = selectedKeySet.has(g.offerKey);
    if (isPicked) return true;
    if (hideConflicts && g.conflicts.length > 0) return false;
    if (sameCampusOnly && activeTab !== 'online' && g.isCrossCampus) return false;
    if (
      slotFilter &&
      activeTab !== 'online' &&
      !g.sessions.some((s) => sessionMatchesSlot(s, slotFilter))
    ) {
      return false;
    }
    return true;
  });

  if (allGroups.length > 0 && visibleGroups.length === 0) return null;

  const pickedGroup = visibleGroups.find((g) => selectedKeySet.has(g.offerKey));
  const isDirectSelected = isDirect && selectedKeySet.has(item.key);
  const isGeneralAdded = item.kind === 'general' && selectedMoocSet.has(item.key);
  const alreadySelected = Boolean(pickedGroup || isDirectSelected || isGeneralAdded);
  const exceedsCap = !alreadySelected && item.credit > remainingCredits;

  if (item.kind === 'general' || isDirect || visibleGroups.length <= 1) {
    const single = visibleGroups[0];
    const hasConflict = Boolean(single && !alreadySelected && single.conflicts.length > 0);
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
          ? '外校网课'
          : isMooc
            ? '校级慕课'
            : '线上';
    const placeTooltip = single
      ? [...new Set(single.sessions.map((s) => s.place).filter(Boolean))].join('；')
      : '';

    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: hover preview only; selection uses buttons inside
      <div
        title={placeTooltip || undefined}
        onMouseEnter={() => {
          if (single && single.sessions.some((s) => s.weekday > 0)) {
            onHoverPreview({
              code: item.code,
              courseName: item.name,
              block: item.block,
              name: single.option ? `${item.name} · ${single.option}` : item.name,
              teacher: single.teacher,
              sessions: single.sessions,
            });
          }
        }}
        onMouseLeave={() => onHoverPreview(null)}
        className={`grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-xs transition ${
          alreadySelected
            ? 'bg-brand-soft/45'
            : dupEquivalent || hasConflict
              ? 'bg-danger-soft/15 hover:bg-danger-soft/25'
              : 'hover:bg-subtle/60'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate text-[13px] font-semibold text-ink" title={item.name}>
            {displayName}
          </span>
          {moduleShort ? (
            <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted">
              {moduleShort}
            </span>
          ) : null}
          {activeTab !== 'online' && isMooc ? (
            <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
              校级
            </span>
          ) : activeTab !== 'online' && isExt ? (
            <span className="shrink-0 rounded bg-warn-soft px-1.5 py-0.5 text-[10px] font-semibold text-warn">
              {extPlatform === 'erya' ? '尔雅' : extPlatform === 'zhihuishu' ? '智慧树' : '外校'}
            </span>
          ) : null}
          <span className="tabular-nums shrink-0 text-[11px] text-muted">
            {fmtCredit(item.credit)}分
          </span>
          {offlineExamBadge}
          {renderExamTag(exam)}
        </div>

        <div className="truncate font-medium text-ink" title={item.code || undefined}>
          {activeTab === 'online' && isDupOnlineName && item.code ? (
            <span>
              {teacherText}
              <span className="ml-1 font-mono text-[10px] font-normal text-muted">
                {item.code.slice(-4)}
              </span>
            </span>
          ) : (
            teacherText
          )}
        </div>

        <div className="tabular-nums truncate">
          {activeTab === 'online' ? (
            extPlatform === 'erya' ? (
              <span className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                尔雅
              </span>
            ) : extPlatform === 'zhihuishu' ? (
              <span className="inline-flex rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-semibold text-warn">
                智慧树
              </span>
            ) : isExt ? (
              <span className="inline-flex rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-semibold text-warn">
                外校网课
              </span>
            ) : isMooc ? (
              <span className="inline-flex rounded bg-brand-soft px-1.5 py-0.5 text-[11px] font-semibold text-brand">
                校级慕课
              </span>
            ) : (
              <span className="text-muted">线上</span>
            )
          ) : (
            <span className="text-brand">{timeText}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          {dupEquivalent ? (
            <span
              title={`与已选《${dupEquivalent}》互斥，不可重复选修`}
              className="text-[11px] font-semibold text-danger"
            >
              重复课
            </span>
          ) : null}
          {single?.isCrossCampus && activeTab !== 'online' ? (
            <span className="text-[11px] font-medium text-warn">跨校区</span>
          ) : null}
          {hasConflict ? (
            <span
              title={`与 ${single?.conflicts.join('、')} 冲突`}
              className="text-[11px] font-semibold text-danger"
            >
              撞课
            </span>
          ) : null}
          {exceedsCap ? <span className="text-[11px] font-medium text-danger">超限</span> : null}

          {renderNoteBtn(`${displayName} · ${teacherText}`)}

          {isLocked ? (
            <span className={`${ROW_ACTION_BTN} border-line bg-subtle font-medium text-muted`}>
              已预选
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (item.kind === 'general') {
                  if (isGeneralAdded) onRemoveMooc(item.key);
                  else onAddMooc(item.key);
                } else if (isDirect) {
                  if (isDirectSelected) onRemoveKey(item.key);
                  else onAddKey(item.key, allowCross);
                } else if (single) {
                  if (alreadySelected) onRemoveKey(single.offerKey);
                  else onSelectKey(single.offerKey, single.sessions[0]?.rowId, allowCross);
                }
              }}
              className={`${ROW_ACTION_BTN} cursor-pointer ${
                alreadySelected
                  ? 'border-brand bg-brand text-white hover:bg-brand-hover'
                  : dupEquivalent || hasConflict
                    ? 'border-danger-border bg-surface text-danger hover:bg-danger-soft'
                    : 'border-line-strong bg-surface text-ink hover:border-brand hover:text-brand'
              }`}
            >
              {alreadySelected ? '已选' : '选课'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const teacherBuckets = groupOffersByTeacher(visibleGroups, selectedKeySet);
  const freeCount = visibleGroups.filter((g) => g.conflicts.length === 0).length;
  const sharedTime = sharedTimeLabelOf(visibleGroups);

  return (
    <div className={alreadySelected ? 'bg-brand-soft/35' : ''}>
      <div
        className={`grid min-h-[48px] w-full ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-left text-xs transition hover:bg-subtle/60`}
      >
        <button
          type="button"
          onClick={() => onToggleExpand(rowIdKey)}
          aria-expanded={isExpanded}
          className="col-span-3 grid grid-cols-subgrid items-center gap-3 text-left cursor-pointer"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
            )}
            <span className="truncate text-[13px] font-semibold text-ink" title={item.name}>
              {displayName}
            </span>
            {moduleShort ? (
              <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted">
                {moduleShort}
              </span>
            ) : null}
            <span className="tabular-nums shrink-0 text-[11px] text-muted">
              {fmtCredit(item.credit)}分
            </span>
            {offlineExamBadge}
            {renderExamTag(exam)}
          </div>

          <div className="truncate text-ink">
            {pickedGroup ? (
              <span className="font-semibold text-brand">
                {pickedGroup.option
                  ? `${pickedGroup.teacher}·${pickedGroup.option}`
                  : pickedGroup.teacher}
              </span>
            ) : teacherBuckets.length === 1 ? (
              <span className="font-medium text-ink">
                {teacherBuckets[0].teacher}
                <span className="ml-1 font-normal text-muted">({visibleGroups.length}班)</span>
              </span>
            ) : (
              <span className="text-muted">{teacherBuckets.length} 位老师</span>
            )}
          </div>

          <div className="tabular-nums truncate">
            {pickedGroup ? (
              <span className="font-medium text-brand">
                {compactPeriodText(pickedGroup.sessions)}
              </span>
            ) : sharedTime ? (
              <span className={freeCount > 0 ? 'text-brand' : 'text-danger'}>
                {freeCount > 0 ? sharedTime : `${sharedTime} · 冲突`}
              </span>
            ) : freeCount > 0 ? (
              <span className="text-muted">{freeCount} 个无冲突</span>
            ) : (
              <span className="text-danger">均冲突</span>
            )}
          </div>
        </button>

        <div className="flex shrink-0 items-center justify-end gap-2">
          {dupEquivalent ? (
            <span
              title={`与已选《${dupEquivalent}》互斥`}
              className="text-[11px] font-semibold text-danger"
            >
              重复课
            </span>
          ) : null}
          {exceedsCap ? <span className="text-[11px] font-medium text-danger">超限</span> : null}
          {renderNoteBtn(displayName)}
          {pickedGroup ? (
            <span className={`${ROW_ACTION_BTN} gap-1 border-brand bg-brand text-white`}>
              <Check className="h-3 w-3" />
              已选
            </span>
          ) : (
            <span aria-hidden="true" className="h-7 w-[64px] shrink-0" />
          )}
        </div>
      </div>

      {isExpanded ? (
        <ExpandedClassPicker
          item={item}
          visibleGroups={visibleGroups}
          activeTab={activeTab}
          selectedKeySet={selectedKeySet}
          lockedSet={lockedSet}
          allowCrossScope={allowCross}
          focusedTeacherKey={focusedTeacherKey}
          sportFilter={sportFilter}
          teacherDayFilter={teacherDayFilter}
          cardMarks={cardMarks}
          onEditNote={onEditNote}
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

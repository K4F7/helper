import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { adminCourseCandidate } from '@/domain/candidates';
import { examLabel, isOnlineRows } from '@/domain/classification';
import { compactRows, courseIdentity, formatPeriod, sessionParts } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import { findMatchingPartnerOffering, findPairedAdminCourse } from '@/domain/pairing';
import { findSessionConflicts } from '@/domain/selector';
import type { CourseOffering, IndexedDataset, IndexedScheduleRow, UserState } from '@/domain/types';
import {
  compactPeriodText,
  groupByOffer,
  ROW_ACTION_BTN,
  renderExamTag,
  TABLE_GRID_COLS,
  type TimetablePreview,
} from './catalogHelpers';
import { ExpandedClassPicker } from './ExpandedClassPicker';
import type { useCardMarks } from './useCardMarks';

interface AdminPresetListProps {
  dataset: IndexedDataset;
  state: UserState;
  adminPresetOfferings: readonly CourseOffering[];
  pickedRows: readonly IndexedScheduleRow[];
  mainCampus: string;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  hideConflicts: boolean;
  sameCampusOnly: boolean;
  expandedKey: string | null;
  focusedTeacherKey: string | null;
  sportFilter: string;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
  onEditNote: (cardKey: string, title: string) => void;
  onToggleExpand: (adminRowKey: string) => void;
  onSetFocusedTeacherKey: (key: string | null) => void;
  onSetSportFilter: (sport: string) => void;
  onSetTeacherDayFilter: (day: number) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onRestoreAdminPreset: (presetOfferKey: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

export function AdminPresetList({
  dataset,
  state,
  adminPresetOfferings,
  pickedRows,
  mainCampus,
  lockedSet,
  selectedKeySet,
  hideConflicts,
  sameCampusOnly,
  expandedKey,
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
  onRemoveKey,
  onSelectAdminPartner,
  onRestoreAdminPreset,
  onHoverPreview,
}: AdminPresetListProps) {
  if (adminPresetOfferings.length === 0) {
    return <div className="py-12 text-center text-xs text-muted">无行政预选课</div>;
  }

  return (
    <>
      {adminPresetOfferings.map((o) => {
        const id = courseIdentity(o);
        const adminRowKey = `admin-${id}`;
        const currentPickedKey = state.selectedKeys.find((k) => {
          const off = dataset.offerMap.get(k);
          return Boolean(off && courseIdentity(off) === id);
        });
        const currentOffer = currentPickedKey
          ? (dataset.offerMap.get(currentPickedKey) ?? o)
          : null;
        const isSwapped = Boolean(currentPickedKey && currentPickedKey !== o.offerKey);

        const paired = findPairedAdminCourse(dataset, state, o, currentOffer);
        const partnerCurrent = paired?.partnerCurrentOffering ?? null;
        const partnerIsSwapped = Boolean(
          paired && partnerCurrent && partnerCurrent.offerKey !== paired.partnerPreset.offerKey,
        );
        const selfIdx = currentPickedKey ? state.selectedKeys.indexOf(currentPickedKey) : -1;
        const partnerIdx = partnerCurrent
          ? state.selectedKeys.indexOf(partnerCurrent.offerKey)
          : -1;
        const selfShouldFollow = Boolean(
          paired &&
            !paired.isMatched &&
            partnerCurrent &&
            ((!isSwapped && partnerIsSwapped) ||
              (isSwapped && partnerIsSwapped && partnerIdx > selfIdx) ||
              !currentOffer),
        );
        const syncTargetOffer =
          selfShouldFollow && partnerCurrent
            ? findMatchingPartnerOffering(dataset, partnerCurrent, o)
            : null;
        const syncRows = syncTargetOffer ? compactRows(syncTargetOffer.rows) : [];
        const syncSessions = syncRows.map(sessionParts);
        const syncConflicts = syncTargetOffer
          ? findSessionConflicts(
              pickedRows.filter((r) => r.offerKey !== currentOffer?.offerKey),
              syncSessions,
              {
                offerKey: syncTargetOffer.offerKey,
                code: syncTargetOffer.code,
                name: syncTargetOffer.name,
                block: syncTargetOffer.block,
              },
            )
          : [];
        const syncTimeStr = syncRows.length
          ? [...new Set(syncRows.map((r) => formatPeriod(r)))].join(' / ')
          : '无固定';
        const syncClassCode = String(syncTargetOffer?.rows[0]?.classCode || '').trim();
        const selfKindLabel = paired && !paired.partnerIsPractice ? '实践' : '理论';
        const partnerClassCode = String(partnerCurrent?.rows[0]?.classCode || '').trim();
        const needsPartnerSync = Boolean(selfShouldFollow && syncTargetOffer);

        const siblingItem = adminCourseCandidate(dataset, state, o);
        const swapBasePicked = pickedRows.filter(
          (r) =>
            r.offerKey !== currentOffer?.offerKey &&
            r.offerKey !== paired?.partnerCurrentOffering?.offerKey,
        );
        const baseSiblingGroups = groupByOffer(siblingItem, swapBasePicked, mainCampus, lockedSet);
        const enrichedSiblingGroups = paired
          ? baseSiblingGroups.map((g) => {
              const candOffer = dataset.offerMap.get(g.offerKey);
              const matched = candOffer
                ? findMatchingPartnerOffering(dataset, candOffer, paired.partnerPreset)
                : null;
              if (!matched) return g;
              const mRows = compactRows(matched.rows);
              const mSessions = mRows.map(sessionParts);
              const mLabel = paired.partnerIsPractice ? '实践' : '理论';
              const pConflicts = findSessionConflicts(swapBasePicked, mSessions, {
                offerKey: matched.offerKey,
                code: matched.code,
                name: matched.name,
                block: matched.block,
              });
              return {
                ...g,
                partnerConflicts: pConflicts,
                partnerLabel: mLabel,
                partnerTime: compactPeriodText(mSessions),
              };
            })
          : baseSiblingGroups;
        const siblingGroups = enrichedSiblingGroups.filter((g) => {
          if (selectedKeySet.has(g.offerKey)) return true;
          if (hideConflicts && (g.conflicts.length > 0 || (g.partnerConflicts?.length ?? 0) > 0)) {
            return false;
          }
          if (sameCampusOnly && g.isCrossCampus) return false;
          return true;
        });
        const canSwap = siblingGroups.length > 1;
        const isExpanded = expandedKey === adminRowKey;

        const displayOffer = currentOffer ?? o;
        const rows = compactRows(displayOffer.rows);
        const online = isOnlineRows(displayOffer.rows);
        const exam = examLabel({
          exam: displayOffer.exam,
          category: displayOffer.category,
          online,
        });
        const timeStr = currentOffer
          ? rows.length
            ? [...new Set(rows.map((r) => formatPeriod(r)))].join(' / ')
            : online
              ? '线上'
              : '无固定'
          : `${siblingGroups.length} 个同类班可选`;

        return (
          <div key={o.offerKey} className={isSwapped ? 'bg-brand-soft/30' : ''}>
            <div
              className={`grid min-h-[48px] ${TABLE_GRID_COLS} items-center gap-3 px-4 py-2.5 text-xs`}
            >
              {canSwap ? (
                <button
                  type="button"
                  onClick={() => onToggleExpand(adminRowKey)}
                  aria-expanded={isExpanded}
                  className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                  )}
                  <span className="truncate text-[13px] font-semibold text-ink">{o.name}</span>
                  <span className="tabular-nums shrink-0 text-[11px] text-muted">
                    {fmtCredit(o.credit)}分
                  </span>
                  {renderExamTag(exam)}
                </button>
              ) : (
                <div className="flex min-w-0 items-center gap-1.5">
                  <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate text-[13px] font-semibold text-ink">{o.name}</span>
                  <span className="tabular-nums shrink-0 text-[11px] text-muted">
                    {fmtCredit(o.credit)}分
                  </span>
                  {renderExamTag(exam)}
                </div>
              )}

              <div className="truncate font-medium text-ink">
                {currentOffer ? (
                  currentOffer.teacher || '—'
                ) : (
                  <span className="text-muted">已退选</span>
                )}
              </div>

              <div className="tabular-nums truncate">
                <span className={currentOffer ? 'text-brand' : 'text-muted'}>{timeStr}</span>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-1.5">
                {isSwapped ? (
                  <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                    已换班
                  </span>
                ) : null}
                {paired ? (
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      needsPartnerSync ? 'bg-warn-soft text-warn' : 'bg-subtle text-muted'
                    }`}
                  >
                    {needsPartnerSync ? '待配对' : '配套'}
                  </span>
                ) : null}
                {currentOffer ? (
                  <>
                    {isSwapped ? (
                      <button
                        type="button"
                        onClick={() => onRestoreAdminPreset(o.offerKey)}
                        className="h-7 shrink-0 rounded-lg border border-line bg-surface px-2 text-xs font-medium text-muted transition hover:border-ink hover:text-ink cursor-pointer"
                      >
                        恢复原班
                      </button>
                    ) : null}
                    {canSwap ? (
                      <button
                        type="button"
                        onClick={() => onToggleExpand(adminRowKey)}
                        className={`${ROW_ACTION_BTN} cursor-pointer ${
                          isExpanded
                            ? 'border-brand bg-brand-soft text-brand'
                            : 'border-line bg-subtle text-ink hover:border-brand hover:text-brand'
                        }`}
                      >
                        {isExpanded ? '收起' : '换班'}
                      </button>
                    ) : null}
                  </>
                ) : (
                  <>
                    {canSwap ? (
                      <button
                        type="button"
                        onClick={() => onToggleExpand(adminRowKey)}
                        className={`${ROW_ACTION_BTN} cursor-pointer ${
                          isExpanded
                            ? 'border-brand bg-brand text-white'
                            : 'border-brand bg-brand-soft text-brand hover:bg-brand hover:text-white'
                        }`}
                      >
                        {isExpanded ? '收起' : '换班'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onRestoreAdminPreset(o.offerKey)}
                      className="h-7 shrink-0 rounded-lg border border-line bg-surface px-2 text-xs font-medium text-muted transition hover:border-ink hover:text-ink cursor-pointer"
                    >
                      恢复原班
                    </button>
                  </>
                )}
              </div>
            </div>

            {needsPartnerSync && paired && syncTargetOffer ? (
              // biome-ignore lint/a11y/noStaticElementInteractions: hover preview only; sync action uses button inside
              <div
                onMouseEnter={() => {
                  if (syncSessions.some((s) => s.weekday > 0)) {
                    onHoverPreview({
                      code: syncTargetOffer.code,
                      courseName: syncTargetOffer.name,
                      block: syncTargetOffer.block,
                      name: syncTargetOffer.name,
                      teacher: syncTargetOffer.teacher,
                      sessions: syncSessions,
                      excludeOfferKeys: currentOffer ? [currentOffer.offerKey] : undefined,
                    });
                  }
                }}
                onMouseLeave={() => onHoverPreview(null)}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/50 bg-brand-soft/45 px-4 py-2 text-xs"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-semibold text-brand">同班{selfKindLabel}</span>
                  <span className="font-medium text-ink">
                    {syncTargetOffer.teacher || '—'}
                    {syncClassCode ? `（${syncClassCode}）` : ''}
                  </span>
                  <span className="tabular-nums text-brand">{syncTimeStr}</span>
                  {syncConflicts.length > 0 ? (
                    <span
                      title={`与 ${syncConflicts.join('、')} 冲突`}
                      className="rounded bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger"
                    >
                      撞课
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onSelectAdminPartner(syncTargetOffer.offerKey, syncTargetOffer.rows[0]?.id)
                  }
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover cursor-pointer"
                >
                  {currentOffer ? '切换同班' : '选同班'}
                </button>
              </div>
            ) : null}

            {isExpanded && paired && paired.isMatched && partnerCurrent ? (
              <div className="flex items-center gap-1.5 border-t border-line/60 bg-subtle/35 px-4 py-1.5 text-[11px] text-muted">
                <Check className="h-3 w-3 text-brand" />
                <span>
                  已与《{partnerCurrent.name}》同班
                  {partnerClassCode ? `（${partnerClassCode} · ${partnerCurrent.teacher}）` : ''}
                </span>
              </div>
            ) : null}

            {isExpanded && canSwap && siblingItem ? (
              <ExpandedClassPicker
                item={siblingItem}
                visibleGroups={siblingGroups}
                activeTab="locked"
                selectedKeySet={selectedKeySet}
                lockedSet={lockedSet}
                swapOnly
                excludeOfferKeys={[
                  ...(currentOffer ? [currentOffer.offerKey] : []),
                  ...(paired?.partnerCurrentOffering
                    ? [paired.partnerCurrentOffering.offerKey]
                    : []),
                ]}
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
      })}
    </>
  );
}

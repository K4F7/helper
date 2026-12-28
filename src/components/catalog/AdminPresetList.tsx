import { Check, ChevronDown, ChevronRight } from "lucide-react";

import { adminCourseCandidate } from "@/domain/candidates";
import { examLabel, isOnlineRows } from "@/domain/classification";
import {
  compactRows,
  courseIdentity,
  formatPeriod,
  sessionParts,
} from "@/domain/courseMeta";
import { fmtCredit } from "@/domain/format";
import {
  findMatchingPartnerOffering,
  findPairedAdminCourse,
} from "@/domain/pairing";
import { findSessionConflicts } from "@/domain/selector";
import type {
  CourseOffering,
  IndexedDataset,
  IndexedScheduleRow,
  UserState,
} from "@/domain/types";

import {
  compactPeriodText,
  groupByOffer,
  ROW_ACTION_BTN,
  renderExamTag,
  TABLE_GRID_COLS,
} from "./catalogHelpers";
import type { TimetablePreview } from "./catalogHelpers";
import { ExpandedClassPicker } from "./ExpandedClassPicker";
import type { useCardMarks } from "./useCardMarks";

interface AdminPresetListProps {
  dataset: IndexedDataset;
  state: UserState;
  adminPresetOfferings: readonly CourseOffering[];
  pickedRows: readonly IndexedScheduleRow[];
  mainCampus: string;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  hideConflicts: boolean;
  hideEarlyEight: boolean;
  expandedKey: string | null;
  focusedTeacherKey: string | null;
  sportFilter: string;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
  onToggleExpand: (adminRowKey: string) => void;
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
  hideEarlyEight,
  expandedKey,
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
  onRestoreAdminPreset,
  onHoverPreview,
}: AdminPresetListProps) {
  if (adminPresetOfferings.length === 0) {
    return (
      <div className="text-muted py-12 text-center text-xs">无行政预选课</div>
    );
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

        const isSwapped = Boolean(
          currentPickedKey && currentPickedKey !== o.offerKey
        );

        const paired = findPairedAdminCourse(dataset, state, o, currentOffer);
        const partnerCurrent = paired?.partnerCurrentOffering ?? null;

        const partnerIsSwapped = Boolean(
          paired &&
          partnerCurrent &&
          partnerCurrent.offerKey !== paired.partnerPreset.offerKey
        );

        const selfIdx = currentPickedKey
          ? state.selectedKeys.indexOf(currentPickedKey)
          : -1;

        const partnerIdx = partnerCurrent
          ? state.selectedKeys.indexOf(partnerCurrent.offerKey)
          : -1;

        const selfShouldFollow = Boolean(
          paired &&
          !paired.isMatched &&
          partnerCurrent &&
          ((!isSwapped && partnerIsSwapped) ||
            (isSwapped && partnerIsSwapped && partnerIdx > selfIdx) ||
            !currentOffer)
        );

        const syncTargetOffer =
          selfShouldFollow && partnerCurrent
            ? findMatchingPartnerOffering(dataset, partnerCurrent, o)
            : null;

        const syncRows = syncTargetOffer
          ? compactRows(syncTargetOffer.rows)
          : [];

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
              }
            )
          : [];

        const syncTimeStr = syncRows.length
          ? [...new Set(syncRows.map((r) => formatPeriod(r)))].join(" / ")
          : "无固定";

        const syncClassCode = String(
          syncTargetOffer?.rows[0]?.classCode || ""
        ).trim();

        const selfKindLabel =
          paired && !paired.partnerIsPractice ? "实践" : "理论";

        const partnerClassCode = String(
          partnerCurrent?.rows[0]?.classCode || ""
        ).trim();

        const needsPartnerSync = Boolean(selfShouldFollow && syncTargetOffer);

        const siblingItem = adminCourseCandidate(dataset, state, o);

        const swapBasePicked = pickedRows.filter(
          (r) =>
            r.offerKey !== currentOffer?.offerKey &&
            r.offerKey !== paired?.partnerCurrentOffering?.offerKey
        );

        const baseSiblingGroups = groupByOffer(
          siblingItem,
          swapBasePicked,
          mainCampus,
          lockedSet
        );

        const enrichedSiblingGroups = paired
          ? baseSiblingGroups.map((g) => {
              const candOffer = dataset.offerMap.get(g.offerKey);

              const matched = candOffer
                ? findMatchingPartnerOffering(
                    dataset,
                    candOffer,
                    paired.partnerPreset
                  )
                : null;

              if (!matched) {
                return g;
              }

              const mRows = compactRows(matched.rows);
              const mSessions = mRows.map(sessionParts);
              const mLabel = paired.partnerIsPractice ? "实践" : "理论";

              const pConflicts = findSessionConflicts(
                swapBasePicked,
                mSessions,
                {
                  offerKey: matched.offerKey,
                  code: matched.code,
                  name: matched.name,
                  block: matched.block,
                }
              );

              return {
                ...g,
                partnerConflicts: pConflicts,
                partnerLabel: mLabel,
                partnerTime: compactPeriodText(mSessions),
              };
            })
          : baseSiblingGroups;

        const siblingGroups = enrichedSiblingGroups.filter((g) => {
          if (selectedKeySet.has(g.offerKey)) {
            return true;
          }

          if (
            hideConflicts &&
            (g.conflicts.length > 0 || (g.partnerConflicts?.length ?? 0) > 0)
          ) {
            return false;
          }

          if (hideEarlyEight && g.isEarlyEight) {
            return false;
          }

          if (g.isCrossCampus) {
            return false;
          }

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
            ? [...new Set(rows.map((r) => formatPeriod(r)))].join(" / ")
            : online
              ? "线上"
              : "无固定"
          : `${siblingGroups.length} 个同类班可选`;

        return (
          <div
            key={o.offerKey}
            className={`scroll-mt-16 ${isSwapped ? "bg-brand-soft/30" : ""}`}
          >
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
                    <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="text-muted h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="text-ink truncate text-[13px] font-semibold">
                    {o.name}
                  </span>
                  <span className="text-muted shrink-0 text-[11px] tabular-nums">
                    {fmtCredit(o.credit)}分
                  </span>
                  {renderExamTag(exam)}
                </button>
              ) : (
                <div className="flex min-w-0 items-center gap-1.5">
                  <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-ink truncate text-[13px] font-semibold">
                    {o.name}
                  </span>
                  <span className="text-muted shrink-0 text-[11px] tabular-nums">
                    {fmtCredit(o.credit)}分
                  </span>
                  {renderExamTag(exam)}
                </div>
              )}

              <div className="text-ink truncate font-medium">
                {currentOffer ? (
                  currentOffer.teacher || "—"
                ) : (
                  <span className="text-muted">已退选</span>
                )}
              </div>

              <div className="truncate tabular-nums">
                <span className={currentOffer ? "text-brand" : "text-muted"}>
                  {timeStr}
                </span>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-1.5">
                {isSwapped ? (
                  <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
                    已换班
                  </span>
                ) : null}
                {paired ? (
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      needsPartnerSync
                        ? "bg-warn-soft text-warn"
                        : "bg-subtle text-muted"
                    }`}
                  >
                    {needsPartnerSync ? "待配对" : "配套"}
                  </span>
                ) : null}
                {currentOffer ? (
                  <>
                    {isSwapped ? (
                      <button
                        type="button"
                        onClick={() => onRestoreAdminPreset(o.offerKey)}
                        className="border-line bg-surface text-muted hover:border-ink hover:text-ink h-7 shrink-0 cursor-pointer rounded-lg border px-2 text-xs font-medium transition"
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
                            ? "border-brand bg-brand-soft text-brand"
                            : "border-line bg-subtle text-ink hover:border-brand hover:text-brand"
                        }`}
                      >
                        {isExpanded ? "收起" : "换班"}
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
                            ? "border-brand bg-brand text-white"
                            : "border-brand bg-brand-soft text-brand hover:bg-brand hover:text-white"
                        }`}
                      >
                        {isExpanded ? "收起" : "换班"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onRestoreAdminPreset(o.offerKey)}
                      className="border-line bg-surface text-muted hover:border-ink hover:text-ink h-7 shrink-0 cursor-pointer rounded-lg border px-2 text-xs font-medium transition"
                    >
                      恢复原班
                    </button>
                  </>
                )}
              </div>
            </div>

            {needsPartnerSync && paired && syncTargetOffer ? (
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
                      excludeOfferKeys: currentOffer
                        ? [currentOffer.offerKey]
                        : undefined,
                    });
                  }
                }}
                onMouseLeave={() => onHoverPreview(null)}
                className="border-brand-border/50 bg-brand-soft/45 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-brand font-semibold">
                    同班{selfKindLabel}
                  </span>
                  <span className="text-ink font-medium">
                    {syncTargetOffer.teacher || "—"}
                    {syncClassCode ? `（${syncClassCode}）` : ""}
                  </span>
                  <span className="text-brand tabular-nums">{syncTimeStr}</span>
                  {syncConflicts.length > 0 ? (
                    <span
                      title={`与 ${syncConflicts.join("、")} 冲突`}
                      className="bg-danger-soft text-danger rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    >
                      撞课
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onHoverPreview(null);
                    onSelectAdminPartner(
                      syncTargetOffer.offerKey,
                      syncTargetOffer.rows[0]?.id
                    );
                  }}
                  className="bg-brand hover:bg-brand-hover inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-white transition"
                >
                  {currentOffer ? "切换同班" : "选同班"}
                </button>
              </div>
            ) : null}

            {isExpanded && paired && paired.isMatched && partnerCurrent ? (
              <div className="border-line/60 bg-subtle/35 text-muted flex items-center gap-1.5 border-t px-4 py-1.5 text-[11px]">
                <Check className="text-brand h-3 w-3" />
                <span>
                  已与《{partnerCurrent.name}》同班
                  {partnerClassCode
                    ? `（${partnerClassCode} · ${partnerCurrent.teacher}）`
                    : ""}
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

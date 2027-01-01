import { Plus } from "lucide-react";

import { rowOptionLabel } from "@/domain/classification";
import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";
import { formatPeriod } from "@/domain/courseMeta";
import { fmtCredit } from "@/domain/format";
import { formatCourseCode } from "@/domain/selectionSummary";
import type { SelfPickedEntry } from "@/domain/selectionSummary";
import { findSessionConflicts } from "@/domain/selector";
import type { BackupTarget, IndexedDataset, IndexedScheduleRow } from "@/domain/types";

import type { TimetablePreview } from "../catalog/catalogHelpers";
import { CopyCodeChip } from "../CopyCodeChip";
import { QuickTip } from "../ui/tooltip";
import {
  resolveBackupButtonClassName,
  resolveBackupButtonTitle,
  resolveSelfCardClassName,
  roundBadgeMeta,
} from "./timetableHelpers";

interface SelfPickedItemCardProps {
  readonly dataset: IndexedDataset;
  readonly allSelectedRows: readonly IndexedScheduleRow[];
  readonly item: SelfPickedEntry;
  readonly backupTargetPrimary: string | null;
  readonly onRemoveKey: (offerKey: string) => void;
  readonly onRemoveMooc: (gid: string) => void;
  readonly onRemoveBackup: (primaryId: string, target: BackupTarget) => void;
  readonly onTogglePickBackup: (primaryId: string) => void;
  readonly onHoverPreview: (preview: TimetablePreview | null) => void;
}

export const SelfPickedItemCard = ({
  dataset,
  allSelectedRows,
  item,
  backupTargetPrimary,
  onRemoveKey,
  onRemoveMooc,
  onRemoveBackup,
  onTogglePickBackup,
  onHoverPreview,
}: SelfPickedItemCardProps) => {
  const codeStr = formatCourseCode(item.code, item.classCode);
  const isPickingThis = backupTargetPrimary === item.primaryId;
  const backupCount = item.backups.length;
  const roundBadge = roundBadgeMeta(item);
  const isRound2Card = item.isOverflow === true || item.roundTag === "二轮";

  return (
    <div
      className={`px-3 py-2 text-xs transition ${resolveSelfCardClassName(
        isPickingThis,
        isRound2Card
      )}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {roundBadge ? (
              <QuickTip content={roundBadge.tip}>
                <span
                  className={`inline-flex h-[18px] shrink-0 items-center justify-center rounded border px-1 text-[10px] font-bold ${roundBadge.className}`}
                >
                  {roundBadge.label}
                </span>
              </QuickTip>
            ) : null}
            <div className="text-ink truncate font-semibold">
              {item.option ? `${item.name}（${item.option}）` : item.name}{" "}
              <span className="text-muted font-normal">· {item.teacher}</span>
            </div>
          </div>
          {codeStr !== "" || (item.dimensionLabel !== undefined && item.dimensionLabel !== "") ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {codeStr ? (
                <CopyCodeChip
                  code={codeStr}
                  copyValue={item.code}
                  telemetrySource="selection_primary"
                />
              ) : null}
              {item.dimensionLabel !== undefined && item.dimensionLabel !== "" ? (
                <span className="bg-subtle text-muted inline-flex h-[18px] shrink-0 items-center rounded px-1.5 text-[10px] font-medium">
                  {item.dimensionLabel}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onTogglePickBackup(item.primaryId);
            }}
            title={resolveBackupButtonTitle(
              isPickingThis,
              backupCount,
              item.name,
              MAX_BACKUPS_PER_COURSE
            )}
            className={`inline-flex h-5 cursor-pointer items-center gap-0.5 rounded px-1.5 text-[10px] font-semibold transition ${resolveBackupButtonClassName(
              isPickingThis,
              backupCount
            )}`}
          >
            {isPickingThis ? (
              "挑选中"
            ) : (
              <>
                <Plus className="h-2.5 w-2.5" />
                <span>
                  备选
                  {backupCount > 0 ? ` ${backupCount}/${MAX_BACKUPS_PER_COURSE}` : ""}
                </span>
              </>
            )}
          </button>
          <span className="text-muted w-8 text-right text-[11px] whitespace-nowrap tabular-nums">
            {fmtCredit(item.credit)}分
          </span>
          <QuickTip content={`退选《${item.name}》`}>
            <button
              type="button"
              aria-label={`退选 ${item.name}`}
              onClick={() => {
                if (item.kind === "general") {
                  onRemoveMooc(item.key);
                } else {
                  onRemoveKey(item.key);
                }
              }}
              className="text-muted hover:bg-danger-soft hover:text-danger grid h-5 w-5 cursor-pointer place-items-center rounded transition"
            >
              ×
            </button>
          </QuickTip>
        </div>
      </div>

      {item.backups.length > 0 ? (
        <div className="mt-1.5 space-y-1 border-l-2 border-amber-300/80 pl-2">
          {item.backups.map((b, idx) => {
            const bCodeStr = formatCourseCode(b.code, b.classCode);

            const bOffer = b.kind === "course" ? dataset.offerMap.get(b.key) : undefined;

            const bSessions = bOffer
              ? bOffer.rows.map((r) => ({
                  rowId: r.id,
                  offerKey: r.offerKey,
                  teacher: r.teacher,
                  option: rowOptionLabel(r),
                  period: formatPeriod(r),
                  weeks: r.weeksRaw,
                  weekNumbers: r.weeks,
                  place: r.place,
                  campus: r.campus,
                  weekday: r.weekday,
                  start: r.start,
                  end: r.end,
                }))
              : [];

            const bConflicts =
              bOffer && bSessions.length > 0
                ? findSessionConflicts(
                    item.kind === "course"
                      ? allSelectedRows.filter((r) => r.offerKey !== item.key)
                      : allSelectedRows,
                    bSessions
                  )
                : [];

            return (
              <div
                key={`${b.kind}-${b.key}`}
                onMouseEnter={() => {
                  if (bOffer && bSessions.some((s) => s.weekday > 0)) {
                    onHoverPreview({
                      code: bOffer.code,
                      courseName: bOffer.name,
                      block: bOffer.block,
                      name: b.option ? `${b.name} · ${b.option}` : b.name,
                      teacher: b.teacher,
                      sessions: bSessions,
                      excludeOfferKeys: item.kind === "course" ? [item.key] : undefined,
                      strictConflict: true,
                    });
                  }
                }}
                onMouseLeave={() => {
                  onHoverPreview(null);
                }}
                className="flex items-center justify-between gap-1.5 text-[11px] leading-snug"
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="inline-flex h-[16px] shrink-0 items-center justify-center rounded bg-amber-100/90 px-1 text-[10px] font-bold text-amber-800">
                    备{idx + 1}
                  </span>
                  {b.isOverflow === true ? (
                    <QuickTip content="外班班次：需第二轮捡漏">
                      <span className="inline-flex h-[16px] shrink-0 items-center justify-center rounded bg-orange-100 px-1 text-[9px] font-bold text-orange-800">
                        捡漏
                      </span>
                    </QuickTip>
                  ) : null}
                  <span
                    className="text-ink truncate"
                    title={`${b.name} · ${b.teacher} · ${b.time}`}
                  >
                    {b.name}
                    <span className="text-muted"> · {b.teacher}</span>
                  </span>
                  {bConflicts.length > 0 ? (
                    <QuickTip content={`与其他已选课冲突：${bConflicts.join("、")}`}>
                      <span className="text-danger shrink-0 text-[10px] font-semibold">撞课</span>
                    </QuickTip>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {bCodeStr ? (
                    <CopyCodeChip
                      code={bCodeStr}
                      copyValue={b.code}
                      telemetrySource="selection_backup"
                    />
                  ) : null}
                  <QuickTip content={`移除备选《${b.name}》`}>
                    <button
                      type="button"
                      aria-label={`移除备选 ${b.name}`}
                      onClick={() => {
                        onRemoveBackup(item.primaryId, {
                          kind: b.kind,
                          key: b.key,
                        });
                      }}
                      className="text-muted hover:bg-danger-soft hover:text-danger grid h-5 w-5 cursor-pointer place-items-center rounded transition"
                    >
                      ×
                    </button>
                  </QuickTip>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

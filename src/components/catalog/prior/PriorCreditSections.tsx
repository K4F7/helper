import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  MAJOR_ELECTIVE_BLOCK,
  MAX_MODULE_CREDITS,
  MAX_PRIOR_CREDITS,
  SCHOOL_MOOC_CREDIT_LIMIT,
} from "@/domain/constants";
import type { OPEN_ELECTIVE_BLOCK } from "@/domain/constants";
import type { CreditDimensionRow } from "@/domain/creditDimensions";
import { fmtCredit } from "@/domain/format";

export const TriggerSummary = ({
  showOnlineQuotas,
  totalExt,
  totalMooc,
  satisfiedToggleCount,
  totalToggleCount,
}: {
  showOnlineQuotas: boolean;
  totalExt: number;
  totalMooc: number;
  satisfiedToggleCount: number;
  totalToggleCount: number;
}) => {
  if (showOnlineQuotas) {
    return (
      <span className="text-[10px] font-semibold tabular-nums">
        · 外{fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT} 校{fmtCredit(totalMooc)}/
        {SCHOOL_MOOC_CREDIT_LIMIT}
      </span>
    );
  }

  if (satisfiedToggleCount > 0) {
    return (
      <span className="text-[10px] font-semibold tabular-nums">
        · {satisfiedToggleCount}/{totalToggleCount}
      </span>
    );
  }

  return null;
};

const MajorStatusLabel = ({ majorRow }: { majorRow: CreditDimensionRow }) => {
  if (majorRow.required === null) {
    return <span className="text-muted text-[10px]">按本专业培养方案填写</span>;
  }

  if (majorRow.satisfied) {
    return (
      <span className="text-brand font-semibold">
        已满 · {fmtCredit(majorRow.earned)}/{fmtCredit(majorRow.required)}分
      </span>
    );
  }

  return (
    <span className="text-muted">
      差 <strong className="text-ink">{fmtCredit(majorRow.remaining ?? 0)}</strong> 分
    </span>
  );
};

interface MajorElectiveSectionProps {
  majorRow: CreditDimensionRow;
  majorPriorDraft: string;
  majorReqDraft: string;
  onUpdateMajorPriorDraft: (raw: string, formatOnBlur: boolean, badInput?: boolean) => void;
  onUpdateTargetDraft: (
    block: typeof MAJOR_ELECTIVE_BLOCK | typeof OPEN_ELECTIVE_BLOCK,
    raw: string,
    presetRequired: number | null,
    formatOnBlur: boolean,
    badInput?: boolean
  ) => void;
}

export const MajorElectiveSection = ({
  majorRow,
  majorPriorDraft,
  majorReqDraft,
  onUpdateMajorPriorDraft,
  onUpdateTargetDraft,
}: MajorElectiveSectionProps) => {
  const hasPositiveTarget = majorRow.required !== null && majorRow.required > 0;

  const majorPriorPct = hasPositiveTarget
    ? Math.min(100, (majorRow.prior / (majorRow.required ?? 1)) * 100)
    : 0;

  const majorCurrentPct = hasPositiveTarget
    ? Math.min(100 - majorPriorPct, (majorRow.current / (majorRow.required ?? 1)) * 100)
    : 0;

  return (
    <div className="border-line/70 space-y-1.5 border-t pt-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-ink font-semibold">{majorRow.short}</span>
        <span className="text-[11px] tabular-nums">
          <MajorStatusLabel majorRow={majorRow} />
        </span>
      </div>

      {majorRow.required === null ? null : (
        <div className="bg-line flex h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="h-full bg-stone-500 transition-[width]"
            style={{ width: `${majorPriorPct}%` }}
          />
          <div
            className="bg-brand h-full transition-[width]"
            style={{ width: `${majorCurrentPct}%` }}
          />
        </div>
      )}

      <div className="text-muted flex items-center justify-between gap-1 text-[11px] tabular-nums">
        <div className="flex items-center gap-1">
          <span>已修</span>
          <input
            type="number"
            aria-label="专业选修已修学分"
            min="0"
            max={MAX_MODULE_CREDITS}
            step="0.5"
            placeholder="0"
            value={majorPriorDraft}
            onChange={(e) => {
              onUpdateMajorPriorDraft(e.target.value, false, e.target.validity.badInput);
            }}
            onBlur={(e) => {
              onUpdateMajorPriorDraft(e.target.value, true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-11 rounded border px-1 text-center text-[11px] font-semibold tabular-nums outline-none"
          />
          <span>+ 本选</span>
          <strong className={majorRow.current > 0 ? "text-brand" : "text-ink"}>
            {fmtCredit(majorRow.current)}
          </strong>
        </div>
        <div className="flex items-center gap-1">
          <span>/ 要求</span>
          <input
            type="number"
            aria-label="专业选修培养方案要求学分"
            min="0"
            max={MAX_MODULE_CREDITS}
            step="0.5"
            placeholder={
              majorRow.presetRequired === null ? "未设" : String(majorRow.presetRequired)
            }
            value={majorReqDraft}
            onChange={(e) => {
              onUpdateTargetDraft(
                MAJOR_ELECTIVE_BLOCK,
                e.target.value,
                majorRow.presetRequired,
                false,
                e.target.validity.badInput
              );
            }}
            onBlur={(e) => {
              onUpdateTargetDraft(
                MAJOR_ELECTIVE_BLOCK,
                e.target.value,
                majorRow.presetRequired,
                true
              );
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-11 rounded border px-1 text-center text-[11px] font-semibold tabular-nums outline-none"
          />
          <span>分</span>
        </div>
      </div>
    </div>
  );
};

interface OnlineQuotasSectionProps {
  totalExt: number;
  totalMooc: number;
  extDraft: string;
  moocDraft: string;
  onUpdateOnlineDraft: (
    kind: "ext" | "mooc",
    raw: string,
    formatOnBlur: boolean,
    badInput?: boolean
  ) => void;
}

export const OnlineQuotasSection = ({
  totalExt,
  totalMooc,
  extDraft,
  moocDraft,
  onUpdateOnlineDraft,
}: OnlineQuotasSectionProps) => (
  <div className="border-line/70 grid grid-cols-2 gap-2 border-t pt-2">
    <label className="text-muted space-y-1 text-[10px]">
      <span className="tabular-nums">
        外校已修 ({fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT})
      </span>
      <input
        type="number"
        min="0"
        max={MAX_PRIOR_CREDITS}
        step="0.5"
        placeholder="0"
        value={extDraft}
        onChange={(e) => {
          onUpdateOnlineDraft("ext", e.target.value, false, e.target.validity.badInput);
        }}
        onBlur={(e) => {
          onUpdateOnlineDraft("ext", e.target.value, true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
        className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-full rounded border px-1.5 text-[11px] font-semibold tabular-nums outline-none"
      />
    </label>
    <label className="text-muted space-y-1 text-[10px]">
      <span className="tabular-nums">
        慕课已修 ({fmtCredit(totalMooc)}/{SCHOOL_MOOC_CREDIT_LIMIT})
      </span>
      <input
        type="number"
        min="0"
        max={MAX_PRIOR_CREDITS}
        step="0.5"
        placeholder="0"
        value={moocDraft}
        onChange={(e) => {
          onUpdateOnlineDraft("mooc", e.target.value, false, e.target.validity.badInput);
        }}
        onBlur={(e) => {
          onUpdateOnlineDraft("mooc", e.target.value, true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
        className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-full rounded border px-1.5 text-[11px] font-semibold tabular-nums outline-none"
      />
    </label>
  </div>
);

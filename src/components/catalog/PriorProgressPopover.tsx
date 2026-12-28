import { Check, SlidersHorizontal } from "lucide-react";
import { useRef, useState } from "react";

import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  MAJOR_ELECTIVE_BLOCK,
  MAX_MODULE_CREDITS,
  MAX_PRIOR_CREDITS,
  OPEN_ELECTIVE_BLOCK,
  SCHOOL_MOOC_CREDIT_LIMIT,
  SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT,
} from "@/domain/constants";
import type { CreditDimensionLedger } from "@/domain/creditDimensions";
import { fmtCredit } from "@/domain/format";
import type { PriorProgressPatch } from "@/domain/types";

import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";

interface PriorProgressPopoverProps {
  ledger: CreditDimensionLedger;
  priorExternalOnlineCredits: number;
  priorSchoolMoocCredits: number;
  currentExternalOnlineCredits?: number;
  currentSchoolMoocCredits?: number;
  showOnlineQuotas?: boolean;
  completedModules: readonly string[];
  priorModuleCredits: Readonly<Record<string, number>>;
  req: Readonly<Record<string, number>>;
  onChange: (patch: PriorProgressPatch) => void;
}

function parseClampedCredits(raw: string, max: number): number {
  const trimmed = raw.trim();

  if (trimmed === "") {
    return 0;
  }

  const val = Number(trimmed);

  return Number.isFinite(val) ? Math.max(0, Math.min(max, val)) : 0;
}

function formatNumInput(value: number | null | undefined): string {
  return value && value > 0 ? String(value) : "";
}

export function PriorProgressPopover({
  ledger,
  priorExternalOnlineCredits,
  priorSchoolMoocCredits,
  currentExternalOnlineCredits = 0,
  currentSchoolMoocCredits = 0,
  showOnlineQuotas = false,
  completedModules,
  priorModuleCredits,
  req,
  onChange,
}: PriorProgressPopoverProps) {
  const [open, setOpen] = useState(false);
  const [editingOpenTarget, setEditingOpenTarget] = useState(false);
  const [extDraft, setExtDraft] = useState("");
  const [moocDraft, setMoocDraft] = useState("");
  const [majorPriorDraft, setMajorPriorDraft] = useState("");
  const [majorReqDraft, setMajorReqDraft] = useState("");
  const [openReqDraft, setOpenReqDraft] = useState("");

  const extDraftRef = useRef("");
  const moocDraftRef = useRef("");
  const majorPriorDraftRef = useRef("");
  const majorReqDraftRef = useRef("");
  const openReqDraftRef = useRef("");

  const toggleableRows = ledger.rows.filter((r) => r.toggleable);
  const majorRow = ledger.rows.find((r) => r.block === MAJOR_ELECTIVE_BLOCK);
  const openRow = ledger.rows.find((r) => r.block === OPEN_ELECTIVE_BLOCK);
  const satisfiedToggleCount = toggleableRows.filter((r) => r.satisfied).length;

  const currentMajorPrior = priorModuleCredits[MAJOR_ELECTIVE_BLOCK] ?? 0;

  const buildTargetReqPatch = (
    block: string,
    raw: string,
    presetRequired: number | null
  ): Record<string, number | null> => {
    const val = parseClampedCredits(raw, MAX_MODULE_CREDITS);

    if (
      val <= 0 ||
      (presetRequired !== null && Math.abs(val - presetRequired) < 1e-6)
    ) {
      return { [block]: null };
    }

    return { [block]: val };
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && !open) {
      const nextExt = formatNumInput(priorExternalOnlineCredits);
      const nextMooc = formatNumInput(priorSchoolMoocCredits);
      const nextMajorPrior = formatNumInput(currentMajorPrior);
      const nextMajorReq = formatNumInput(majorRow?.required);
      const nextOpenReq = formatNumInput(openRow?.required);

      setExtDraft(nextExt);
      setMoocDraft(nextMooc);
      setMajorPriorDraft(nextMajorPrior);
      setMajorReqDraft(nextMajorReq);
      setOpenReqDraft(nextOpenReq);
      extDraftRef.current = nextExt;
      moocDraftRef.current = nextMooc;
      majorPriorDraftRef.current = nextMajorPrior;
      majorReqDraftRef.current = nextMajorReq;
      openReqDraftRef.current = nextOpenReq;
      setEditingOpenTarget(false);
    } else if (!nextOpen && open) {
      const patch: {
        priorExternalOnlineCredits?: number;
        priorSchoolMoocCredits?: number;
        priorModuleCredits?: Record<string, number | null>;
        req?: Record<string, number | null>;
      } = {};

      const nextExt = parseClampedCredits(
        extDraftRef.current,
        MAX_PRIOR_CREDITS
      );

      const nextMooc = parseClampedCredits(
        moocDraftRef.current,
        MAX_PRIOR_CREDITS
      );

      if (nextExt !== priorExternalOnlineCredits) {
        patch.priorExternalOnlineCredits = nextExt;
      }

      if (nextMooc !== priorSchoolMoocCredits) {
        patch.priorSchoolMoocCredits = nextMooc;
      }

      const nextMajorPrior = parseClampedCredits(
        majorPriorDraftRef.current,
        MAX_MODULE_CREDITS
      );

      if (nextMajorPrior !== currentMajorPrior) {
        patch.priorModuleCredits = {
          [MAJOR_ELECTIVE_BLOCK]: nextMajorPrior > 0 ? nextMajorPrior : null,
        };
      }

      const reqPatch: Record<string, number | null> = {};

      const nextMajorTarget = buildTargetReqPatch(
        MAJOR_ELECTIVE_BLOCK,
        majorReqDraftRef.current,
        majorRow?.presetRequired ?? null
      );

      const existingMajorCustom = req[MAJOR_ELECTIVE_BLOCK] ?? null;

      if (nextMajorTarget[MAJOR_ELECTIVE_BLOCK] !== existingMajorCustom) {
        reqPatch[MAJOR_ELECTIVE_BLOCK] = nextMajorTarget[MAJOR_ELECTIVE_BLOCK];
      }

      if (editingOpenTarget) {
        const nextOpenTarget = buildTargetReqPatch(
          OPEN_ELECTIVE_BLOCK,
          openReqDraftRef.current,
          openRow?.presetRequired ?? null
        );

        const existingOpenCustom = req[OPEN_ELECTIVE_BLOCK] ?? null;

        if (nextOpenTarget[OPEN_ELECTIVE_BLOCK] !== existingOpenCustom) {
          reqPatch[OPEN_ELECTIVE_BLOCK] = nextOpenTarget[OPEN_ELECTIVE_BLOCK];
        }
      }

      if (Object.keys(reqPatch).length > 0) {
        patch.req = reqPatch;
      }

      if (Object.keys(patch).length > 0) {
        onChange(patch);
      }
    }

    setOpen(nextOpen);
  };

  const updateOnlineDraft = (
    kind: "ext" | "mooc",
    raw: string,
    formatOnBlur: boolean,
    badInput = false
  ) => {
    if (!formatOnBlur && badInput) {
      return;
    }

    const clamped = parseClampedCredits(raw, MAX_PRIOR_CREDITS);
    const nextValue = formatOnBlur ? formatNumInput(clamped) : raw;

    if (kind === "ext") {
      extDraftRef.current = nextValue;
      setExtDraft(nextValue);

      if (formatOnBlur || raw.trim() === "" || Number.isFinite(Number(raw))) {
        onChange({ priorExternalOnlineCredits: clamped });
      }
    } else {
      moocDraftRef.current = nextValue;
      setMoocDraft(nextValue);

      if (formatOnBlur || raw.trim() === "" || Number.isFinite(Number(raw))) {
        onChange({ priorSchoolMoocCredits: clamped });
      }
    }
  };

  const updateMajorPriorDraft = (
    raw: string,
    formatOnBlur: boolean,
    badInput = false
  ) => {
    if (!formatOnBlur && badInput) {
      return;
    }

    const clamped = parseClampedCredits(raw, MAX_MODULE_CREDITS);
    const nextValue = formatOnBlur ? formatNumInput(clamped) : raw;
    majorPriorDraftRef.current = nextValue;
    setMajorPriorDraft(nextValue);

    if (formatOnBlur || raw.trim() === "" || Number.isFinite(Number(raw))) {
      onChange({
        priorModuleCredits: {
          [MAJOR_ELECTIVE_BLOCK]: clamped > 0 ? clamped : null,
        },
      });
    }
  };

  const updateTargetDraft = (
    block: typeof MAJOR_ELECTIVE_BLOCK | typeof OPEN_ELECTIVE_BLOCK,
    raw: string,
    presetRequired: number | null,
    formatOnBlur: boolean,
    badInput = false
  ) => {
    if (!formatOnBlur && badInput) {
      return;
    }

    const trimmed = raw.trim();
    const val = parseClampedCredits(raw, MAX_MODULE_CREDITS);

    const formatted = formatOnBlur
      ? formatNumInput(val > 0 ? val : presetRequired)
      : raw;

    if (block === MAJOR_ELECTIVE_BLOCK) {
      majorReqDraftRef.current = formatted;
      setMajorReqDraft(formatted);
    } else {
      openReqDraftRef.current = formatted;
      setOpenReqDraft(formatted);
    }

    if (formatOnBlur || trimmed === "" || Number.isFinite(Number(trimmed))) {
      onChange({ req: buildTargetReqPatch(block, raw, presetRequired) });
    }
  };

  const toggleModule = (block: string) => {
    const exists = completedModules.includes(block);

    const next = exists
      ? completedModules.filter((b) => b !== block)
      : [...completedModules, block];

    onChange({ completedModules: next });
  };

  const hasModulePrior = completedModules.length > 0 || currentMajorPrior > 0;

  const hasVisiblePrior = showOnlineQuotas
    ? priorExternalOnlineCredits > 0 ||
      priorSchoolMoocCredits > 0 ||
      hasModulePrior
    : hasModulePrior;

  const hasCustomReq = Object.keys(req).length > 0;

  const totalExt = priorExternalOnlineCredits + currentExternalOnlineCredits;
  const totalMooc = priorSchoolMoocCredits + currentSchoolMoocCredits;

  const quotaExceeded =
    showOnlineQuotas &&
    (totalExt > EXTERNAL_ONLINE_CREDIT_LIMIT ||
      totalMooc > SCHOOL_MOOC_CREDIT_LIMIT);

  const postgradWarn =
    showOnlineQuotas &&
    !quotaExceeded &&
    totalMooc > SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT;

  const majorPriorPct =
    majorRow?.required && majorRow.required > 0
      ? Math.min(100, (majorRow.prior / majorRow.required) * 100)
      : 0;

  const majorCurrentPct =
    majorRow?.required && majorRow.required > 0
      ? Math.min(
          100 - majorPriorPct,
          (majorRow.current / majorRow.required) * 100
        )
      : 0;

  const triggerTooltip = showOnlineQuotas
    ? `外校网课累计 ${fmtCredit(totalExt)} 分（加权折 ${EXTERNAL_ONLINE_CREDIT_LIMIT} 分）；校级慕课累计 ${fmtCredit(totalMooc)} 分（课程加权折 ${SCHOOL_MOOC_CREDIT_LIMIT} 分、推免折 ${SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT} 分）`
    : majorRow?.required !== null && majorRow
      ? `已修模块 ${satisfiedToggleCount}/${toggleableRows.length} · 专业选修 ${fmtCredit(majorRow.earned)}/${fmtCredit(majorRow.required)} 分（${majorRow.satisfied ? "已满" : `差 ${fmtCredit(majorRow.remaining ?? 0)} 分`}）`
      : "标记已修模块与配置培养方案学分要求";

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={triggerTooltip}
          className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap transition ${
            quotaExceeded || postgradWarn
              ? "border-warn-border bg-warn-soft text-warn"
              : open || hasVisiblePrior || satisfiedToggleCount > 0
                ? "border-brand/60 bg-brand-soft text-brand"
                : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink"
          }`}
        >
          <SlidersHorizontal className="h-3 w-3 shrink-0" />
          <span>已修</span>
          {showOnlineQuotas ? (
            <span className="text-[10px] font-semibold tabular-nums">
              · 外{fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT} 校
              {fmtCredit(totalMooc)}/{SCHOOL_MOOC_CREDIT_LIMIT}
            </span>
          ) : satisfiedToggleCount > 0 ? (
            <span className="text-[10px] font-semibold tabular-nums">
              · {satisfiedToggleCount}/{toggleableRows.length}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        aria-label="已修进度"
        className="w-80 space-y-2.5 p-3"
      >
        {/* 6 Toggleable Module Pills (学科开放 + 公共外语 + 4 General Modules) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="text-ink font-semibold">已修模块</span>
              {ledger.planLabel ? (
                <span className="bg-subtle text-muted truncate rounded px-1.5 py-px text-[10px]">
                  {ledger.planLabel}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => {
                if (!editingOpenTarget) {
                  const nextOpenReq = formatNumInput(openRow?.required);
                  openReqDraftRef.current = nextOpenReq;
                  setOpenReqDraft(nextOpenReq);
                }

                setEditingOpenTarget((v) => !v);
              }}
              className="text-muted hover:text-brand focus-visible:ring-brand/40 shrink-0 cursor-pointer rounded text-[10px] transition outline-none focus-visible:ring-2"
            >
              {editingOpenTarget ? "收起" : "改要求"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {toggleableRows.map((row) => {
              const target = row.required;
              const lockedByCurrent = row.autoSatisfied && !row.manualDone;

              return (
                <button
                  key={row.block}
                  type="button"
                  disabled={lockedByCurrent}
                  onClick={() => toggleModule(row.block)}
                  title={
                    lockedByCurrent && target !== null
                      ? `本学期已选满 ${fmtCredit(target)} 分`
                      : row.manualDone
                        ? "取消标记已修满"
                        : "标记为已修满"
                  }
                  className={`inline-flex h-7 items-center justify-between gap-1 rounded-md border px-2 text-[11px] font-medium transition ${
                    lockedByCurrent
                      ? "border-brand bg-brand-soft text-brand cursor-default"
                      : row.satisfied
                        ? "border-brand bg-brand-soft text-brand hover:border-brand-hover cursor-pointer"
                        : "border-line bg-subtle/50 text-ink hover:border-line-strong cursor-pointer"
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-1">
                    {row.satisfied ? (
                      <Check className="h-3 w-3 shrink-0" />
                    ) : null}
                    <span className="truncate">{row.short}</span>
                  </span>
                  <span
                    className={`shrink-0 text-[10px] tabular-nums ${
                      row.satisfied ? "text-brand font-semibold" : "text-muted"
                    }`}
                  >
                    {row.manualDone && row.current === 0
                      ? "已修"
                      : target !== null
                        ? `${fmtCredit(row.current)}/${fmtCredit(target)}`
                        : `${fmtCredit(row.current)}分`}
                  </span>
                </button>
              );
            })}
          </div>

          {editingOpenTarget && openRow ? (
            <div className="border-line/80 bg-subtle/40 flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-[11px]">
              <label className="text-muted inline-flex items-center gap-1.5">
                <span>学科开放要求</span>
                <input
                  type="number"
                  min="0"
                  max={MAX_MODULE_CREDITS}
                  step="0.5"
                  placeholder={
                    openRow.presetRequired !== null
                      ? String(openRow.presetRequired)
                      : "未设"
                  }
                  value={openReqDraft}
                  onChange={(e) =>
                    updateTargetDraft(
                      OPEN_ELECTIVE_BLOCK,
                      e.target.value,
                      openRow.presetRequired,
                      false,
                      e.target.validity.badInput
                    )
                  }
                  onBlur={(e) =>
                    updateTargetDraft(
                      OPEN_ELECTIVE_BLOCK,
                      e.target.value,
                      openRow.presetRequired,
                      true
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    }
                  }}
                  className="border-line bg-surface text-ink focus:border-brand h-6 w-12 rounded border px-1.5 text-center text-[11px] font-semibold tabular-nums outline-none"
                />
                <span>分</span>
              </label>
              {hasCustomReq ? (
                <button
                  type="button"
                  onClick={() => {
                    const clearPatch: Record<string, null> = {};

                    for (const k of Object.keys(req)) {
                      clearPatch[k] = null;
                    }

                    onChange({ req: clearPatch });
                    const resetMajor = formatNumInput(majorRow?.presetRequired);
                    const resetOpen = formatNumInput(openRow.presetRequired);
                    majorReqDraftRef.current = resetMajor;
                    openReqDraftRef.current = resetOpen;
                    setMajorReqDraft(resetMajor);
                    setOpenReqDraft(resetOpen);
                  }}
                  className="text-muted hover:text-brand cursor-pointer text-[10px] transition"
                >
                  恢复默认
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Major Elective Cumulative Progress (Preset for 25 软件工程; self-configurable for other majors) */}
        {majorRow ? (
          <div className="border-line/70 space-y-1.5 border-t pt-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-ink font-semibold">{majorRow.short}</span>
              <span className="text-[11px] tabular-nums">
                {majorRow.required !== null ? (
                  majorRow.satisfied ? (
                    <span className="text-brand font-semibold">
                      已满 · {fmtCredit(majorRow.earned)}/
                      {fmtCredit(majorRow.required)}分
                    </span>
                  ) : (
                    <span className="text-muted">
                      差{" "}
                      <strong className="text-ink">
                        {fmtCredit(majorRow.remaining ?? 0)}
                      </strong>{" "}
                      分
                    </span>
                  )
                ) : (
                  <span className="text-muted text-[10px]">
                    按本专业培养方案填写
                  </span>
                )}
              </span>
            </div>

            {majorRow.required !== null ? (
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
            ) : null}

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
                  onChange={(e) =>
                    updateMajorPriorDraft(
                      e.target.value,
                      false,
                      e.target.validity.badInput
                    )
                  }
                  onBlur={(e) => updateMajorPriorDraft(e.target.value, true)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    }
                  }}
                  className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-11 rounded border px-1 text-center text-[11px] font-semibold tabular-nums outline-none"
                />
                <span>+ 本选</span>
                <strong
                  className={majorRow.current > 0 ? "text-brand" : "text-ink"}
                >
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
                    majorRow.presetRequired !== null
                      ? String(majorRow.presetRequired)
                      : "未设"
                  }
                  value={majorReqDraft}
                  onChange={(e) =>
                    updateTargetDraft(
                      MAJOR_ELECTIVE_BLOCK,
                      e.target.value,
                      majorRow.presetRequired,
                      false,
                      e.target.validity.badInput
                    )
                  }
                  onBlur={(e) =>
                    updateTargetDraft(
                      MAJOR_ELECTIVE_BLOCK,
                      e.target.value,
                      majorRow.presetRequired,
                      true
                    )
                  }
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
        ) : null}

        {/* Online GPA-Weighting Inputs (Online Tab Only) */}
        {showOnlineQuotas ? (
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
                onChange={(e) =>
                  updateOnlineDraft(
                    "ext",
                    e.target.value,
                    false,
                    e.target.validity.badInput
                  )
                }
                onBlur={(e) => updateOnlineDraft("ext", e.target.value, true)}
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
                onChange={(e) =>
                  updateOnlineDraft(
                    "mooc",
                    e.target.value,
                    false,
                    e.target.validity.badInput
                  )
                }
                onBlur={(e) => updateOnlineDraft("mooc", e.target.value, true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
                className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-full rounded border px-1.5 text-[11px] font-semibold tabular-nums outline-none"
              />
            </label>
          </div>
        ) : null}

        {hasVisiblePrior ? (
          <div className="border-line/60 flex justify-end border-t pt-1.5">
            <button
              type="button"
              onClick={() => {
                majorPriorDraftRef.current = "";
                setMajorPriorDraft("");

                const clearModulePrior: Record<string, null> = {
                  [MAJOR_ELECTIVE_BLOCK]: null,
                };

                for (const k of Object.keys(priorModuleCredits)) {
                  clearModulePrior[k] = null;
                }

                if (showOnlineQuotas) {
                  extDraftRef.current = "";
                  moocDraftRef.current = "";
                  setExtDraft("");
                  setMoocDraft("");
                  onChange({
                    priorExternalOnlineCredits: 0,
                    priorSchoolMoocCredits: 0,
                    completedModules: [],
                    priorModuleCredits: clearModulePrior,
                  });
                } else {
                  onChange({
                    completedModules: [],
                    priorModuleCredits: clearModulePrior,
                  });
                }
              }}
              className="text-muted hover:text-danger cursor-pointer text-[11px] transition"
            >
              清空已修
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

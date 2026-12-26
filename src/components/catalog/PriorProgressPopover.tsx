import { Check, SlidersHorizontal } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  MAX_PRIOR_CREDITS,
  SCHOOL_MOOC_CREDIT_LIMIT,
  SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT,
} from '@/domain/constants';
import type { CreditDimensionLedger } from '@/domain/creditDimensions';
import { fmtCredit } from '@/domain/format';
import type { PriorProgressPatch } from '@/domain/types';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';

interface PriorProgressPopoverProps {
  ledger: CreditDimensionLedger;
  priorExternalOnlineCredits: number;
  priorSchoolMoocCredits: number;
  currentExternalOnlineCredits?: number;
  currentSchoolMoocCredits?: number;
  showOnlineQuotas?: boolean;
  completedModules: readonly string[];
  onChange: (patch: PriorProgressPatch) => void;
}

function parsePriorCredits(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === '') return 0;
  const val = Number(trimmed);
  return Number.isFinite(val) ? Math.max(0, Math.min(MAX_PRIOR_CREDITS, val)) : 0;
}

export function PriorProgressPopover({
  ledger,
  priorExternalOnlineCredits,
  priorSchoolMoocCredits,
  currentExternalOnlineCredits = 0,
  currentSchoolMoocCredits = 0,
  showOnlineQuotas = false,
  completedModules,
  onChange,
}: PriorProgressPopoverProps) {
  const [open, setOpen] = useState(false);
  const [extDraft, setExtDraft] = useState('');
  const [moocDraft, setMoocDraft] = useState('');
  const extDraftRef = useRef('');
  const moocDraftRef = useRef('');

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && !open) {
      const nextExt = priorExternalOnlineCredits > 0 ? String(priorExternalOnlineCredits) : '';
      const nextMooc = priorSchoolMoocCredits > 0 ? String(priorSchoolMoocCredits) : '';
      setExtDraft(nextExt);
      setMoocDraft(nextMooc);
      extDraftRef.current = nextExt;
      moocDraftRef.current = nextMooc;
    } else if (!nextOpen && open) {
      const nextExt = parsePriorCredits(extDraftRef.current);
      const nextMooc = parsePriorCredits(moocDraftRef.current);
      if (nextExt !== priorExternalOnlineCredits || nextMooc !== priorSchoolMoocCredits) {
        onChange({
          priorExternalOnlineCredits: nextExt,
          priorSchoolMoocCredits: nextMooc,
        });
      }
    }
    setOpen(nextOpen);
  };

  const updateOnlineDraft = (
    kind: 'ext' | 'mooc',
    raw: string,
    formatOnBlur: boolean,
    badInput = false,
  ) => {
    if (!formatOnBlur && badInput) return;
    const nextValue = formatOnBlur
      ? (() => {
          const clamped = parsePriorCredits(raw);
          return clamped > 0 ? String(clamped) : '';
        })()
      : raw;
    if (kind === 'ext') {
      extDraftRef.current = nextValue;
      setExtDraft(nextValue);
      if (formatOnBlur || raw.trim() === '' || Number.isFinite(Number(raw))) {
        onChange({ priorExternalOnlineCredits: parsePriorCredits(nextValue) });
      }
    } else {
      moocDraftRef.current = nextValue;
      setMoocDraft(nextValue);
      if (formatOnBlur || raw.trim() === '' || Number.isFinite(Number(raw))) {
        onChange({ priorSchoolMoocCredits: parsePriorCredits(nextValue) });
      }
    }
  };

  const toggleModule = (block: string) => {
    const exists = completedModules.includes(block);
    const next = exists
      ? completedModules.filter((b) => b !== block)
      : [...completedModules, block];
    onChange({ completedModules: next });
  };

  const toggleableRows = ledger.rows.filter((r) => r.toggleable);
  const readOnlyRows = ledger.rows.filter((r) => !r.toggleable);
  const satisfiedToggleCount = toggleableRows.filter((r) => r.satisfied).length;

  const hasVisiblePrior = showOnlineQuotas
    ? priorExternalOnlineCredits > 0 || priorSchoolMoocCredits > 0 || completedModules.length > 0
    : completedModules.length > 0;

  const totalExt = priorExternalOnlineCredits + currentExternalOnlineCredits;
  const totalMooc = priorSchoolMoocCredits + currentSchoolMoocCredits;
  const quotaExceeded =
    showOnlineQuotas &&
    (totalExt > EXTERNAL_ONLINE_CREDIT_LIMIT || totalMooc > SCHOOL_MOOC_CREDIT_LIMIT);
  const postgradWarn =
    showOnlineQuotas && !quotaExceeded && totalMooc > SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={
            showOnlineQuotas
              ? `外校网课累计 ${fmtCredit(totalExt)} 分（加权折 ${EXTERNAL_ONLINE_CREDIT_LIMIT} 分）；校级慕课累计 ${fmtCredit(totalMooc)} 分（课程加权折 ${SCHOOL_MOOC_CREDIT_LIMIT} 分、推免折 ${SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT} 分）`
              : '标记已修满模块与查看本学期选修学分'
          }
          className={`inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-medium transition cursor-pointer ${
            quotaExceeded || postgradWarn
              ? 'border-warn-border bg-warn-soft text-warn'
              : open || hasVisiblePrior || satisfiedToggleCount > 0
                ? 'border-brand/60 bg-brand-soft text-brand'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
          }`}
        >
          <SlidersHorizontal className="h-3 w-3 shrink-0" />
          <span>已修</span>
          {showOnlineQuotas ? (
            <span className="tabular-nums text-[10px] font-semibold">
              · 外{fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT} 校{fmtCredit(totalMooc)}/
              {SCHOOL_MOOC_CREDIT_LIMIT}
            </span>
          ) : satisfiedToggleCount > 0 ? (
            <span className="tabular-nums text-[10px] font-semibold">
              · {satisfiedToggleCount}/{toggleableRows.length}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" aria-label="已修进度" className="w-72 space-y-2.5 p-3">
        {/* 6 Toggleable Module Pills (学科开放 + 公共外语 + 4 General Modules) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-ink">已修模块</span>
            <span className="text-[10px] text-muted">点击切换已修满</span>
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
                        ? '取消标记已修满'
                        : '标记为已修满'
                  }
                  className={`inline-flex h-7 items-center justify-between gap-1 rounded-md border px-2 text-[11px] font-medium transition ${
                    lockedByCurrent
                      ? 'cursor-default border-brand bg-brand-soft text-brand'
                      : row.satisfied
                        ? 'cursor-pointer border-brand bg-brand-soft text-brand hover:border-brand-hover'
                        : 'cursor-pointer border-line bg-subtle/50 text-ink hover:border-line-strong'
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-1">
                    {row.satisfied ? <Check className="h-3 w-3 shrink-0" /> : null}
                    <span className="truncate">{row.short}</span>
                  </span>
                  <span
                    className={`tabular-nums shrink-0 text-[10px] ${
                      row.satisfied ? 'font-semibold text-brand' : 'text-muted'
                    }`}
                  >
                    {row.manualDone && row.current === 0
                      ? '已修'
                      : target !== null
                        ? `${fmtCredit(row.current)}/${fmtCredit(target)}`
                        : `${fmtCredit(row.current)}分`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Read-Only Major Elective Credits This Semester */}
        {readOnlyRows.length > 0 ? (
          <div className="tabular-nums flex items-center justify-between border-t border-line/70 pt-2 text-[11px] text-muted">
            <span>本选</span>
            <div className="flex items-center gap-1.5">
              {readOnlyRows.map((row, i) => (
                <span key={row.block} className="inline-flex items-center gap-1.5">
                  {i > 0 ? <span className="text-line-strong">·</span> : null}
                  <span>
                    {row.short}{' '}
                    <strong className={row.current > 0 ? 'text-brand' : 'text-ink'}>
                      {fmtCredit(row.current)}分
                    </strong>
                  </span>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {/* Online GPA-Weighting Inputs (Online Tab Only) */}
        {showOnlineQuotas ? (
          <div className="grid grid-cols-2 gap-2 border-t border-line/70 pt-2">
            <label className="space-y-1 text-[10px] text-muted">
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
                  updateOnlineDraft('ext', e.target.value, false, e.target.validity.badInput)
                }
                onBlur={(e) => updateOnlineDraft('ext', e.target.value, true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="tabular-nums h-6 w-full rounded border border-line bg-subtle px-1.5 text-[11px] font-semibold text-ink outline-none focus:border-brand focus:bg-surface"
              />
            </label>
            <label className="space-y-1 text-[10px] text-muted">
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
                  updateOnlineDraft('mooc', e.target.value, false, e.target.validity.badInput)
                }
                onBlur={(e) => updateOnlineDraft('mooc', e.target.value, true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="tabular-nums h-6 w-full rounded border border-line bg-subtle px-1.5 text-[11px] font-semibold text-ink outline-none focus:border-brand focus:bg-surface"
              />
            </label>
          </div>
        ) : null}

        {hasVisiblePrior ? (
          <div className="flex justify-end border-t border-line/60 pt-1.5">
            <button
              type="button"
              onClick={() => {
                if (showOnlineQuotas) {
                  extDraftRef.current = '';
                  moocDraftRef.current = '';
                  setExtDraft('');
                  setMoocDraft('');
                  onChange({
                    priorExternalOnlineCredits: 0,
                    priorSchoolMoocCredits: 0,
                    completedModules: [],
                  });
                } else {
                  onChange({ completedModules: [] });
                }
              }}
              className="text-[11px] text-muted transition hover:text-danger cursor-pointer"
            >
              清空已修
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

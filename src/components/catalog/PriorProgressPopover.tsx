import { Check, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { GENERAL_MODULE_OPTIONS } from '@/domain/classification';
import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  SCHOOL_MOOC_CREDIT_LIMIT,
  SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT,
} from '@/domain/constants';
import { fmtCredit } from '@/domain/format';
import type { PriorProgressPatch } from '@/domain/types';

interface PriorProgressPopoverProps {
  priorExternalOnlineCredits: number;
  priorSchoolMoocCredits: number;
  currentExternalOnlineCredits?: number;
  currentSchoolMoocCredits?: number;
  showOnlineQuotas?: boolean;
  completedModules: readonly string[];
  onChange: (patch: PriorProgressPatch) => void;
}

const MAX_PRIOR_CREDITS = 30;

function parsePriorCredits(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === '') return 0;
  const val = Number(trimmed);
  return Number.isFinite(val) ? Math.max(0, Math.min(MAX_PRIOR_CREDITS, val)) : 0;
}

export function PriorProgressPopover({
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
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const nextExt = priorExternalOnlineCredits > 0 ? String(priorExternalOnlineCredits) : '';
    const nextMooc = priorSchoolMoocCredits > 0 ? String(priorSchoolMoocCredits) : '';
    setExtDraft(nextExt);
    setMoocDraft(nextMooc);
    extDraftRef.current = nextExt;
    moocDraftRef.current = nextMooc;
  }, [open, priorExternalOnlineCredits, priorSchoolMoocCredits]);

  useEffect(() => {
    if (!open) return;
    const flushAndClose = () => {
      onChange({
        priorExternalOnlineCredits: parsePriorCredits(extDraftRef.current),
        priorSchoolMoocCredits: parsePriorCredits(moocDraftRef.current),
      });
      setOpen(false);
    };
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        flushAndClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [onChange, open]);

  const handleCreditChange = (kind: 'ext' | 'mooc', raw: string) => {
    if (kind === 'ext') {
      setExtDraft(raw);
      extDraftRef.current = raw;
      if (raw.trim() === '' || Number.isFinite(Number(raw))) {
        onChange({ priorExternalOnlineCredits: parsePriorCredits(raw) });
      }
    } else {
      setMoocDraft(raw);
      moocDraftRef.current = raw;
      if (raw.trim() === '' || Number.isFinite(Number(raw))) {
        onChange({ priorSchoolMoocCredits: parsePriorCredits(raw) });
      }
    }
  };

  const commitDraftOnBlur = (kind: 'ext' | 'mooc', raw: string) => {
    const clamped = parsePriorCredits(raw);
    const formatted = clamped > 0 ? String(clamped) : '';
    if (kind === 'ext') {
      setExtDraft(formatted);
      extDraftRef.current = formatted;
      onChange({ priorExternalOnlineCredits: clamped });
    } else {
      setMoocDraft(formatted);
      moocDraftRef.current = formatted;
      onChange({ priorSchoolMoocCredits: clamped });
    }
  };

  const toggleModule = (block: string) => {
    const exists = completedModules.includes(block);
    const next = exists
      ? completedModules.filter((b) => b !== block)
      : [...completedModules, block];
    onChange({ completedModules: next });
  };

  const hasAny =
    priorExternalOnlineCredits > 0 || priorSchoolMoocCredits > 0 || completedModules.length > 0;
  const totalExt = priorExternalOnlineCredits + currentExternalOnlineCredits;
  const totalMooc = priorSchoolMoocCredits + currentSchoolMoocCredits;
  const quotaExceeded =
    showOnlineQuotas &&
    (totalExt > EXTERNAL_ONLINE_CREDIT_LIMIT || totalMooc > SCHOOL_MOOC_CREDIT_LIMIT);
  const postgradWarn =
    showOnlineQuotas && !quotaExceeded && totalMooc > SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={
          showOnlineQuotas
            ? `外校网课累计 ${fmtCredit(totalExt)}/${EXTERNAL_ONLINE_CREDIT_LIMIT} 分（附件 3 写明通识认定与加权上限均为 ${EXTERNAL_ONLINE_CREDIT_LIMIT} 分）；校级慕课累计 ${fmtCredit(totalMooc)}/${SCHOOL_MOOC_CREDIT_LIMIT} 分（课程加权限 ${SCHOOL_MOOC_CREDIT_LIMIT} 分、推免限 ${SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT} 分）。点击设置此前已修进度`
            : '填写此前已修的网课学分与已覆盖通识模块（可选）'
        }
        className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition cursor-pointer ${
          quotaExceeded || postgradWarn
            ? 'border-warn-border bg-warn-soft text-warn'
            : open || hasAny
              ? 'border-brand/60 bg-brand-soft text-brand'
              : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
        }`}
      >
        <SlidersHorizontal className="h-3 w-3" />
        <span>已修</span>
        {showOnlineQuotas ? (
          <span className="tabular-nums text-[10px] font-semibold">
            · 外{fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT} 校{fmtCredit(totalMooc)}/
            {SCHOOL_MOOC_CREDIT_LIMIT}
          </span>
        ) : hasAny ? (
          <span className="tabular-nums text-[10px] font-semibold">
            {completedModules.length > 0 ? `${completedModules.length}模块` : ''}
            {completedModules.length > 0 &&
            (priorExternalOnlineCredits > 0 || priorSchoolMoocCredits > 0)
              ? '·'
              : ''}
            {priorExternalOnlineCredits > 0 || priorSchoolMoocCredits > 0
              ? `${fmtCredit(priorExternalOnlineCredits + priorSchoolMoocCredits)}分`
              : ''}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="已修进度设置"
          className="absolute right-0 top-8 z-40 w-72 space-y-3 rounded-xl border border-line bg-surface p-3.5 text-xs shadow-xl"
        >
          <div className="space-y-0.5">
            <div className="font-semibold text-ink">此前已修（可选）</div>
            <div className="text-[11px] text-muted">
              累加计算四年网课额度（外校建议 ≤{EXTERNAL_ONLINE_CREDIT_LIMIT} 分；校级课程加权 ≤
              {SCHOOL_MOOC_CREDIT_LIMIT} 分 / 推免 ≤{SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT}{' '}
              分）与已修模块
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[11px] text-muted">
              <span>外校网课（限{EXTERNAL_ONLINE_CREDIT_LIMIT}分）</span>
              <input
                type="number"
                min="0"
                max={MAX_PRIOR_CREDITS}
                step="0.5"
                placeholder="0"
                value={extDraft}
                onChange={(e) => handleCreditChange('ext', e.target.value)}
                onBlur={(e) => commitDraftOnBlur('ext', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="tabular-nums h-7 w-full rounded-md border border-line bg-subtle px-2 text-xs font-semibold text-ink outline-none focus:border-brand focus:bg-surface"
              />
            </label>
            <label className="space-y-1 text-[11px] text-muted">
              <span>校级慕课（限{SCHOOL_MOOC_CREDIT_LIMIT}分）</span>
              <input
                type="number"
                min="0"
                max={MAX_PRIOR_CREDITS}
                step="0.5"
                placeholder="0"
                value={moocDraft}
                onChange={(e) => handleCreditChange('mooc', e.target.value)}
                onBlur={(e) => commitDraftOnBlur('mooc', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="tabular-nums h-7 w-full rounded-md border border-line bg-subtle px-2 text-xs font-semibold text-ink outline-none focus:border-brand focus:bg-surface"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] text-muted">已覆盖通识模块</div>
            <div className="grid grid-cols-2 gap-1.5">
              {GENERAL_MODULE_OPTIONS.map((opt) => {
                const checked = completedModules.includes(opt.block);
                return (
                  <button
                    key={opt.block}
                    type="button"
                    onClick={() => toggleModule(opt.block)}
                    className={`inline-flex h-7 items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-medium transition cursor-pointer ${
                      checked
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-line bg-subtle/50 text-ink hover:border-line-strong'
                    }`}
                  >
                    {checked ? <Check className="h-3 w-3 shrink-0" /> : null}
                    <span className="truncate">{opt.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {hasAny ? (
            <div className="flex justify-end border-t border-line/60 pt-2">
              <button
                type="button"
                onClick={() => {
                  extDraftRef.current = '';
                  moocDraftRef.current = '';
                  setExtDraft('');
                  setMoocDraft('');
                  onChange({
                    priorExternalOnlineCredits: 0,
                    priorSchoolMoocCredits: 0,
                    completedModules: [],
                  });
                }}
                className="text-[11px] text-muted transition hover:text-danger cursor-pointer"
              >
                清空已修记录
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

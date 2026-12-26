import { Check, SlidersHorizontal } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  EXTERNAL_ONLINE_CREDIT_LIMIT,
  MAX_DIMENSION_CREDITS,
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
  priorDimensionCredits: Readonly<Record<string, number>>;
  targetDimensionCredits: Readonly<Record<string, number>>;
  onChange: (patch: PriorProgressPatch) => void;
}

function parseCredits(raw: string, max: number): number {
  const trimmed = raw.trim();
  if (trimmed === '') return 0;
  const val = Number(trimmed);
  return Number.isFinite(val) ? Math.max(0, Math.min(max, val)) : 0;
}

function toDraftMap(record: Readonly<Record<string, number>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v > 0) out[k] = String(v);
  }
  return out;
}

function draftsToCreditMap(
  drafts: Readonly<Record<string, string>>,
  max: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, raw] of Object.entries(drafts)) {
    const val = parseCredits(raw, max);
    if (val > 0) out[k] = val;
  }
  return out;
}

function mapsEqual(
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): boolean {
  const keysA = Object.keys(a).filter((k) => (a[k] || 0) > 0);
  const keysB = Object.keys(b).filter((k) => (b[k] || 0) > 0);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 1e-6);
}

export function PriorProgressPopover({
  ledger,
  priorExternalOnlineCredits,
  priorSchoolMoocCredits,
  currentExternalOnlineCredits = 0,
  currentSchoolMoocCredits = 0,
  showOnlineQuotas = false,
  completedModules,
  priorDimensionCredits,
  targetDimensionCredits,
  onChange,
}: PriorProgressPopoverProps) {
  const [open, setOpen] = useState(false);
  const [extDraft, setExtDraft] = useState('');
  const [moocDraft, setMoocDraft] = useState('');
  const [priorDrafts, setPriorDrafts] = useState<Record<string, string>>({});
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});
  const extDraftRef = useRef('');
  const moocDraftRef = useRef('');
  const priorDraftsRef = useRef<Record<string, string>>({});
  const targetDraftsRef = useRef<Record<string, string>>({});

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && !open) {
      const nextExt = priorExternalOnlineCredits > 0 ? String(priorExternalOnlineCredits) : '';
      const nextMooc = priorSchoolMoocCredits > 0 ? String(priorSchoolMoocCredits) : '';
      const nextPrior = toDraftMap(priorDimensionCredits);
      const nextTarget = toDraftMap(targetDimensionCredits);
      setExtDraft(nextExt);
      setMoocDraft(nextMooc);
      setPriorDrafts(nextPrior);
      setTargetDrafts(nextTarget);
      extDraftRef.current = nextExt;
      moocDraftRef.current = nextMooc;
      priorDraftsRef.current = nextPrior;
      targetDraftsRef.current = nextTarget;
    } else if (!nextOpen && open) {
      const nextExt = parseCredits(extDraftRef.current, MAX_PRIOR_CREDITS);
      const nextMooc = parseCredits(moocDraftRef.current, MAX_PRIOR_CREDITS);
      const nextPrior = draftsToCreditMap(priorDraftsRef.current, MAX_DIMENSION_CREDITS);
      const nextTarget = draftsToCreditMap(targetDraftsRef.current, MAX_DIMENSION_CREDITS);
      const patch: PriorProgressPatch = {
        ...(nextExt !== priorExternalOnlineCredits ? { priorExternalOnlineCredits: nextExt } : {}),
        ...(nextMooc !== priorSchoolMoocCredits ? { priorSchoolMoocCredits: nextMooc } : {}),
        ...(!mapsEqual(nextPrior, priorDimensionCredits)
          ? { priorDimensionCredits: nextPrior }
          : {}),
        ...(!mapsEqual(nextTarget, targetDimensionCredits)
          ? { targetDimensionCredits: nextTarget }
          : {}),
      };
      if (Object.keys(patch).length > 0) {
        onChange(patch);
      }
    }
    setOpen(nextOpen);
  };

  const handleOnlineCreditChange = (kind: 'ext' | 'mooc', raw: string) => {
    if (kind === 'ext') {
      setExtDraft(raw);
      extDraftRef.current = raw;
      if (raw.trim() === '' || Number.isFinite(Number(raw))) {
        onChange({ priorExternalOnlineCredits: parseCredits(raw, MAX_PRIOR_CREDITS) });
      }
    } else {
      setMoocDraft(raw);
      moocDraftRef.current = raw;
      if (raw.trim() === '' || Number.isFinite(Number(raw))) {
        onChange({ priorSchoolMoocCredits: parseCredits(raw, MAX_PRIOR_CREDITS) });
      }
    }
  };

  const commitOnlineBlur = (kind: 'ext' | 'mooc', raw: string) => {
    const clamped = parseCredits(raw, MAX_PRIOR_CREDITS);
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

  const updateDimensionDraft = (
    kind: 'prior' | 'target',
    block: string,
    raw: string,
    formatOnBlur: boolean,
  ) => {
    const ref = kind === 'prior' ? priorDraftsRef : targetDraftsRef;
    const setter = kind === 'prior' ? setPriorDrafts : setTargetDrafts;
    const field = kind === 'prior' ? 'priorDimensionCredits' : 'targetDimensionCredits';
    const nextValue = formatOnBlur
      ? (() => {
          const clamped = parseCredits(raw, MAX_DIMENSION_CREDITS);
          return clamped > 0 ? String(clamped) : '';
        })()
      : raw;
    const nextDrafts = { ...ref.current, [block]: nextValue };
    ref.current = nextDrafts;
    setter(nextDrafts);
    if (formatOnBlur || raw.trim() === '' || Number.isFinite(Number(raw))) {
      onChange({ [field]: draftsToCreditMap(nextDrafts, MAX_DIMENSION_CREDITS) });
    }
  };

  const toggleModule = (block: string) => {
    const exists = completedModules.includes(block);
    const next = exists
      ? completedModules.filter((b) => b !== block)
      : [...completedModules, block];
    onChange({ completedModules: next });
  };

  const hasDimensionInputs =
    Object.values(priorDimensionCredits).some((v) => v > 0) ||
    Object.values(targetDimensionCredits).some((v) => v > 0);
  const hasAny =
    priorExternalOnlineCredits > 0 ||
    priorSchoolMoocCredits > 0 ||
    completedModules.length > 0 ||
    hasDimensionInputs;

  const totalExt = priorExternalOnlineCredits + currentExternalOnlineCredits;
  const totalMooc = priorSchoolMoocCredits + currentSchoolMoocCredits;
  const quotaExceeded =
    showOnlineQuotas &&
    (totalExt > EXTERNAL_ONLINE_CREDIT_LIMIT || totalMooc > SCHOOL_MOOC_CREDIT_LIMIT);
  const postgradWarn =
    showOnlineQuotas && !quotaExceeded && totalMooc > SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT;

  const targetRows = ledger.rows.filter((r) => r.required !== null);
  const satisfiedTargets = targetRows.filter((r) => r.satisfied).length;
  const majorRows = ledger.rows.filter((r) => r.group === 'major');
  const generalRows = ledger.rows.filter((r) => r.group === 'general');

  const renderDimensionRow = (row: CreditDimensionLedger['rows'][number]) => {
    const isGeneral = row.group === 'general';
    const manualDone = isGeneral && completedModules.includes(row.block);
    const autoSatisfied = row.required !== null && row.satisfied;
    return (
      <div
        key={row.block}
        className="grid grid-cols-[minmax(0,1fr)_52px_42px_52px_68px] items-center gap-1.5 py-1 text-[11px]"
      >
        {isGeneral ? (
          <button
            type="button"
            disabled={autoSatisfied && !manualDone}
            onClick={() => toggleModule(row.block)}
            title={
              autoSatisfied && !manualDone
                ? '已满足填写的学分要求'
                : manualDone
                  ? '取消标记已修满模块'
                  : '点击标记该通识模块已修满'
            }
            className={`inline-flex min-w-0 items-center gap-1 text-left font-medium text-ink transition ${
              autoSatisfied && !manualDone ? 'cursor-default' : 'hover:text-brand cursor-pointer'
            }`}
          >
            <span
              className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded border ${
                row.satisfied
                  ? 'border-brand bg-brand text-white'
                  : 'border-line-strong bg-surface text-transparent'
              }`}
            >
              <Check className="h-2.5 w-2.5" />
            </span>
            <span className="truncate">{row.short}</span>
          </button>
        ) : (
          <span className="truncate font-medium text-ink">{row.short}</span>
        )}

        <input
          type="number"
          min="0"
          max={MAX_DIMENSION_CREDITS}
          step="0.5"
          placeholder="0"
          aria-label={`${row.short} 此前已修学分`}
          value={priorDrafts[row.block] ?? ''}
          onChange={(e) => updateDimensionDraft('prior', row.block, e.target.value, false)}
          onBlur={(e) => updateDimensionDraft('prior', row.block, e.target.value, true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className="tabular-nums h-6 w-full rounded border border-line bg-subtle px-1.5 text-center text-[11px] font-medium text-ink outline-none focus:border-brand focus:bg-surface"
        />

        <span
          className={`tabular-nums text-center font-semibold ${
            row.current > 0 ? 'text-brand' : 'text-muted/60'
          }`}
        >
          {row.current > 0 ? `+${fmtCredit(row.current)}` : '0'}
        </span>

        <input
          type="number"
          min="0"
          max={MAX_DIMENSION_CREDITS}
          step="0.5"
          placeholder="可选"
          aria-label={`${row.short} 培养方案要求学分`}
          value={targetDrafts[row.block] ?? ''}
          onChange={(e) => updateDimensionDraft('target', row.block, e.target.value, false)}
          onBlur={(e) => updateDimensionDraft('target', row.block, e.target.value, true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className="tabular-nums h-6 w-full rounded border border-line bg-subtle px-1.5 text-center text-[11px] text-ink placeholder:text-muted/50 outline-none focus:border-brand focus:bg-surface"
        />

        <div className="tabular-nums text-right">
          {row.required !== null ? (
            row.satisfied ? (
              <span className="font-semibold text-brand">已满 ✓</span>
            ) : (
              <span className="font-medium text-warn">差 {fmtCredit(row.remaining)}分</span>
            )
          ) : manualDone ? (
            <span className="font-semibold text-brand">已修 ✓</span>
          ) : row.total > 0 ? (
            <span className="font-medium text-ink">计 {fmtCredit(row.total)}分</span>
          ) : (
            <span className="text-muted/60">—</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={
            showOnlineQuotas
              ? `网课选修学分不限，所选均计入学分。外校网课（智慧树/尔雅）累计 ${fmtCredit(totalExt)} 分（先算加权后最高按 ${EXTERNAL_ONLINE_CREDIT_LIMIT} 学分计入总加权）；校级慕课累计 ${fmtCredit(totalMooc)} 分（先算加权后最高按 ${SCHOOL_MOOC_CREDIT_LIMIT} 学分计入总课程加权、${SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT} 学分计入推免加权）。点击核对各维度已修与要求学分`
              : '核对 7 个选修维度（专业选修/学科开放/公共外语/通识四模块）的已修、本选与要求学分'
          }
          className={`inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-medium transition cursor-pointer ${
            quotaExceeded || postgradWarn
              ? 'border-warn-border bg-warn-soft text-warn'
              : open || hasAny || ledger.electiveCurrentTotal > 0
                ? 'border-brand/60 bg-brand-soft text-brand'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
          }`}
        >
          <SlidersHorizontal className="h-3 w-3 shrink-0" />
          <span>
            已修<span className="hidden @[960px]:inline">核对</span>
          </span>
          {showOnlineQuotas ? (
            <span className="tabular-nums text-[10px] font-semibold">
              · 外{fmtCredit(totalExt)}/{EXTERNAL_ONLINE_CREDIT_LIMIT} 校{fmtCredit(totalMooc)}/
              {SCHOOL_MOOC_CREDIT_LIMIT}
            </span>
          ) : targetRows.length > 0 ? (
            <span className="tabular-nums text-[10px] font-semibold">
              · {satisfiedTargets}/{targetRows.length}
              <span className="hidden @[960px]:inline">达标</span>
            </span>
          ) : ledger.electiveCurrentTotal > 0 ? (
            <span className="tabular-nums text-[10px] font-semibold">
              · <span className="hidden @[960px]:inline">选修</span>
              {fmtCredit(ledger.electiveCurrentTotal)}分
            </span>
          ) : null}
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        aria-label="已修与学分维度核对"
        className="w-[min(392px,calc(100vw-24px))] space-y-2.5 p-3.5"
      >
        <div className="space-y-0.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-ink">已修与学分维度核对</span>
            <span className="tabular-nums text-[11px] text-muted">
              本选选修{' '}
              <strong className="text-brand">{fmtCredit(ledger.electiveCurrentTotal)}</strong> 分
            </span>
          </div>
          <div className="text-[11px] text-muted">
            按培养方案选修维度统计，必修 / 体育 / 辅修 / 跨专业课自动隔离防串账；「要求」留空可选
          </div>
        </div>

        {/* 7-Dimension Ledger Table */}
        <div className="rounded-lg border border-line/80 bg-surface px-2.5 py-1.5">
          <div className="grid grid-cols-[minmax(0,1fr)_52px_42px_52px_68px] items-center gap-1.5 border-b border-line/70 pb-1 text-[10px] font-medium text-muted">
            <span>维度</span>
            <span className="text-center">已修</span>
            <span className="text-center">本选</span>
            <span className="text-center">要求</span>
            <span className="text-right">状态</span>
          </div>

          <div className="divide-y divide-line/45">{majorRows.map(renderDimensionRow)}</div>

          <div className="my-1 border-t border-dashed border-line-strong/70" />

          <div className="divide-y divide-line/45">{generalRows.map(renderDimensionRow)}</div>
        </div>

        {/* Online GPA-Weighting Reference */}
        <div className="space-y-1.5 rounded-lg border border-line/70 bg-subtle/40 px-2.5 py-2">
          <div className="text-[11px] font-medium text-ink">网课加权折算参考（选修学分不限）</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5 text-[10px] text-muted">
              <span>
                外校已修（加权折{EXTERNAL_ONLINE_CREDIT_LIMIT}分 · 累计{fmtCredit(totalExt)}）
              </span>
              <input
                type="number"
                min="0"
                max={MAX_PRIOR_CREDITS}
                step="0.5"
                placeholder="0"
                value={extDraft}
                onChange={(e) => handleOnlineCreditChange('ext', e.target.value)}
                onBlur={(e) => commitOnlineBlur('ext', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="tabular-nums h-6 w-full rounded border border-line bg-surface px-1.5 text-[11px] font-semibold text-ink outline-none focus:border-brand"
              />
            </label>
            <label className="space-y-0.5 text-[10px] text-muted">
              <span>
                慕课已修（折{SCHOOL_MOOC_CREDIT_LIMIT}/推免{SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT} ·
                累计{fmtCredit(totalMooc)}）
              </span>
              <input
                type="number"
                min="0"
                max={MAX_PRIOR_CREDITS}
                step="0.5"
                placeholder="0"
                value={moocDraft}
                onChange={(e) => handleOnlineCreditChange('mooc', e.target.value)}
                onBlur={(e) => commitOnlineBlur('mooc', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="tabular-nums h-6 w-full rounded border border-line bg-surface px-1.5 text-[11px] font-semibold text-ink outline-none focus:border-brand"
              />
            </label>
          </div>
        </div>

        {/* Full-Semester Closed-Loop Accounting Footer */}
        <div className="space-y-1 border-t border-line/70 pt-2 text-[11px] text-muted">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span>本学期总学分核对</span>
            <span className="tabular-nums font-semibold text-ink">
              {fmtCredit(ledger.totalSelectedCredits)} 分
            </span>
          </div>
          <div className="tabular-nums flex flex-wrap gap-x-2 gap-y-0.5 text-[10px]">
            <span>7项选修 {fmtCredit(ledger.electiveCurrentTotal)}分</span>
            <span>· 必修/体育 {fmtCredit(ledger.requiredAndPeCredits)}分</span>
            {ledger.openGeneralCredits > 0 ? (
              <span>· 公共任选 {fmtCredit(ledger.openGeneralCredits)}分</span>
            ) : null}
            {ledger.crossMajorOrMinorCredits > 0 ? (
              <span>· 跨专业/辅修 {fmtCredit(ledger.crossMajorOrMinorCredits)}分</span>
            ) : null}
          </div>
        </div>

        {hasAny ? (
          <div className="flex justify-end border-t border-line/60 pt-1.5">
            <button
              type="button"
              onClick={() => {
                extDraftRef.current = '';
                moocDraftRef.current = '';
                priorDraftsRef.current = {};
                targetDraftsRef.current = {};
                setExtDraft('');
                setMoocDraft('');
                setPriorDrafts({});
                setTargetDrafts({});
                onChange({
                  priorExternalOnlineCredits: 0,
                  priorSchoolMoocCredits: 0,
                  completedModules: [],
                  priorDimensionCredits: {},
                  targetDimensionCredits: {},
                });
              }}
              className="text-[11px] text-muted transition hover:text-danger cursor-pointer"
            >
              清空已修记录
            </button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

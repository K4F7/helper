import {
  Bug,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  Mail,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { parseClassMeta } from '@/domain/classMatch';
import { DEFAULT_CREDIT_LIMIT } from '@/domain/constants';
import { fmtCredit } from '@/domain/format';
import { selectedStats } from '@/domain/selector';
import type { IndexedDataset, UserState } from '@/domain/types';
import { Button } from './ui/button';

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  onOpenSetup: () => void;
  onSetWeek: (week: number) => void;
  onSetCreditLimit: (limit: number) => void;
}

export const TopBar = memo(function TopBar({
  dataset,
  state,
  onOpenSetup,
  onSetWeek,
  onSetCreditLimit,
}: TopBarProps) {
  const [showRules, setShowRules] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const rulesRef = useRef<HTMLDivElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (rulesRef.current && !rulesRef.current.contains(e.target as Node)) {
        setShowRules(false);
      }
      if (feedbackRef.current && !feedbackRef.current.contains(e.target as Node)) {
        setShowFeedback(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowRules(false);
        setShowFeedback(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const classMeta = useMemo(() => parseClassMeta(state.currentClass), [state.currentClass]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional narrow deps for render perf
  const stats = useMemo(
    () => selectedStats(dataset, state),
    [
      dataset,
      state.currentClass,
      state.lockedKeys,
      state.selectedKeys,
      state.selectedRowIds,
      state.selectedMooc,
    ],
  );
  const limit = state.creditLimit || DEFAULT_CREDIT_LIMIT;
  const [limitDraft, setLimitDraft] = useState(String(limit));
  useEffect(() => {
    setLimitDraft(String(limit));
  }, [limit]);
  const overLimit = limit > 0 && stats.credits > limit;
  const remaining = Math.max(0, limit - stats.credits);

  const lockedPct = limit > 0 ? Math.min(100, (stats.lockedCredits / limit) * 100) : 0;
  const electivePct =
    limit > 0 ? Math.min(100 - lockedPct, (stats.electiveCredits / limit) * 100) : 0;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-2">
        {/* Class Switcher showing Grade + Class */}
        <button
          type="button"
          onClick={onOpenSetup}
          className="inline-flex h-8 max-w-[260px] shrink-0 items-center gap-1.5 rounded-lg border border-line bg-subtle px-2.5 text-xs font-semibold text-ink transition hover:border-brand cursor-pointer"
        >
          {classMeta.grade ? (
            <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
              {classMeta.grade}级
            </span>
          ) : null}
          <span className="truncate">{state.currentClass}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
        </button>

        {/* Center: 3-part Semester Credit Budget */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-xs">
          <div className="tabular-nums flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 whitespace-nowrap">
            <span className="text-muted">
              预选 <strong className="text-ink">{fmtCredit(stats.lockedCredits)}</strong>
            </span>
            <span className="text-line-strong">+</span>
            <span className="text-muted">
              自选 <strong className="text-brand">{fmtCredit(stats.electiveCredits)}</strong>
            </span>
            <span className="text-line-strong">=</span>
            <span className={`font-bold ${overLimit ? 'text-danger' : 'text-ink'}`}>
              {fmtCredit(stats.credits)}
            </span>
            <span className="text-muted">/</span>
            <label className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-muted">
              上限
              <input
                type="number"
                min="1"
                max="60"
                step="0.5"
                value={limitDraft}
                onChange={(e) => setLimitDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setLimitDraft(String(limit));
                    e.currentTarget.blur();
                  }
                }}
                onBlur={() => {
                  const num = Number(limitDraft);
                  if (limitDraft.trim() === '' || !Number.isFinite(num) || num < 1) {
                    setLimitDraft(String(limit));
                  } else {
                    const clamped = Math.min(60, num);
                    onSetCreditLimit(clamped);
                    setLimitDraft(String(clamped));
                  }
                }}
                className="tabular-nums h-6 w-12 rounded border border-line bg-subtle px-1 text-center text-xs font-bold text-ink outline-none focus:border-brand focus:bg-surface"
              />
              分
            </label>
          </div>

          <div className="hidden h-2 w-24 overflow-hidden rounded-full bg-line sm:flex xl:w-32">
            <div
              className="h-full bg-stone-500 transition-all"
              style={{ width: `${lockedPct}%` }}
            />
            <div
              className={`h-full transition-all ${overLimit ? 'bg-danger' : 'bg-brand'}`}
              style={{ width: `${electivePct}%` }}
            />
          </div>

          <span
            className={`tabular-nums shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              overLimit ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand'
            }`}
          >
            {overLimit
              ? `超 ${fmtCredit(stats.credits - limit)} 分`
              : `余 ${fmtCredit(remaining)} 分`}
          </span>
        </div>

        {/* Right group: Info + Feedback + Week Stepper */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Tiny collapsible factual rules dropdown */}
          <div ref={rulesRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowRules((v) => !v);
                setShowFeedback(false);
              }}
              title="选课规则与数据说明"
              aria-label="选课规则与数据说明"
              aria-expanded={showRules}
              aria-haspopup="menu"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] transition cursor-pointer ${
                showRules
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line bg-surface text-muted hover:text-ink'
              }`}
            >
              <Info className="h-3.5 w-3.5" />
              <ChevronDown className="h-3 w-3" />
            </button>

            {showRules ? (
              <div className="absolute right-0 top-9 z-50 max-h-[70vh] w-80 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-3.5 text-xs shadow-xl">
                <div className="font-semibold text-ink">选课规则与表内说明</div>
                <ul className="m-0 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted">
                  <li>
                    <strong className="text-ink">学分上限：</strong>
                    262 选课通知规定普通本科生统一为 26
                    学分（含预选必修、重修与补修）；辅修/转专业/大四等系统会自动扩学分，可直接修改上方数字。
                  </li>
                  <li>
                    <strong className="text-ink">行政预选：</strong>
                    教务预置必修课已作为基底，可在「行政预选」中换班（支持配套课程同班联动）。
                  </li>
                  <li>
                    <strong className="text-ink">跨校区：</strong>
                    选课指南规定不允许跨校区选课。
                  </li>
                  <li>
                    <strong className="text-ink">重修选课：</strong>
                    可跨年级搜索本学期全校开课（如插班大一），学分计入 26
                    分上限；正选走「重修选课」或「外年级/专业」通道（仅输课程名/代码）。
                  </li>
                  <li>
                    <strong className="text-ink">外校网课（16开头）与校级慕课（15开头）：</strong>
                    毕业学分均不设上限（多修都计入通识毕业学分）；限制的是计入加权成绩的权重上限——外校网课（尔雅/智慧树）四年最高按
                    2 学分计入课程与推免加权；校级慕课 2026 新规改为四年最高按 5 学分计入课程加权、3
                    学分计入推免加权。两者均无补考且挂科计记录（3
                    学分及以上校级慕课常需线下期末考）。
                  </li>
                  <li>
                    <strong className="text-ink">26 级大一《国家安全教育》二选一：</strong>
                    线下课（1006001621）与线上课（1002300011）互斥，仅在 12/30 12:30–14:00 选其一。
                  </li>
                  <li>
                    <strong className="text-ink">考核方式：</strong>
                    当前 262 预排表未导出「考试/考查」列；导入含该列的表格会自动显示标签。
                  </li>
                </ul>
              </div>
            ) : null}
          </div>

          {/* Feedback button (GitHub Issue + Email) */}
          <div ref={feedbackRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowFeedback((v) => !v);
                setShowRules(false);
              }}
              title="问题反馈"
              aria-label="问题反馈"
              aria-expanded={showFeedback}
              aria-haspopup="menu"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] transition cursor-pointer ${
                showFeedback
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line bg-surface text-muted hover:text-ink'
              }`}
            >
              <Bug className="h-3.5 w-3.5" />
              <span>反馈</span>
            </button>

            {showFeedback ? (
              <div className="absolute right-0 top-9 z-50 w-56 space-y-1.5 rounded-xl border border-line bg-surface p-2 text-xs shadow-xl">
                <a
                  href="https://github.com/K4F7/helper/issues/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowFeedback(false)}
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-ink transition hover:bg-subtle"
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <ExternalLink className="h-3.5 w-3.5 text-brand" />提 GitHub Issue
                  </span>
                </a>
                <a
                  href="mailto:1901603866@qq.com?subject=课表助手问题反馈"
                  onClick={() => setShowFeedback(false)}
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-ink transition hover:bg-subtle"
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Mail className="h-3.5 w-3.5 text-brand" />
                    发邮件反馈
                  </span>
                </a>
                <div className="border-t border-line/70 px-2.5 pt-1.5 text-[10px] text-muted">
                  1901603866@qq.com
                </div>
              </div>
            ) : null}
          </div>

          {/* Week Stepper */}
          <div className="flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-line bg-subtle px-1">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onSetWeek(state.week - 1)}
              aria-label="上一周"
              className="h-6 w-6"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="tabular-nums min-w-[44px] text-center text-xs font-semibold text-ink">
              第 {state.week} 周
            </span>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onSetWeek(state.week + 1)}
              aria-label="下一周"
              className="h-6 w-6"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
});

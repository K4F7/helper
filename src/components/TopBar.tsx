import { Bug, ChevronDown, ExternalLink, Info, Mail } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { parseClassMeta } from '@/domain/classMatch';
import { DEFAULT_CREDIT_LIMIT } from '@/domain/constants';
import { fmtCredit } from '@/domain/format';
import { selectedStats } from '@/domain/selector';
import { SEMESTER_CONFIG } from '@/domain/semesterConfig';
import type { IndexedDataset, UserState } from '@/domain/types';

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  onOpenSetup: () => void;
  onSetCreditLimit: (limit: number) => void;
}

export const TopBar = memo(function TopBar({
  dataset,
  state,
  onOpenSetup,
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
              <div className="absolute right-0 top-9 z-50 max-h-[75vh] w-96 max-w-[calc(100vw-24px)] space-y-2.5 overflow-y-auto rounded-xl border border-line bg-surface p-3.5 text-xs shadow-xl">
                <div className="font-semibold text-ink">
                  {SEMESTER_CONFIG.term} 选课三步走与核心红线
                </div>
                <ol className="m-0 list-decimal space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted">
                  <li>
                    <strong className="text-ink">选前必做：</strong>
                    先在教务系统完成<strong className="text-ink">评教</strong>
                    并缴清学费（未评教无选课权限）；选课入口{' '}
                    <span className="font-mono text-ink">{SEMESTER_CONFIG.portalUrl}</span>，用{' '}
                    <strong className="text-ink">10 位一卡通号</strong>
                    登录（选课期间勿改密码，系统有缓存）。
                  </li>
                  <li>
                    <strong className="text-ink">
                      在本工具排好无冲突课表（总分 ≤ {SEMESTER_CONFIG.defaultCreditLimit} 分）：
                    </strong>
                    先核对「行政预选」（教务预置必修一般不动；换班需在系统先退原班再抢新班，有掉课风险）→
                    去「培养方案课」（第一轮）选 <strong className="text-ink">1 门体育</strong> +
                    本班开放的
                    <strong className="text-ink">专业选修 / 学科开放 / 公共外语选修</strong>
                    （有重修先预留学分）→ 用余分去「通识选修课 /
                    网课」（第二轮）补齐四大通识模块（历史政治、哲学语言、科学技术、美育，一般各 2
                    分）。
                  </li>
                  <li>
                    <strong className="text-ink">
                      {SEMESTER_CONFIG.schedule.selectionDate} 按校区时间去教务系统提交：
                    </strong>
                    <div className="mt-1 space-y-1">
                      <div>
                        <strong className="text-ink">第一轮</strong>（蛟桥{' '}
                        {SEMESTER_CONFIG.schedule.round1.jiaoqiao} ｜ 麦庐/枫林{' '}
                        {SEMESTER_CONFIG.schedule.round1.mailuFenglin}）：进 「
                        <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
                        」，清单自动列出课程，点「选课 → 选择标记 → 提交」。
                      </div>
                      <div>
                        <strong className="text-ink">第二轮</strong>（蛟桥{' '}
                        {SEMESTER_CONFIG.schedule.round2.jiaoqiao} ｜ 麦庐/枫林{' '}
                        {SEMESTER_CONFIG.schedule.round2.mailuFenglin}）：进 「
                        <strong className="text-ink">网上选课 → 选课(外年级/专业)</strong>
                        」，复制右侧清单的
                        <strong className="text-ink">课程代码或课程名</strong>检索（
                        <strong className="text-danger">切勿选年级/专业下拉框，否则搜不到</strong>
                        ），核对班号点「选择」（无退课池，余位实时释放）。
                      </div>
                    </div>
                  </li>
                </ol>

                <div className="border-t border-line/70 pt-2">
                  <div className="mb-1 text-[11px] font-semibold text-ink">核心红线与补救</div>
                  <ul className="m-0 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted">
                    <li>
                      <strong className="text-ink">
                        {SEMESTER_CONFIG.defaultCreditLimit} 学分上限：
                      </strong>
                      含预选、选修与重修（辅修 / 转专业 / 上学期挂科 ≥5 分 /
                      大四系统自动扩分）；严禁跨校区选线下课；严禁重复选附件 5
                      对应慕课（工具已标「重复课」）。
                    </li>
                    <li>
                      <strong className="text-ink">网课双平台必做（15 / 16 开头）：</strong>
                      均须先在<strong className="text-ink">第二轮</strong>教务系统选上。开学后：
                      <strong className="text-ink">15 校级慕课</strong>
                      去「中国大学MOOC」认证进慕课堂（勿用 163 邮箱；≥
                      {SEMESTER_CONFIG.schoolMoocOfflineExamCredit} 分常有线下期末考；四年最高{' '}
                      {SEMESTER_CONFIG.schoolMoocCreditLimit} 分计课程加权、
                      {SEMESTER_CONFIG.schoolMoocPostgradCreditLimit} 分计推免加权）；
                      <strong className="text-ink">16 外校网课</strong>用{' '}
                      <strong className="text-ink">10 位一卡通号</strong>（非 7
                      位学号）绑学习通/知到，在 {SEMESTER_CONFIG.schedule.externalOnlineStudy}{' '}
                      学习、{SEMESTER_CONFIG.schedule.externalOnlineExam} 线上考试，否则记 0
                      分且无补考（附件 3 写明通识认定与加权上限均为{' '}
                      {SEMESTER_CONFIG.externalOnlineCreditLimit} 学分，稳妥起见四年累计建议不超{' '}
                      {SEMESTER_CONFIG.externalOnlineCreditLimit} 分）。
                    </li>
                    <li>
                      <strong className="text-ink">辅修选课：</strong>
                      辅修与主修打通，先在教务「培养方案」查清本学期辅修课，将顶栏学分上限调为扩分额度后在「重修
                      / 跨专业 / 辅修」搜课排表（周末班已标「辅修班」）；正选于
                      <strong className="text-ink">第一轮</strong>进「
                      <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
                      」，把上方范围下拉框切为<strong className="text-ink">「辅修」</strong>选定。
                    </li>
                    <li>
                      <strong className="text-ink">退改选与扩容：</strong>
                      开学初 {SEMESTER_CONFIG.schedule.dropAdd} 退改选；
                      {SEMESTER_CONFIG.schedule.capacityExpansion} 可在「网上选课 →
                      申请扩容」对未满上限、无冲突的本校区课程申请扩容。
                    </li>
                    <li>
                      <strong className="text-ink">
                        {SEMESTER_CONFIG.freshman.grade} 级大一：
                      </strong>
                      不参加 {SEMESTER_CONFIG.schedule.selectionDate} 正选，仅在{' '}
                      {SEMESTER_CONFIG.schedule.freshman} 登录系统完成《国家安全教育》线下（
                      {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}）/ 线上（
                      {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}）二选一。
                    </li>
                  </ul>
                </div>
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
        </div>
      </div>
    </header>
  );
});

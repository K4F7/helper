import { Bug, ChevronDown, ExternalLink, Info, Mail, RefreshCw } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import { parseClassMeta } from '@/domain/classMatch';
import { DEFAULT_CREDIT_LIMIT } from '@/domain/constants';
import { fmtCredit } from '@/domain/format';
import { isFreshmanRegularUndergradClass, selectedStats } from '@/domain/selector';
import { SEMESTER_CONFIG } from '@/domain/semesterConfig';
import type { IndexedDataset, UserState } from '@/domain/types';
import type { CloudSyncController } from '@/services/cloudSync';
import { CloudSyncPopover } from './CloudSyncPopover';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from './ui/popover';
import { QuickTip } from './ui/tooltip';

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  cloudSync: CloudSyncController;
  hasUpdate?: boolean;
  onReloadForUpdate?: () => void;
  onOpenSetup: () => void;
  onSetCreditLimit: (limit: number) => void;
}

export const TopBar = memo(function TopBar({
  dataset,
  state,
  cloudSync,
  hasUpdate = false,
  onReloadForUpdate,
  onOpenSetup,
  onSetCreditLimit,
}: TopBarProps) {
  const classMeta = useMemo(() => parseClassMeta(state.currentClass), [state.currentClass]);
  const isFreshman = isFreshmanRegularUndergradClass(state.currentClass);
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

        {/* Right group: Update + Info + Feedback */}
        <div className="flex shrink-0 items-center gap-2">
          {hasUpdate ? (
            <QuickTip content="发现新版本，点击刷新即可更新（已选课表会自动保留）">
              <button
                type="button"
                onClick={onReloadForUpdate}
                aria-label="发现新版本，点击刷新"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400 bg-amber-100 px-2.5 text-[11px] font-semibold text-amber-900 shadow-2xs transition hover:border-amber-500 hover:bg-amber-200/80 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>有新版 · 刷新</span>
              </button>
            </QuickTip>
          ) : null}

          <CloudSyncPopover sync={cloudSync} />

          {/* Collapsible factual rules popover */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="选课规则与数据说明"
                aria-label="选课规则与数据说明"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11px] text-muted transition hover:text-ink data-[state=open]:border-brand data-[state=open]:bg-brand-soft data-[state=open]:text-brand cursor-pointer"
              >
                <Info className="h-3.5 w-3.5" />
                <ChevronDown className="h-3 w-3" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="max-h-[78vh] w-[420px] max-w-[calc(100vw-24px)] space-y-2.5 overflow-y-auto p-3.5"
            >
              {isFreshman ? (
                <div className="rounded-lg border border-brand-border bg-brand-soft/60 p-2.5 text-[11px] leading-relaxed text-ink">
                  <div className="font-semibold text-brand">
                    {SEMESTER_CONFIG.freshman.grade} 级大一选课提醒（普通本科，不含专升本 S/UC 班）
                  </div>
                  <p className="mt-1 text-muted">
                    大一不参加 {SEMESTER_CONFIG.schedule.selectionDate} 的一二轮选课，只在{' '}
                    <strong className="text-ink">{SEMESTER_CONFIG.schedule.freshman}</strong>{' '}
                    进教务系统，在《国家安全教育》（线下{' '}
                    {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
                    ）和《当代大学生国家安全教育》（线上{' '}
                    {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
                    ）里二选一。《体育2》教务处已经按人分好班了（具体项目看教务课表，占 1 学分、计入{' '}
                    {SEMESTER_CONFIG.defaultCreditLimit} 分上限，这里没列进预选）。
                  </p>
                </div>
              ) : null}
              <div className="font-semibold text-ink">{SEMESTER_CONFIG.term} 选课怎么选</div>
              <ol className="m-0 list-decimal space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted">
                <li>
                  <strong className="text-ink">选课前：</strong>
                  记得先把<strong className="text-ink">评教</strong>
                  做了、学费缴清（没评教进不去选课）。入口是{' '}
                  <span className="font-mono text-ink">{SEMESTER_CONFIG.portalUrl}</span>，用{' '}
                  <strong className="text-ink">10 位一卡通号</strong>
                  登录；选课期间别改密码，系统有缓存容易登不上。
                </li>
                <li>
                  <strong className="text-ink">
                    先在这里排好表（总分不超过 {SEMESTER_CONFIG.defaultCreditLimit} 分）：
                  </strong>
                  先看一眼「行政预选」（教务排好的必修课一般不用动；真要换班得先退原班再抢新班，手慢容易掉课）→
                  去「培养方案课」（第一轮）选好 <strong className="text-ink">1 门体育</strong>{' '}
                  和本班开放的
                  <strong className="text-ink">专业选修 / 学科开放 / 公共外语选修</strong>
                  （有重修的话先留出学分）→ 剩下的学分去「通识选修课 /
                  网课」（第二轮）凑齐四大通识模块（历史政治、哲学语言、科学技术、美育，一般各修 2
                  分）。
                </li>
                <li>
                  <strong className="text-ink">
                    {SEMESTER_CONFIG.schedule.selectionDate} 按校区时间进教务系统抢课：
                  </strong>
                  <div className="mt-1 space-y-1">
                    <div>
                      <strong className="text-ink">第一轮</strong>（蛟桥{' '}
                      {SEMESTER_CONFIG.schedule.round1.jiaoqiao} ｜ 麦庐/枫林{' '}
                      {SEMESTER_CONFIG.schedule.round1.mailuFenglin}）：进「
                      <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
                      」，课程都在列表里，点「选课 → 选择标记 → 提交」就行。
                    </div>
                    <div>
                      <strong className="text-ink">第二轮</strong>（蛟桥{' '}
                      {SEMESTER_CONFIG.schedule.round2.jiaoqiao} ｜ 麦庐/枫林{' '}
                      {SEMESTER_CONFIG.schedule.round2.mailuFenglin}）：进「
                      <strong className="text-ink">网上选课 → 选课(外年级/专业)</strong>
                      」，复制右侧清单的
                      <strong className="text-ink">课程代码或课名</strong>去搜（
                      <strong className="text-danger">别选年级和专业下拉框，选了反而搜不到</strong>
                      ），核对好班号再点「选择」（没有退课池，别人退了余位会立刻放出来）。
                    </div>
                  </div>
                </li>
              </ol>

              <div className="border-t border-line/70 pt-2">
                <div className="mb-1 text-[11px] font-semibold text-ink">注意事项与补救</div>
                <ul className="m-0 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted">
                  <li>
                    <strong className="text-ink">
                      {SEMESTER_CONFIG.defaultCreditLimit} 学分上限与选课限制：
                    </strong>
                    预选、选修和重修全算在内（辅修 / 转专业 / 上学期挂科 ≥5 分 /
                    大四系统会自动扩分）。不能跨校区选线下课；附件 5
                    里和线下课对应的慕课别重复选（工具已经标了「重复课」）。
                  </li>
                  <li>
                    <strong className="text-ink">网课（15 / 16 开头）：</strong>
                    都要先在<strong className="text-ink">第二轮</strong>
                    教务系统里选上，不是直接去网课平台选。两类网课
                    <strong className="text-ink">选修学分均不设限、所选都会计入学分</strong>
                    ，仅影响加权折算：开学后<strong className="text-ink">15 校级慕课</strong>
                    去「中国大学MOOC」认证进慕课堂（别用 163 邮箱；≥
                    {SEMESTER_CONFIG.schoolMoocOfflineExamCredit}{' '}
                    分的一般要线下期末考；所有慕课先计算加权后，以最高{' '}
                    {SEMESTER_CONFIG.schoolMoocCreditLimit} 学分计入总课程加权、以最高{' '}
                    {SEMESTER_CONFIG.schoolMoocPostgradCreditLimit} 学分计入推免加权）；
                    <strong className="text-ink">16 外校网课</strong>用{' '}
                    <strong className="text-ink">10 位一卡通号</strong>（不是 7
                    位学号）绑定学习通或知到，在 {SEMESTER_CONFIG.schedule.externalOnlineStudy}{' '}
                    学习、{SEMESTER_CONFIG.schedule.externalOnlineExam} 线上考试，错过直接 0
                    分且没补考（所有智慧树、尔雅网课先计算加权后，以最高{' '}
                    {SEMESTER_CONFIG.externalOnlineCreditLimit} 学分计入总加权）。
                  </li>
                  <li>
                    <strong className="text-ink">辅修选课：</strong>
                    辅修和主修打通，先在教务「培养方案」看好这学期要修的辅修课，把顶栏学分上限调成扩分额度，再在「重修
                    / 跨专业 / 辅修」搜课排表（周末班已经标了「辅修班」）；正选在
                    <strong className="text-ink">第一轮</strong>进「
                    <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
                    」，把上面的范围从「主修」切成<strong className="text-ink">「辅修」</strong>
                    就能选。
                  </li>
                  <li>
                    <strong className="text-ink">没抢到怎么办：</strong>
                    开学初 {SEMESTER_CONFIG.schedule.dropAdd} 可以退改选；
                    {SEMESTER_CONFIG.schedule.capacityExpansion} 可以在「网上选课 →
                    申请扩容」给没满上限、不撞课的本校区课程申扩容。
                  </li>
                  {!isFreshman ? (
                    <li>
                      <strong className="text-ink">
                        {SEMESTER_CONFIG.freshman.grade} 级大一（普通本科，不含专升本 S/UC 班）：
                      </strong>
                      不参加 {SEMESTER_CONFIG.schedule.selectionDate} 正选，只在{' '}
                      {SEMESTER_CONFIG.schedule.freshman} 进系统做《国家安全教育》线下（
                      {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}）/ 线上（
                      {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
                      ）二选一；《体育2》已按人分好班（占 1 学分）。
                    </li>
                  ) : null}
                </ul>
              </div>
            </PopoverContent>
          </Popover>

          {/* Feedback popover (GitHub Issue + Email) */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="问题反馈"
                aria-label="问题反馈"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11px] text-muted transition hover:text-ink data-[state=open]:border-brand data-[state=open]:bg-brand-soft data-[state=open]:text-brand cursor-pointer"
              >
                <Bug className="h-3.5 w-3.5" />
                <span>反馈</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 space-y-1.5 p-2">
              <PopoverClose asChild>
                <a
                  href="https://github.com/K4F7/helper/issues/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-ink transition hover:bg-subtle"
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <ExternalLink className="h-3.5 w-3.5 text-brand" />提 GitHub Issue
                  </span>
                </a>
              </PopoverClose>
              <PopoverClose asChild>
                <a
                  href="mailto:1901603866@qq.com?subject=课表助手问题反馈"
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-ink transition hover:bg-subtle"
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Mail className="h-3.5 w-3.5 text-brand" />
                    发邮件反馈
                  </span>
                </a>
              </PopoverClose>
              <div className="border-t border-line/70 px-2.5 pt-1.5 text-[10px] text-muted">
                1901603866@qq.com
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </header>
  );
});

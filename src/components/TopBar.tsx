import { ChevronDown, Info, RefreshCw } from "lucide-react";
import { memo, useMemo, useState } from "react";

import type { WorkflowTab } from "@/domain/candidates";
import { parseClassMeta } from "@/domain/classMatch";
import { DEFAULT_CREDIT_LIMIT } from "@/domain/constants";
import { fmtCredit } from "@/domain/format";
import {
  isFreshmanRegularUndergradClass,
  selectedStats,
} from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { IndexedDataset, UserState } from "@/domain/types";
import type { CloudSyncController } from "@/services/cloudSync";

import { CloudSyncButton } from "./CloudSyncButton";
import { FeedbackPopover } from "./FeedbackPopover";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { QuickTip } from "./ui/tooltip";

const TOPBAR_ACTION_BTN =
  "inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11px] font-medium text-muted transition hover:border-brand/60 hover:text-ink data-[state=open]:border-brand data-[state=open]:bg-brand-soft data-[state=open]:text-brand cursor-pointer";

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  cloudSync: CloudSyncController;
  activeTab?: WorkflowTab;
  includeOverflow?: boolean;
  hasUpdate?: boolean;
  onReloadForUpdate?: () => void;
  onOpenSetup: () => void;
  onSetCreditLimit: (limit: number) => void;
}

export const TopBar = memo(
  ({
    dataset,
    state,
    cloudSync,
    activeTab,
    includeOverflow = false,
    hasUpdate = false,
    onReloadForUpdate,
    onOpenSetup,
    onSetCreditLimit,
  }: TopBarProps) => {
    const classMeta = useMemo(
      () => parseClassMeta(state.currentClass),
      [state.currentClass]
    );

    const isFreshman = isFreshmanRegularUndergradClass(state.currentClass);

    const stats = useMemo(
      () => selectedStats(dataset, state),
      [
        dataset,
        state.currentClass,
        state.lockedKeys,
        state.selectedKeys,
        state.selectedRowIds,
        state.selectedMooc,
      ]
    );

    const limit = state.creditLimit || DEFAULT_CREDIT_LIMIT;
    const [prevLimit, setPrevLimit] = useState(limit);
    const [limitDraft, setLimitDraft] = useState(String(limit));

    if (prevLimit !== limit) {
      setPrevLimit(limit);
      setLimitDraft(String(limit));
    }

    const overLimit = limit > 0 && stats.credits > limit;
    const remaining = Math.max(0, limit - stats.credits);

    const lockedPct =
      limit > 0 ? Math.min(100, (stats.lockedCredits / limit) * 100) : 0;

    const electivePct =
      limit > 0
        ? Math.min(100 - lockedPct, (stats.electiveCredits / limit) * 100)
        : 0;

    return (
      <header className="no-print border-line bg-surface/95 sticky top-0 z-30 border-b backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-2">
          {/* Class Switcher showing Grade + Class */}
          <button
            type="button"
            onClick={onOpenSetup}
            className="border-line bg-subtle text-ink hover:border-brand inline-flex h-8 max-w-[260px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition"
          >
            {classMeta.grade ? (
              <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold">
                {classMeta.grade}级
              </span>
            ) : null}
            <span className="truncate">{state.currentClass}</span>
            <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
          </button>

          {/* Center: 3-part Semester Credit Budget */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 whitespace-nowrap tabular-nums">
              <span className="text-muted">
                预选{" "}
                <strong className="text-ink">
                  {fmtCredit(stats.lockedCredits)}
                </strong>
              </span>
              <span className="text-line-strong">+</span>
              <span className="text-muted">
                自选{" "}
                <strong className="text-brand">
                  {fmtCredit(stats.electiveCredits)}
                </strong>
              </span>
              <span className="text-line-strong">=</span>
              <span
                className={`font-bold ${overLimit ? "text-danger" : "text-ink"}`}
              >
                {fmtCredit(stats.credits)}
              </span>
              <span className="text-muted">/</span>
              <label className="text-muted inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                上限
                <input
                  type="number"
                  min="1"
                  max="60"
                  step="0.5"
                  value={limitDraft}
                  onChange={(e) => setLimitDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    } else if (e.key === "Escape") {
                      setLimitDraft(String(limit));
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={() => {
                    const num = Number(limitDraft);

                    if (
                      limitDraft.trim() === "" ||
                      !Number.isFinite(num) ||
                      num < 1
                    ) {
                      setLimitDraft(String(limit));
                    } else {
                      const clamped = Math.min(60, num);
                      onSetCreditLimit(clamped);
                      setLimitDraft(String(clamped));
                    }
                  }}
                  className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-12 rounded border px-1 text-center text-xs font-bold tabular-nums outline-none"
                />
                分
              </label>
            </div>

            <div className="bg-line hidden h-2 w-24 overflow-hidden rounded-full sm:flex xl:w-32">
              <div
                className="h-full bg-stone-500 transition-[width]"
                style={{ width: `${lockedPct}%` }}
              />
              <div
                className={`h-full transition-[width,background-color] ${overLimit ? "bg-danger" : "bg-brand"}`}
                style={{ width: `${electivePct}%` }}
              />
            </div>

            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums ${
                overLimit
                  ? "bg-danger-soft text-danger"
                  : "bg-brand-soft text-brand"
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
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-amber-400 bg-amber-100 px-2.5 text-[11px] font-semibold text-amber-900 shadow-2xs transition hover:border-amber-500 hover:bg-amber-200/80"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>有新版 · 刷新</span>
                </button>
              </QuickTip>
            ) : null}

            <CloudSyncButton sync={cloudSync} />

            {/* Collapsible factual rules popover */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  title="选课规则与数据说明"
                  aria-label="选课规则与数据说明"
                  className={TOPBAR_ACTION_BTN}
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
                  <div className="border-brand-border bg-brand-soft/60 text-ink rounded-lg border p-2.5 text-[11px] leading-relaxed">
                    <div className="text-brand font-semibold">
                      {SEMESTER_CONFIG.freshman.grade}{" "}
                      级大一选课提醒（普通本科，不含专升本 S/UC 班）
                    </div>
                    <p className="text-muted mt-1">
                      大一不参加 {SEMESTER_CONFIG.schedule.selectionDate}{" "}
                      的一二轮选课，只在{" "}
                      <strong className="text-ink">
                        {SEMESTER_CONFIG.schedule.freshman}
                      </strong>{" "}
                      进教务系统，在《国家安全教育》（线下{" "}
                      {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
                      ）和《当代大学生国家安全教育》（线上{" "}
                      {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
                      ）里二选一。《体育2》教务处已经按人分好班了（具体项目看教务课表，占
                      1 学分、计入 {SEMESTER_CONFIG.defaultCreditLimit}{" "}
                      分上限，这里没列进预选）。
                    </p>
                  </div>
                ) : null}
                <div className="text-ink font-semibold">
                  {SEMESTER_CONFIG.term} 选课怎么选
                </div>
                <ol className="text-muted m-0 list-decimal space-y-1.5 pl-4 text-[11px] leading-relaxed">
                  <li>
                    <strong className="text-ink">选课前：</strong>
                    记得先把<strong className="text-ink">评教</strong>
                    做了、学费缴清（没评教进不去选课）。入口是{" "}
                    <span className="text-ink font-mono">
                      {SEMESTER_CONFIG.portalUrl}
                    </span>
                    ，用 <strong className="text-ink">10 位一卡通号</strong>
                    登录；选课期间别改密码，系统有缓存容易登不上。
                  </li>
                  <li>
                    <strong className="text-ink">
                      先在这里排好表（总分不超过{" "}
                      {SEMESTER_CONFIG.defaultCreditLimit} 分）：
                    </strong>
                    先看一眼「行政预选」（教务排好的必修课一般不用动；真要换班得先退原班再抢新班，手慢容易掉课）→
                    去「培养方案课」（第一轮）选好{" "}
                    <strong className="text-ink">1 门体育</strong> 和本班开放的
                    <strong className="text-ink">
                      专业选修 / 学科开放 / 公共外语选修
                    </strong>
                    （有重修的话先留出学分）→ 剩下的学分去「通识选修课 /
                    网课」（第二轮）凑齐四大通识模块（历史政治、哲学语言、科学技术、美育，一般各修
                    2 分）。
                  </li>
                  <li>
                    <strong className="text-ink">
                      {SEMESTER_CONFIG.schedule.selectionDate}{" "}
                      按校区时间进教务系统抢课：
                    </strong>
                    <div className="mt-1 space-y-1">
                      <div>
                        <strong className="text-ink">第一轮</strong>（蛟桥{" "}
                        {SEMESTER_CONFIG.schedule.round1.jiaoqiao} ｜ 麦庐/枫林{" "}
                        {SEMESTER_CONFIG.schedule.round1.mailuFenglin}）：进「
                        <strong className="text-ink">
                          网上选课 → 选课(按开课计划)
                        </strong>
                        」，课程都在列表里，点「选课 → 选择标记 → 提交」就行。
                      </div>
                      <div>
                        <strong className="text-ink">第二轮</strong>（蛟桥{" "}
                        {SEMESTER_CONFIG.schedule.round2.jiaoqiao} ｜ 麦庐/枫林{" "}
                        {SEMESTER_CONFIG.schedule.round2.mailuFenglin}）：进「
                        <strong className="text-ink">
                          网上选课 → 选课(外年级/专业)
                        </strong>
                        」，复制右侧清单的
                        <strong className="text-ink">课程代码或课名</strong>
                        去搜（
                        <strong className="text-danger">
                          别选年级和专业下拉框，选了反而搜不到
                        </strong>
                        ），核对好班号再点「选择」（没有退课池，别人退了余位会立刻放出来）。
                      </div>
                    </div>
                  </li>
                </ol>

                <div className="border-line/70 border-t pt-2">
                  <div className="text-ink mb-1 text-[11px] font-semibold">
                    注意事项与补救
                  </div>
                  <ul className="text-muted m-0 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed">
                    <li>
                      <strong className="text-ink">
                        {SEMESTER_CONFIG.defaultCreditLimit}{" "}
                        学分上限与选课限制：
                      </strong>
                      预选、选修和重修全算在内（辅修 / 转专业 / 上学期挂科 ≥5 分
                      / 大四系统会自动扩分）。不能跨校区选线下课；附件 5
                      里和线下课对应的慕课别重复选（工具已经标了「重复课」）。
                    </li>
                    <li>
                      <strong className="text-ink">
                        网课（15 / 16 开头）：
                      </strong>
                      都要先在<strong className="text-ink">第二轮</strong>
                      教务系统里选上，不是直接去网课平台选。两类网课
                      <strong className="text-ink">
                        选修学分均不设限、所选都会计入学分
                      </strong>
                      ，仅影响加权折算：开学后
                      <strong className="text-ink">15 校级慕课</strong>
                      去「中国大学MOOC」认证进慕课堂（别用 163 邮箱；≥
                      {SEMESTER_CONFIG.schoolMoocOfflineExamCredit}{" "}
                      分的一般要线下期末考；所有慕课先计算加权后，以最高{" "}
                      {SEMESTER_CONFIG.schoolMoocCreditLimit}{" "}
                      学分计入总课程加权、以最高{" "}
                      {SEMESTER_CONFIG.schoolMoocPostgradCreditLimit}{" "}
                      学分计入推免加权）；
                      <strong className="text-ink">16 外校网课</strong>用{" "}
                      <strong className="text-ink">10 位一卡通号</strong>（不是
                      7 位学号）绑定学习通或知到，在{" "}
                      {SEMESTER_CONFIG.schedule.externalOnlineStudy} 学习、
                      {SEMESTER_CONFIG.schedule.externalOnlineExam}{" "}
                      线上考试，错过直接 0
                      分且没补考（所有智慧树、尔雅网课先计算加权后，以最高{" "}
                      {SEMESTER_CONFIG.externalOnlineCreditLimit}{" "}
                      学分计入总加权）。
                    </li>
                    <li>
                      <strong className="text-ink">辅修选课：</strong>
                      辅修和主修打通，先在教务「培养方案」看好这学期要修的辅修课，把顶栏学分上限调成扩分额度，再在「重修
                      / 跨专业 /
                      辅修」搜课排表（周末班已经标了「辅修班」）；正选在
                      <strong className="text-ink">第一轮</strong>进「
                      <strong className="text-ink">
                        网上选课 → 选课(按开课计划)
                      </strong>
                      」，把上面的范围从「主修」切成
                      <strong className="text-ink">「辅修」</strong>
                      就能选。
                    </li>
                    <li>
                      <strong className="text-ink">没抢到怎么办：</strong>
                      开学初 {SEMESTER_CONFIG.schedule.dropAdd} 可以退改选；
                      {SEMESTER_CONFIG.schedule.capacityExpansion}{" "}
                      可以在「网上选课 →
                      申请扩容」给没满上限、不撞课的本校区课程申扩容。
                    </li>
                    {!isFreshman ? (
                      <li>
                        <strong className="text-ink">
                          {SEMESTER_CONFIG.freshman.grade}{" "}
                          级大一（普通本科，不含专升本 S/UC 班）：
                        </strong>
                        不参加 {SEMESTER_CONFIG.schedule.selectionDate}{" "}
                        正选，只在 {SEMESTER_CONFIG.schedule.freshman}{" "}
                        进系统做《国家安全教育》线下（
                        {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
                        ）/ 线上（
                        {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
                        ）二选一；《体育2》已按人分好班（占 1 学分）。
                      </li>
                    ) : null}
                  </ul>
                </div>
              </PopoverContent>
            </Popover>

            {/* In-app micro-feedback popover (+ GitHub Issue & Email fallback) */}
            <FeedbackPopover
              dataset={dataset}
              state={state}
              activeTab={activeTab}
              includeOverflow={includeOverflow}
              totalCredits={stats.credits}
              triggerClassName={TOPBAR_ACTION_BTN}
            />
          </div>
        </div>
      </header>
    );
  }
);

TopBar.displayName = "TopBar";

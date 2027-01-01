import { Info } from "lucide-react";

import type { WorkflowTab } from "@/domain/candidates";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import { trackFeatureUsed } from "@/services/telemetry";

import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import type { CatalogTabItem, TabInfoKey } from "./catalogTypes";

const TabInfoPopoverBody = ({
  infoKey,
  isFreshman,
}: {
  readonly infoKey: TabInfoKey;
  readonly isFreshman: boolean;
}) => {
  if (infoKey === "round1") {
    return (
      <div className="space-y-1.5">
        <div className="text-ink font-semibold">
          {isFreshman
            ? `${SEMESTER_CONFIG.freshman.grade} 级大一选课：《国家安全教育》二选一`
            : "第一轮：选「培养方案课」"}
        </div>
        {isFreshman ? (
          <>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">时间：</strong>
              {SEMESTER_CONFIG.schedule.freshman}（不分校区）
            </p>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">说明：</strong>
              在线下《国家安全教育》（
              {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
              ）和线上《当代大学生国家安全教育》（
              {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
              ）里选一门就行（点另一个会自动换掉）。《体育2》（1
              学分）教务已经按人分好班，不用再选，但会占 {SEMESTER_CONFIG.defaultCreditLimit}{" "}
              分上限；通识和网课这轮不对大一开。
            </p>
          </>
        ) : (
          <>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">时间：</strong>
              麦庐 / 枫林 {SEMESTER_CONFIG.schedule.round1.mailuFenglin}
              （蛟桥 {SEMESTER_CONFIG.schedule.round1.jiaoqiao}）
            </p>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">入口：</strong>
              <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
            </p>
            <p className="text-muted text-[11px]">
              <strong className="text-ink">选什么：</strong>
              系统会自动列出来本班的体育、专业方向选修、学科开放选修、公共外语选修和必修课，直接点对应教学班提交就行。
            </p>
          </>
        )}
      </div>
    );
  }

  if (infoKey === "round2") {
    return (
      <div className="space-y-1.5">
        <div className="text-ink font-semibold">第二轮：选「通识选修 / 外专业课」</div>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">时间：</strong>
          麦庐 / 枫林 {SEMESTER_CONFIG.schedule.round2.mailuFenglin}
          （蛟桥 {SEMESTER_CONFIG.schedule.round2.jiaoqiao}）
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">入口：</strong>
          <strong className="text-ink">网上选课 → 选课(外年级/专业)</strong>
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">怎么搜：</strong>
          复制右侧清单的课程代码或课名去搜（
          <strong className="text-danger">别选年级和专业下拉框，选了反而搜不到</strong>
          ）。四大通识模块（历史政治 / 哲学语言 / 科学技术 / 美育）一般各修满 2 分就行。
        </p>
      </div>
    );
  }

  if (infoKey === "online") {
    return (
      <div className="space-y-1.5">
        <div className="text-ink font-semibold">网课：校级慕课（15）与外校网课（16）</div>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">怎么选：</strong>
          网课也在<strong className="text-ink">第二轮</strong>
          进教务系统「
          <strong className="text-ink">选课(外年级/专业)</strong>
          」输 15/16 课程代码选（
          <strong className="text-danger">不是</strong>
          直接去学习通或智慧树里选）。
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">开学后：</strong>
          15 校级慕课去「中国大学MOOC」认证进慕课堂（别用 163 邮箱，≥
          {SEMESTER_CONFIG.schoolMoocOfflineExamCredit} 分的一般要线下期末考）；16 外校网课用
          <strong className="text-ink">10 位一卡通号</strong>
          绑学习通/知到，按时间把网课和线上考试做完（没补考）。
        </p>
        <p className="text-muted text-[11px]">
          <strong className="text-ink">学分与加权：</strong>
          网课选修学分不限，所选都会计入学分；所有智慧树/尔雅网课先计算加权后以最高{" "}
          {
            SEMESTER_CONFIG.externalOnlineCreditLimit
          } 学分计入总加权，校级慕课先计算加权后以最高{" "}
          {SEMESTER_CONFIG.schoolMoocCreditLimit} 学分计入总课程加权、以最高{" "}
          {SEMESTER_CONFIG.schoolMoocPostgradCreditLimit} 学分计入推免加权。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="text-ink font-semibold">重修 / 跨专业 / 辅修全校搜索</div>
      <p className="text-muted text-[11px]">
        <strong className="text-ink">重修 / 外专业：</strong>
        重修先在「<strong className="text-ink">网上选课 → 重修选课</strong>
        」里搜；搜不到就改去「
        <strong className="text-ink">选课(外年级/专业)</strong>」，
        <strong className="text-ink">只输课名或代码</strong>
        就能跨年级插班搜到。
      </p>
      <p className="text-muted text-[11px]">
        <strong className="text-ink">辅修选课：</strong>
        辅修和主修打通，先在教务「培养方案」看好这学期要修的辅修课（包括周末「辅修班」和插班主修课），把顶栏学分上限调成扩分额度后在这里搜课排表；正选在
        <strong className="text-ink">第一轮</strong>进「
        <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
        」，把上面的范围从「主修」切成
        <strong className="text-ink">「辅修」</strong>
        再选。
      </p>
      <p className="text-muted text-[11px]">
        <strong className="text-ink">提醒：</strong>
        这些课都算进本学期学分上限（常规 {SEMESTER_CONFIG.defaultCreditLimit}{" "}
        分，辅修由系统自动扩分），线下课不能跨校区选。
      </p>
    </div>
  );
};

interface CourseCatalogTabsProps {
  readonly tabs: readonly CatalogTabItem[];
  readonly activeTab: WorkflowTab;
  readonly isFreshman: boolean;
  readonly onSelectTab: (tabId: WorkflowTab) => void;
}

export const CourseCatalogTabs = ({
  tabs,
  activeTab,
  isFreshman,
  onSelectTab,
}: CourseCatalogTabsProps) => (
  <div className="border-line bg-subtle/60 flex flex-wrap items-center gap-1.5 border-b px-3 py-2">
    {tabs.map((t) => {
      const active = activeTab === t.id;

      return (
        <div key={t.id} className="flex shrink-0 items-center gap-1.5">
          {t.id === "retake" ? (
            <span aria-hidden="true" className="bg-line-strong/80 mx-0.5 h-4 w-px shrink-0" />
          ) : null}
          <div
            className={`inline-flex shrink-0 items-center rounded-lg border text-xs font-semibold transition ${
              active
                ? "border-brand bg-brand text-white"
                : "border-line bg-surface text-ink hover:border-brand/60"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onSelectTab(t.id);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 py-1.5 ${
                t.infoKey ? "pr-1 pl-2.5" : "px-2.5"
              }`}
            >
              <span>{t.label}</span>
              {t.meta ? (
                <span
                  className={`text-[11px] tabular-nums ${active ? "opacity-80" : "text-muted"}`}
                >
                  {t.meta}
                </span>
              ) : null}
            </button>
            {t.infoKey ? (
              <Popover
                onOpenChange={(open) => {
                  if (open && t.infoKey) {
                    trackFeatureUsed("tab_info_open", { info_tab: t.infoKey });
                  }
                }}
              >
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={`${t.label}说明`}
                    title={`查看${t.label}选课说明`}
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                    className={`mr-1 grid h-5 w-5 cursor-pointer place-items-center rounded transition ${
                      active
                        ? "text-white/80 hover:bg-white/15 hover:text-white data-[state=open]:bg-white/25 data-[state=open]:text-white"
                        : "text-muted hover:bg-subtle hover:text-ink data-[state=open]:bg-brand-soft data-[state=open]:text-brand"
                    }`}
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-80 max-w-[calc(100vw-24px)] p-3 leading-relaxed"
                >
                  <TabInfoPopoverBody infoKey={t.infoKey} isFreshman={isFreshman} />
                </PopoverContent>
              </Popover>
            ) : null}
          </div>
        </div>
      );
    })}
  </div>
);

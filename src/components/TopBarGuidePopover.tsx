import { Info } from "lucide-react";
import { useState } from "react";

import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import { trackFeatureUsed } from "@/services/telemetry";

import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

interface TopBarGuidePopoverProps {
  readonly isFreshman: boolean;
  readonly triggerClassName: string;
}

const GuideUsageBlock = ({
  index,
  title,
  children,
}: {
  readonly index: number;
  readonly title: string;
  readonly children: React.ReactNode;
}) => (
  <div className="border-line/70 bg-subtle/40 rounded-lg border px-2.5 py-2">
    <div className="flex items-center gap-1.5 text-[11px] font-semibold">
      <span className="bg-brand-soft text-brand grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold tabular-nums">
        {index}
      </span>
      <span className="text-ink">{title}</span>
    </div>
    <p className="text-muted mt-1 mb-0 pl-[22px] text-[11px] leading-relaxed">{children}</p>
  </div>
);

const FreshmanAlertBox = () => (
  <div className="border-brand-border bg-brand-soft/60 text-ink rounded-lg border p-2.5 text-[11px] leading-relaxed">
    <div className="text-brand font-semibold">
      {SEMESTER_CONFIG.freshman.grade} 级大一选课提醒（普通本科，不含专升本 S/UC 班）
    </div>
    <p className="text-muted mt-1 mb-0">
      大一不参加 {SEMESTER_CONFIG.schedule.selectionDate} 的一二轮选课，只在{" "}
      <strong className="text-ink">{SEMESTER_CONFIG.schedule.freshman}</strong>{" "}
      进教务系统，在《国家安全教育》（线下 {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
      ）和《当代大学生国家安全教育》（线上 {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
      ）里二选一。《体育2》教务处已经按人分好班了（具体项目看教务课表，占 1 学分、计入{" "}
      {SEMESTER_CONFIG.defaultCreditLimit} 分上限，这里没列进预选）。
    </p>
  </div>
);

const RulesTabBody = ({ isFreshman }: { readonly isFreshman: boolean }) => (
  <div className="space-y-2.5">
    {isFreshman ? <FreshmanAlertBox /> : null}
    <div className="text-ink font-semibold">{SEMESTER_CONFIG.term} 选课怎么选</div>
    <ol className="text-muted m-0 list-decimal space-y-1.5 pl-4 text-[11px] leading-relaxed">
      <li>
        <strong className="text-ink">选课前：</strong>
        记得先把<strong className="text-ink">评教</strong>
        做了、学费缴清（没评教进不去选课）。入口是{" "}
        <span className="text-ink font-mono">{SEMESTER_CONFIG.portalUrl}</span>
        ，用 <strong className="text-ink">10 位一卡通号</strong>
        登录；选课期间别改密码，系统有缓存容易登不上。
      </li>
      <li>
        <strong className="text-ink">
          先在这里排好表（总分不超过 {SEMESTER_CONFIG.defaultCreditLimit} 分）：
        </strong>
        先看一眼「行政预选」（教务排好的必修课一般不用动；真要换班得先退原班再抢新班，手慢容易掉课）→
        去「培养方案课」（第一轮）选好 <strong className="text-ink">1 门体育</strong> 和本班开放的
        <strong className="text-ink">专业选修 / 学科开放 / 公共外语选修</strong>
        （有重修的话先留出学分）→ 剩下的学分去「通识选修课 /
        网课」（第二轮）凑齐四大通识模块（历史政治、哲学语言、科学技术、美育，一般各修 2 分）。
      </li>
      <li>
        <strong className="text-ink">
          {SEMESTER_CONFIG.schedule.selectionDate} 按校区时间进教务系统抢课：
        </strong>
        <div className="mt-1 space-y-1">
          <div>
            <strong className="text-ink">第一轮</strong>（蛟桥{" "}
            {SEMESTER_CONFIG.schedule.round1.jiaoqiao} ｜ 麦庐/枫林{" "}
            {SEMESTER_CONFIG.schedule.round1.mailuFenglin}）：进「
            <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
            」，课程都在列表里，点「选课 → 选择标记 → 提交」就行。
          </div>
          <div>
            <strong className="text-ink">第二轮</strong>（蛟桥{" "}
            {SEMESTER_CONFIG.schedule.round2.jiaoqiao} ｜ 麦庐/枫林{" "}
            {SEMESTER_CONFIG.schedule.round2.mailuFenglin}）：进「
            <strong className="text-ink">网上选课 → 选课(外年级/专业)</strong>
            」，复制右侧清单的
            <strong className="text-ink">课程代码或课名</strong>
            去搜（
            <strong className="text-danger">别选年级和专业下拉框，选了反而搜不到</strong>
            ），核对好班号再点「选择」（没有退课池，别人退了余位会立刻放出来）。
          </div>
        </div>
      </li>
    </ol>

    <div className="border-line/70 border-t pt-2">
      <div className="text-ink mb-1 text-[11px] font-semibold">注意事项与补救</div>
      <ul className="text-muted m-0 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed">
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
          ，仅影响加权折算：开学后
          <strong className="text-ink">15 校级慕课</strong>
          去「中国大学MOOC」认证进慕课堂（别用 163 邮箱；≥
          {SEMESTER_CONFIG.schoolMoocOfflineExamCredit}{" "}
          分的一般要线下期末考；所有慕课先计算加权后，以最高 {SEMESTER_CONFIG.schoolMoocCreditLimit}{" "}
          学分计入总课程加权、以最高 {SEMESTER_CONFIG.schoolMoocPostgradCreditLimit}{" "}
          学分计入推免加权）；
          <strong className="text-ink">16 外校网课</strong>用{" "}
          <strong className="text-ink">10 位一卡通号</strong>（不是 7 位学号）绑定学习通或知到，在{" "}
          {SEMESTER_CONFIG.schedule.externalOnlineStudy} 学习、
          {SEMESTER_CONFIG.schedule.externalOnlineExam} 线上考试，错过直接 0
          分且没补考（所有智慧树、尔雅网课先计算加权后，以最高{" "}
          {SEMESTER_CONFIG.externalOnlineCreditLimit} 学分计入总加权）。
        </li>
        <li>
          <strong className="text-ink">辅修选课：</strong>
          辅修和主修打通，先在教务「培养方案」看好这学期要修的辅修课，把顶栏学分上限调成扩分额度，再在「重修
          / 跨专业 / 辅修」搜课排表（周末班已经标了「辅修班」）；正选在
          <strong className="text-ink">第一轮</strong>进「
          <strong className="text-ink">网上选课 → 选课(按开课计划)</strong>
          」，把上面的范围从「主修」切成
          <strong className="text-ink">「辅修」</strong>
          就能选。
        </li>
        <li>
          <strong className="text-ink">没抢到怎么办：</strong>
          开学初 {SEMESTER_CONFIG.schedule.dropAdd} 可以退改选；
          {SEMESTER_CONFIG.schedule.capacityExpansion} 可以在「网上选课 →
          申请扩容」给没满上限、不撞课的本校区课程申扩容。
        </li>
        {isFreshman ? null : (
          <li>
            <strong className="text-ink">
              {SEMESTER_CONFIG.freshman.grade} 级大一（普通本科，不含专升本 S/UC 班）：
            </strong>
            不参加 {SEMESTER_CONFIG.schedule.selectionDate} 正选，只在{" "}
            {SEMESTER_CONFIG.schedule.freshman} 进系统做《国家安全教育》线下（
            {SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode}
            ）/ 线上（
            {SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode}
            ）二选一；《体育2》已按人分好班（占 1 学分）。
          </li>
        )}
      </ul>
    </div>
  </div>
);

export const TopBarGuidePopover = ({ isFreshman, triggerClassName }: TopBarGuidePopoverProps) => {
  const [tab, setTab] = useState<"usage" | "rules">("usage");

  const handleSwitchRulesTab = () => {
    if (tab !== "rules") {
      trackFeatureUsed("guide_open", { tab: "rules", source: "switch" });
    }

    setTab("rules");
  };

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          trackFeatureUsed("guide_open", { tab });
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title="使用指南与选课规则"
          aria-label="使用指南与选课规则"
          className={triggerClassName}
        >
          <Info className="h-3.5 w-3.5" />
          <span>指南</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="flex max-h-[80vh] w-[420px] max-w-[calc(100vw-24px)] flex-col overflow-hidden p-0"
      >
        <div className="border-line bg-surface shrink-0 border-b px-3.5 py-2.5">
          <div className="border-line bg-subtle inline-flex rounded-lg border p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setTab("usage");
              }}
              className={`cursor-pointer rounded-md px-3 py-1 font-medium transition ${
                tab === "usage" ? "bg-surface text-ink shadow-2xs" : "text-muted hover:text-ink"
              }`}
            >
              工具用法
            </button>
            <button
              type="button"
              onClick={handleSwitchRulesTab}
              className={`cursor-pointer rounded-md px-3 py-1 font-medium transition ${
                tab === "rules" ? "bg-surface text-ink shadow-2xs" : "text-muted hover:text-ink"
              }`}
            >
              {SEMESTER_CONFIG.term} 选课规则
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-3.5">
          {tab === "usage" ? (
            <div className="space-y-2">
              {isFreshman ? <FreshmanAlertBox /> : null}
              <GuideUsageBlock index={1} title="排表顺序">
                先看「行政预选」（一般不动；如需换班点右侧{" "}
                <strong className="text-ink">换班</strong>，配套理论/实验课会自动同班切换）→
                选「培养方案课」（一轮）→ 余分选「通识 / 网课」（二轮，总分不超{" "}
                {SEMESTER_CONFIG.defaultCreditLimit} 分；有扩分可在顶栏直接改上限）。点工具栏
                <strong className="text-ink">「已修」</strong>可标记已修模块与培养方案要求。
              </GuideUsageBlock>
              <GuideUsageBlock index={2} title="看风评与快筛">
                点老师名旁{" "}
                <span className="text-brand inline-flex items-center align-[-2px]">
                  <Info className="h-3 w-3" />
                </span>{" "}
                可看老师风评与教学班详情；鼠标<strong className="text-ink">悬停</strong>
                任意课程可在右侧小课表虚线预览占格与撞课；直接
                <strong className="text-ink">点击小课表空白格</strong>
                可反查该节次可选课程；按键盘{" "}
                <kbd className="border-line bg-surface text-ink rounded border px-1 py-px font-mono text-[10px]">
                  /
                </kbd>{" "}
                键秒跳搜索框。
              </GuideUsageBlock>
              <GuideUsageBlock index={3} title="备选与防误触">
                右侧清单点已选课的 <strong className="text-ink">「+ 备选」</strong>（每门最多{" "}
                {MAX_BACKUPS_PER_COURSE} 个），同时间或不同空档时间的课都能加为备选；误操作按{" "}
                <kbd className="border-line bg-surface text-ink rounded border px-1 py-px font-mono text-[10px]">
                  ⌘Z / Ctrl+Z
                </kbd>{" "}
                或点清单撤销图标一步撤回。
              </GuideUsageBlock>
              <GuideUsageBlock index={4} title="保存与正选抢课">
                点顶栏 <strong className="text-ink">「云同步」</strong>
                一键复制专属链接存到微信/备忘录防丢；点清单{" "}
                <strong className="text-ink">「导出」</strong>
                生成选课长图（含换班与备选）；正选时直接点清单里的
                <strong className="text-brand">蓝色课程代码</strong>
                复制纯课程号去教务系统粘贴搜索。
              </GuideUsageBlock>
              <button
                type="button"
                onClick={handleSwitchRulesTab}
                className="text-brand hover:text-brand-hover mt-1 block w-full cursor-pointer rounded-lg py-1.5 text-center text-[11px] font-semibold transition"
              >
                查看 {SEMESTER_CONFIG.term} 教务选课时间、网课折算与辅修规则 →
              </button>
            </div>
          ) : (
            <RulesTabBody isFreshman={isFreshman} />
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};

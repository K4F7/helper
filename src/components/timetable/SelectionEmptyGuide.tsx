import { Info } from "lucide-react";

import { getCohortPolicy } from "@/domain/cohortPolicy";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";

interface SelectionEmptyGuideProps {
  readonly currentClass: string;
}

const GuideStepItem = ({
  index,
  title,
  children,
}: {
  readonly index: number;
  readonly title: string;
  readonly children: React.ReactNode;
}) => (
  <li className="flex items-start gap-2">
    <span className="bg-brand-soft text-brand mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold tabular-nums">
      {index}
    </span>
    <span className="text-muted min-w-0 text-[11px] leading-relaxed">
      <strong className="text-ink font-semibold">{title}：</strong>
      {children}
    </span>
  </li>
);

export const SelectionEmptyGuide = ({ currentClass }: SelectionEmptyGuideProps) => {
  const policy = getCohortPolicy(currentClass);

  if (policy.kind === "yuke") {
    return (
      <div className="space-y-1.5 px-3.5 py-4 text-[11px] leading-relaxed">
        <div className="text-ink font-semibold">本班课程已固定预置</div>
        <p className="text-muted m-0">可在左侧「行政预选」与上方课表查看课程详情及切换周次。</p>
      </div>
    );
  }

  if (policy.kind === "regular_freshman") {
    return (
      <div className="space-y-2.5 px-3.5 py-3.5">
        <div className="text-ink text-[11px] font-semibold">
          尚未选课 · {SEMESTER_CONFIG.freshman.grade} 级大一提示
        </div>
        <ol className="m-0 list-none space-y-2 p-0">
          <GuideStepItem index={1} title="国安二选一">
            在左侧《国家安全教育》<strong className="text-ink">线下</strong>与
            <strong className="text-ink">线上</strong>班次中点选 1 门即可（点另一门会自动切换）。
          </GuideStepItem>
          <GuideStepItem index={2} title="预览与查详情">
            点老师名旁{" "}
            <span className="text-brand inline-flex items-center align-[-2px]">
              <Info className="h-3 w-3" />
            </span>{" "}
            可看详情与风评；悬停线下班可在上方课表预览时间（《体育2》教务已预置分班）。
          </GuideStepItem>
          <GuideStepItem index={3} title="按时填报">
            选好后点<strong className="text-brand">蓝色代码</strong>复制，于{" "}
            <strong className="text-ink">{SEMESTER_CONFIG.schedule.freshman}</strong>{" "}
            进教务系统选定。
          </GuideStepItem>
        </ol>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 px-3.5 py-3.5">
      <div className="text-ink text-[11px] font-semibold">尚未自选课程 · 3 步上手</div>
      <ol className="m-0 list-none space-y-2 p-0">
        <GuideStepItem index={1} title="按轮次挑课">
          左侧先选<strong className="text-ink">培养方案课</strong>（一轮），余分再去
          <strong className="text-ink">通识 / 网课</strong>（二轮）凑模块；点
          <strong className="text-ink">已修</strong>可标已修模块。
        </GuideStepItem>
        <GuideStepItem index={2} title="看风评与筛空档">
          点老师名旁{" "}
          <span className="text-brand inline-flex items-center align-[-2px]">
            <Info className="h-3 w-3" />
          </span>{" "}
          可看老师风评与班次详情；悬停课程看撞课，点
          <strong className="text-ink">上方课表空白格</strong>
          可按空档反查课程。
        </GuideStepItem>
        <GuideStepItem index={3} title="备选与抢课">
          已选课点<strong className="text-ink">「+ 备选」</strong>可加同/异时段备选；正选点
          <strong className="text-brand">蓝色代码</strong>一键复制去教务搜，点顶栏
          <strong className="text-ink">云同步</strong>防丢。
        </GuideStepItem>
      </ol>
    </div>
  );
};

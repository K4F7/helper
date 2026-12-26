# 课表助手

基于 **React 19 + TypeScript + Vite + Zod + Tailwind CSS v4 + Radix Dialog**（暖纸底 Stone `#fafaf9` + 钴蓝 `#1d4ed8` · 仅浅色）构建的纯静态选课排课工具，部署在 Cloudflare Workers Static Assets（`pick.sein.moe`）。

仓库内不包含学校原始课表或课程库文件：
- **内置云端 JSON 源**：默认从 `/courses-262.json`（由 `VITE_REMOTE_DATASET_URL` 覆盖，文件被 `.gitignore` 忽略，线上由 R2 桶 `course-schedule-assets` 经 Worker 提供，支持 `ETag`/`304` 校验，本地开发回退至 `public/courses-262.json`）按需拉取预排课表并缓存至浏览器 IndexedDB。
- **本地上传覆盖**：支持上传 `.xls` / `.xlsx` / `.csv` / `.json`（浏览器端懒加载 SheetJS `0.20.x` 解析，支持 BIFF8 `.xls` 与 CSV `raw: true`），也支持将已导入数据一键导出为标准 `.json`。

## 功能概览

- **两步引导与严格分级**：先选择/导入课表源，再按年级 → 专业 → 行政班确定当前班级，避免混年级、混专业。
- **六阶段选课标签页**：`行政预选`（换班/恢复原班、配套理论与实践课联动配对）、`第一轮 · 专业/体育`、`第二轮 · 线下公选`（含四类通识模块筛选）、`网课 · 慕课/外校`（区分校级慕课 `15*` 与尔雅/智慧树 `16*`）、`重修选课`、`其他开放`。
- **高效筛选与标记**：搜索快捷键 `/`、仅看无冲突/同校区、卡片收藏置顶与排除（`×` 后置变淡）、展开多教师/多时段二级与三级筛选、等价互斥提示（线下 ↔ 校级慕课）。
- **实时迷你课表与冲突预览**：悬停即时预览（支持替换原班排除）、全学期周次交集检测与 `非本周` 虚线块、跨校区提示、动态显示周六/周日列。
- **换班与自选清单 + 导出图片**：右下角清单用极简分隔线区分行政换班（`退`/`选`）与自选课，支持一键复制课程编号，弹出 560px 核对窗口并导出 PNG 图片（680px @ 2×，复制或下载）。
- **学分与规则提醒**：顶部预算条（默认 26 学分上限，支持直接修改）、撤销栈（`Ctrl/Cmd+Z`，最多 30 步）、规则说明与问题反馈入口。

## 目录结构

```text
.
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── cloudflare.config.ts        # Cloudflare Workers Static Assets 配置（pick.sein.moe）
├── docs/
│   └── data-schema.md          # 标准 JSON Schema 与 262 预排课表列映射说明
└── src/
    ├── main.tsx                # React 19 入口
    ├── App.tsx                 # 主工作台与引导编排（xl 双栏断点）
    ├── index.css               # Tailwind v4 + Stone/Cobalt Design Tokens
    ├── lib/
    │   └── cn.ts               # className 合并工具
    ├── domain/                 # 纯 TypeScript 业务引擎（不依赖 React）
    │   ├── types.ts            # Zod Schema 与领域类型
    │   ├── constants.ts        # 默认学分上限、板块集合、互斥课号映射
    │   ├── format.ts           # 归一化、学分格式化、去重工具
    │   ├── classification.ts   # 必修/体育/辅修/网课/平台/四类通识模块归类
    │   ├── classMatch.ts       # 年级、专业与行政班匹配及排序
    │   ├── courseMeta.ts       # 课程标识、教学班键、节次格式化与课表块堆叠
    │   ├── risks.ts            # 周次重叠冲突与跨校区连续上课检测
    │   ├── selector.ts         # 数据索引、选课状态机、学分统计与撤销栈
    │   ├── pairing.ts          # 行政预选配套课（理论/实践）配对与联动换班
    │   ├── candidates.ts       # 工作流标签页分流、候选聚合、重修与第二轮外专业/跨班候选查询
    │   └── selectionSummary.ts # 换班/自选核对清单与编号格式化
    ├── services/               # 数据源与解析服务层（Result 判别联合）
    │   ├── errors.ts           # Result 与结构化错误类型
    │   ├── excelParser.ts      # SheetJS .xls/.xlsx/.csv/.json 解析与 JSON 导出
    │   ├── datasetRepo.ts      # IndexedDB 缓存 + 15s 超时远程 JSON 拉取
    │   └── runtime.ts          # REMOTE_DATASET_URL 与读写编排入口
    ├── store/
    │   └── useCourseStore.ts   # React 状态 Hook（localStorage + IndexedDB）
    └── components/
        ├── ui/                 # 轻量 Radix/Tailwind 原语（Button/Badge/Input/Dialog/Sheet）
        ├── catalog/            # CourseCatalog 拆分子模块
        │   ├── catalogHelpers.tsx      # 分组、时间压缩、筛选辅助与网格列宽
        │   ├── CompactSelect.tsx       # 按当前文案自适应宽度的原生下拉筛选器
        │   ├── useCardMarks.ts         # 卡片收藏/排除 localStorage Hook
        │   ├── PriorProgressPopover.tsx # 此前已修网课学分与通识模块设置
        │   ├── AdminPresetList.tsx     # 行政预选列表、换班/恢复原班、配套联动
        │   ├── CourseRow.tsx           # 单课与多教师手风琴行
        │   └── ExpandedClassPicker.tsx # 展开后的教师卡片与时段网格
        ├── TopBar.tsx          # 班级切换、学分预算条、规则说明、反馈、周次步进
        ├── OnboardingFlow.tsx  # 首次访问两步引导（导入/预排源 → 年级/专业/班）
        ├── SetupDialog.tsx     # 切换班级与课表数据管理弹窗
        ├── CourseCatalog.tsx   # 选课标签页、搜索筛选、分页与列表调度
        ├── MiniTimetable.tsx   # 右侧迷你周课表、冲突提示与自选/换班清单
        ├── DetailSheet.tsx     # 课程详情抽屉（含可复制编号与周次）
        ├── ShareDialog.tsx     # 选课清单图片导出弹窗（Canvas 复制/下载 PNG）
        └── CopyCodeChip.tsx    # 点击复制课程编号标签
```

## 本地开发与构建

```bash
pnpm install
pnpm dev
```

类型检查、测试、代码检查与生产构建（输出 `.cloudflare/output/`）：

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
```

## 部署与预置课表源

- `public/courses-262.json` 被 `.gitignore` 排除，不会提交到 Git 仓库。
- 在页面通过「切换班级 → 课表数据 → 导出 JSON」生成标准 JSON，放置到 `public/courses-262.json`（或上传至 R2 / 其他静态源并通过环境变量 `VITE_REMOTE_DATASET_URL` 覆盖）。
- 使用项目本地 `cf` CLI（配置见 `cloudflare.config.ts` 与 `@cloudflare/vite-plugin`）部署静态资源至 Cloudflare Workers Static Assets。首次部署需先通过 `npx cf auth login` 登录（`cf` 与 Wrangler 凭证独立，CI 可设置 `CLOUDFLARE_API_TOKEN`）：

```bash
pnpm run deploy
```

> 默认 `fetch(url)` 遵循静态资源 `ETag` / `cache-control: public, max-age=0, must-revalidate` 策略，更新发布后用户刷新即可获取新版本。

# 课表助手

基于 **React 19 + TypeScript + Vite + Effect v4 + Tailwind CSS v4 + shadcn/ui（方案 B · 暖纸学术风 · 仅浅色）** 构建的纯静态选课排课工具。

已彻底移除原单文件 HTML 内置的 Excel 课表数据：
- **v1 本地自用**：在页面直接上传学校导出的 `.xls` / `.xlsx` 预排课表（已按《262学期预排课表.xls》真实表头与多段上课时间格式适配），浏览器端 SheetJS 解析后缓存至 IndexedDB。
- **v2 公开托管（Cloudflare Pages / Workers Static Assets）**：支持一键把导入后的 Excel 导出为标准 `.json` 放到云端，并配置 `VITE_REMOTE_DATASET_URL` 作为默认课表源，同时继续允许用户自行上传 Excel 覆盖。

## 目录结构

```text
.
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── docs/
│   └── data-schema.md          # 标准 JSON Schema 与 262 预排课表列映射说明
└── src/
    ├── main.tsx                # React 19 入口
    ├── App.tsx                 # 主工作台布局
    ├── index.css               # Tailwind v4 + 方案 B（Stone 暖纸学术风）Token 与打印样式
    ├── domain/                 # 纯 TypeScript 业务引擎（不依赖 React）
    │   ├── types.ts            # Effect v4 Schema 与领域类型
    │   ├── constants.ts        # 板块集合、方案 B 柔色课表配色
    │   ├── format.ts           # 归一化、学分格式化、节次压缩
    │   ├── classification.ts   # 2024/2026 必修、体育、辅修、网课与板块归类
    │   ├── classMatch.ts       # 班级与专业精确/模糊匹配
    │   ├── courseMeta.ts       # 课程标识、教学班分组与课表块堆叠
    │   ├── risks.ts            # 时间冲突与跨校区风险检测
    │   └── selector.ts         # 纯函数选课状态机、查询与撤销栈
    ├── services/               # Effect v4 服务层
    │   ├── errors.ts           # Data.TaggedError 结构化错误
    │   ├── excelParser.ts      # SheetJS .xls/.xlsx/.csv/.json 解析与 JSON 导出
    │   ├── datasetRepo.ts      # Context.Service（IndexedDB + 远程 JSON）
    │   └── runtime.ts          # ManagedRuntime 与调用入口
    ├── store/
    │   └── useCourseStore.ts   # React 状态 Hook（localStorage 选课状态 + IndexedDB 课表）
    └── components/
        ├── ui/                 # 轻量 shadcn/ui 原语（Button/Badge/Input/Dialog/Sheet）
        ├── TopBar.tsx          # 班级搜索、课程检索、周次切换、导入、撤回、已修、打印
        ├── Sidebar.tsx         # 学分概览与板块进度手风琴
        ├── RiskStrip.tsx       # 紧凑单行风险/待选状态条
        ├── TimetableGrid.tsx   # 主课表（周一至周五 1–13 节）
        ├── SelectedList.tsx    # 已选课程核对卡片
        ├── PickerDialog.tsx    # 板块候选选课弹窗
        ├── DetailSheet.tsx     # 课程详情与多教学班待选抽屉
        └── ImportDialog.tsx    # Excel/JSON 拖拽导入与云端 JSON 导出弹窗
```

## 安装与运行

> 本仓库仅编写源码；依赖安装与构建建议在 `nixos`（`/home/dot/Projects/选课器`）或本地执行：

```bash
pnpm install
pnpm dev
```

构建 Cloudflare Pages 静态产物（输出目录 `dist`）：

```bash
pnpm build
```

## 云端托管预置课表（公开版）

1. 在页面导入学校 `.xls` 预排课表后，点击「导入课表 → 导出为标准 JSON（云端托管用）」得到 `courses.json`；
2. 将 `courses.json` 上传到 Cloudflare R2 或静态目录；
3. 部署时设置环境变量 `VITE_REMOTE_DATASET_URL=/data/courses.json`（或你的 R2 公共链接）即可默认加载云端课表，同时保留用户自行上传 Excel 覆盖的能力。

# 课表助手

React 19 + TypeScript + Vite+ (Vite 8 + Oxlint/Oxfmt + Vitest) + Tailwind v4 + Zustand v5 + Zod v4 (`zod/mini`) + Cloudflare Workers (`cf` CLI)。线上地址：<https://pick.sein.moe/>

## 开发

```bash
pnpm install
pnpm dev          # 本地开发（若本地存在 public/courses-262.json，Worker 会自动回退读取）
```

常用校验（提交前全部需通过）：

```bash
pnpm run types:worker  # 首次克隆/改绑定后前置生成 .cloudflare/types/index.d.ts
pnpm test              # Vite+ Vitest（vite.config.ts，含真实数据集不变量测试，若无 JSON 自动跳过）
pnpm run check         # Vite+ / Ultracite（Oxfmt + Oxlint + Type-aware + Type-check）
pnpm run fix           # 自动修复可安全修复的格式与 lint 问题
pnpm run deps:check    # dependency-cruiser 模块依赖边界与循环依赖检查（src/worker/scripts/tests）
pnpm run build         # 三段式 tsc（app/worker/node）&& vp build -> .cloudflare/output/
```

新增或修改 `src/domain/` 筛选、归类、换班逻辑前，先读 [docs/rules-262.md](docs/rules-262.md)；字段映射与 JSON 格式见 [docs/data-schema.md](docs/data-schema.md)。

## 目录

```text
src/domain/       纯业务规则与状态机（semesterConfig.ts 集中维护学期差异参数）
src/services/     数据拉取、IndexedDB 缓存、Excel/CSV 解析（xlsx 懒加载）、云同步、遥测与反馈 Schema
src/store/        Zustand store 与持久化迁移（storePersistence.ts）
src/components/   工作台、站内微反馈（FeedbackPopover）与 catalog/ 子模块
worker/           Cloudflare Worker（/api/sync/* 走 KV；/api/feedback 走 KV+Webhook；/api/s/* 同源反代 PostHog；/courses-*.json 走 R2）
tests/            Vitest 单元测试与数据集不变量测试
docs/             规则契约与数据 Schema
```

## 部署与数据

- **代码部署**：推送到 `master` 后，GitHub Actions（`.github/workflows/ci-deploy.yml`）自动执行 lint → test → `cf workers types` → build → `cf deploy --prebuilt`。需配置 Repository Secret `CLOUDFLARE_API_TOKEN`（多账号再加 `CLOUDFLARE_ACCOUNT_ID`）。
- **手动部署**：先 `pnpm exec cf auth login`，再运行 `pnpm run deploy`。
- **课表数据（不进 Git）**：线上由 R2 桶 `course-schedule-assets` 经 Worker 提供（支持 `ETag`/`304`）；教务更新 Excel 排课表后，可直接在命令行解析、对比调课 Diff、跑全校不变量审计并上传：

  ```bash
  pnpm run dataset:build /path/to/排课表.xls   # 生成 public/courses-262.json、输出调课 Diff 并跑审计测试
  pnpm run dataset:upload                      # 上传至 R2 桶
  ```

- **可选环境变量与遥测配置**：
  - `VITE_REMOTE_DATASET_URL`：远程课表路径（默认 `/courses-262.json`）。
  - `VITE_POSTHOG_KEY`：PostHog US 区 Project API Key（`phc_...`）。线上构建可在 GitHub Repository Variables（或 Secrets）中添加 `VITE_POSTHOG_KEY`，本地构建写入 `.env.local`；前端异步加载并通过同源 `/api/s/*` 上报事件与操作录屏（本地 `pnpm dev` 默认静默，需调试时加 `VITE_POSTHOG_ENABLE_DEV=true`）。
  - `FEEDBACK_WEBHOOK_URL`（可选 Worker Secret）：站内反馈除了写入 `SYNC_KV`（前缀 `feedback:v1:`）及关联 PostHog 录屏外，若希望实时推送到飞书 / 企微 / 钉钉 / Discord / 自定义 Webhook，可执行 `npx wrangler secret put FEEDBACK_WEBHOOK_URL --name course-schedule-helper` 配置。

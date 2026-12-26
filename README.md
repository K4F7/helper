# 课表助手

React 19 + TypeScript + Vite 7 + Tailwind v4 + Zustand v5 + Zod v4 (`zod/mini`) + Cloudflare Workers (`cf` CLI)。线上地址：<https://pick.sein.moe/>

## 开发

```bash
pnpm install
pnpm dev          # 本地开发（若本地存在 public/courses-262.json，Worker 会自动回退读取）
```

常用校验（提交前全部需通过）：

```bash
pnpm test         # Vitest（vitest.config.ts，含真实数据集不变量测试，若无 JSON 自动跳过）
pnpm exec biome check .
pnpm exec cf workers types  # 首次克隆/改绑定后生成 .cloudflare/types/index.d.ts
pnpm run build    # tsc（前端 + worker）&& vite build -> .cloudflare/output/
```

新增或修改 `src/domain/` 筛选、归类、换班逻辑前，先读 [docs/rules-262.md](docs/rules-262.md)；字段映射与 JSON 格式见 [docs/data-schema.md](docs/data-schema.md)。

## 目录

```text
src/domain/       纯业务规则与状态机（semesterConfig.ts 集中维护学期差异参数）
src/services/     数据拉取、IndexedDB 缓存、Excel/CSV 解析（xlsx 懒加载）、云同步
src/store/        Zustand store 与持久化迁移（storePersistence.ts）
src/components/   工作台与 catalog/ 子模块
worker/           Cloudflare Worker（/api/sync/* 走 KV；/courses-*.json 走 R2）
tests/            Vitest 单元测试与数据集不变量测试
docs/             规则契约与数据 Schema
```

## 部署与数据

- **代码部署**：推送到 `master` 后，GitHub Actions（`.github/workflows/ci-deploy.yml`）自动执行 lint → test → `cf workers types` → build → `cf deploy --prebuilt`。需配置 Repository Secret `CLOUDFLARE_API_TOKEN`（多账号再加 `CLOUDFLARE_ACCOUNT_ID`）。
- **手动部署**：先 `pnpm exec cf auth login`，再运行 `pnpm run deploy`。
- **课表数据（不进 Git）**：线上由 R2 桶 `course-schedule-assets` 经 Worker 提供（支持 `ETag`/`304`）；更新本地 `public/courses-262.json` 后执行：

  ```bash
  pnpm run dataset:upload
  ```

- **可选环境变量**：`VITE_REMOTE_DATASET_URL`（默认 `/courses-262.json`）。

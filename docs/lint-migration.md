# Vite+ / Ultracite 与依赖边界收敛清单

仓库已统一到 **Vite+ 1.12 (`vite-plus`) + Ultracite 8.4.2（Oxlint + Oxfmt）+ `dependency-cruiser` 18.9.1**，格式基于 `ultracite/oxfmt`（`printWidth: 100`，减少无意义折行与 diff token）。

当前 `vite.config.ts` 中已开启的预设：
- `ultracite/oxlint/core` + `react` + `vitest`（`typeAware: true`, `typeCheck: true`，基于三段式 solution `tsconfig.json`）
- `ultracite/oxlint/anti-slop`
- `ultracite/oxlint/landmines`（`@interfere/landmines`）
- `selectJsPlugins(["react-doctor"])`（含 React 19、Zod v4、Zustand v5 规则；刻意排除限制 AI 使用报告的 `sonarjs`）
- 暂缓规则表 `config/deferred-lint-rules.ts` 已全部清零并移除（零待还技术债）

## 架构边界（`pnpm run deps:check`）

配置文件：`.dependency-cruiser.mjs`（`tsPreCompilationDeps: "specify"`，`node_modules` 正则兼容 pnpm `.pnpm` 路径），已接入 CI 与 `AGENTS.md` 验证门禁（覆盖 `src` / `worker` / `scripts` / `tests`）。

- 已开启的关键防线：`no-circular`、`no-orphans`（`error`）、`domain-must-be-pure`、`services-no-ui-or-worker`、`lib-must-be-leaf`、`store-no-components-or-worker`、`src-no-worker`、`src-no-node-builtins`、`worker-isolation`、`no-worker-to-client-services`、`xlsx-only-in-excel-parser` + `xlsx-dynamic-import-only`、`posthog-only-in-telemetry` + `posthog-dynamic-import-only`、`ui-primitives-must-be-dumb`、`not-to-test`、`not-to-dev-dep`、`not-to-unresolvable`。
- 已解决：`src/services/cloudSync.ts → src/store/useCourseStore.ts`（将 `useCloudSync` 拆到 `src/store/useCloudSync.ts`，`src/services/cloudSync.ts` 保持纯协议/存储/网络层，零 React / `sonner` / Store 依赖）。

## 已清零并重新启用的规则（125 条）

- 迁移前阶段（24 条）：`typescript/no-floating-promises`、`typescript/switch-exhaustiveness-check`、`typescript/no-dynamic-delete`、`typescript/no-misused-spread`、`typescript/no-non-null-assertion`、`typescript/return-await`、`typescript/consistent-return`、`anti-slop/no-chained-type-assertions`、`anti-slop/no-unknown-returns`、`anti-slop/no-array-filter-map`、`landmines/no-silent-catch`、`no-promise-executor-return`、`no-loop-func`、`no-redeclare`、`react/button-has-type`、`react/jsx-no-useless-fragment`、`react/no-deriving-state-in-effects`、`react/purity`、`react/set-state-in-effect`、`react-doctor/no-adjust-state-on-prop-change`、`react-doctor/no-reset-all-state-on-prop-change`、`react-doctor/no-transition-all`、`react-doctor/only-export-components`（抽出 `src/services/emergencySelection.ts`）、`react-doctor/rerender-lazy-ref-init`
- Batch A（32 条，提交 `1a45f2d`）：`anti-slop/require-readable-spacing`、`arrow-body-style`、`curly`、`import/consistent-type-specifier-style`、`prefer-arrow-callback`、`typescript/array-type`、`typescript/method-signature-style`、`typescript/no-unnecessary-type-assertion`、`typescript/no-unsafe-argument`、`typescript/prefer-includes`、`typescript/prefer-readonly`、`unicorn/catch-error-name`、`unicorn/no-useless-length-check`、`unicorn/no-useless-spread`、`unicorn/no-zero-fractions`、`unicorn/numeric-separators-style`、`unicorn/prefer-at`、`unicorn/prefer-code-point`、`unicorn/prefer-dom-node-append`、`unicorn/prefer-dom-node-dataset`、`unicorn/prefer-dom-node-remove`、`unicorn/prefer-export-from`、`unicorn/prefer-import-meta-properties`、`unicorn/prefer-negative-index`、`unicorn/prefer-query-selector`、`unicorn/prefer-response-static-json`、`unicorn/prefer-spread`、`unicorn/prefer-string-replace-all`、`unicorn/relative-url-style`、`unicorn/switch-case-braces`、`unicorn/text-encoding-identifier-case`、`vitest/padding-around-expect-groups`
- 本轮清零（69 条，含全部 8 条 `vitest/*`）：
  - `anti-slop`：`no-conditional-empty-object-spread`、`no-known-value-widening`、`no-runtime-typeof`、`no-unknown-parameters`、`no-unsafe-dictionary-type`、`require-safety-comment-for-type-assertion`
  - 核心 / 风格 / 正则：`class-methods-use-this`、`complexity`、`func-style`、`no-div-regex`、`no-inline-comments`、`no-nested-ternary`、`no-plusplus`、`no-use-before-define`、`no-void`、`oxc/branches-sharing-code`、`prefer-destructuring`、`prefer-named-capture-group`、`require-await`、`require-unicode-regexp`
  - `landmines`：`no-comments`、`no-explicit-return-types`、`no-inline-hex-encoding`（`bytesToHex` 查表实现，兼容 ES2022/微信 WebView）
  - `promise`：`always-return`、`catch-or-return`、`no-nesting`、`param-names`、`prefer-await-to-callbacks`
  - React / `react-doctor`：`effect-needs-cleanup`、`js-combine-iterations`、`js-flatmap-filter`、`no-giant-component`、`no-ref-current-in-render`、`prefer-module-scope-pure-function`、`prefer-use-effect-event`、`prefer-useReducer`、`zustand-no-whole-store-destructure`、`react-hooks/exhaustive-deps`、`react/exhaustive-effect-dependencies`、`react/immutability`、`react/jsx-handler-names`、`react/memo-dependencies`、`react/no-set-state`、`react/refs`、`react/state-in-constructor`、`react/todo`
  - TypeScript：`no-base-to-string`、`no-confusing-void-expression`、`no-unnecessary-type-conversion`、`no-unnecessary-type-parameters`、`no-unsafe-assignment`、`no-unsafe-type-assertion`、`prefer-nullish-coalescing`、`prefer-regexp-exec`、`promise-function-async`、`strict-boolean-expressions`、`strict-void-return`
  - Unicorn：`consistent-function-scoping`、`import-style`、`no-negated-condition`、`prefer-add-event-listener`
  - Vitest（8/8 全部清零）：`max-expects`、`no-conditional-expect`、`prefer-describe-function-title`、`prefer-expect-resolves`、`prefer-strict-equal`、`prefer-to-be-falsy`、`prefer-to-be-truthy`、`prefer-to-have-length`

## 刻意保持的配置（非存量待修，纯 AI 维护口径）

### 预设去重与导入约束
- `landmines/no-conditional-expect: "off"`：Ultracite 文档说明在同时启用 `vitest` 预设时与 `vitest/no-conditional-expect` 重复。
- `no-restricted-imports`：继续禁用 `zod` / `zod/v3` / `zod/v4`，强制使用 `zod/mini`。

### AI 维护取舍（关闭排版/噪音规则）
- `anti-slop/require-readable-spacing: "off"`：纯人类防代码墙空行规则（约 +2,020 空行 token，且只增不减）；已插入空行暂不批量回滚，后续拆文件时自然精简。
- `landmines/no-explicit-return-types: "off"`：导出函数的显式返回类型是 AI 契约锚点（曾因移除 `: UserState` 引发 22 个跨文件 `TS2322` readonly 报错）。
- `vitest/padding-around-expect-groups: "off"`（置于 `scopedVitestPreset.overrides[*].rules`）：约 +296 空行 token。
- `vitest/max-expects: "off"`（置于 `scopedVitestPreset.overrides[*].rules`）：避免将连贯测试强拆成碎片 `it` 块（85 → 182）。
- `fmt.printWidth: 100`：由默认 `80` 调至 `100`。

### 参数调整与预设默认保留
- `landmines/no-comments: ["error", { allow: ["WARNING", "SAFETY", "RULE"] }]`：继续禁止废话/复述 diff 的注释，新增 `RULE` 前缀用于标记不可被 AI 简化的校园选课规则锚点（指向 `docs/rules-262.md`）。
- `landmines/max-file-lines: "error"`（默认 500 行上限，零白名单）：已将全部 16 个超 500 行源码文件及 `tests/domain.test.ts` 按单一职责拆分完毕。

### 永久策略关闭（已移入 `vite.config.ts`，非技术债，6 条）
- `unicorn/no-array-sort` (39)：保持 `[...arr].sort(...)` 与 `lib: ["ES2022"]`，避免微信及旧版移动端 WebView 缺少 `.toSorted()` 报错。
- `react-doctor/no-tiny-text` (20)：保留紧凑课表/徽章的 `text-[10px]` / `text-[11px]` 排版。
- `unicorn/filename-case` (53)：当前 PascalCase 组件 + camelCase 模块约定。
- `landmines/test-dir-only-cross-functional` (9)、`landmines/test-file-names` (9)、`landmines/colocated-tests` (4)：保持当前集中式 `tests/` 目录布局。

### 保持关闭（技术例外与误报，已移入 `vite.config.ts`，5 条）
- `promise/avoid-new` (6)：`src/services/datasetRepo.ts` ×4（事件型 IndexedDB API）、`src/components/CopyCodeChip.tsx` ×1（300ms 剪贴板超时竞态）、`src/components/ShareDialog.tsx` ×1（`HTMLCanvasElement.toBlob`）。
- `typescript/no-deprecated` (3)：`document.execCommand("copy")` 剪贴板降级（`AppErrorBoundary.tsx`、`CopyCodeChip.tsx`、`src/services/cloudSync.ts`）。
- `no-await-in-loop` (2)：`worker/httpUtils.ts` 中顺序 `reader.read()` / `reader.cancel()` 流式背压与字节上限控制。
- `react-doctor/js-set-map-lookups` (1)：`src/domain/format.ts:30` 误报（`string.includes()` 子串匹配，非数组查找）。
- `react-doctor/no-fetch-in-effect` (1)：`src/services/useAppUpdate.ts:134` 误报（追踪到 `/version.json` 轮询辅助函数中的 `fetch`）。

## 暂缓规则清零记录（0 条剩余）

原 `config/deferred-lint-rules.ts` 中最后 2 条已修复并删除该文件：
- `landmines/no-flake-masking`：移除 `tests/fullDatasetAudit.test.ts` 中测试 2 的 `15_000` 超时，并将测试 3（全校 663 班）拆为 6 个并行分片（`it.each([0, 1, 2, 3, 4, 5])`），每片均远低于 Vitest 默认 5s 超时。
- `landmines/no-test-doubles`：移除 `tests/telemetryAndFeedback.test.ts` 中 7 处未做断言的 `vi.spyOn(console, ...).mockImplementation(...)` 静音桩（以及无用的 `vi` 导入），并将 PostHog 代理与飞书 Webhook 的 `fetch` 桩替换为 `msw/node`（`setupServer` + `onUnhandledFrame: "error"`），直接覆盖真实 `globalThis.fetch` 链路且同时通过 `landmines/strict-msw`。

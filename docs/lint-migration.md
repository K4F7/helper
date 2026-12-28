# Vite+ / Ultracite 与依赖边界收敛清单

仓库已统一到 **Vite+ 1.12 (`vite-plus`) + Ultracite 8.4.2（Oxlint + Oxfmt）+ `dependency-cruiser` 18.9.1**，格式已切换为 `ultracite/oxfmt` 默认风格。

当前 `vite.config.ts` 中已开启的预设：
- `ultracite/oxlint/core` + `react` + `vitest`（`typeAware: true`, `typeCheck: true`，基于三段式 solution `tsconfig.json`）
- `ultracite/oxlint/anti-slop`
- `ultracite/oxlint/landmines`（`@interfere/landmines`）
- `selectJsPlugins(["react-doctor"])`（含 React 19、Zod v4、Zustand v5 规则；刻意排除限制 AI 使用报告的 `sonarjs`）
- 暂缓规则表独立维护在 `config/deferred-lint-rules.ts`

## 架构边界（`pnpm run deps:check`）

配置文件：`.dependency-cruiser.mjs`，已接入 CI 与 `AGENTS.md` 验证门禁（覆盖 `src` / `worker` / `scripts` / `tests`）。当前 **101 个模块 / 404 条依赖，0 违例**。

- 已解决：`src/services/cloudSync.ts → src/store/useCourseStore.ts`（将 `useCloudSync` 拆到 `src/store/useCloudSync.ts`，`src/services/cloudSync.ts` 保持纯协议/存储/网络层，零 React / `sonner` / Store 依赖）。

## 已清零并重新启用的规则（24 条）

- 安全 / 类型 / 控制流：`typescript/no-floating-promises`、`typescript/switch-exhaustiveness-check`、`typescript/no-dynamic-delete`、`typescript/no-misused-spread`、`typescript/no-non-null-assertion`、`typescript/return-await`、`typescript/consistent-return`、`anti-slop/no-chained-type-assertions`、`anti-slop/no-unknown-returns`、`anti-slop/no-array-filter-map`、`landmines/no-silent-catch`、`no-promise-executor-return`、`no-loop-func`、`no-redeclare`
- React / 性能 / 组件规范：`react/button-has-type`、`react/jsx-no-useless-fragment`、`react/no-deriving-state-in-effects`、`react/purity`、`react/set-state-in-effect`、`react-doctor/no-adjust-state-on-prop-change`、`react-doctor/no-reset-all-state-on-prop-change`、`react-doctor/no-transition-all`、`react-doctor/only-export-components`（抽出 `src/services/emergencySelection.ts`）、`react-doctor/rerender-lazy-ref-init`

## 刻意保持的配置（非存量待修）

- `landmines/no-conditional-expect: "off"`：Ultracite 文档说明在同时启用 `vitest` 预设时与 `vitest/no-conditional-expect` 重复。
- `no-restricted-imports`：继续禁用 `zod` / `zod/v3` / `zod/v4`，强制使用 `zod/mini`。

## 剩余存量待收敛（114 条：`deferredLegacyRules` 105 + `deferredTestRules` 9）

> 每批只打开少量规则：删除 `vite.config.ts` 中对应行 → 修复全部报错 → 在 `vault` 上通过 `pnpm test && pnpm run check && pnpm run deps:check && pnpm run build`。

### 下一批：高价值类型与隐患
- `react-doctor/zustand-no-whole-store-destructure` (1)：`App.tsx` / `useCourseStore.ts`
- `typescript/no-unsafe-argument`、`typescript/no-unsafe-assignment`（仅余 `worker/index.ts` 因 `tsrs` 未读 `tsconfig.worker.json` 产生的误报，已修 `cardMarksStorage.ts`）、`typescript/no-unsafe-type-assertion` (46)、`typescript/no-unnecessary-type-assertion` (3)
- `typescript/no-deprecated` (5，注：`execCommand` 为剪贴板降级；`sanitize_properties` 迁移 `before_send` 需按 PostHog 新签名重写)
- `typescript/no-base-to-string` (5)
- `no-await-in-loop` (2：`worker/httpUtils.ts` 为顺序流读取，建议评估是否保留)

### React / 性能 / 组件结构
- `react/immutability`、`react/refs`、`react-doctor/no-ref-current-in-render`（集中在 `src/store/useCloudSync.ts`）
- `react-doctor/effect-needs-cleanup`、`react-doctor/no-fetch-in-effect`、`react-doctor/prefer-use-effect-event`、`react-doctor/prefer-useReducer`、`react-doctor/prefer-module-scope-pure-function`
- `react-hooks/exhaustive-deps`、`react/exhaustive-effect-dependencies`、`react/memo-dependencies`
- `react-doctor/js-combine-iterations`、`react-doctor/js-flatmap-filter`、`react-doctor/js-set-map-lookups`、`react-doctor/no-giant-component`、`react-doctor/no-tiny-text`
- `complexity`、`react/jsx-handler-names`、`react/no-set-state`、`react/state-in-constructor`、`react/todo`

### `anti-slop` 严格类型边界
- `anti-slop/no-unknown-parameters`、`anti-slop/no-unsafe-dictionary-type`、`anti-slop/no-conditional-empty-object-spread`、`anti-slop/no-runtime-typeof`、`anti-slop/no-known-value-widening`、`anti-slop/require-safety-comment-for-type-assertion`、`anti-slop/require-readable-spacing`

### `vitest` 与 `landmines`（含注释清理与测试目录策略）
- `vitest/*`（9 条，位于 `deferredTestRules` / `scopedVitestPreset`）：`no-conditional-expect`、`prefer-to-have-length`、`prefer-expect-resolves`、`prefer-describe-function-title`、`prefer-to-be-falsy`、`prefer-to-be-truthy`、`prefer-strict-equal`、`max-expects`、`padding-around-expect-groups`
- `landmines/no-inline-hex-encoding`（注：`Uint8Array.prototype.toHex()` 兼容性需确认，或抽共享 helper）、`landmines/no-flake-masking`、`landmines/no-test-doubles`
- `landmines/no-comments` & `no-inline-comments`：开启前清理存量注释，仅保留 `WARNING:` / `SAFETY:`
- `landmines/no-explicit-return-types`
- `landmines/colocated-tests`、`landmines/test-dir-only-cross-functional`、`landmines/test-file-names`：与当前集中式 `tests/` 目录布局冲突，开启前需确认是否迁往就近测试

### 风格、正则、现代 JS/TS 写法与命名
- 低风险 / 可批量：`curly`、`import/consistent-type-specifier-style`、`unicorn/no-array-sort`、`unicorn/prefer-string-replace-all`、`unicorn/prefer-export-from`、`unicorn/switch-case-braces`、`typescript/array-type`、`typescript/method-signature-style`、`unicorn/catch-error-name`、`unicorn/numeric-separators-style`、`unicorn/text-encoding-identifier-case`、`unicorn/prefer-at` 等
- 中高改动面：`typescript/strict-boolean-expressions`、`typescript/no-confusing-void-expression`、`typescript/no-unnecessary-type-conversion`、`typescript/prefer-nullish-coalescing`、`func-style`、`no-nested-ternary`、`require-unicode-regexp`、`prefer-named-capture-group`、`unicorn/no-negated-condition` 等
- 文件命名：`unicorn/filename-case`（当前 PascalCase 组件 + camelCase 模块）

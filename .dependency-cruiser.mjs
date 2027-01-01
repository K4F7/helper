export default {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "禁止循环依赖；共享逻辑请下沉到独立模块。",
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: "domain-must-be-pure",
      severity: "error",
      comment: "src/domain 为纯业务规则层，禁止依赖 UI、Store、Services、Worker 或前端框架包。",
      from: {
        path: "^src/domain/",
      },
      to: {
        path: [
          "^src/(components|store|services|lib)/",
          "^src/(App|main)\\.tsx$",
          "^worker/",
          "(?:^|/)node_modules/(react|react-dom|zustand|xlsx|posthog-js|sonner|@radix-ui)/",
        ],
      },
    },
    {
      name: "services-no-ui-or-worker",
      severity: "error",
      comment: "src/services 禁止反向依赖组件、Store 或 Worker。",
      from: {
        path: "^src/services/",
      },
      to: {
        path: ["^src/(components|store)/", "^src/(App|main)\\.tsx$", "^worker/"],
      },
    },
    {
      name: "lib-must-be-leaf",
      severity: "error",
      comment: "src/lib 为通用工具叶节点，禁止依赖业务层或组件层。",
      from: {
        path: "^src/lib/",
      },
      to: {
        path: ["^src/(domain|services|store|components)/", "^src/(App|main)\\.tsx$", "^worker/"],
      },
    },
    {
      name: "store-no-components-or-worker",
      severity: "error",
      comment: "src/store 禁止依赖组件层或 Worker。",
      from: {
        path: "^src/store/",
      },
      to: {
        path: ["^src/components/", "^src/(App|main)\\.tsx$", "^worker/"],
      },
    },
    {
      name: "src-no-worker",
      severity: "error",
      comment: "前端源码禁止导入 Worker 运行时代码。",
      from: {
        path: "^src/",
      },
      to: {
        path: "^worker/",
      },
    },
    {
      name: "worker-isolation",
      severity: "error",
      comment: "worker 仅允许复用共享 Schema、常量与学期配置，禁止依赖前端组件、Store 或浏览器库。",
      from: {
        path: "^worker/",
      },
      to: {
        path: [
          "^src/(components|store|lib)/",
          "^src/(App|main)\\.tsx$",
          "(?:^|/)node_modules/(react|react-dom|zustand|xlsx|posthog-js|sonner|@radix-ui)/",
        ],
      },
    },
    {
      name: "no-worker-to-client-services",
      severity: "error",
      comment: "worker 仅允许依赖 services 下的共享 Schema 模块。",
      from: {
        path: "^worker/",
      },
      to: {
        path: "^src/services/",
        pathNot: "^src/services/(feedbackSchema|syncSchema)\\.ts$",
      },
    },
    {
      name: "not-to-test",
      severity: "error",
      comment: "生产代码禁止引用测试目录。",
      from: {
        path: "^(src|worker|scripts)/",
      },
      to: {
        path: "^tests/",
      },
    },
    {
      name: "not-to-dev-dep",
      severity: "error",
      comment: "src/worker 禁止导入仅用于开发的 devDependencies（vite 除外）。",
      from: {
        path: "^(src|worker)/",
        pathNot: "^src/vite-env\\.d\\.ts$",
      },
      to: {
        dependencyTypes: ["npm-dev"],
      },
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      comment: "禁止无法解析的模块导入。",
      from: {
        pathNot: "^src/vite-env\\.d\\.ts$",
      },
      to: {
        couldNotResolve: true,
        pathNot: ["^cloudflare:workers$", "^virtual:"],
      },
    },
    {
      name: "src-no-node-builtins",
      severity: "error",
      comment:
        "src/ 运行在浏览器端，禁止导入 Node 内置模块（config/tsconfig.app.json 为 tests 开启了 types: node）。",
      from: {
        path: "^src/",
      },
      to: {
        dependencyTypes: ["core"],
      },
    },
    {
      name: "xlsx-only-in-excel-parser",
      severity: "error",
      comment: "xlsx 仅允许在 src/services/excel* 解析模块中使用。",
      from: {
        path: "^(src|worker|scripts)/",
        pathNot: "^src/services/excel",
      },
      to: {
        path: "(?:^|/)node_modules/xlsx/",
      },
    },
    {
      name: "xlsx-dynamic-import-only",
      severity: "error",
      comment: "xlsx 必须保持动态懒加载（非类型静态导入禁止），确保留在独立异步 chunk。",
      from: {
        pathNot: "^tests/",
      },
      to: {
        path: "(?:^|/)node_modules/xlsx/",
        dynamic: false,
        preCompilationOnly: false,
      },
    },
    {
      name: "posthog-only-in-telemetry",
      severity: "error",
      comment: "posthog-js 仅允许在 src/services/telemetry* 模块中使用。",
      from: {
        path: "^(src|worker|scripts)/",
        pathNot: "^src/services/telemetry",
      },
      to: {
        path: "(?:^|/)node_modules/posthog-js/",
      },
    },
    {
      name: "posthog-dynamic-import-only",
      severity: "error",
      comment: "posthog-js 必须保持动态懒加载（非类型静态导入禁止）。",
      from: {
        pathNot: "^tests/",
      },
      to: {
        path: "(?:^|/)node_modules/posthog-js/",
        dynamic: false,
        preCompilationOnly: false,
      },
    },
    {
      name: "ui-primitives-must-be-dumb",
      severity: "error",
      comment: "src/components/ui 为纯基础 UI 原语层，禁止依赖业务层、非 ui 组件、入口或 Worker。",
      from: {
        path: "^src/components/ui/",
      },
      to: {
        path: [
          "^src/(domain|services|store)/",
          "^src/components/(?!ui/)",
          "^src/(App|main)\\.tsx$",
          "^worker/",
        ],
      },
    },
    {
      name: "no-orphans",
      severity: "error",
      comment: "禁止遗留孤立模块（未被任何入口或测试引用）。",
      from: {
        orphan: true,
        path: "^(src|worker)/",
        pathNot: [
          "(^|/)\\.[^/]+\\.(js|cjs|mjs|ts|tsx)$",
          "\\.d\\.ts$",
          "^src/main\\.tsx$",
          "^worker/index\\.ts$",
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: "specify",
    tsConfig: {
      fileName: "config/tsconfig.app.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
    },
    reporterOptions: {
      text: {
        highlightFocused: true,
      },
    },
  },
};

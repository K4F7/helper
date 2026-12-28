import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import oxfmtConfig from "ultracite/oxfmt";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import { jsPluginSettings, selectJsPlugins } from "ultracite/oxlint/js-plugins";
import landmines from "ultracite/oxlint/landmines";
import reactPreset from "ultracite/oxlint/react";
import vitestPreset from "ultracite/oxlint/vitest";
import type { Plugin } from "vite";
import { defineConfig } from "vite-plus";

import { deferredLegacyRules, deferredTestRules } from "./config/deferred-lint-rules.ts";

const reactDoctor = selectJsPlugins(["react-doctor"]);

const sharedIgnores = [
  ...core.ignorePatterns,
  ".cloudflare/**",
  ".wrangler/**",
  ".vitest/**",
  "public/courses-*.json",
  "**/*.md",
];

const vitestPolicyRules = {
  "vitest/max-expects": "off",
  "vitest/padding-around-expect-groups": "off",
} as const;

const scopedVitestPreset = {
  ...vitestPreset,
  overrides: vitestPreset.overrides?.map((override) => ({
    ...override,
    rules: {
      ...override.rules,
      ...vitestPolicyRules,
      ...deferredTestRules,
    },
  })),
};

const appVersion =
  process.env.APP_VERSION !== undefined && process.env.APP_VERSION.length > 0
    ? process.env.APP_VERSION
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const versionManifestPlugin = (version: string) => {
  const payload = JSON.stringify({ version });

  return {
    name: "app-version-manifest",
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split("?")[0] === "/version.json") {
          res.setHeader("Cache-Control", "no-store");
        }

        next();
      });
    },
    generateBundle() {
      if (this.environment.name !== "client") {
        return;
      }

      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: payload,
      });
    },
  } satisfies Plugin;
};

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  name: "react-vendor",
                  priority: 30,
                  test: /node_modules[/\\](?:react|react-dom|scheduler)[/\\]/u,
                },
                {
                  name: "ui-vendor",
                  priority: 20,
                  test: /node_modules[/\\](?:@radix-ui|lucide-react|sonner|clsx|tailwind-merge)[/\\]/u,
                },
              ],
            },
          },
        },
      },
    },
  },
  fmt: {
    ...oxfmtConfig,
    ignorePatterns: [...oxfmtConfig.ignorePatterns, ...sharedIgnores],
    printWidth: 100,
  },
  lint: {
    env: core.env,
    extends: [core, reactPreset, scopedVitestPreset, antiSlop, landmines, reactDoctor],
    ignorePatterns: sharedIgnores,
    jsPlugins: [...(landmines.jsPlugins ?? []), ...(reactDoctor.jsPlugins ?? [])],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    overrides: [
      {
        files: [
          "scripts/**/*.{js,mjs,cjs,ts}",
          "config/**/*.ts",
          "vite.config.ts",
          "cloudflare.config.ts",
          ".dependency-cruiser.mjs",
        ],
        env: {
          node: true,
        },
      },
    ],
    rules: {
      ...deferredLegacyRules,
      "anti-slop/require-readable-spacing": "off",
      "landmines/colocated-tests": "off",
      "landmines/max-file-lines": "error",
      "landmines/no-comments": ["error", { allow: ["WARNING", "SAFETY", "RULE"] }],
      "landmines/no-conditional-expect": "off",
      "landmines/no-explicit-return-types": "off",
      "landmines/test-dir-only-cross-functional": "off",
      "landmines/test-file-names": "off",
      "no-await-in-loop": "off",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              message:
                "Use 'zod/mini' instead of classic 'zod' to keep the Worker and client bundles tree-shaken.",
              name: "zod",
            },
            {
              message:
                "Use 'zod/mini' instead of 'zod/v3' to keep the Worker and client bundles tree-shaken.",
              name: "zod/v3",
            },
            {
              message:
                "Use 'zod/mini' instead of 'zod/v4' to keep the Worker and client bundles tree-shaken.",
              name: "zod/v4",
            },
          ],
        },
      ],
      "promise/avoid-new": "off",
      "react-doctor/js-set-map-lookups": "off",
      "react-doctor/no-fetch-in-effect": "off",
      "react-doctor/no-tiny-text": "off",
      "typescript/no-deprecated": "off",
      "unicorn/filename-case": "off",
      "unicorn/no-array-sort": "off",
    },
    settings: jsPluginSettings,
  },
  plugins: [react(), tailwindcss(), cloudflare(), versionManifestPlugin(appVersion)],
  resolve: {
    alias: {
      "@": decodeURIComponent(new URL("src", import.meta.url).pathname),
    },
  },
});

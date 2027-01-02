import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "course-schedule-helper",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-26",
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/courses-*.json", "/teacher-reviews.json"],
    },
    env: {
      ASSETS: bindings.assets(),
      DATASET_BUCKET: bindings.r2({ name: "course-schedule-assets" }),
      SYNC_KV: bindings.kv({ id: "1fd90c8da49a420cb27dff449f045a48" }),
      SYNC_READ_LIMITER: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 180, period: 60 },
      }),
      SYNC_WRITE_KEY_LIMITER: bindings.rateLimit({
        namespace: "1002",
        simple: { limit: 15, period: 60 },
      }),
      SYNC_WRITE_IP_LIMITER: bindings.rateLimit({
        namespace: "1003",
        simple: { limit: 120, period: 60 },
      }),
      FEEDBACK_IP_LIMITER: bindings.rateLimit({
        namespace: "1004",
        simple: { limit: 6, period: 60 },
      }),
    },
    domains: ["pick.sein.moe"],
  },
});

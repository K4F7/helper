import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'course-schedule-helper',
    compatibilityDate: '2026-12-24',
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: 'single-page-application',
    },
    domains: ['pick.sein.moe'],
  },
});

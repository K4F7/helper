# AGENTS.md

## Rule Contract & Single Source of Truth

- Read `docs/rules-262.md` before changing any filtering/classification/swapping logic under `src/domain/`, updating `src/domain/semesterConfig.ts`, editing `ⓘ` guidance copy in `TopBar.tsx` / `CourseCatalog.tsx`, or onboarding a new semester's schedule and notice.
- Keep semester-varying numbers, dates, freshman codes, and Attachment 5 equivalence pairs in `src/domain/semesterConfig.ts`; consume them from there rather than hardcoding literals across components or domain modules.
- Use `zod/mini` (enforced via Biome `style.noRestrictedImports`) rather than classic `zod` / `zod/v4` when defining or editing schemas.
- Never commit raw school `.xls`/`.xlsx`/`.csv` files.

## Verification Gate

Every code or rule change is complete only when all checks pass:

```bash
pnpm test && pnpm exec biome check . && pnpm run build
```

`pnpm test` includes real-dataset invariant tests (`tests/datasetInvariants.test.ts`) whenever `public/courses-262.json` is present.

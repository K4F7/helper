import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { workflowCandidates } from "@/domain/candidates";
import {
  FRESHMAN_NATIONAL_SECURITY_CODES,
  FRESHMAN_PRESET_PE_CODE,
  isCrossMajorMinorRequiredRow,
  isExternalOnlineCode,
  isMinorTextRow,
  isSchoolMoocCode,
} from "@/domain/classification";
import {
  collectPhantomClassMap,
  phantomDashZeroBase,
  rowMatchesClassQuery,
} from "@/domain/classMatch";
import { classifyClassCohort } from "@/domain/cohortPolicy";
import { norm } from "@/domain/format";
import { crossCampusWarnings } from "@/domain/risks";
import {
  applyLoadClass,
  applySelectKey,
  buildIndexedDataset,
  createDefaultState,
  EMPTY_FILTERS,
  inferMoocRowCampus,
  primaryCampusForState,
  selectedRows,
  selectedStats,
} from "@/domain/selector";
import type {
  CandidateItem,
  CourseDataset,
  IndexedDataset,
  UserState,
} from "@/domain/types";

const REAL_DATASET_PATH = resolve(process.cwd(), "public/courses-262.json");
const hasRealDataset = existsSync(REAL_DATASET_PATH);

const VALID_CAMPUSES = new Set(["蛟桥校区", "麦庐校区", "枫林校区"]);

const EXPECTED_ROUND2_SECTIONS_BY_CAMPUS: Readonly<Record<string, number>> = {
  蛟桥校区: 248,
  麦庐校区: 210,
  枫林校区: 53,
};

/**
 * Exhaustive whitelist of known `课程类别` values in 262 pre-arrangement schedule (`附件4`).
 * Any brand-new category in a future semester's Excel will immediately fail this gate with
 * sample course diagnostics instead of silently falling through to `round2`.
 */
const KNOWN_COURSE_CATEGORIES: ReadonlySet<string> = new Set([
  "公共课/任选课",
  "2022公共课/劳育/必修课",
  "2022专业课/专业必修课/必修课",
  "2024公共课/体育/必修课",
  "2024公共课/军事理论/必修课",
  "2024公共课/公共外语课/必修课",
  "2024公共课/公共外语课/选修课",
  "2024公共课/公共数智素养课/必修课",
  "2024公共课/公共数学课/必修课",
  "2024公共课/思想政治理论课/必修课",
  "2024专业教育课/专业必修课/必修课",
  "2024专业教育课/专业必修课/选修课",
  "2024专业教育课/专业方向课/选修课",
  "2024专业教育课/专业方向课/产教融合课",
  "2024专业教育课/专业限选课/限选课",
  "2024专业教育课/专业限选课/选修课",
  "2024专业教育课/学科基础课/必修课",
  "2024专业教育课/学科开放课/选修课",
  "2024通识教育课/创新、创意与创业/必修课",
  "2024通识教育课/历史、政治与社会/必修课",
  "2024通识教育课/哲学、思维与语言/必修课",
  "2024实践教育课/劳动教育/必修课",
  "2024实践教育课/就业指导/必修课",
  "2024实践教育课/感知中国/必修课",
  "2024实践教育课/集中实习/必修课",
  "2026专业核心基础/公共课/公共外语课/必修课",
  "2026专业核心基础/公共课/公共数智素养课/必修课",
  "2026专业核心基础/公共课/公共数学课/必修课",
  "2026专业核心基础/公共课/思想政治课/必修课",
  "2026专业核心基础/专业课/专业必修课/必修课",
  "2026专业核心基础/专业课/专业限选课/限选课",
  "2026专业核心基础/专业课/学科基础课/必修课",
  "2026专业核心基础/专业课/跨学科交叉课/必修课",
  "2026综合素养拓展/公共课/体育课/必修课",
  "2026综合素养拓展/公共课/劳育/必修课",
  "2026综合素养拓展/公共课/国家安全教育/必修课",
  "2026综合素养拓展/公共课/国家安全教育/选修课",
  "2026综合素养拓展/公共课/心理健康教育/必修课",
  "2026综合素养拓展/专业课/专业选修课/选修课",
  "2026综合素养拓展/专业课/集中实习/必修课",
  "通识课程/模块一:国情教育与公民素养/必修课",
  "通识课程/模块三:语言与文化沟通/必修课",
  "通识课程/模块四:数学与科技/必修课",
  "通识课程/模块五:经济管理与社会可持续发展/必修课",
  "通识课程/模块六:艺术与体育/必修课",
]);

function loadRealDataset(): IndexedDataset {
  const raw = JSON.parse(
    readFileSync(REAL_DATASET_PATH, "utf-8")
  ) as CourseDataset;

  return buildIndexedDataset(raw);
}

function stateForClass(dataset: IndexedDataset, className: string): UserState {
  return applyLoadClass(dataset, createDefaultState(), className, false);
}

function countUniqueSectionPairs(
  dataset: IndexedDataset,
  items: readonly CandidateItem[]
): number {
  const seen = new Set<string>();

  for (const item of items) {
    for (const s of item.sessions) {
      const offer = dataset.offerMap.get(s.offerKey);

      if (offer) {
        seen.add(`${offer.code}-${offer.rows[0]?.classCode ?? ""}`);
      }
    }
  }

  return seen.size;
}

describe.skipIf(!hasRealDataset)(
  "whole-university exhaustive 262 dataset audit",
  () => {
    const dataset = hasRealDataset
      ? loadRealDataset()
      : buildIndexedDataset({
          blocks: [],
          classes: [],
          schedule: [],
          generalCourses: [],
        });

    it("1. all 5,728+ schedule rows pass weeks expansion and exhaustive category whitelist integrity", () => {
      expect(dataset.schedule.length).toBeGreaterThanOrEqual(5728);

      const brokenWeeks: string[] = [];
      const unknownCategories = new Map<string, string>();

      for (const row of dataset.schedule) {
        if (String(row.weeksRaw || "").trim() && row.weeks.length === 0) {
          brokenWeeks.push(
            `#${row.id} [${row.code}]${row.name} weeksRaw="${row.weeksRaw}"`
          );
        }

        const cat = String(row.category || "").trim();

        if (!KNOWN_COURSE_CATEGORIES.has(cat) && !unknownCategories.has(cat)) {
          unknownCategories.set(cat, `[${row.code}]${row.name}`);
        }
      }

      expect(brokenWeeks).toEqual([]);
      expect(
        [...unknownCategories.entries()].map(
          ([cat, sample]) => `${cat} (e.g. ${sample})`
        ),
        "Unrecognized 课程类别 detected; classify explicitly in src/domain/classification.ts before whitelisting"
      ).toEqual([]);

      // Ensure JWC 考核方式 (考试/考查) enrichment is preserved across >= 5,728 offerings
      const offeringsWithExam = dataset.offerings.filter(
        (o) => o.exam === "考试" || o.exam === "考查"
      );

      expect(offeringsWithExam.length).toBeGreaterThanOrEqual(5728);
    });

    it("2. all 663 classes have 0 phantom -0/-digit leakage and 100% resolve to one of the 3 valid campuses", () => {
      expect(dataset.classes.length).toBeGreaterThanOrEqual(660);

      const phantomMap = collectPhantomClassMap(
        dataset.schedule,
        dataset.raw.classes.map((c) => c.name)
      );

      const leakedPhantoms = dataset.classes
        .map((c) => c.name)
        .filter(
          (name) =>
            phantomDashZeroBase(name) !== null || phantomMap.has(norm(name))
        );

      expect(leakedPhantoms).toEqual([]);

      const invalidCampusClasses: string[] = [];

      for (const cls of dataset.classes) {
        const state = stateForClass(dataset, cls.name);
        const campus = primaryCampusForState(dataset, state);

        if (!VALID_CAMPUSES.has(campus)) {
          invalidCampusClasses.push(`${cls.name} -> "${campus}"`);
        }
      }

      expect(invalidCampusClasses).toEqual([]);
    }, 15_000);

    it("3. all 663 classes have 0 minor leakage and strictly satisfy cohort & campus invariants", () => {
      // Precompute minor offerKeys once across the dataset for O(1) per-offer check
      const minorOfferKeys = new Set<string>();

      for (const offer of dataset.offerings) {
        if (
          offer.rows.some(
            (r) => isMinorTextRow(r) || isCrossMajorMinorRequiredRow(r)
          )
        ) {
          minorOfferKeys.add(offer.offerKey);
        }
      }

      const violations: string[] = [];

      for (const cls of dataset.classes) {
        const state = stateForClass(dataset, cls.name);
        const cohort = classifyClassCohort(cls.name);
        const campus = primaryCampusForState(dataset, state);

        const r1 = workflowCandidates(
          dataset,
          state,
          "round1",
          "",
          EMPTY_FILTERS,
          false
        );

        const r2 = workflowCandidates(
          dataset,
          state,
          "round2",
          "",
          EMPTY_FILTERS,
          false
        );

        const online = workflowCandidates(
          dataset,
          state,
          "online",
          "",
          EMPTY_FILTERS,
          false
        );

        // 3a. Zero minor leakage across lockedKeys, round1, round2, online
        for (const key of state.lockedKeys) {
          if (minorOfferKeys.has(key)) {
            violations.push(`${cls.name}: minor key in lockedKeys (${key})`);
          }
        }

        for (const [tabName, list] of [
          ["round1", r1],
          ["round2", r2],
          ["online", online],
        ] as const) {
          for (const item of list) {
            for (const s of item.sessions) {
              if (minorOfferKeys.has(s.offerKey)) {
                violations.push(
                  `${cls.name}: minor session in ${tabName} (${s.offerKey})`
                );
              }
            }
          }
        }

        // 3b. Credit limit never starts below locked presets (+ mandatory 1cr freshman国安)
        const lockedCr = selectedStats(dataset, state).lockedCredits;

        const requiredFloor =
          cohort === "regular_freshman" ? lockedCr + 1 : lockedCr;

        if (state.creditLimit < requiredFloor) {
          violations.push(
            `${cls.name}: creditLimit ${state.creditLimit} < requiredFloor ${requiredFloor}`
          );
        }

        // 3c. Cohort-specific invariants
        if (cohort === "regular_freshman") {
          for (const key of state.lockedKeys) {
            if (dataset.offerMap.get(key)?.code === FRESHMAN_PRESET_PE_CODE) {
              violations.push(
                `${cls.name}: preset 体育2 leaked into lockedKeys`
              );
            }
          }

          const invalidR1 = r1.filter(
            (c) =>
              !FRESHMAN_NATIONAL_SECURITY_CODES.has(c.code) ||
              c.code === FRESHMAN_PRESET_PE_CODE
          );

          if (invalidR1.length > 0 || r1.length === 0 || r1.length > 2) {
            violations.push(
              `${cls.name}: freshman round1 expected only national security courses, got [${r1.map((c) => c.code).join(",")}]`
            );
          }

          if (r2.length !== 0 || online.length !== 0) {
            violations.push(
              `${cls.name}: freshman expected empty round2/online, got r2=${r2.length}, online=${online.length}`
            );
          }

          // Selecting online national security (1002300011) must never trigger false cross-campus warnings
          const onlineNs = r1.find((c) => c.code === "1002300011")?.sessions[0];

          if (onlineNs) {
            const picked = applySelectKey(
              dataset,
              state,
              onlineNs.offerKey,
              onlineNs.rowId,
              false
            );

            const cw = crossCampusWarnings(selectedRows(dataset, picked));

            if (cw.length > 0) {
              violations.push(
                `${cls.name}: false cross-campus warning on 1002300011 (${cw[0]})`
              );
            }
          }
        } else if (cohort === "yuke") {
          const stats = selectedStats(dataset, state);

          if (stats.lockedCredits !== 35) {
            violations.push(
              `${cls.name}: yuke expected 35 lockedCredits, got ${stats.lockedCredits}`
            );
          }

          if (r1.length !== 0 || r2.length !== 0 || online.length !== 0) {
            violations.push(
              `${cls.name}: yuke expected empty r1/r2/online, got ${r1.length}/${r2.length}/${online.length}`
            );
          }
        } else {
          // regular_undergrad | zhuanshengben | international
          const expectedR2 = EXPECTED_ROUND2_SECTIONS_BY_CAMPUS[campus];
          const actualR2 = countUniqueSectionPairs(dataset, r2);

          if (actualR2 !== expectedR2) {
            violations.push(
              `${cls.name} (${campus}): round2 sections expected ${expectedR2}, got ${actualR2}`
            );
          }

          for (const item of r2) {
            for (const s of item.sessions) {
              if (s.campus && s.campus !== campus) {
                violations.push(
                  `${cls.name} (${campus}): cross-campus round2 session ${s.offerKey} (${s.campus})`
                );
              }
            }
          }

          const extCourses = online.filter((c) => isExternalOnlineCode(c.code));

          if (extCourses.length !== 135) {
            violations.push(
              `${cls.name}: expected 135 external 16* courses, got ${extCourses.length}`
            );
          }

          const moocCourses = online.filter((c) => isSchoolMoocCode(c.code));

          if (campus === "蛟桥校区" || campus === "麦庐校区") {
            if (moocCourses.length !== 26) {
              violations.push(
                `${cls.name} (${campus}): expected 26 school 15* MOOCs, got ${moocCourses.length}`
              );
            }
          } else if (campus === "枫林校区") {
            if (moocCourses.length < 22) {
              violations.push(
                `${cls.name} (枫林校区): expected >= 22 school 15* MOOCs, got ${moocCourses.length}`
              );
            }

            // Every MOOC above the 22 campus-inferred baseline must explicitly list this class
            let inferredCount = 0;

            for (const item of moocCourses) {
              const explicitlyListed = item.sessions.some((s) => {
                const offer = dataset.offerMap.get(s.offerKey);

                return (
                  offer?.rows.some((r) => rowMatchesClassQuery(r, cls.name)) ??
                  false
                );
              });

              const campusMatched = item.sessions.every((s) => {
                const offer = dataset.offerMap.get(s.offerKey);
                const row = offer?.rows[0];

                if (!row) {
                  return false;
                }

                if (rowMatchesClassQuery(row, cls.name)) {
                  return true;
                }

                return inferMoocRowCampus(dataset, row) === "枫林校区";
              });

              if (!campusMatched) {
                violations.push(
                  `${cls.name} (枫林校区): mismatched MOOC campus on ${item.code}`
                );
              }

              if (!explicitlyListed) {
                inferredCount += 1;
              }
            }

            if (moocCourses.length > 22 && inferredCount > 22) {
              violations.push(
                `${cls.name} (枫林校区): unexpected non-explicit MOOC count ${inferredCount}`
              );
            }
          }
        }
      }

      expect(violations).toEqual([]);
    }, 30_000);
  }
);

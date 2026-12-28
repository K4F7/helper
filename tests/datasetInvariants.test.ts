import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  isCrossScopeSelectedOffering,
  retakeCandidates,
  workflowCandidates,
} from "@/domain/candidates";
import {
  GENERAL_MODULE_OPTIONS,
  isExternalOnlineCode,
  isMinorTextRow,
  isSchoolMoocCode,
} from "@/domain/classification";
import { rowMatchesClassQuery } from "@/domain/classMatch";
import { computeCreditDimensionLedger } from "@/domain/creditDimensions";
import {
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  findPairedAdminCourse,
} from "@/domain/pairing";
import { conflictWarnings } from "@/domain/risks";
import { buildSelectionSummary } from "@/domain/selectionSummary";
import {
  applyLoadClass,
  applyRemoveKey,
  applySelectKey,
  buildIndexedDataset,
  createDefaultState,
  EMPTY_FILTERS,
  findSessionConflicts,
  inferMoocRowCampus,
  isFreshmanRegularUndergradClass,
  primaryCampusForState,
  pruneStaleMajorElectiveSelections,
  selectedRows,
  selectedStats,
} from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { CourseDataset, IndexedDataset, UserState } from "@/domain/types";

const REAL_DATASET_PATH = resolve(process.cwd(), "public/courses-262.json");
const hasRealDataset = existsSync(REAL_DATASET_PATH);

function loadRealDataset(): IndexedDataset {
  const raw = JSON.parse(
    readFileSync(REAL_DATASET_PATH, "utf-8")
  ) as CourseDataset;

  return buildIndexedDataset(raw);
}

function stateForClass(dataset: IndexedDataset, className: string): UserState {
  return applyLoadClass(dataset, createDefaultState(), className, false);
}

describe.skipIf(!hasRealDataset)("real 262 dataset invariants", () => {
  const dataset = hasRealDataset
    ? loadRealDataset()
    : buildIndexedDataset({
        blocks: [],
        classes: [],
        schedule: [],
        generalCourses: [],
      });

  describe("1. 全年级覆盖（26级大一 / 25级大二 / 24级大三 / 23级大四）", () => {
    it("26级大一（会计学261、软件工程(VR与AI技术)261）：国安二选一互斥同屏，隐藏体育2", () => {
      for (const cls of ["会计学261", "软件工程(VR与AI技术)261"]) {
        const state = stateForClass(dataset, cls);
        const r1 = workflowCandidates(dataset, state, "round1", "");
        const codes = r1.map((c) => c.code);

        expect(codes).toContain(
          SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode
        );
        expect(codes).toContain(
          SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode
        );
        expect(codes).not.toContain(SEMESTER_CONFIG.freshman.presetPeCode);

        const offline = r1.find(
          (c) => c.code === SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode
        );

        const online = r1.find(
          (c) => c.code === SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode
        );

        expect(offline?.sessions.length).toBeGreaterThan(0);
        expect(online?.sessions.length).toBeGreaterThan(0);

        const offlineKey = offline?.sessions[0]?.offerKey ?? "";
        const onlineKey = online?.sessions[0]?.offerKey ?? "";
        const afterOnline = applySelectKey(dataset, state, onlineKey);

        expect(afterOnline.selectedKeys).toContain(onlineKey);

        const afterOffline = applySelectKey(dataset, afterOnline, offlineKey);

        expect(afterOffline.selectedKeys).toContain(offlineKey);
        expect(afterOffline.selectedKeys).not.toContain(onlineKey);
      }
    });

    it("25级大二（软件工程257、会计学251）：第一轮严格按本班合班信息，开捡漏仅增量同专业外班，第二轮/网课0误杀", () => {
      for (const cls of ["软件工程257", "会计学251"]) {
        const state = stateForClass(dataset, cls);

        expect(state.lockedKeys.length).toBeGreaterThan(0);

        const mainCampus = primaryCampusForState(dataset, state);

        expect(mainCampus).toBeTruthy();

        // Round 1 without overflow: 100% of rows must explicitly include currentClass in 合班信息
        const r1Strict = workflowCandidates(
          dataset,
          state,
          "round1",
          "",
          EMPTY_FILTERS,
          false
        );

        expect(r1Strict.length).toBeGreaterThan(0);

        for (const item of r1Strict) {
          for (const s of item.sessions) {
            expect(s.isOverflow).toBeFalsy();

            const offer = dataset.offerMap.get(s.offerKey);

            expect(offer).toBeDefined();

            const matched = offer?.rows.some((r) =>
              rowMatchesClassQuery(r, cls)
            );

            expect(matched).toBe(true);
          }
        }

        // Round 1 with overflow: only adds same-grade same-major sibling sections marked isOverflow
        const r1Overflow = workflowCandidates(
          dataset,
          state,
          "round1",
          "",
          EMPTY_FILTERS,
          true
        );

        const overflowSessions = r1Overflow.flatMap((c) =>
          c.sessions.filter((s) => s.isOverflow)
        );

        expect(overflowSessions.length).toBeGreaterThan(0);

        for (const s of overflowSessions) {
          const offer = dataset.offerMap.get(s.offerKey);

          const matchedOwn = offer?.rows.some((r) =>
            rowMatchesClassQuery(r, cls)
          );

          expect(matchedOwn).toBe(false);
        }

        // Round 2: same-campus offline 公共课/任选课 covers all 4 general-ed modules
        const r2 = workflowCandidates(dataset, state, "round2", "");

        expect(r2.length).toBeGreaterThan(20);

        for (const mod of GENERAL_MODULE_OPTIONS) {
          expect(
            r2.filter((c) => c.block === mod.block).length
          ).toBeGreaterThan(0);
        }

        for (const item of r2) {
          for (const s of item.sessions) {
            if (s.campus) {
              expect(s.campus).toBe(mainCampus);
            }
          }
        }

        // Online: all 26 15* school MOOCs present with matching campus section + all 16* present
        const online = workflowCandidates(dataset, state, "online", "");
        const moocs = online.filter((c) => isSchoolMoocCode(c.code));
        const ext = online.filter((c) => isExternalOnlineCode(c.code));

        expect(moocs.length).toBe(26);
        expect(ext.length).toBeGreaterThan(100);

        for (const m of moocs) {
          for (const s of m.sessions) {
            const offer = dataset.offerMap.get(s.offerKey);

            const inferred = offer?.rows[0]
              ? inferMoocRowCampus(dataset, offer.rows[0])
              : "";

            if (inferred) {
              expect(inferred).toBe(mainCampus);
            }
          }
        }
      }
    });

    it("24级大三 & 23级大四：漏标法学辅修不混入非法学主修，法学本专业不受误伤，大四扩分生效", () => {
      // 非法学 24 级不混入 4 条漏标周末法学辅修课
      const soft241 = stateForClass(dataset, "软件工程241");
      const soft241R1 = workflowCandidates(dataset, soft241, "round1", "");
      const lawMinorCodes = new Set(["1005301123", "1005301623", "1005301653"]);

      expect(soft241R1.some((c) => lawMinorCodes.has(c.code))).toBe(false);

      // 法学 24 级自身正常可见本专业课程
      const law241 = stateForClass(dataset, "法学241");

      expect(law241.lockedKeys.length).toBeGreaterThan(0);

      // 23 级大四支持调高 creditLimit 扩学分
      const mkt231Base = stateForClass(dataset, "市场营销(数字营销)231");
      const mkt231Expanded: UserState = { ...mkt231Base, creditLimit: 32 };
      const stats = selectedStats(dataset, mkt231Expanded);

      expect(stats.credits).toBeLessThanOrEqual(mkt231Expanded.creditLimit);
    });
  });

  describe("2. 转专业场景（扩学分 + 跨年级补修低年级专业必修课）", () => {
    it("允许跨年级补修且不被 pruneStaleMajorElectiveSelections 误清理", () => {
      let state = stateForClass(dataset, "软件工程257");
      state = { ...state, creditLimit: 32 };
      const baseCredits = selectedStats(dataset, state).credits;

      // 跨年级搜索并选入 26 级专业/数学基础必修课
      const hits = retakeCandidates(dataset, state, "1004703434");

      const mailuSession = hits[0]?.sessions.find(
        (s) => s.campus === "麦庐校区"
      );

      expect(mailuSession).toBeDefined();

      const afterAdd = applySelectKey(
        dataset,
        state,
        mailuSession?.offerKey ?? "",
        undefined,
        true
      );

      expect(afterAdd.selectedKeys).toContain(mailuSession?.offerKey);
      expect(selectedStats(dataset, afterAdd).credits).toBe(
        baseCredits + (hits[0]?.credit ?? 0)
      );

      // pruneStaleMajorElectiveSelections 仅清非本班专业选修，不误清跨年级必修补修
      const afterPrune = pruneStaleMajorElectiveSelections(dataset, afterAdd);

      expect(afterPrune.selectedKeys).toContain(mailuSession?.offerKey);
    });
  });

  describe("3. 重修场景（软件工程257 跨年级插班重修 26 级麦庐《微积分II》）", () => {
    it("可搜到麦庐班次、计入 26 分上限、识别跨作用域、检测时间冲突并触发附件5等价互斥", () => {
      const state = stateForClass(dataset, "软件工程257");
      const mainCampus = primaryCampusForState(dataset, state);
      const baseCredits = selectedStats(dataset, state).credits;

      const hits = retakeCandidates(dataset, state, "微积分II");
      const calcOffline = hits.find((c) => c.code === "1004703434");

      expect(calcOffline).toBeDefined();

      const mailuSessions =
        calcOffline?.sessions.filter((s) => s.campus === mainCampus) ?? [];

      expect(mailuSessions.length).toBeGreaterThan(0);

      // 选一个麦庐班次
      const picked = mailuSessions[0];

      const afterPick = applySelectKey(
        dataset,
        state,
        picked.offerKey,
        undefined,
        true
      );

      expect(selectedStats(dataset, afterPick).credits).toBe(baseCredits + 4);

      const pickedOffer = dataset.offerMap.get(picked.offerKey);

      expect(pickedOffer).toBeDefined();

      if (pickedOffer) {
        expect(
          isCrossScopeSelectedOffering(dataset, afterPick, pickedOffer)
        ).toBe(true);
      }

      // 若挑到与行政预选时间冲突的班次，conflictWarnings 必须能检出
      const lockedRows = selectedRows(dataset, state);

      const conflictingSession = mailuSessions.find((s) =>
        lockedRows.some(
          (r) =>
            r.weekday === s.weekday &&
            Math.max(r.start, s.start) <= Math.min(r.end, s.end)
        )
      );

      if (conflictingSession) {
        const conflictedState = applySelectKey(
          dataset,
          state,
          conflictingSession.offerKey,
          undefined,
          true
        );

        expect(
          conflictWarnings(selectedRows(dataset, conflictedState)).length
        ).toBeGreaterThan(0);
      }

      // 附件5：1004703434 微积分II ↔ 1504704354 微积分II（MOOC）必须在等价互斥清单内
      const hasPair = SEMESTER_CONFIG.equivalentCoursePairs.some(
        ([a, b]) =>
          (a === "1004703434" && b === "1504704354") ||
          (b === "1004703434" && a === "1504704354")
      );

      expect(hasPair).toBe(true);
    });
  });

  describe("4. 退课换班与配套实践课联动（软件工程257《需求工程》↔《需求工程建模实践》）", () => {
    it("支持解锁换班、只退未补告警、配套实践课同班联动及一键恢复原班", () => {
      const state = stateForClass(dataset, "软件工程257");

      const reqOfferKey = state.lockedKeys.find(
        (k) => dataset.offerMap.get(k)?.code === "1005404152"
      );

      const pracOfferKey = state.lockedKeys.find(
        (k) => dataset.offerMap.get(k)?.code === "1005406662"
      );

      expect(reqOfferKey).toBeTruthy();
      expect(pracOfferKey).toBeTruthy();

      const reqPreset = dataset.offerMap.get(reqOfferKey ?? "");

      expect(reqPreset).toBeDefined();

      if (!reqPreset) {
        return;
      }

      // 找到另一位同校区老师的《需求工程》班次
      const altReqOffer = dataset.offerings.find(
        (o) =>
          o.code === "1005404152" &&
          o.offerKey !== reqPreset.offerKey &&
          o.rows.some((r) => r.campus === "麦庐校区")
      );

      expect(altReqOffer).toBeDefined();

      if (!altReqOffer) {
        return;
      }

      // 1) 解锁并退掉原班 → 触发 droppedAdmin 告警
      const unlocked: UserState = {
        ...state,
        lockedKeys: state.lockedKeys.filter((k) => k !== reqPreset.offerKey),
      };

      const dropped = applyRemoveKey(dataset, unlocked, reqPreset.offerKey);
      const droppedSummary = buildSelectionSummary(dataset, dropped);

      expect(droppedSummary.droppedAdmin.map((d) => d.code)).toContain(
        "1005404152"
      );

      // 2) 选入新班 → 生成 swappedAdmin 摘要，且能识别配套《需求工程建模实践》目标班次
      const swapped = applySelectKey(dataset, unlocked, altReqOffer.offerKey);
      const swappedSummary = buildSelectionSummary(dataset, swapped);

      expect(swappedSummary.swappedAdmin.map((s) => s.code)).toContain(
        "1005404152"
      );

      const paired = findPairedAdminCourse(
        dataset,
        swapped,
        reqPreset,
        altReqOffer
      );

      expect(paired).not.toBeNull();
      expect(paired?.partnerPreset.code).toBe("1005406662");
      expect(paired?.matchedOffering).not.toBeNull();

      // 3) 一键联动切换配套实践课 → isMatched 变为 true
      const synced = applySelectAdminPartner(
        dataset,
        swapped,
        paired?.matchedOffering?.offerKey ?? ""
      );

      const pairedAfterSync = findPairedAdminCourse(
        dataset,
        synced,
        reqPreset,
        altReqOffer
      );

      expect(pairedAfterSync?.isMatched).toBe(true);

      // 4) 恢复原班 → 重新进入 lockedKeys 且恢复为原预设班次
      const restoredReq = applyRestoreAdminPreset(
        dataset,
        synced,
        reqPreset.offerKey
      );

      const restoredBoth = applyRestoreAdminPreset(
        dataset,
        restoredReq,
        pracOfferKey ?? ""
      );

      expect(restoredBoth.lockedKeys).toContain(reqPreset.offerKey);
      expect(restoredBoth.lockedKeys).toContain(pracOfferKey);
      expect(restoredBoth.selectedKeys).toContain(reqPreset.offerKey);
      expect(restoredBoth.selectedKeys).toContain(pracOfferKey);
    });
  });

  describe("5. 特殊班型、三校区隔离与周次/多时段冲突边界", () => {
    it("26级专升本与预科261不被误判为大一普通本科，专升本正常走两轮选课", () => {
      expect(isFreshmanRegularUndergradClass("会计学261")).toBe(true);
      expect(isFreshmanRegularUndergradClass("26工商管理(VR管理)UC1班")).toBe(
        false
      );
      expect(isFreshmanRegularUndergradClass("26应用统计学S1班")).toBe(false);
      expect(isFreshmanRegularUndergradClass("预科261")).toBe(false);

      const ucState = stateForClass(dataset, "26工商管理(VR管理)UC1班");
      const ucR1 = workflowCandidates(dataset, ucState, "round1", "");
      const ucR2 = workflowCandidates(dataset, ucState, "round2", "");

      expect(ucR1.length).toBeGreaterThan(0);
      expect(ucR2.length).toBeGreaterThan(0);

      const yukeState = stateForClass(dataset, "预科261");

      expect(yukeState.lockedKeys.length).toBeGreaterThan(0);
    });

    it("无年级数字后缀双学士班、中外合作/国际会计班专业隔离、枫林校区隔离均准确", () => {
      // 无年级后缀双学士班
      const dualState = stateForClass(dataset, "法学(法学和金融学双学士学位)");
      const dualR1 = workflowCandidates(dataset, dualState, "round1", "");

      expect(dualState.lockedKeys.length + dualR1.length).toBeGreaterThan(0);

      // 中外合作办学 / 国际会计专业名隔离：开捡漏也不串普通班
      const intlState = stateForClass(dataset, "会计学(国际会计)241-0");

      const intlOverflow = workflowCandidates(
        dataset,
        intlState,
        "round1",
        "",
        EMPTY_FILTERS,
        true
      );

      for (const item of intlOverflow) {
        for (const s of item.sessions.filter((x) => x.isOverflow)) {
          const offer = dataset.offerMap.get(s.offerKey);
          const rawAdmin = offer?.rows.map((r) => r.adminClass).join(",") ?? "";

          expect(rawAdmin).toContain("会计学(国际会计)");
        }
      }

      // 枫林校区（软件工程(VR软件开发)251）：公选与 15* 校级慕课仅保留枫林校区
      const fenglinState = stateForClass(dataset, "软件工程(VR软件开发)251");

      expect(primaryCampusForState(dataset, fenglinState)).toBe("枫林校区");

      const flR2 = workflowCandidates(dataset, fenglinState, "round2", "");

      for (const item of flR2) {
        for (const s of item.sessions) {
          if (s.campus) {
            expect(s.campus).toBe("枫林校区");
          }
        }
      }

      const flMoocs = workflowCandidates(
        dataset,
        fenglinState,
        "online",
        ""
      ).filter((c) => isSchoolMoocCode(c.code));

      expect(flMoocs.length).toBeGreaterThanOrEqual(22);

      for (const m of flMoocs) {
        for (const s of m.sessions) {
          const offer = dataset.offerMap.get(s.offerKey);
          const row = offer?.rows[0];

          if (!row) {
            continue;
          }

          const explicit = rowMatchesClassQuery(row, "软件工程(VR软件开发)251");
          const inferred = inferMoocRowCampus(dataset, row);

          if (!explicit && inferred) {
            expect(inferred).toBe("枫林校区");
          }
        }
      }
    });

    it("1-8周与9-16周同节次错峰不误报撞课，一周多时段课程（J2EE）双段均可检出冲突", () => {
      // 1-8周 vs 9-16周 同星期同节次无重叠周 → 不冲突
      const firstHalf = dataset.schedule.find(
        (r) => r.weekday > 0 && r.weeks.length > 0 && Math.max(...r.weeks) <= 8
      );

      const secondHalf =
        firstHalf &&
        dataset.schedule.find(
          (r) =>
            r.offerKey !== firstHalf.offerKey &&
            r.weekday === firstHalf.weekday &&
            Math.max(r.start, firstHalf.start) <=
              Math.min(r.end, firstHalf.end) &&
            r.weeks.length > 0 &&
            Math.min(...r.weeks) >= 9
        );

      if (firstHalf && secondHalf) {
        expect(conflictWarnings([firstHalf, secondHalf])).toEqual([]);
      }

      // 一周多时段课程（软件工程257 《J2EE程序设计》：周一 8-9 + 周三 3-4）
      const state = stateForClass(dataset, "软件工程257");
      const r1 = workflowCandidates(dataset, state, "round1", "J2EE");
      const j2ee = r1.find((c) => c.code === "1005400504");

      expect(j2ee).toBeDefined();
      expect(j2ee?.sessions.length).toBe(2);

      const afterJ2ee = applySelectKey(
        dataset,
        state,
        j2ee?.sessions[0]?.offerKey ?? ""
      );

      const picked = selectedRows(dataset, afterJ2ee);
      const j2eeRows = picked.filter((r) => r.code === "1005400504");

      expect(j2eeRows.length).toBe(2);

      // 分别构造与两段碰撞的候选 session，必须都能检出《J2EE程序设计》冲突
      for (const seg of j2eeRows) {
        const conflicts = findSessionConflicts(picked, [
          {
            rowId: "probe",
            offerKey: "probe",
            teacher: "测试",
            campus: "麦庐校区",
            option: "",
            weeks: "1-16",
            weekNumbers: [1, 2, 3, 4],
            period: seg.periodRaw,
            place: "",
            weekday: seg.weekday,
            start: seg.start,
            end: seg.end,
          },
        ]);

        expect(conflicts).toContain("J2EE程序设计");
      }
    });
  });

  describe("6. 辅修选课（常规 Tab 0 泄漏 + 重修/跨专业/辅修可搜可选入表并检测周末冲突）", () => {
    it("软件工程253 常规 Tab 屏蔽辅修班，主动搜索选入财务管理辅修班后正常入表、计学分与检出周日冲突", () => {
      const state = stateForClass(dataset, "软件工程253");
      const baseCredits = selectedStats(dataset, state).credits;

      // 1) 常规 Tab（行政预选 / 培养方案课 / 通识选修课 / 网课）0 辅修班泄漏
      for (const key of state.lockedKeys) {
        const offer = dataset.offerMap.get(key);

        expect(offer?.rows.some((r) => isMinorTextRow(r))).toBe(false);
      }

      for (const tab of ["round1", "round2", "online"] as const) {
        const items = workflowCandidates(dataset, state, tab, "");

        for (const item of items) {
          for (const s of item.sessions) {
            const offer = dataset.offerMap.get(s.offerKey);

            expect(offer?.rows.some((r) => isMinorTextRow(r))).toBe(false);
          }
        }
      }

      // 2) 重修 / 跨专业 / 辅修搜索可命中麦庐校区 [1004000774] 财务管理 吴娜 辅修班（v4 调至周日 6-9 节）
      const hits = retakeCandidates(dataset, state, "财务管理");
      const fin = hits.find((c) => c.code === "1004000774");

      expect(fin).toBeDefined();

      const minorSession = fin?.sessions.find(
        (s) =>
          s.campus === "麦庐校区" &&
          s.teacher === "吴娜" &&
          s.option === "辅修班"
      );

      expect(minorSession).toBeDefined();
      expect(minorSession?.weekday).toBe(7);

      // 3) 主动选入后正常入表、计学分、不被 pruneStaleMajorElectiveSelections 误清
      const minorKey = minorSession?.offerKey ?? "";

      const withMinor = applySelectKey(
        dataset,
        state,
        minorKey,
        minorSession?.rowId,
        true
      );

      const pickedRows = selectedRows(dataset, withMinor);
      const minorPickedRow = pickedRows.find((r) => r.offerKey === minorKey);

      expect(minorPickedRow).toBeDefined();
      expect(minorPickedRow?.weekday).toBe(7);
      expect(selectedStats(dataset, withMinor).credits).toBe(
        baseCredits + (fin?.credit ?? 0)
      );
      expect(
        pruneStaleMajorElectiveSelections(dataset, withMinor).selectedKeys
      ).toContain(minorKey);

      // 4) 与另一门周日同时段课程碰撞时，conflictWarnings 正常检出冲突
      const sunCollide = dataset.schedule.find(
        (r) =>
          r.offerKey !== minorKey &&
          r.weekday === 7 &&
          minorPickedRow &&
          Math.max(r.start, minorPickedRow.start) <=
            Math.min(r.end, minorPickedRow.end) &&
          r.weeks.some((w) => minorPickedRow.weeks.includes(w))
      );

      expect(sunCollide).toBeDefined();

      if (sunCollide) {
        const withConflict = applySelectKey(
          dataset,
          withMinor,
          sunCollide.offerKey,
          sunCollide.id,
          true
        );

        const warns = conflictWarnings(selectedRows(dataset, withConflict));

        expect(warns.some((w) => w.includes("财务管理"))).toBe(true);
      }
    });
  });

  describe("7. 学分维度与全表防串账不变量", () => {
    it("全表 0 条「其他课程」、非四模块 15* 慕课全部归入公共任选且总账闭合等于 selectedStats.credits", () => {
      const otherRows = dataset.schedule.filter(
        (r) => r.displayBlock === "其他课程"
      );

      expect(otherRows).toHaveLength(0);

      // 20 门非通识四模块的 15* 校级慕课必须全部保持「公共任选课」而不串进四模块
      const se257 = applyLoadClass(
        dataset,
        createDefaultState(),
        "软件工程257",
        false
      );

      const online = workflowCandidates(
        dataset,
        se257,
        "online",
        "",
        EMPTY_FILTERS,
        false
      );

      const moocs = online.filter((c) => isSchoolMoocCode(c.code));
      const nonFourModuleMoocs = moocs.filter((c) => c.block === "公共任选课");

      expect(nonFourModuleMoocs.length).toBe(20);

      // 任选 1 门非四模块慕课 + 1 门学科开放选修，验证总账闭合恒等式与不串账
      const moocKey = nonFourModuleMoocs[0]?.sessions[0]?.offerKey ?? "";

      const r1 = workflowCandidates(
        dataset,
        se257,
        "round1",
        "",
        EMPTY_FILTERS,
        false
      );

      const openMajor = r1.find((c) => c.block === "学科开放选修课");
      const openMajorKey = openMajor?.sessions[0]?.offerKey ?? "";

      expect(moocKey).toBeTruthy();
      expect(openMajorKey).toBeTruthy();

      let s = applySelectKey(dataset, se257, moocKey, undefined, false);
      s = applySelectKey(dataset, s, openMajorKey, undefined, false);

      const ledger = computeCreditDimensionLedger(dataset, s);
      const stats = selectedStats(dataset, s);

      expect(ledger.totalSelectedCredits).toBe(stats.credits);
      expect(ledger.openGeneralCredits).toBe(
        nonFourModuleMoocs[0]?.credit ?? 0
      );
      expect(
        ledger.rows.find((r) => r.block === "学科开放选修课")?.current
      ).toBe(openMajor?.credit ?? 0);
    });
  });
});

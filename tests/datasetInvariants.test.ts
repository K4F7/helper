import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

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
import { CourseDatasetSchema } from "@/domain/types";
import type { IndexedDataset, UserState } from "@/domain/types";

const REAL_DATASET_PATH = path.resolve(
  process.cwd(),
  "public/courses-262.json"
);

const hasRealDataset = existsSync(REAL_DATASET_PATH);

const loadRealDataset = () => {
  const raw = CourseDatasetSchema.parse(
    JSON.parse(readFileSync(REAL_DATASET_PATH, "utf-8"))
  );

  return buildIndexedDataset(raw);
};

const stateForClass = (dataset: IndexedDataset, className: string) =>
  applyLoadClass(dataset, createDefaultState(), className, false);

const setupSwapFixture = (dataset: IndexedDataset) => {
  const state = stateForClass(dataset, "软件工程257");

  const reqOfferKey = state.lockedKeys.find(
    (k) => dataset.offerMap.get(k)?.code === "1005404152"
  );

  const pracOfferKey = state.lockedKeys.find(
    (k) => dataset.offerMap.get(k)?.code === "1005406662"
  );

  const reqPreset = dataset.offerMap.get(reqOfferKey ?? "");

  const altReqOffer = reqPreset
    ? dataset.offerings.find(
        (o) =>
          o.code === "1005404152" &&
          o.offerKey !== reqPreset.offerKey &&
          o.rows.some((r) => r.campus === "麦庐校区")
      )
    : undefined;

  return { state, reqOfferKey, pracOfferKey, reqPreset, altReqOffer };
};

const assertFreshmanNationalSecurity = (
  dataset: IndexedDataset,
  cls: string
) => {
  const state = stateForClass(dataset, cls);
  const r1 = workflowCandidates(dataset, state, "round1", "");
  const codes = r1.map((c) => c.code);

  const offline = r1.find(
    (c) => c.code === SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode
  );

  const online = r1.find(
    (c) => c.code === SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode
  );

  const offlineKey = offline?.sessions[0]?.offerKey ?? "";
  const onlineKey = online?.sessions[0]?.offerKey ?? "";
  const afterOnline = applySelectKey(dataset, state, onlineKey);
  const afterOffline = applySelectKey(dataset, afterOnline, offlineKey);

  return {
    codes,
    offlineSessions: offline?.sessions.length ?? 0,
    onlineSessions: online?.sessions.length ?? 0,
    onlineKey,
    offlineKey,
    afterOnlineSelected: afterOnline.selectedKeys,
    afterOfflineSelected: afterOffline.selectedKeys,
  };
};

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
    it("26级大一（会计学261）：国安二选一互斥同屏，隐藏体育2", () => {
      const res = assertFreshmanNationalSecurity(dataset, "会计学261");

      expect(res.codes).toContain(
        SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode
      );
      expect(res.codes).toContain(
        SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode
      );
      expect(res.codes).not.toContain(SEMESTER_CONFIG.freshman.presetPeCode);
      expect(res.afterOnlineSelected).toContain(res.onlineKey);
      expect(res.afterOfflineSelected).toContain(res.offlineKey);
    });

    it("26级大一（会计学261）：国安两门均含有效时段且线下替换线上", () => {
      const res = assertFreshmanNationalSecurity(dataset, "会计学261");

      expect(res.offlineSessions).toBeGreaterThan(0);
      expect(res.onlineSessions).toBeGreaterThan(0);
      expect(res.afterOfflineSelected).not.toContain(res.onlineKey);
    });

    it("26级大一（软件工程(VR与AI技术)261）：国安二选一互斥同屏，隐藏体育2", () => {
      const res = assertFreshmanNationalSecurity(
        dataset,
        "软件工程(VR与AI技术)261"
      );

      expect(res.codes).toContain(
        SEMESTER_CONFIG.freshman.nationalSecurityOfflineCode
      );
      expect(res.codes).toContain(
        SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode
      );
      expect(res.codes).not.toContain(SEMESTER_CONFIG.freshman.presetPeCode);
      expect(res.afterOnlineSelected).toContain(res.onlineKey);
      expect(res.afterOfflineSelected).toContain(res.offlineKey);
    });

    it("26级大一（软件工程(VR与AI技术)261）：国安两门均含有效时段且线下替换线上", () => {
      const res = assertFreshmanNationalSecurity(
        dataset,
        "软件工程(VR与AI技术)261"
      );

      expect(res.offlineSessions).toBeGreaterThan(0);
      expect(res.onlineSessions).toBeGreaterThan(0);
      expect(res.afterOfflineSelected).not.toContain(res.onlineKey);
    });

    it("25级大二（软件工程257、会计学251）：第一轮严格按本班合班信息", () => {
      for (const cls of ["软件工程257", "会计学251"]) {
        const state = stateForClass(dataset, cls);
        const mainCampus = primaryCampusForState(dataset, state);

        const r1Strict = workflowCandidates(
          dataset,
          state,
          "round1",
          "",
          EMPTY_FILTERS,
          false
        );

        const strictMismatches = r1Strict.flatMap((item) =>
          item.sessions
            .filter((s) => {
              const offer = dataset.offerMap.get(s.offerKey);

              return (
                s.isOverflow === true ||
                !offer ||
                !offer.rows.some((r) => rowMatchesClassQuery(r, cls))
              );
            })
            .map((s) => s.offerKey)
        );

        expect(state.lockedKeys.length).toBeGreaterThan(0);
        expect(mainCampus).toBeTruthy();
        expect(r1Strict.length).toBeGreaterThan(0);
        expect(strictMismatches).toStrictEqual([]);
      }
    });

    it("25级大二（软件工程257、会计学251）：开捡漏仅增量同专业外班", () => {
      for (const cls of ["软件工程257", "会计学251"]) {
        const state = stateForClass(dataset, cls);

        const r1Overflow = workflowCandidates(
          dataset,
          state,
          "round1",
          "",
          EMPTY_FILTERS,
          true
        );

        const overflowSessions = r1Overflow.flatMap((c) =>
          c.sessions.filter((s) => s.isOverflow === true)
        );

        const overflowOwnHits = overflowSessions.filter((s) => {
          const offer = dataset.offerMap.get(s.offerKey);

          return offer?.rows.some((r) => rowMatchesClassQuery(r, cls)) === true;
        });

        expect(overflowSessions.length).toBeGreaterThan(0);
        expect(overflowOwnHits).toStrictEqual([]);
      }
    });

    it("25级大二（软件工程257、会计学251）：第二轮覆盖四模块且零跨校区", () => {
      for (const cls of ["软件工程257", "会计学251"]) {
        const state = stateForClass(dataset, cls);
        const mainCampus = primaryCampusForState(dataset, state);
        const r2 = workflowCandidates(dataset, state, "round2", "");

        const missingModules = GENERAL_MODULE_OPTIONS.filter(
          (mod) => !r2.some((c) => c.block === mod.block)
        ).map((mod) => mod.block);

        const crossCampusR2 = r2.flatMap((item) =>
          item.sessions
            .filter(
              (s) =>
                s.campus !== undefined &&
                s.campus.length > 0 &&
                s.campus !== mainCampus
            )
            .map((s) => `${s.offerKey}:${s.campus}`)
        );

        expect(r2.length).toBeGreaterThan(20);
        expect(missingModules).toStrictEqual([]);
        expect(crossCampusR2).toStrictEqual([]);
      }
    });

    it("25级大二（软件工程257、会计学251）：网课 26 门校级慕课校区匹配且外校网课 0 误杀", () => {
      for (const cls of ["软件工程257", "会计学251"]) {
        const state = stateForClass(dataset, cls);
        const mainCampus = primaryCampusForState(dataset, state);
        const online = workflowCandidates(dataset, state, "online", "");
        const moocs = online.filter((c) => isSchoolMoocCode(c.code));
        const ext = online.filter((c) => isExternalOnlineCode(c.code));

        const mismatchedMoocs = moocs.flatMap((m) =>
          m.sessions
            .filter((s) => {
              const offer = dataset.offerMap.get(s.offerKey);

              const inferred = offer?.rows[0]
                ? inferMoocRowCampus(dataset, offer.rows[0])
                : "";

              return Boolean(inferred) && inferred !== mainCampus;
            })
            .map((s) => s.offerKey)
        );

        expect(moocs).toHaveLength(26);
        expect(ext.length).toBeGreaterThan(100);
        expect(mismatchedMoocs).toStrictEqual([]);
      }
    });

    it("24级大三 & 23级大四：漏标法学辅修不混入非法学主修，法学本专业不受误伤，大四扩分生效", () => {
      const soft241 = stateForClass(dataset, "软件工程241");
      const soft241R1 = workflowCandidates(dataset, soft241, "round1", "");
      const lawMinorCodes = new Set(["1005301123", "1005301623", "1005301653"]);

      expect(soft241R1.some((c) => lawMinorCodes.has(c.code))).toBeFalsy();

      const law241 = stateForClass(dataset, "法学241");

      expect(law241.lockedKeys.length).toBeGreaterThan(0);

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

      const afterPrune = pruneStaleMajorElectiveSelections(dataset, afterAdd);

      expect(afterPrune.selectedKeys).toContain(mailuSession?.offerKey);
    });
  });

  describe("3. 重修场景（软件工程257 跨年级插班重修 26 级麦庐《微积分II》）", () => {
    it("可搜到麦庐班次、计入 26 分上限并识别跨作用域", () => {
      const state = stateForClass(dataset, "软件工程257");
      const mainCampus = primaryCampusForState(dataset, state);
      const baseCredits = selectedStats(dataset, state).credits;

      const hits = retakeCandidates(dataset, state, "微积分II");
      const calcOffline = hits.find((c) => c.code === "1004703434");

      const mailuSessions =
        calcOffline?.sessions.filter((s) => s.campus === mainCampus) ?? [];

      const [picked] = mailuSessions;

      const afterPick = applySelectKey(
        dataset,
        state,
        picked.offerKey,
        undefined,
        true
      );

      const pickedOffer = dataset.offerMap.get(picked.offerKey);

      expect(calcOffline).toBeDefined();
      expect(mailuSessions.length).toBeGreaterThan(0);
      expect(selectedStats(dataset, afterPick).credits).toBe(baseCredits + 4);
      expect(pickedOffer).toBeDefined();

      if (!pickedOffer) {
        throw new Error(`Missing picked offer: ${picked.offerKey}`);
      }

      expect(
        isCrossScopeSelectedOffering(dataset, afterPick, pickedOffer)
      ).toBeTruthy();
    });

    it("挑到冲突班次时可检出冲突且附件5包含微积分II等价互斥对", () => {
      const state = stateForClass(dataset, "软件工程257");
      const mainCampus = primaryCampusForState(dataset, state);
      const hits = retakeCandidates(dataset, state, "微积分II");
      const calcOffline = hits.find((c) => c.code === "1004703434");

      const mailuSessions =
        calcOffline?.sessions.filter((s) => s.campus === mainCampus) ?? [];

      const lockedRows = selectedRows(dataset, state);

      const conflictingSession = mailuSessions.find((s) =>
        lockedRows.some(
          (r) =>
            r.weekday === s.weekday &&
            Math.max(r.start, s.start) <= Math.min(r.end, s.end)
        )
      );

      const conflictWarningCount = conflictingSession
        ? conflictWarnings(
            selectedRows(
              dataset,
              applySelectKey(
                dataset,
                state,
                conflictingSession.offerKey,
                undefined,
                true
              )
            )
          ).length
        : null;

      const hasPair = SEMESTER_CONFIG.equivalentCoursePairs.some(
        ([a, b]) =>
          (a === "1004703434" && b === "1504704354") ||
          (b === "1004703434" && a === "1504704354")
      );

      expect(
        conflictWarningCount === null || conflictWarningCount > 0
      ).toBeTruthy();
      expect(hasPair).toBeTruthy();
    });
  });

  describe("4. 退课换班与配套实践课联动（软件工程257《需求工程》↔《需求工程建模实践》）", () => {
    it("定位需求工程及其配套实践课预设与同校区替代班", () => {
      const { reqOfferKey, pracOfferKey, reqPreset, altReqOffer } =
        setupSwapFixture(dataset);

      expect(reqOfferKey).toBeTruthy();
      expect(pracOfferKey).toBeTruthy();
      expect(reqPreset).toBeDefined();
      expect(altReqOffer).toBeDefined();
    });

    it("解锁只退未补触发 droppedAdmin 告警，选入新班识别配套实践课", () => {
      const { state, reqPreset, altReqOffer } = setupSwapFixture(dataset);

      if (!reqPreset || !altReqOffer) {
        throw new Error("Expected 需求工程 preset and alternative offering");
      }

      const unlocked: UserState = {
        ...state,
        lockedKeys: state.lockedKeys.filter((k) => k !== reqPreset.offerKey),
      };

      const dropped = applyRemoveKey(dataset, unlocked, reqPreset.offerKey);
      const droppedSummary = buildSelectionSummary(dataset, dropped);
      const swapped = applySelectKey(dataset, unlocked, altReqOffer.offerKey);
      const swappedSummary = buildSelectionSummary(dataset, swapped);

      const paired = findPairedAdminCourse(
        dataset,
        swapped,
        reqPreset,
        altReqOffer
      );

      expect(droppedSummary.droppedAdmin.map((d) => d.code)).toContain(
        "1005404152"
      );
      expect(swappedSummary.swappedAdmin.map((s) => s.code)).toContain(
        "1005404152"
      );
      expect(paired).not.toBeNull();
      expect(paired?.partnerPreset.code).toBe("1005406662");
      expect(paired?.matchedOffering).not.toBeNull();
    });

    it("支持配套实践课一键联动切换及恢复原班重新锁定", () => {
      const { state, pracOfferKey, reqPreset, altReqOffer } =
        setupSwapFixture(dataset);

      if (!reqPreset || !altReqOffer) {
        throw new Error("Expected 需求工程 preset and alternative offering");
      }

      const unlocked: UserState = {
        ...state,
        lockedKeys: state.lockedKeys.filter((k) => k !== reqPreset.offerKey),
      };

      const swapped = applySelectKey(dataset, unlocked, altReqOffer.offerKey);

      const paired = findPairedAdminCourse(
        dataset,
        swapped,
        reqPreset,
        altReqOffer
      );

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

      expect(pairedAfterSync?.isMatched).toBeTruthy();
      expect(restoredBoth.lockedKeys).toContain(reqPreset.offerKey);
      expect(restoredBoth.lockedKeys).toContain(pracOfferKey);
      expect(restoredBoth.selectedKeys).toContain(reqPreset.offerKey);
      expect(restoredBoth.selectedKeys).toContain(pracOfferKey);
    });
  });

  describe("5. 特殊班型、三校区隔离与周次/多时段冲突边界", () => {
    it("26级专升本与预科261不被误判为大一普通本科", () => {
      expect(isFreshmanRegularUndergradClass("会计学261")).toBeTruthy();
      expect(
        isFreshmanRegularUndergradClass("26工商管理(VR管理)UC1班")
      ).toBeFalsy();
      expect(isFreshmanRegularUndergradClass("26应用统计学S1班")).toBeFalsy();
      expect(isFreshmanRegularUndergradClass("预科261")).toBeFalsy();
    });

    it("专升本正常走两轮选课且预科261存在预选课程", () => {
      const ucState = stateForClass(dataset, "26工商管理(VR管理)UC1班");
      const ucR1 = workflowCandidates(dataset, ucState, "round1", "");
      const ucR2 = workflowCandidates(dataset, ucState, "round2", "");
      const yukeState = stateForClass(dataset, "预科261");

      expect(ucR1.length).toBeGreaterThan(0);
      expect(ucR2.length).toBeGreaterThan(0);
      expect(yukeState.lockedKeys.length).toBeGreaterThan(0);
    });

    it("无年级后缀双学士班与中外合作/国际会计班专业隔离准确", () => {
      const dualState = stateForClass(dataset, "法学(法学和金融学双学士学位)");
      const dualR1 = workflowCandidates(dataset, dualState, "round1", "");
      const intlState = stateForClass(dataset, "会计学(国际会计)241-0");

      const intlOverflow = workflowCandidates(
        dataset,
        intlState,
        "round1",
        "",
        EMPTY_FILTERS,
        true
      );

      const leakedOverflow = intlOverflow
        .flatMap((item) => item.sessions.filter((x) => x.isOverflow === true))
        .map((s) => {
          const offer = dataset.offerMap.get(s.offerKey);

          return offer?.rows.map((r) => r.adminClass).join(",") ?? "";
        })
        .filter((rawAdmin) => !rawAdmin.includes("会计学(国际会计)"));

      expect(dualState.lockedKeys.length + dualR1.length).toBeGreaterThan(0);
      expect(leakedOverflow).toStrictEqual([]);
    });

    it("枫林校区公选与 15* 校级慕课仅保留枫林校区", () => {
      const fenglinState = stateForClass(dataset, "软件工程(VR软件开发)251");
      const flR2 = workflowCandidates(dataset, fenglinState, "round2", "");

      const crossCampusR2 = flR2.flatMap((item) =>
        item.sessions
          .filter(
            (s) =>
              s.campus !== undefined &&
              s.campus.length > 0 &&
              s.campus !== "枫林校区"
          )
          .map((s) => `${s.offerKey}:${s.campus}`)
      );

      const flMoocs = workflowCandidates(
        dataset,
        fenglinState,
        "online",
        ""
      ).filter((c) => isSchoolMoocCode(c.code));

      const mismatchedMoocs = flMoocs.flatMap((m) =>
        m.sessions
          .filter((s) => {
            const offer = dataset.offerMap.get(s.offerKey);
            const row = offer?.rows[0];

            if (!row) {
              return false;
            }

            const explicit = rowMatchesClassQuery(
              row,
              "软件工程(VR软件开发)251"
            );

            const inferred = inferMoocRowCampus(dataset, row);

            return !explicit && Boolean(inferred) && inferred !== "枫林校区";
          })
          .map((s) => s.offerKey)
      );

      expect(primaryCampusForState(dataset, fenglinState)).toBe("枫林校区");
      expect(crossCampusR2).toStrictEqual([]);
      expect(flMoocs.length).toBeGreaterThanOrEqual(22);
      expect(mismatchedMoocs).toStrictEqual([]);
    });

    it("1-8周与9-16周同节次错峰不误报撞课，一周多时段课程（J2EE）双段均可检出冲突", () => {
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

      const staggeredWarnings =
        firstHalf && secondHalf
          ? conflictWarnings([firstHalf, secondHalf])
          : [];

      const state = stateForClass(dataset, "软件工程257");
      const r1 = workflowCandidates(dataset, state, "round1", "J2EE");
      const j2ee = r1.find((c) => c.code === "1005400504");

      const afterJ2ee = applySelectKey(
        dataset,
        state,
        j2ee?.sessions[0]?.offerKey ?? ""
      );

      const picked = selectedRows(dataset, afterJ2ee);
      const j2eeRows = picked.filter((r) => r.code === "1005400504");

      const missedSegments = j2eeRows.filter(
        (seg) =>
          !findSessionConflicts(picked, [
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
          ]).includes("J2EE程序设计")
      );

      expect(staggeredWarnings).toStrictEqual([]);
      expect(j2ee).toBeDefined();
      expect(j2ee?.sessions).toHaveLength(2);
      expect(j2eeRows).toHaveLength(2);
      expect(missedSegments).toStrictEqual([]);
    });
  });

  describe("6. 辅修选课（常规 Tab 0 泄漏 + 重修/跨专业/辅修可搜可选入表并检测周末冲突）", () => {
    it("软件工程253 常规 Tab 屏蔽辅修班", () => {
      const state = stateForClass(dataset, "软件工程253");

      const lockedMinors = state.lockedKeys.filter(
        (key) =>
          dataset.offerMap.get(key)?.rows.some((r) => isMinorTextRow(r)) ===
          true
      );

      const tabMinors = (["round1", "round2", "online"] as const).flatMap(
        (tab) =>
          workflowCandidates(dataset, state, tab, "").flatMap((item) =>
            item.sessions
              .filter(
                (s) =>
                  dataset.offerMap
                    .get(s.offerKey)
                    ?.rows.some((r) => isMinorTextRow(r)) === true
              )
              .map((s) => `${tab}:${s.offerKey}`)
          )
      );

      expect(lockedMinors).toStrictEqual([]);
      expect(tabMinors).toStrictEqual([]);
    });

    it("主动搜索选入财务管理辅修班后正常入表与计学分", () => {
      const state = stateForClass(dataset, "软件工程253");
      const baseCredits = selectedStats(dataset, state).credits;
      const hits = retakeCandidates(dataset, state, "财务管理");
      const fin = hits.find((c) => c.code === "1004000774");

      const minorSession = fin?.sessions.find(
        (s) =>
          s.campus === "麦庐校区" &&
          s.teacher === "吴娜" &&
          s.option === "辅修班"
      );

      const minorKey = minorSession?.offerKey ?? "";

      const withMinor = applySelectKey(
        dataset,
        state,
        minorKey,
        minorSession?.rowId,
        true
      );

      const minorPickedRow = selectedRows(dataset, withMinor).find(
        (r) => r.offerKey === minorKey
      );

      expect(fin).toBeDefined();
      expect(minorSession).toBeDefined();
      expect(minorSession?.weekday).toBe(7);
      expect(minorPickedRow?.weekday).toBe(7);
      expect(selectedStats(dataset, withMinor).credits).toBe(
        baseCredits + (fin?.credit ?? 0)
      );
    });

    it("选入的辅修班不被清理且可检出周日时间冲突", () => {
      const state = stateForClass(dataset, "软件工程253");
      const hits = retakeCandidates(dataset, state, "财务管理");
      const fin = hits.find((c) => c.code === "1004000774");

      const minorSession = fin?.sessions.find(
        (s) =>
          s.campus === "麦庐校区" &&
          s.teacher === "吴娜" &&
          s.option === "辅修班"
      );

      const minorKey = minorSession?.offerKey ?? "";

      const withMinor = applySelectKey(
        dataset,
        state,
        minorKey,
        minorSession?.rowId,
        true
      );

      const minorPickedRow = selectedRows(dataset, withMinor).find(
        (r) => r.offerKey === minorKey
      );

      const sunCollide = dataset.schedule.find(
        (r) =>
          r.offerKey !== minorKey &&
          r.weekday === 7 &&
          minorPickedRow !== undefined &&
          Math.max(r.start, minorPickedRow.start) <=
            Math.min(r.end, minorPickedRow.end) &&
          r.weeks.some((w) => minorPickedRow.weeks.includes(w))
      );

      expect(
        pruneStaleMajorElectiveSelections(dataset, withMinor).selectedKeys
      ).toContain(minorKey);
      expect(sunCollide).toBeDefined();

      if (!sunCollide) {
        throw new Error("Expected a colliding Sunday course");
      }

      const withConflict = applySelectKey(
        dataset,
        withMinor,
        sunCollide.offerKey,
        sunCollide.id,
        true
      );

      const warns = conflictWarnings(selectedRows(dataset, withConflict));

      expect(warns.some((w) => w.includes("财务管理"))).toBeTruthy();
    });
  });

  describe("7. 学分维度与全表防串账不变量", () => {
    it("全表 0 条「其他课程」且 20 门非四模块 15* 慕课保持「公共任选课」", () => {
      const otherRows = dataset.schedule.filter(
        (r) => r.displayBlock === "其他课程"
      );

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

      expect(otherRows).toHaveLength(0);
      expect(nonFourModuleMoocs).toHaveLength(20);
    });

    it("任选非四模块慕课与学科开放选修后总账闭合等于 selectedStats.credits", () => {
      const se257 = applyLoadClass(
        dataset,
        createDefaultState(),
        "软件工程257",
        false
      );

      const firstNonFourModuleMooc = workflowCandidates(
        dataset,
        se257,
        "online",
        "",
        EMPTY_FILTERS,
        false
      ).find((c) => isSchoolMoocCode(c.code) && c.block === "公共任选课");

      const moocKey = firstNonFourModuleMooc?.sessions[0]?.offerKey ?? "";

      const openMajor = workflowCandidates(
        dataset,
        se257,
        "round1",
        "",
        EMPTY_FILTERS,
        false
      ).find((c) => c.block === "学科开放选修课");

      const openMajorKey = openMajor?.sessions[0]?.offerKey ?? "";

      let s = applySelectKey(dataset, se257, moocKey, undefined, false);
      s = applySelectKey(dataset, s, openMajorKey, undefined, false);

      const ledger = computeCreditDimensionLedger(dataset, s);
      const stats = selectedStats(dataset, s);

      expect(moocKey).toBeTruthy();
      expect(openMajorKey).toBeTruthy();
      expect(ledger.totalSelectedCredits).toBe(stats.credits);
      expect(ledger.openGeneralCredits).toBe(
        firstNonFourModuleMooc?.credit ?? 0
      );
      expect(
        ledger.rows.find((r) => r.block === "学科开放选修课")?.current
      ).toBe(openMajor?.credit ?? 0);
    });
  });
});

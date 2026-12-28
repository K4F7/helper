import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { workflowCandidates } from "@/domain/candidates";
import {
  isExternalOnlineCode,
  isSchoolMoocCode,
} from "@/domain/classification";
import { phantomDashZeroBase } from "@/domain/classMatch";
import {
  applySelectAdminPartner,
  applySelectKeyWithPair,
} from "@/domain/pairing";
import { conflictWarnings, crossCampusWarnings } from "@/domain/risks";
import { buildSelectionSummary } from "@/domain/selectionSummary";
import {
  applyLoadClass,
  applySelectKey,
  buildIndexedDataset,
  createDefaultState,
  EMPTY_FILTERS,
  isFreshmanRegularUndergradClass,
  pendingOfferKeys,
  primaryCampusForState,
  resolveClassInput,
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

function loadRealDataset(): IndexedDataset {
  const raw = JSON.parse(
    readFileSync(REAL_DATASET_PATH, "utf-8")
  ) as CourseDataset;

  return buildIndexedDataset(raw);
}

function stateForClass(dataset: IndexedDataset, className: string): UserState {
  return applyLoadClass(dataset, createDefaultState(), className, false);
}

function offerPairOf(dataset: IndexedDataset, offerKey: string): string {
  const offer = dataset.offerMap.get(offerKey);

  if (!offer) {
    throw new Error(`Missing offerKey: ${offerKey}`);
  }

  return `${offer.code}-${offer.rows[0]?.classCode ?? ""}`;
}

function uniqueSectionPairs(
  dataset: IndexedDataset,
  items: readonly CandidateItem[]
): string[] {
  return [
    ...new Set(
      items.flatMap((item) =>
        item.sessions.map((s) => offerPairOf(dataset, s.offerKey))
      )
    ),
  ].sort();
}

function findOfferKeyByPair(dataset: IndexedDataset, pair: string): string {
  const idx = pair.lastIndexOf("-");
  const code = pair.slice(0, idx);
  const classCode = pair.slice(idx + 1);

  const found = dataset.offerings.find(
    (o) =>
      o.code === code &&
      o.rows.some((r) => String(r.classCode || "").trim() === classCode)
  );

  if (!found) {
    throw new Error(`Offering not found for ${pair}`);
  }

  return found.offerKey;
}

function replayPicks(
  dataset: IndexedDataset,
  initial: UserState,
  pairs: readonly string[]
): UserState {
  let state = initial;

  for (const pair of pairs) {
    const key = findOfferKeyByPair(dataset, pair);
    state = applySelectKeyWithPair(dataset, state, key);
  }

  return state;
}

describe.skipIf(!hasRealDataset)(
  "7-cohort blind Excel audit ground-truth regression suite",
  () => {
    const dataset = hasRealDataset
      ? loadRealDataset()
      : buildIndexedDataset({
          blocks: [],
          classes: [],
          schedule: [],
          generalCourses: [],
        });

    it("1. 会计学251（蛟桥）：7门预选(10.25分)、税法(005/006)进第一轮待选不自动锁死、34/248/26+135精确匹配，回放19.75分0冲突且税法标「一轮」", () => {
      const state = stateForClass(dataset, "会计学251");

      expect(primaryCampusForState(dataset, state)).toBe("蛟桥校区");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toEqual([
        "1004000774-008",
        "1004001082-006",
        "1004003282-008",
        "1004003590-003",
        "1004500361-063",
        "1012100370-072",
        "1804001830-001",
      ]);
      expect(selectedStats(dataset, state).lockedCredits).toBe(10.25);

      // 1004002922 税法 同时对本班开放 005/006 两班：不进入 lockedKeys，而是列入 pendingOfferKeys 与第一轮
      expect(lockedPairs.some((p) => p.startsWith("1004002922-"))).toBe(false);

      const pendingPairs = pendingOfferKeys(dataset, state)
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(pendingPairs).toContain("1004002922-005");
      expect(pendingPairs).toContain("1004002922-006");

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

      const r1Pairs = uniqueSectionPairs(dataset, r1);

      expect(r1Pairs).toHaveLength(34);
      expect(r1Pairs).toContain("1004002922-005");
      expect(r1Pairs).toContain("1004002922-006");

      expect(uniqueSectionPairs(dataset, r2)).toHaveLength(248);
      expect(online.filter((c) => isSchoolMoocCode(c.code))).toHaveLength(26);
      expect(online.filter((c) => isExternalOnlineCode(c.code))).toHaveLength(
        135
      );

      const finalState = replayPicks(dataset, state, [
        "1004002922-005", // 税法 2分 (v4 调至二[3-4])
        "1005000671-031", // 体育 1分 (四[6-7])
        "1204001102-002", // 专业方向选修 2分 (一[3-4])
        "1004601702-007", // 公共外语选修 2分 (五[1-2])
        "1005002711-001", // 通识公选 1.5分 (五[3-4])
        "1602300101-001", // 16* 外校网课 1分
      ]);

      expect(selectedStats(dataset, finalState).credits).toBe(19.75);
      expect(conflictWarnings(selectedRows(dataset, finalState))).toEqual([]);
      expect(crossCampusWarnings(selectedRows(dataset, finalState))).toEqual(
        []
      );

      const summary = buildSelectionSummary(dataset, finalState);

      const taxLawEntry = summary.selfPicked.find(
        (item) => item.code === "1004002922"
      );

      expect(taxLawEntry?.classCode).toBe("005");
      expect(taxLawEntry?.roundTag).toBe("一轮");
    }, 15_000);

    it("2. 法学241（麦庐）：6门预选(8.5分)、13个一轮教学班、210个二轮教学班、26门15*+135门16*，回放16.0分0冲突", () => {
      const state = stateForClass(dataset, "法学241");

      expect(primaryCampusForState(dataset, state)).toBe("麦庐校区");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toEqual([
        "1005300062-001",
        "1005300271-001",
        "1005301002-001",
        "1005302322-001",
        "1005399981-001",
        "1012200010-086",
      ]);
      expect(selectedStats(dataset, state).lockedCredits).toBe(8.5);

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

      expect(uniqueSectionPairs(dataset, r1)).toHaveLength(13);
      expect(uniqueSectionPairs(dataset, r2)).toHaveLength(210);
      expect(online.filter((c) => isSchoolMoocCode(c.code))).toHaveLength(26);
      expect(online.filter((c) => isExternalOnlineCode(c.code))).toHaveLength(
        135
      );

      const finalState = replayPicks(dataset, state, [
        "1005300642-001", // 专业方向选修 2分 (一[8-9])
        "1005301202-001", // 专业方向选修 2分 (三[3-4])
        "1004706421-002", // 通识公选 1.5分 (四[6-7])
        "1004908911-001", // 通识公选 1分 (二[8-9])
        "1602300101-001", // 16* 外校网课 1分
      ]);

      expect(selectedStats(dataset, finalState).credits).toBe(16);
      expect(conflictWarnings(selectedRows(dataset, finalState))).toEqual([]);
      expect(crossCampusWarnings(selectedRows(dataset, finalState))).toEqual(
        []
      );
    });

    it("3. 软件工程(VR软件开发)251（枫林）：8门预选(19.5分)、21/53教学班、精确22个枫林15*慕课班对+135门16*，回放25.5分0冲突", () => {
      const state = stateForClass(dataset, "软件工程(VR软件开发)251");

      expect(primaryCampusForState(dataset, state)).toBe("枫林校区");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toEqual([
        "1003000022-003",
        "1004100554-006",
        "1004704803-001",
        "1005400992-001",
        "1005406762-001",
        "1005406893-001",
        "1012100370-005",
        "1012100533-005",
      ]);
      expect(selectedStats(dataset, state).lockedCredits).toBe(19.5);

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

      expect(uniqueSectionPairs(dataset, r1)).toHaveLength(21);
      expect(uniqueSectionPairs(dataset, r2)).toHaveLength(53);

      const moocs = online.filter((c) => isSchoolMoocCode(c.code));

      expect(uniqueSectionPairs(dataset, moocs)).toEqual([
        "1504002014-003",
        "1504101224-003",
        "1504102223-003",
        "1504102233-003",
        "1504102243-003",
        "1504102251-003",
        "1504200263-003",
        "1504200934-001",
        "1504203393-003",
        "1504203403-003",
        "1504203413-001",
        "1504203431-001",
        "1504808561-001",
        "1504808601-001",
        "1504808611-001",
        "1504808621-001",
        "1504905892-001",
        "1504907122-001",
        "1504907132-001",
        "1505002212-001",
        "1505002221-001",
        "1505102583-001",
      ]);
      expect(online.filter((c) => isExternalOnlineCode(c.code))).toHaveLength(
        135
      );

      const finalState = replayPicks(dataset, state, [
        "1005000671-219", // 体育 1分 (二[6-7])
        "1004601682-026", // 公共外语选修 2分 (一[10-11])
        "1004607302-006", // 通识公选 2分 (五[3-4])
        "1602300101-001", // 16* 外校网课 1分
      ]);

      expect(selectedStats(dataset, finalState).credits).toBe(25.5);
      expect(conflictWarnings(selectedRows(dataset, finalState))).toEqual([]);
      expect(crossCampusWarnings(selectedRows(dataset, finalState))).toEqual(
        []
      );
    });

    it("4. 会计学261（26级大一 · 麦庐）：8门非体育预选(20.5分)、round1仅2门国安、round2与online均为空，回放选1006001621-001得21.5分0冲突", () => {
      const state = stateForClass(dataset, "会计学261");

      expect(isFreshmanRegularUndergradClass(state.currentClass)).toBe(true);
      expect(primaryCampusForState(dataset, state)).toBe("麦庐校区");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toEqual([
        "1004004154-005",
        "1004600282-070",
        "1004703434-004",
        "1004703613-005",
        "1005103512-010",
        "1012100350-032",
        "1012100612-014",
        "1012100642-037",
      ]);
      expect(selectedStats(dataset, state).lockedCredits).toBe(20.5);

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

      expect(uniqueSectionPairs(dataset, r1)).toEqual([
        "1002300011-001",
        "1006001621-001",
      ]);
      expect(r2).toEqual([]);
      expect(online).toEqual([]);

      const finalState = replayPicks(dataset, state, ["1006001621-001"]);

      expect(selectedStats(dataset, finalState).credits).toBe(21.5);
      expect(conflictWarnings(selectedRows(dataset, finalState))).toEqual([]);
      expect(crossCampusWarnings(selectedRows(dataset, finalState))).toEqual(
        []
      );

      const summary = buildSelectionSummary(dataset, finalState);

      expect(summary.selfPicked).toHaveLength(1);
      expect(summary.selfPicked[0]?.code).toBe("1006001621");
      expect(summary.selfPicked[0]?.roundTag).not.toBe("二轮");
      expect(["一轮", "大一"]).toContain(summary.selfPicked[0]?.roundTag);
    });

    it("5. 26工商管理(VR管理)UC1班（26级专升本 · 麦庐）：非大一普通本科、5门预选(11分)、8/210/26+135开放两轮，回放24.5分0冲突", () => {
      const state = stateForClass(dataset, "26工商管理(VR管理)UC1班");

      expect(isFreshmanRegularUndergradClass(state.currentClass)).toBe(false);
      expect(primaryCampusForState(dataset, state)).toBe("麦庐校区");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toEqual([
        "1004502712-001",
        "1004505373-008",
        "1004505652-005",
        "1004505671-007",
        "1004810303-001",
      ]);
      expect(selectedStats(dataset, state).lockedCredits).toBe(11);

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

      expect(uniqueSectionPairs(dataset, r1)).toHaveLength(8);
      expect(uniqueSectionPairs(dataset, r2)).toHaveLength(210);
      expect(online.filter((c) => isSchoolMoocCode(c.code))).toHaveLength(26);
      expect(online.filter((c) => isExternalOnlineCode(c.code))).toHaveLength(
        135
      );

      const finalState = replayPicks(dataset, state, [
        "1004501143-003", // R1 3分 (一[6-8])
        "1004804293-002", // R1 3分 (二[3-5])
        "1004505402-001", // R1 2分 (三[1-2])
        "1004505422-001", // R1 2分 (四[1-2])
        "1004706421-002", // R2 1.5分 (四[6-7])
        "1004705241-002", // R2 1分 (五[8-9])
        "1602300101-001", // 16* 外校网课 1分
      ]);

      expect(selectedStats(dataset, finalState).credits).toBe(24.5);
      expect(conflictWarnings(selectedRows(dataset, finalState))).toEqual([]);
      expect(crossCampusWarnings(selectedRows(dataset, finalState))).toEqual(
        []
      );
    });

    it("6. 法学(法学和金融学双学士学位)（麦庐 · 无年级后缀）：8门预选(20.5分)、30个一轮教学班、捡漏0泄漏普通法学班，回放25.0分0冲突", () => {
      const state = stateForClass(dataset, "法学(法学和金融学双学士学位)");

      expect(primaryCampusForState(dataset, state)).toBe("麦庐校区");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toEqual([
        "1004200903-001",
        "1004203083-008",
        "1005100853-011",
        "1005200172-017",
        "1005301653-008",
        "1005301693-008",
        "1012100370-014",
        "1012100533-014",
      ]);
      expect(selectedStats(dataset, state).lockedCredits).toBe(20.5);

      const r1 = workflowCandidates(
        dataset,
        state,
        "round1",
        "",
        EMPTY_FILTERS,
        false
      );

      expect(uniqueSectionPairs(dataset, r1)).toHaveLength(30);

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

      for (const s of overflowSessions) {
        const offer = dataset.offerMap.get(s.offerKey);
        const rawAdmin = offer?.rows.map((r) => r.adminClass).join(",") ?? "";

        expect(rawAdmin).toContain("法学(法学和金融学双学士学位)");
      }

      const finalState = replayPicks(dataset, state, [
        "1005000671-132", // 体育 1分 (一[6-7])
        "1005300182-001", // 专业方向选修 2分 (四[8-9])
        "1005302581-005", // 专业方向选修 1.5分 (一[1-2])
      ]);

      expect(selectedStats(dataset, finalState).credits).toBe(25);
      expect(conflictWarnings(selectedRows(dataset, finalState))).toEqual([]);
      expect(crossCampusWarnings(selectedRows(dataset, finalState))).toEqual(
        []
      );
    });

    it("7. 29个 -0 幽灵占位班：dataset.classes 0暴露，加载 会计学(国际会计)241-0 归一化为真实班并命中6门预选、13个一轮班与蛟桥校区", () => {
      const scheduleDashZero = new Set<string>();

      for (const row of dataset.schedule) {
        for (const tok of String(row.adminClass || "").split(/[,，;；、\s]+/)) {
          const trimmed = tok.trim();

          if (phantomDashZeroBase(trimmed) !== null) {
            scheduleDashZero.add(trimmed);
          }
        }
      }

      expect(scheduleDashZero.size).toBe(29);
      expect(
        dataset.classes.filter((c) => phantomDashZeroBase(c.name) !== null)
      ).toEqual([]);
      // Non -0 phantom dash class (0 non-general rows) is also excluded
      expect(dataset.classes.some((c) => c.name === "网络空间安全231-1")).toBe(
        false
      );

      // Every single one of the 29 phantom -0 tokens resolves to its real base class
      for (const name of scheduleDashZero) {
        const expectedBase = phantomDashZeroBase(name);

        expect(expectedBase).toBeTruthy();
        expect(resolveClassInput(dataset, name).resolved).toBe(expectedBase);
      }

      const state = stateForClass(dataset, "会计学(国际会计)241-0");

      expect(state.currentClass).toBe("会计学(国际会计)241");
      expect(primaryCampusForState(dataset, state)).toBe("蛟桥校区");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toEqual([
        "1004002834-001",
        "1004004523-001",
        "1004200903-004",
        "1004202243-001",
        "1004203202-004",
        "1012200010-017",
      ]);

      const r1 = workflowCandidates(
        dataset,
        state,
        "round1",
        "",
        EMPTY_FILTERS,
        false
      );

      expect(uniqueSectionPairs(dataset, r1)).toHaveLength(13);
    });
  }
);

describe.skipIf(!hasRealDataset)(
  "6 boundary bug fixes regression suite",
  () => {
    const dataset = hasRealDataset
      ? loadRealDataset()
      : buildIndexedDataset({
          blocks: [],
          classes: [],
          schedule: [],
          generalCourses: [],
        });

    it("1. 金融学(留)261：非大一普通本科，Round 1含1004501313-001，Round 2=248，15*=26，16*=135", () => {
      const state = stateForClass(dataset, "金融学(留)261");

      expect(isFreshmanRegularUndergradClass(state.currentClass)).toBe(false);
      expect(primaryCampusForState(dataset, state)).toBe("蛟桥校区");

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

      expect(uniqueSectionPairs(dataset, r1)).toContain("1004501313-001");
      expect(uniqueSectionPairs(dataset, r2)).toHaveLength(248);
      expect(online.filter((c) => isSchoolMoocCode(c.code))).toHaveLength(26);
      expect(online.filter((c) => isExternalOnlineCode(c.code))).toHaveLength(
        135
      );
    });

    it("2. 零预选/高年级/S/UC 校区反推：日语(商务方向)231->麦庐(210)，4个25*(VR)*UC1班->枫林(53)，25会计学S1班/经济学(拔尖基地班)231->蛟桥", () => {
      const jpState = stateForClass(dataset, "日语(商务方向)231");

      expect(primaryCampusForState(dataset, jpState)).toBe("麦庐校区");

      const jpR2 = workflowCandidates(
        dataset,
        jpState,
        "round2",
        "",
        EMPTY_FILTERS,
        false
      );

      expect(uniqueSectionPairs(dataset, jpR2)).toHaveLength(210);

      const vrUcClasses = [
        "25数字媒体艺术(VR)UC1班",
        "25计算机科学与技术(VR)(大国工匠)UC1班",
        "25计算机科学与技术(VR)UC1班",
        "25软件工程(VR)UC1班",
      ];

      for (const cls of vrUcClasses) {
        const s = stateForClass(dataset, cls);

        expect(primaryCampusForState(dataset, s)).toBe("枫林校区");

        const r2 = workflowCandidates(
          dataset,
          s,
          "round2",
          "",
          EMPTY_FILTERS,
          false
        );

        expect(uniqueSectionPairs(dataset, r2)).toHaveLength(53);
      }

      expect(
        primaryCampusForState(dataset, stateForClass(dataset, "25会计学S1班"))
      ).toBe("蛟桥校区");
      expect(
        primaryCampusForState(
          dataset,
          stateForClass(dataset, "经济学(拔尖基地班)231")
        )
      ).toBe("蛟桥校区");
    });

    it("3. 社会工作241：1004903492-001 归入 round1 且不在 round2（round2=210）", () => {
      const state = stateForClass(dataset, "社会工作241");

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

      const r1Pairs = uniqueSectionPairs(dataset, r1);
      const r2Pairs = uniqueSectionPairs(dataset, r2);

      expect(r1Pairs).toContain("1004903492-001");
      expect(r2Pairs).not.toContain("1004903492-001");
      expect(r2Pairs).toHaveLength(210);
    });

    it("4. 法学(纪检监察)241：16门预选(24.5分)，排除漏标辅修课 1005301653-009 与 1005301623-001", () => {
      const state = stateForClass(dataset, "法学(纪检监察)241");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toHaveLength(16);
      expect(selectedStats(dataset, state).lockedCredits).toBe(24.5);

      const r1 = workflowCandidates(
        dataset,
        state,
        "round1",
        "",
        EMPTY_FILTERS,
        false
      );

      const r1Pairs = uniqueSectionPairs(dataset, r1);

      expect(lockedPairs).not.toContain("1005301653-009");
      expect(lockedPairs).not.toContain("1005301623-001");
      expect(r1Pairs).not.toContain("1005301653-009");
      expect(r1Pairs).not.toContain("1005301623-001");
    });

    it("5. 网络空间安全231-1：dataset.classes 不暴露，归一化到网络空间安全231（麦庐校区）", () => {
      expect(dataset.classes.some((c) => c.name === "网络空间安全231-1")).toBe(
        false
      );
      expect(resolveClassInput(dataset, "网络空间安全231-1").resolved).toBe(
        "网络空间安全231"
      );

      const state = stateForClass(dataset, "网络空间安全231-1");

      expect(state.currentClass).toBe("网络空间安全231");
      expect(primaryCampusForState(dataset, state)).toBe("麦庐校区");
    });

    it("6. 预科261：11门预选锁定(35分，含0005002202-001)，round1/round2/online 均为空", () => {
      const state = stateForClass(dataset, "预科261");

      const lockedPairs = state.lockedKeys
        .map((k) => offerPairOf(dataset, k))
        .sort();

      expect(lockedPairs).toHaveLength(11);
      expect(lockedPairs).toContain("0005002202-001");
      expect(selectedStats(dataset, state).lockedCredits).toBe(35);

      expect(
        workflowCandidates(dataset, state, "round1", "", EMPTY_FILTERS, false)
      ).toEqual([]);
      expect(
        workflowCandidates(dataset, state, "round2", "", EMPTY_FILTERS, false)
      ).toEqual([]);
      expect(
        workflowCandidates(dataset, state, "online", "", EMPTY_FILTERS, false)
      ).toEqual([]);
    });
  }
);

describe.skipIf(!hasRealDataset)(
  "Wave-3 multi-scenario blind audit regression suite",
  () => {
    const dataset = hasRealDataset
      ? loadRealDataset()
      : buildIndexedDataset({
          blocks: [],
          classes: [],
          schedule: [],
          generalCourses: [],
        });

    it("1. 特殊高学分培养方案自动抬升保底学分上限（ACCA / 双学士 / 产教实验班 / 预科，普通班保持 26）", () => {
      const acca251 = stateForClass(dataset, "会计学(ACCA方向)251");

      expect(selectedStats(dataset, acca251).lockedCredits).toBe(28.5);
      expect(acca251.creditLimit).toBe(30); // 28.5 + 1cr mandatory 体育4 -> ceil(29.5) = 30

      const dual261 = stateForClass(
        dataset,
        "信息与计算科学(信息与计算科学和经济学双学士学位)261"
      );

      expect(selectedStats(dataset, dual261).lockedCredits).toBe(31.5);
      expect(dual261.creditLimit).toBe(33); // 31.5 + 1cr mandatory 国安 -> ceil(32.5) = 33

      const chanjiao262 = stateForClass(dataset, "会计学(产教实验班)262");

      expect(selectedStats(dataset, chanjiao262).lockedCredits).toBe(25.5);
      expect(chanjiao262.creditLimit).toBe(27); // 25.5 + 1cr mandatory 国安 -> ceil(26.5) = 27

      const yuke = stateForClass(dataset, "预科261");

      expect(yuke.creditLimit).toBe(35);

      // Switching back from high-credit class to regular class resets to 26
      const backToNormal = applyLoadClass(dataset, yuke, "软件工程257", false);

      expect(backToNormal.creditLimit).toBe(26);
    });

    it("2. 计算机科学与技术251：班号错位的理论+实践课换班按目标行政班精准配对（1014300203-005 <-> 1014300372-004）", () => {
      const state = stateForClass(dataset, "计算机科学与技术251");

      const targetTheory = dataset.schedule.find(
        (r) =>
          r.code === "1014300203" && String(r.classCode || "").trim() === "005"
      );

      expect(targetTheory).toBeDefined();

      if (!targetTheory) {
        return;
      }

      const swapped = applySelectAdminPartner(
        dataset,
        state,
        targetTheory.offerKey,
        targetTheory.id
      );

      const activePairs = [
        ...new Set(
          selectedRows(dataset, swapped).map(
            (r) => `${r.code}-${String(r.classCode || "").trim()}`
          )
        ),
      ];

      expect(activePairs).toContain("1014300203-005");
      expect(activePairs).toContain("1014300372-004");
      expect(activePairs).not.toContain("1014300372-005");
    });

    it("3. 主修+辅修双修排表（商务英语242 + 法学辅修 29 分 0冲突0跨校区，加选 v4 调至周一的刑法总论检出真实撞课）", () => {
      let eng = { ...stateForClass(dataset, "商务英语242"), creditLimit: 32 };

      for (const pair of [
        "1004601722-001",
        "1004604512-001",
        "1004605402-001",
        "1004602672-001",
        "1004605752-001",
        "1005301123-010",
        "1005301153-003",
        "1005301293-002",
        "1005301653-009",
        "1005301693-005",
      ]) {
        const [code, cls] = pair.split("-");

        const row = dataset.schedule.find(
          (r) => r.code === code && String(r.classCode || "").trim() === cls
        );

        expect(row).toBeDefined();

        if (row) {
          eng = applySelectKey(dataset, eng, row.offerKey, row.id, true);
        }
      }

      expect(selectedStats(dataset, eng).credits).toBe(29);
      expect(conflictWarnings(selectedRows(dataset, eng))).toEqual([]);
      expect(crossCampusWarnings(selectedRows(dataset, eng))).toEqual([]);

      // v4 将 1005301623-001 刑法总论从周六调至周一[3-5节]，选入后应准确检出与周一[3-4节]美国文学选读冲突
      const crimLaw = dataset.schedule.find(
        (r) =>
          r.code === "1005301623" && String(r.classCode || "").trim() === "001"
      );

      expect(crimLaw).toBeDefined();

      if (crimLaw) {
        eng = applySelectKey(dataset, eng, crimLaw.offerKey, crimLaw.id, true);
      }

      expect(selectedStats(dataset, eng).credits).toBe(32);
      expect(conflictWarnings(selectedRows(dataset, eng))).toEqual([
        "周一 第3-4节：美国文学选读 / 刑法总论",
      ]);
      expect(crossCampusWarnings(selectedRows(dataset, eng))).toEqual([]);
    });

    it("4. 子方向捡漏严格隔离：物联网工程(低空应用技术)251 开启捡漏不混入普通物联网工程251/252/253专选课", () => {
      const state = stateForClass(dataset, "物联网工程(低空应用技术)251");

      const strictR1 = uniqueSectionPairs(
        dataset,
        workflowCandidates(dataset, state, "round1", "", EMPTY_FILTERS, false)
      );

      const overflowR1 = uniqueSectionPairs(
        dataset,
        workflowCandidates(dataset, state, "round1", "", EMPTY_FILTERS, true)
      );

      expect(overflowR1).toEqual(strictR1);
    });
  }
);

import { describe, expect, it } from "vitest";

import { computeClosePatch } from "@/components/catalog/prior/priorProgressState";
import { OPEN_ELECTIVE_BLOCK } from "@/domain/constants";
import { computeCreditDimensionLedger } from "@/domain/creditDimensions";
import {
  applyLoadClass,
  applySelectKey,
  buildIndexedDataset,
  createDefaultState,
  selectedStats,
} from "@/domain/selector";

import { makeRow } from "./domainTestHelpers";

const buildCreditLedgerFixture = () => {
  const dataset = buildIndexedDataset({
    blocks: [
      "必修课",
      "体育",
      "专业方向选修课",
      "学科开放选修课",
      "公共外语选修课",
      "历史、政治与社会选修",
      "美育选修",
      "公共任选课",
    ],
    classes: [
      { name: "财政学241", count: 6 },
      { name: "财政学242", count: 2 },
      { name: "金融学241", count: 1 },
    ],
    generalCourses: [
      {
        gid: "g-art",
        block: "美育选修",
        code: "1600000001",
        name: "艺术导论",
        owner: "尔雅",
        credit: 2,
        online: true,
        forGrade24: true,
        searchText: "艺术导论",
      },
      {
        gid: "g-open",
        block: "公共任选课",
        code: "1504102233",
        name: "概率论与数理统计（MOOC）",
        owner: "本校",
        credit: 3,
        online: true,
        forGrade24: true,
        searchText: "概率论与数理统计",
      },
    ],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "req-preset",
        code: "1004000001",
        name: "财政学原理",
        credit: 3,
        category: "2024专业教育课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "财政学241",
        classText: "财政学241",
      }),
      makeRow({
        id: 2,
        offerKey: "guoan-mis",
        code: "1006001621",
        name: "国家安全教育",
        credit: 1,
        category: "2026综合素养拓展/公共课/国家安全教育/选修课",
        block: "其他",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 1,
        periodRaw: "一[3-4节]",
      }),
      makeRow({
        id: 3,
        offerKey: "major-lim",
        code: "1004100001",
        name: "政府预算管理",
        credit: 2,
        category: "2024专业教育课/专业限选课/限选课",
        block: "其他",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 2,
        periodRaw: "二[1-2节]",
      }),
      makeRow({
        id: 4,
        offerKey: "macro-241",
        code: "1005102333",
        name: "中级宏观经济学",
        credit: 3,
        classCode: "001",
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 2,
        periodRaw: "二[3-4节]",
      }),
      makeRow({
        id: 5,
        offerKey: "macro-242",
        code: "1005102333",
        name: "中级宏观经济学",
        credit: 3,
        classCode: "002",
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "财政学242",
        classText: "财政学242",
        weekday: 3,
        periodRaw: "三[1-2节]",
      }),
      makeRow({
        id: 6,
        offerKey: "fin-cross",
        code: "1004200100",
        name: "金融市场学",
        credit: 2,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "金融学241",
        classText: "金融学241",
        weekday: 3,
        periodRaw: "三[3-4节]",
      }),
      makeRow({
        id: 7,
        offerKey: "minor-law",
        code: "1005301123",
        name: "民法总论",
        credit: 3,
        category: "辅修/专业教育课/必修课",
        block: "必修课",
        type: "minor",
        className: "辅修班",
        adminClass: "辅修班",
        classText: "辅修班",
        weekday: 6,
        periodRaw: "六[2-5节]",
      }),
      makeRow({
        id: 8,
        offerKey: "jp-open",
        code: "1004609999",
        name: "大学日语II",
        credit: 2,
        category: "公共课/任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "新闻学251",
        classText: "新闻学251",
        weekday: 4,
        periodRaw: "四[1-2节]",
      }),
      makeRow({
        id: 9,
        offerKey: "industry-241",
        code: "1004100009",
        name: "财税实务产教融合",
        credit: 1,
        category: "2024专业教育课/专业方向课/产教融合课",
        block: "其他",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 4,
        periodRaw: "四[3-4节]",
      }),
    ],
  });

  let state = applyLoadClass(dataset, createDefaultState(), "财政学241", false);

  state = applySelectKey(dataset, state, "guoan-mis", 2, false);
  state = applySelectKey(dataset, state, "major-lim", 3, false);
  state = applySelectKey(dataset, state, "macro-242", 5, true);
  state = applySelectKey(dataset, state, "fin-cross", 6, true);
  state = applySelectKey(dataset, state, "minor-law", 7, true);
  state = applySelectKey(dataset, state, "jp-open", 8, false);
  state = applySelectKey(dataset, state, "industry-241", 9, false);
  state = {
    ...state,
    selectedMooc: ["g-art", "g-open"],
    completedModules: ["公共外语选修课"],
  };

  const ledger = computeCreditDimensionLedger(dataset, state);
  const byBlock = new Map(ledger.rows.map((r) => [r.block, r]));

  return { dataset, state, ledger, byBlock };
};

describe("credit dimension ledger", () => {
  it("normalizes rowBlock fixes directly on indexed rows for credit ledger", () => {
    const { dataset } = buildCreditLedgerFixture();

    expect(dataset.offerMap.get("guoan-mis")?.block).toBe("必修课");
    expect(dataset.offerMap.get("major-lim")?.block).toBe("专业方向选修课");
    expect(dataset.offerMap.get("industry-241")?.block).toBe("专业方向选修课");
  });

  it("computes own-class priority for 专业方向选修课 without fixed target on non-preset majors", () => {
    const { byBlock } = buildCreditLedgerFixture();

    expect(byBlock.get("专业方向选修课")?.current).toBe(6);
    expect(byBlock.get("专业方向选修课")?.toggleable).toBeFalsy();
    expect(byBlock.get("专业方向选修课")?.required).toBeNull();
  });

  it("isolates cross-major credits from 学科开放选修课 and respects completedModules", () => {
    const { dataset, state, byBlock } = buildCreditLedgerFixture();

    const ledgerWithOpenDone = computeCreditDimensionLedger(dataset, {
      ...state,
      completedModules: [...state.completedModules, "学科开放选修课"],
    });

    expect(byBlock.get("学科开放选修课")?.current).toBe(0);
    expect(byBlock.get("学科开放选修课")?.toggleable).toBeTruthy();
    expect(byBlock.get("学科开放选修课")?.required).toBeNull();
    expect(byBlock.get("学科开放选修课")?.satisfied).toBeFalsy();
    expect(
      ledgerWithOpenDone.rows.find((r) => r.block === "学科开放选修课")?.satisfied
    ).toBeTruthy();
  });

  it("tracks fixed-target general modules across manual completion and MOOCs", () => {
    const { byBlock } = buildCreditLedgerFixture();

    expect(byBlock.get("公共外语选修课")?.toggleable).toBeTruthy();
    expect(byBlock.get("公共外语选修课")?.required).toBe(2);
    expect(byBlock.get("公共外语选修课")?.satisfied).toBeTruthy();
    expect(byBlock.get("美育选修")?.current).toBe(2);
    expect(byBlock.get("美育选修")?.required).toBe(2);
  });

  it("closes the total credit reconciliation identity with selectedStats.credits", () => {
    const { ledger, byBlock } = buildCreditLedgerFixture();

    expect(byBlock.get("美育选修")?.satisfied).toBeTruthy();
    expect(byBlock.get("历史、政治与社会选修")?.required).toBe(2);
    expect(byBlock.get("历史、政治与社会选修")?.satisfied).toBeFalsy();
    expect(ledger.requiredAndPeCredits).toBe(4);
    expect(ledger.openGeneralCredits).toBe(5);
  });

  it("matches ledger sum including cross-major/minor credits to selectedStats.credits", () => {
    const { dataset, state, ledger } = buildCreditLedgerFixture();
    const stats = selectedStats(dataset, state);

    expect(ledger.crossMajorOrMinorCredits).toBe(5);
    expect(ledger.totalSelectedCredits).toBe(stats.credits);
    expect(
      ledger.electiveCurrentTotal +
        ledger.requiredAndPeCredits +
        ledger.openGeneralCredits +
        ledger.crossMajorOrMinorCredits
    ).toBe(stats.credits);
  });

  it("always emits open elective target updates when closing prior progress popover", () => {
    const { byBlock } = buildCreditLedgerFixture();

    const patch = computeClosePatch({
      drafts: {
        extDraft: "",
        moocDraft: "",
        majorPriorDraft: "",
        majorReqDraft: "",
        openReqDraft: "4",
      },
      priorExternalOnlineCredits: 0,
      priorSchoolMoocCredits: 0,
      maxPriorCredits: 20,
      currentMajorPrior: 0,
      majorRow: byBlock.get("专业方向选修课"),
      openRow: byBlock.get(OPEN_ELECTIVE_BLOCK),
      req: {},
    });

    expect(patch).toStrictEqual({
      req: {
        [OPEN_ELECTIVE_BLOCK]: 4,
      },
    });
  });
});

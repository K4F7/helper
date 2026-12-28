import { describe, expect, it } from "vitest";

import { buildSelectionSummary } from "@/domain/selectionSummary";
import {
  applyLoadClass,
  applySelectKey,
  buildIndexedDataset,
  createDefaultState,
} from "@/domain/selector";

import { makeRow } from "./domainTestHelpers";

const buildRoundTagDataset = () =>
  buildIndexedDataset({
    blocks: ["必修课", "体育", "专业方向选修课", "公共外语选修课", "公共任选课"],
    classes: [
      { name: "软件工程257", count: 5 },
      { name: "软件工程261", count: 2 },
      { name: "金融学251", count: 1 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "calc2-261",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        category: "2026专业核心基础/公共课/公共数学课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程261",
        classText: "软件工程261",
      }),
      makeRow({
        id: 2,
        offerKey: "pe2-261",
        code: "1005000651",
        name: "体育2",
        credit: 1,
        category: "公共课/体育/必修课",
        block: "体育",
        type: "pe",
        adminClass: "软件工程261",
        classText: "软件工程261",
        weekday: 2,
        periodRaw: "二[1-2节]",
      }),
      makeRow({
        id: 3,
        offerKey: "fin-elec-251",
        code: "1004200100",
        name: "金融市场学",
        credit: 2,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "金融学251",
        classText: "金融学251",
        weekday: 3,
        periodRaw: "三[1-2节]",
      }),
      makeRow({
        id: 4,
        offerKey: "tax-005",
        code: "1004009999",
        name: "税法",
        credit: 3,
        classCode: "005",
        teacher: "张老师",
        category: "2024专业教育课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 4,
        periodRaw: "四[1-2节]",
      }),
      makeRow({
        id: 5,
        offerKey: "tax-006",
        code: "1004009999",
        name: "税法",
        credit: 3,
        classCode: "006",
        teacher: "李老师",
        category: "2024专业教育课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 4,
        periodRaw: "四[3-4节]",
      }),
      makeRow({
        id: 6,
        offerKey: "pe4-257",
        code: "1005000671",
        name: "体育4",
        credit: 1,
        category: "公共课/体育/必修课",
        block: "体育",
        type: "pe",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 5,
        periodRaw: "五[1-2节]",
      }),
      makeRow({
        id: 7,
        offerKey: "se-elec-257",
        code: "1005404612",
        name: "人工智能导论",
        credit: 2,
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 5,
        periodRaw: "五[3-4节]",
      }),
      makeRow({
        id: 8,
        offerKey: "lang-257",
        code: "1004601702",
        name: "六级英语专题",
        credit: 2,
        category: "2024公共课/公共外语课/选修课",
        block: "公共外语选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 5,
        periodRaw: "五[6-7节]",
      }),
      makeRow({
        id: 9,
        offerKey: "minor-fin",
        code: "1004000774",
        name: "财务管理",
        credit: 3,
        category: "辅修/专业教育课/必修课",
        block: "必修课",
        type: "minor",
        className: "财务管理辅修班",
        adminClass: "辅修班",
        classText: "辅修班",
        weekday: 6,
        periodRaw: "六[2-5节]",
      }),
      makeRow({
        id: 10,
        offerKey: "guoan-261",
        code: "1006001621",
        name: "国家安全教育",
        credit: 1,
        category: "2026公共课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程261",
        classText: "软件工程261",
        weekday: 1,
        periodRaw: "一[6-7节]",
      }),
      makeRow({
        id: 11,
        offerKey: "guoan-other",
        code: "1006001621",
        name: "国家安全教育",
        credit: 1,
        classCode: "002",
        category: "2026公共课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "金融学261",
        classText: "金融学261",
        weekday: 1,
        periodRaw: "一[8-9节]",
      }),
      makeRow({
        id: 12,
        offerKey: "gen-r2",
        code: "1004901234",
        name: "围棋艺术",
        credit: 2,
        category: "公共课/任选课",
        block: "美育选修",
        type: "elective",
        adminClass: "新闻学251",
        classText: "新闻学251",
        weekday: 3,
        periodRaw: "三[6-7节]",
      }),
    ],
  });

const buildS25RoundTagSummary = () => {
  const dataset = buildRoundTagDataset();

  let s25 = applyLoadClass(dataset, createDefaultState(), "软件工程257", false);

  s25 = applySelectKey(dataset, s25, "calc2-261", 1, true);
  s25 = applySelectKey(dataset, s25, "fin-elec-251", 3, true);
  s25 = applySelectKey(dataset, s25, "tax-005", 4, false);
  s25 = applySelectKey(dataset, s25, "pe4-257", 6, false);
  s25 = applySelectKey(dataset, s25, "se-elec-257", 7, false);
  s25 = applySelectKey(dataset, s25, "lang-257", 8, false);
  s25 = applySelectKey(dataset, s25, "minor-fin", 9, true);
  s25 = applySelectKey(dataset, s25, "guoan-261", 10, true);
  s25 = applySelectKey(dataset, s25, "gen-r2", 12, false);

  return new Map(buildSelectionSummary(dataset, s25).selfPicked.map((x) => [x.key, x]));
};

describe("selection summary round tags", () => {
  it("tags freshman national-security choice as 大一 (roundOrder 0) in selection summary", () => {
    const dataset = buildIndexedDataset({
      blocks: ["必修课", "公共任选课"],
      classes: [{ name: "软件工程261", count: 1 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: "guoan-online",
          code: "1002300011",
          name: "当代大学生国家安全教育",
          credit: 1,
          category: "公共课/任选课",
          block: "公共任选课",
          type: "open",
          adminClass: "软件工程261",
          classText: "软件工程261",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
        }),
      ],
    });

    const state = applySelectKey(
      dataset,
      applyLoadClass(dataset, createDefaultState(), "软件工程261", false),
      "guoan-online",
      1,
      false
    );

    const summary = buildSelectionSummary(dataset, state);

    expect(summary.selfPicked[0]?.roundTag).toBe("大一");
    expect(summary.selfPicked[0]?.roundOrder).toBe(0);
  });

  it("tags cross-scope retakes, electives, and guoan as 二轮 with isCrossScope", () => {
    const byKey = buildS25RoundTagSummary();

    expect(byKey.get("calc2-261")?.roundTag).toBe("二轮");
    expect(byKey.get("calc2-261")?.isCrossScope).toBeTruthy();
    expect(byKey.get("fin-elec-251")?.roundTag).toBe("二轮");
    expect(byKey.get("fin-elec-251")?.isCrossScope).toBeTruthy();
    expect(byKey.get("guoan-261")?.roundTag).toBe("二轮");
  });

  it("tags in-scope round2 and own-class round1 entries accurately", () => {
    const byKey = buildS25RoundTagSummary();

    expect(byKey.get("guoan-261")?.isCrossScope).toBeTruthy();
    expect(byKey.get("gen-r2")?.roundTag).toBe("二轮");
    expect(byKey.get("gen-r2")?.isCrossScope).toBeUndefined();
    expect(byKey.get("tax-005")?.roundTag).toBe("一轮");
    expect(byKey.get("tax-005")?.isCrossScope).toBeUndefined();
  });

  it("tags own-class PE, major elective, foreign language elective, and minor entries accurately", () => {
    const byKey = buildS25RoundTagSummary();

    expect(byKey.get("pe4-257")?.roundTag).toBe("一轮");
    expect(byKey.get("se-elec-257")?.roundTag).toBe("一轮");
    expect(byKey.get("lang-257")?.roundTag).toBe("一轮");
    expect(byKey.get("minor-fin")?.roundTag).toBe("辅修");
    expect(byKey.get("minor-fin")?.roundOrder).toBe(1);
  });

  it("tags cross-grade PE as 二轮 and distinguishes own vs other freshman national security", () => {
    const dataset = buildRoundTagDataset();

    const s25Pe2 = applySelectKey(
      dataset,
      applyLoadClass(dataset, createDefaultState(), "软件工程257", false),
      "pe2-261",
      2,
      true
    );

    const pe2Entry = buildSelectionSummary(dataset, s25Pe2).selfPicked.find(
      (x) => x.key === "pe2-261"
    );

    const s26Base = applyLoadClass(dataset, createDefaultState(), "软件工程261", false);

    const ownGuoan = buildSelectionSummary(
      dataset,
      applySelectKey(dataset, s26Base, "guoan-261", 10, false)
    ).selfPicked.find((x) => x.key === "guoan-261");

    expect(pe2Entry?.roundTag).toBe("二轮");
    expect(pe2Entry?.isCrossScope).toBeTruthy();
    expect(ownGuoan?.roundTag).toBe("大一");
    expect(ownGuoan?.roundOrder).toBe(0);
    expect(ownGuoan?.isCrossScope).toBeUndefined();
  });

  it("tags another class's freshman national security as 二轮 with isCrossScope", () => {
    const dataset = buildRoundTagDataset();

    const s26Base = applyLoadClass(dataset, createDefaultState(), "软件工程261", false);

    const otherGuoan = buildSelectionSummary(
      dataset,
      applySelectKey(dataset, s26Base, "guoan-other", 11, true)
    ).selfPicked.find((x) => x.key === "guoan-other");

    expect(otherGuoan?.roundTag).toBe("二轮");
    expect(otherGuoan?.isCrossScope).toBeTruthy();
  });
});

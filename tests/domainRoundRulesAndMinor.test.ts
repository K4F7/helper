import { describe, expect, it } from "vitest";

import { retakeCandidates, workflowCandidates } from "@/domain/candidates";
import { assignBlockStacks } from "@/domain/courseMeta";
import { conflictWarnings } from "@/domain/risks";
import { buildSelectionSummary } from "@/domain/selectionSummary";
import {
  applyLoadClass,
  applySelectKey,
  buildIndexedDataset,
  createDefaultState,
  inferMoocRowCampus,
  pruneStaleMajorElectiveSelections,
  selectedRows,
  selectedStats,
} from "@/domain/selector";
import type { UserState } from "@/domain/types";

import { makeRow } from "./domainTestHelpers";

const buildMinorFixture = () => {
  const dataset = buildIndexedDataset({
    blocks: ["必修课", "专业方向选修课"],
    classes: [{ name: "软件工程253", count: 2 }],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "fin-minor",
        code: "1004000774",
        name: "财务管理",
        credit: 3,
        teacher: "吴娜",
        category: "2024专业教育课/专业必修课/必修课",
        block: "必修课",
        type: "minor",
        className: "辅修班",
        adminClass: "软件工程253,法学241",
        classText: "辅修班 软件工程253,法学241",
        weekday: 6,
        start: 2,
        end: 5,
        periodRaw: "六[2-5节]",
        campus: "麦庐校区",
      }),
      makeRow({
        id: 2,
        offerKey: "sat-elective",
        code: "1005405611",
        name: "学科竞赛指导",
        credit: 1,
        teacher: "陈爱国",
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "软件工程253",
        classText: "软件工程253",
        weekday: 6,
        start: 4,
        end: 5,
        periodRaw: "六[4-5节]",
        campus: "麦庐校区",
      }),
    ],
  });

  const state = applyLoadClass(dataset, createDefaultState(), "软件工程253", false);

  return { dataset, state };
};

const buildRound2CampusFixture = () => {
  const dataset = buildIndexedDataset({
    blocks: ["必修课", "美育选修", "公共任选课"],
    classes: [
      { name: "软件工程257", count: 2 },
      { name: "新闻学251", count: 1 },
      { name: "经济学251", count: 1 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "anchor-mailu",
        code: "1005404152",
        name: "需求工程",
        adminClass: "软件工程257",
        classText: "软件工程257",
        campus: "麦庐校区",
      }),
      makeRow({
        id: 2,
        offerKey: "anchor-law-mailu",
        code: "1005300001",
        name: "法学导论",
        adminClass: "法学251",
        classText: "法学251",
        campus: "麦庐校区",
      }),
      makeRow({
        id: 3,
        offerKey: "anchor-econ-jiaoqiao",
        code: "1004100001",
        name: "微观经济学",
        adminClass: "经济学251",
        classText: "经济学251",
        campus: "蛟桥校区",
      }),
      makeRow({
        id: 4,
        offerKey: "go-mailu",
        code: "1004900001",
        name: "围棋艺术",
        category: "公共课/任选课",
        block: "美育选修",
        type: "elective",
        adminClass: "新闻学251",
        classText: "新闻学251",
        campus: "麦庐校区",
      }),
      makeRow({
        id: 5,
        offerKey: "go-jiaoqiao",
        code: "1004900002",
        name: "蛟桥围棋",
        category: "公共课/任选课",
        block: "美育选修",
        type: "elective",
        adminClass: "经济学251",
        classText: "经济学251",
        campus: "蛟桥校区",
      }),
      makeRow({
        id: 6,
        offerKey: "mooc-001",
        code: "1504900010",
        name: "影视鉴赏（MOOC）",
        category: "公共课/任选课",
        block: "美育选修",
        type: "elective",
        classCode: "001",
        adminClass: "经济学233",
        classText: "经济学233",
        campus: "",
        weekday: 0,
        start: 0,
        end: 0,
        periodRaw: "",
      }),
      makeRow({
        id: 7,
        offerKey: "mooc-002",
        code: "1504900010",
        name: "影视鉴赏（MOOC）",
        category: "公共课/任选课",
        block: "美育选修",
        type: "elective",
        classCode: "002",
        adminClass: "25法学S3班",
        classText: "25法学S3班",
        campus: "",
        weekday: 0,
        start: 0,
        end: 0,
        periodRaw: "",
      }),
    ],
  });

  const state: UserState = {
    ...createDefaultState(),
    currentClass: "软件工程257",
    lockedKeys: ["anchor-mailu"],
    selectedKeys: ["anchor-mailu"],
  };

  return { dataset, state };
};

describe("262 round routing and minor class rules", () => {
  it("shows same-campus offline 公共课/任选课 in round2 and ignores placeholder class queries", () => {
    const { dataset, state } = buildRound2CampusFixture();
    const round2 = workflowCandidates(dataset, state, "round2", "");

    expect(round2.map((c) => c.name)).toStrictEqual(["围棋艺术"]);
    expect(workflowCandidates(dataset, state, "round2", "新闻学")).toStrictEqual([]);
    expect(inferMoocRowCampus(dataset, dataset.schedule[5])).toBe("蛟桥校区");
    expect(inferMoocRowCampus(dataset, dataset.schedule[6])).toBe("麦庐校区");
  });

  it("matches 15* MOOCs by inferred campus, counts them as online, and retains them on append load", () => {
    const { dataset, state } = buildRound2CampusFixture();
    const online = workflowCandidates(dataset, state, "online", "");
    const withMooc = applySelectKey(dataset, state, "mooc-002");
    const statsWithMooc = selectedStats(dataset, withMooc);
    const reloaded = applyLoadClass(dataset, withMooc, "软件工程257", true);

    expect(online).toHaveLength(1);
    expect(online[0].sessions.map((s) => s.offerKey)).toStrictEqual(["mooc-002"]);
    expect(statsWithMooc.online).toBe(1);
    expect(statsWithMooc.offline).toBe(1);
    expect(reloaded.selectedKeys).toContain("mooc-002");
  });

  it("routes 公共外语选修课 to round1 with exact class match and filters mislabeled cross-major law minors", () => {
    const manyClasses = [
      "软件工程257",
      "经济学251",
      "财政学251",
      "金融学251",
      "会计学251",
      "税收学251",
      "国际贸易251",
      "统计学251",
      "新闻学251",
      "社会工作251",
      "商务英语251",
      "物联网工程251",
      "人工智能251",
    ].join(",");

    const dataset = buildIndexedDataset({
      blocks: ["公共外语选修课", "必修课"],
      classes: [{ name: "软件工程257", count: 2 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: "cet6-257",
          code: "1004601702",
          name: "六级英语专题",
          category: "2024公共课/公共外语课/选修课",
          block: "公共外语选修课",
          type: "elective",
          adminClass: "软件工程257,软件工程258",
          classText: "软件工程257,软件工程258",
        }),
        makeRow({
          id: 2,
          offerKey: "cet6-other",
          code: "1004601702",
          name: "六级英语专题",
          category: "2024公共课/公共外语课/选修课",
          block: "公共外语选修课",
          type: "elective",
          adminClass: "会计学251",
          classText: "会计学251",
        }),
        makeRow({
          id: 3,
          offerKey: "law-minor-unlabeled",
          code: "1005301123",
          name: "民法总论",
          category: "2024专业教育课/专业必修课/必修课",
          block: "必修课",
          type: "major",
          unit: "法学院",
          adminClass: manyClasses,
          classText: manyClasses,
        }),
      ],
    });

    const state: UserState = {
      ...createDefaultState(),
      currentClass: "软件工程257",
    };

    const round1 = workflowCandidates(dataset, state, "round1", "");

    expect(round1.map((c) => c.name)).toStrictEqual(["六级英语专题"]);
    expect(round1[0].sessions.map((s) => s.offerKey)).toStrictEqual(["cet6-257"]);
    expect(workflowCandidates(dataset, state, "round2", "")).toStrictEqual([]);
  });

  it("merges 26-grade freshman 国安二选一 into round1 as mutually exclusive and hides 体育2", () => {
    const dataset = buildIndexedDataset({
      blocks: ["必修课", "体育", "其他课程"],
      classes: [{ name: "软件工程261", count: 3 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: "ns-offline",
          code: "1006001621",
          name: "国家安全教育",
          credit: 1,
          category: "2026综合素养拓展/公共课/国家安全教育/选修课",
          block: "其他课程",
          type: "elective",
          adminClass: "软件工程261",
          classText: "软件工程261",
          weekday: 2,
          start: 10,
          end: 11,
          periodRaw: "二[10-11节]",
        }),
        makeRow({
          id: 2,
          offerKey: "ns-online",
          code: "1002300011",
          name: "当代大学生国家安全教育",
          credit: 1,
          category: "2026综合素养拓展/公共课/国家安全教育/必修课",
          block: "必修课",
          type: "major",
          adminClass: "软件工程261",
          classText: "软件工程261",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
        }),
        makeRow({
          id: 3,
          offerKey: "pe2-261",
          code: "1005000651",
          name: "体育2",
          credit: 1,
          category: "2026综合素养拓展/公共课/体育课/必修课",
          block: "体育",
          type: "pe",
          adminClass: "软件工程261",
          classText: "软件工程261",
        }),
      ],
    });

    const state: UserState = {
      ...createDefaultState(),
      currentClass: "软件工程261",
    };

    const round1 = workflowCandidates(dataset, state, "round1", "");
    const afterOnline = applySelectKey(dataset, state, "ns-online");
    const afterOffline = applySelectKey(dataset, afterOnline, "ns-offline");

    expect(round1.map((c) => c.code).sort()).toStrictEqual(["1002300011", "1006001621"]);
    expect(workflowCandidates(dataset, state, "round2", "")).toStrictEqual([]);
    expect(workflowCandidates(dataset, state, "online", "")).toStrictEqual([]);
    expect(afterOnline.selectedKeys).toStrictEqual(["ns-online"]);
    expect(afterOffline.selectedKeys).toStrictEqual(["ns-offline"]);
  });

  it("blocks minor classes from main tabs", () => {
    const { dataset, state } = buildMinorFixture();

    expect(state.lockedKeys).not.toContain("fin-minor");
    expect(workflowCandidates(dataset, state, "round1", "").map((c) => c.code)).not.toContain(
      "1004000774"
    );
    expect(workflowCandidates(dataset, state, "round2", "")).toStrictEqual([]);
    expect(workflowCandidates(dataset, state, "online", "")).toStrictEqual([]);
  });

  it("searches, labels, selects, and preserves minor classes in retake flow", () => {
    const { dataset, state } = buildMinorFixture();
    const hits = retakeCandidates(dataset, state, "财务管理 辅修");
    const withMinor = applySelectKey(dataset, state, "fin-minor", 1, true);

    expect(hits).toHaveLength(1);
    expect(hits[0].sessions[0].option).toBe("辅修班");
    expect(selectedRows(dataset, withMinor).map((r) => r.offerKey)).toContain("fin-minor");
    expect(selectedStats(dataset, withMinor).credits).toBe(3);
    expect(pruneStaleMajorElectiveSelections(dataset, withMinor).selectedKeys).toContain(
      "fin-minor"
    );
  });

  it("detects conflict warnings between selected minor class and overlapping Saturday elective", () => {
    const { dataset, state } = buildMinorFixture();
    const withMinor = applySelectKey(dataset, state, "fin-minor", 1, true);

    const withSatBoth = applySelectKey(dataset, withMinor, "sat-elective", 2, false);

    const warns = conflictWarnings(selectedRows(dataset, withSatBoth));

    expect(warns.length).toBeGreaterThan(0);
    expect(warns[0]).toContain("财务管理");
    expect(warns[0]).toContain("学科竞赛指导");
  });

  it("stacks overlapping minor block side-by-side and tags minor summary entries as 辅修", () => {
    const { dataset, state } = buildMinorFixture();
    const withMinor = applySelectKey(dataset, state, "fin-minor", 1, true);

    const withSatBoth = applySelectKey(dataset, withMinor, "sat-elective", 2, false);

    const stacked = assignBlockStacks(
      selectedRows(dataset, withSatBoth).map((r) => ({ ...r, _pending: false }))
    );

    const minorSummary = buildSelectionSummary(dataset, withMinor);

    expect(stacked).toHaveLength(2);
    expect(stacked.every((b) => b._stackTotal === 2)).toBeTruthy();
    expect(new Set(stacked.map((b) => b._stack))).toStrictEqual(new Set([0, 1]));
    expect(minorSummary.selfPicked[0]?.roundTag).toBe("辅修");
    expect(minorSummary.selfPicked[0]?.roundOrder).toBe(1);
  });
});

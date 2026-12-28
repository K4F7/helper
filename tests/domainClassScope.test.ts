import { describe, expect, it } from "vitest";

import { workflowCandidates } from "@/domain/candidates";
import {
  applyAddBackup,
  applyClearMajorOverflowSelections,
  applySelectKey,
  applyUndo,
  backupPrimaryId,
  buildIndexedDataset,
  createDefaultState,
  hasMajorOverflowSelections,
  pruneStaleMajorElectiveSelections,
} from "@/domain/selector";
import type { UserState } from "@/domain/types";

import { makeRow } from "./domainTestHelpers";

const buildScopeDataset = () =>
  buildIndexedDataset({
    blocks: ["学科开放选修课", "专业方向选修课"],
    classes: [
      { name: "软件工程251", count: 2 },
      { name: "软件工程257", count: 2 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "ai-251",
        code: "1005404612",
        name: "人工智能导论",
        teacher: "张迎梅",
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程251,软件工程2510",
        classText: "软件工程251,软件工程2510",
        weekday: 2,
        start: 6,
        end: 7,
        periodRaw: "二[6-7节]",
      }),
      makeRow({
        id: 2,
        offerKey: "ai-257",
        code: "1005404612",
        name: "人工智能导论",
        teacher: "胡蓉",
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 4,
        start: 6,
        end: 7,
        periodRaw: "四[6-7节]",
      }),
      makeRow({
        id: 3,
        offerKey: "ext-16",
        code: "1602300101",
        name: "《时间简史》导读(尔雅网络课程)",
        teacher: "网课老师",
        category: "公共课/任选课",
        block: "科学、技术与方法选修",
        type: "elective",
        adminClass: "经济学(拔尖基地班)231",
        classText: "经济学(拔尖基地班)231",
        weekday: 0,
        start: 0,
        end: 0,
        periodRaw: "",
      }),
    ],
  });

const buildOverflowFixture = () => {
  const dataset = buildIndexedDataset({
    blocks: ["学科开放选修课"],
    classes: [
      { name: "软件工程251", count: 1 },
      { name: "软件工程257", count: 1 },
      { name: "软件工程241", count: 1 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 20,
        offerKey: "ai-251",
        code: "1005404612",
        name: "人工智能导论",
        teacher: "张迎梅",
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程251",
        classText: "软件工程251",
      }),
      makeRow({
        id: 21,
        offerKey: "ai-257",
        code: "1005404612",
        name: "人工智能导论",
        teacher: "胡蓉",
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
      }),
      makeRow({
        id: 22,
        offerKey: "ai-241",
        code: "1005404612",
        name: "人工智能导论",
        teacher: "老年级老师",
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程241",
        classText: "软件工程241",
      }),
      makeRow({
        id: 23,
        offerKey: "other-major",
        code: "1004200100",
        name: "金融市场学",
        teacher: "金融老师",
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "金融学251",
        classText: "金融学251",
      }),
    ],
  });

  const state: UserState = {
    ...createDefaultState(),
    currentClass: "软件工程257",
  };

  return { dataset, state };
};

describe("strict class scope for round1 major electives", () => {
  it("only shows teaching classes whose 合班信息 explicitly includes the active class", () => {
    const dataset = buildScopeDataset();

    const state: UserState = {
      ...createDefaultState(),
      currentClass: "软件工程257",
    };

    const round1 = workflowCandidates(dataset, state, "round1", "");

    expect(round1).toHaveLength(1);
    expect(round1[0].name).toBe("人工智能导论");
    expect(round1[0].teacher).toBe("胡蓉");
    expect(round1[0].sessions).toHaveLength(1);
    expect(round1[0].sessions[0].offerKey).toBe("ai-257");
  });

  it("keeps external 16* online courses open university-wide", () => {
    const dataset = buildScopeDataset();

    const state: UserState = {
      ...createDefaultState(),
      currentClass: "软件工程257",
    };

    const online = workflowCandidates(dataset, state, "online", "");

    expect(online.map((c) => c.code)).toContain("1602300101");
  });

  it("prunes stale non-class major electives from persisted state while keeping valid picks and retakes", () => {
    const dataset = buildIndexedDataset({
      blocks: ["学科开放选修课", "必修课"],
      classes: [
        { name: "软件工程251", count: 1 },
        { name: "软件工程257", count: 1 },
      ],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 10,
          offerKey: "ai-251",
          code: "1005404612",
          name: "人工智能导论",
          teacher: "张迎梅",
          category: "2024专业教育课/学科开放课/选修课",
          block: "学科开放选修课",
          type: "elective",
          adminClass: "软件工程251,软件工程2510",
          classText: "软件工程251,软件工程2510",
        }),
        makeRow({
          id: 11,
          offerKey: "ai-257",
          code: "1005404612",
          name: "人工智能导论",
          teacher: "胡蓉",
          category: "2024专业教育课/学科开放课/选修课",
          block: "学科开放选修课",
          type: "elective",
          adminClass: "软件工程257",
          classText: "软件工程257",
        }),
        makeRow({
          id: 12,
          offerKey: "calc-retake",
          code: "1004703434",
          name: "微积分II",
          teacher: "李小侠",
          category: "2026专业核心基础/公共课/公共数学课/必修课",
          block: "必修课",
          type: "major",
          adminClass: "金融学261",
          classText: "金融学261",
        }),
      ],
    });

    const staleState: UserState = {
      ...createDefaultState(),
      currentClass: "软件工程257",
      selectedKeys: ["ai-251", "ai-257", "calc-retake"],
      selectedRowIds: ["10", "11", "12"],
      pendingKeys: ["ai-251"],
      backups: {
        "course:ai-251": [{ kind: "course", key: "ai-257" }],
        "course:ai-257": [{ kind: "course", key: "ai-251" }],
      },
    };

    const cleaned = pruneStaleMajorElectiveSelections(dataset, staleState);

    expect(cleaned.selectedKeys).toStrictEqual(["ai-257", "calc-retake"]);
    expect(cleaned.selectedRowIds).toStrictEqual(["11", "12"]);
    expect(cleaned.pendingKeys).toStrictEqual([]);
    expect(cleaned.backups).toStrictEqual({});
  });

  it("includes same-grade same-major sibling sections tagged isOverflow when 捡漏 mode is enabled", () => {
    const { dataset, state } = buildOverflowFixture();

    const withOverflow = workflowCandidates(dataset, state, "round1", "", undefined, true);

    const [{ sessions }] = withOverflow;

    expect(withOverflow).toHaveLength(1);
    expect(sessions.map((s) => s.offerKey).sort()).toStrictEqual(["ai-251", "ai-257"]);
    expect(sessions.find((s) => s.offerKey === "ai-257")?.isOverflow).toBeFalsy();
    expect(sessions.find((s) => s.offerKey === "ai-251")?.isOverflow).toBeTruthy();
  });

  it("clears overflow picks with undo when turning off 捡漏 while preserving other-major picks", () => {
    const { dataset, state } = buildOverflowFixture();

    let picked = applySelectKey(dataset, state, "ai-251", undefined, true);
    picked = applySelectKey(dataset, picked, "other-major", undefined, true);

    const cleared = applyClearMajorOverflowSelections(dataset, picked);
    const restored = applyUndo(cleared);

    expect(picked.selectedKeys).toStrictEqual(["ai-251", "other-major"]);
    expect(hasMajorOverflowSelections(dataset, picked)).toBeTruthy();
    expect(cleared.selectedKeys).toStrictEqual(["other-major"]);
    expect(hasMajorOverflowSelections(dataset, cleared)).toBeFalsy();
    expect(restored.selectedKeys).toStrictEqual(["ai-251", "other-major"]);
  });

  it("detects and clears backup-only overflow selections", () => {
    const { dataset, state } = buildOverflowFixture();

    let picked = applySelectKey(dataset, state, "ai-251", undefined, true);
    picked = applySelectKey(dataset, picked, "other-major", undefined, true);

    const cleared = applyClearMajorOverflowSelections(dataset, picked);
    const restored = applyUndo(cleared);

    const withOverflowBackup = applyAddBackup(cleared, backupPrimaryId("course", "other-major"), {
      kind: "course",
      key: "ai-251",
    });

    const clearedBackup = applyClearMajorOverflowSelections(dataset, withOverflowBackup);

    expect(hasMajorOverflowSelections(dataset, restored)).toBeTruthy();
    expect(hasMajorOverflowSelections(dataset, withOverflowBackup)).toBeTruthy();
    expect(hasMajorOverflowSelections(dataset, clearedBackup)).toBeFalsy();
  });
});

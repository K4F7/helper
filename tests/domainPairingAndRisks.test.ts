import { describe, expect, it } from "vitest";

import {
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  applySelectKeyWithPair,
  findMatchingPartnerOffering,
  findPairedAdminCourse,
} from "@/domain/pairing";
import { conflictWarnings, crossCampusWarnings, currentConflictKeys } from "@/domain/risks";
import { applyUndo, buildIndexedDataset, createDefaultState } from "@/domain/selector";
import type { UserState } from "@/domain/types";

import { makeRow } from "./domainTestHelpers";

describe("risks", () => {
  it("skips disjoint odd/even weeks without reporting conflicts", () => {
    const a = makeRow({
      id: 1,
      offerKey: "a",
      name: "课程A",
      weeks: [1, 3, 5, 7],
    });

    const b = makeRow({
      id: 2,
      offerKey: "b",
      name: "课程B",
      weeks: [2, 4, 6, 8],
    });

    expect(currentConflictKeys([a, b]).size).toBe(0);
    expect(conflictWarnings([a, b], 1)).toStrictEqual([]);
  });

  it("detects overlapping weeks and formats warning messages", () => {
    const a = makeRow({
      id: 1,
      offerKey: "a",
      name: "课程A",
      weeks: [1, 3, 5, 7],
    });

    const c = makeRow({
      id: 3,
      offerKey: "c",
      name: "课程C",
      weeks: [1, 3, 5, 7, 9],
    });

    const keys = currentConflictKeys([a, c]);

    expect(keys.has("a")).toBeTruthy();
    expect(keys.has("c")).toBeTruthy();
    expect(conflictWarnings([a, c], 2)).toStrictEqual([
      "周一 第1-2节：课程A / 课程C（第 1-7 周(单)）",
    ]);
    expect(conflictWarnings([a, c], 1)).toStrictEqual(["周一 第1-2节：课程A / 课程C"]);
  });

  it("flags tight consecutive cross-campus classes and general cross-campus pairs across days or weeks", () => {
    const r1 = makeRow({
      id: 1,
      offerKey: "a",
      weekday: 2,
      start: 1,
      end: 2,
      periodRaw: "二[1-2节]",
      campus: "东区",
      weeks: [1, 2, 3],
    });

    const r2 = makeRow({
      id: 2,
      offerKey: "b",
      weekday: 2,
      start: 3,
      end: 4,
      periodRaw: "二[3-4节]",
      campus: "西区",
      weeks: [3, 4],
    });

    const rSameCampus = makeRow({
      id: 3,
      offerKey: "c",
      weekday: 2,
      start: 3,
      end: 4,
      periodRaw: "二[3-4节]",
      campus: "东区",
      weeks: [1, 2],
    });

    const rDisjointWeek = makeRow({
      id: 4,
      offerKey: "d",
      weekday: 2,
      start: 3,
      end: 4,
      periodRaw: "二[3-4节]",
      campus: "西区",
      weeks: [10, 11],
    });

    const rOtherDay = makeRow({
      id: 6,
      offerKey: "f",
      weekday: 4,
      start: 5,
      end: 6,
      periodRaw: "四[5-6节]",
      campus: "西区",
      weeks: [1, 2],
    });

    const rOverlapSlot = makeRow({
      id: 5,
      offerKey: "e",
      weekday: 2,
      start: 2,
      end: 3,
      periodRaw: "二[2-3节]",
      campus: "西区",
      weeks: [1, 2],
    });

    expect(crossCampusWarnings([r1, r2])).toStrictEqual(["周二 二[1-2节] 东区 → 二[3-4节] 西区"]);
    expect(crossCampusWarnings([r1, rSameCampus])).toStrictEqual([]);
    expect(crossCampusWarnings([r1, rDisjointWeek])).toStrictEqual(["不允许跨校区：东区 / 西区"]);
    expect(crossCampusWarnings([r1, rOtherDay])).toStrictEqual(["不允许跨校区：东区 / 西区"]);
    expect(crossCampusWarnings([r1, rOverlapSlot])).toStrictEqual(["不允许跨校区：东区 / 西区"]);
  });
});

describe("pairing", () => {
  const dataset = buildIndexedDataset({
    blocks: ["必修课"],
    classes: [
      { name: "示例251", count: 2 },
      { name: "示例252", count: 2 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "theory-1",
        code: "T1",
        name: "软件设计原理",
        credit: 2,
        teacher: "李老师",
        classCode: "001",
        adminClass: "示例251",
        classText: "示例251",
      }),
      makeRow({
        id: 2,
        offerKey: "theory-2",
        code: "T1",
        name: "软件设计原理",
        credit: 2,
        teacher: "王老师",
        classCode: "002",
        adminClass: "示例252",
        classText: "示例252",
        weekday: 3,
        periodRaw: "三[1-2节]",
      }),
      makeRow({
        id: 3,
        offerKey: "prac-1",
        code: "P1",
        name: "软件设计原理实践",
        credit: 1,
        teacher: "李老师",
        classCode: "001",
        adminClass: "示例251",
        classText: "示例251",
        weekday: 2,
        periodRaw: "二[3-4节]",
        start: 3,
        end: 4,
      }),
      makeRow({
        id: 4,
        offerKey: "prac-2",
        code: "P1",
        name: "软件设计原理实践",
        credit: 1,
        teacher: "王老师",
        classCode: "002",
        adminClass: "示例252",
        classText: "示例252",
        weekday: 4,
        periodRaw: "四[3-4节]",
        start: 3,
        end: 4,
      }),
    ],
  });

  it("pairs theory and practice presets and matches swapped partner class", () => {
    const state = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["theory-1", "prac-1"],
      selectedKeys: ["theory-2", "prac-1"],
    };

    const theoryPreset = dataset.offerMap.get("theory-1");
    const theoryCurrent = dataset.offerMap.get("theory-2");
    const pracPreset = dataset.offerMap.get("prac-1");

    if (!theoryPreset || !theoryCurrent || !pracPreset) {
      throw new Error("Expected pairing fixture offers to exist");
    }

    const matched = findMatchingPartnerOffering(dataset, theoryCurrent, pracPreset);

    const pairInfo = findPairedAdminCourse(dataset, state, theoryPreset, theoryCurrent);

    expect(matched?.offerKey).toBe("prac-2");
    expect(pairInfo?.partnerPreset.offerKey).toBe("prac-1");
    expect(pairInfo?.partnerIsPractice).toBeTruthy();
    expect(pairInfo?.matchedOffering?.offerKey).toBe("prac-2");
    expect(pairInfo?.isMatched).toBeFalsy();
  });

  it("switches paired partner with single-step undo", () => {
    const baseState = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["prac-1"],
      selectedKeys: ["theory-2", "prac-1"],
    };

    const synced = applySelectAdminPartner(dataset, baseState, "prac-2");

    expect(synced.selectedKeys).toContain("prac-2");
    expect(synced.selectedKeys).not.toContain("prac-1");
    expect(synced.lockedKeys).not.toContain("prac-1");
    expect(synced.history).toHaveLength(1);
  });

  it("restores paired partner preset with re-lock", () => {
    const baseState = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["prac-1"],
      selectedKeys: ["theory-2", "prac-1"],
    };

    const synced = applySelectAdminPartner(dataset, baseState, "prac-2");
    const restored = applyRestoreAdminPreset(dataset, synced, "prac-1");

    expect(restored.selectedKeys).toContain("prac-1");
    expect(restored.selectedKeys).not.toContain("prac-2");
    expect(restored.lockedKeys).toContain("prac-1");
    expect(restored.history).toHaveLength(2);
  });

  it("auto-swaps paired practice/theory in one history step when swapping an admin preset", () => {
    const baseState = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["theory-1", "prac-1"],
      selectedKeys: ["theory-1", "prac-1"],
    };

    const swapped = applySelectAdminPartner(dataset, baseState, "theory-2", 2);

    expect(swapped.selectedKeys).toContain("theory-2");
    expect(swapped.selectedKeys).toContain("prac-2");
    expect(swapped.selectedKeys).not.toContain("theory-1");
    expect(swapped.selectedKeys).not.toContain("prac-1");
    expect(swapped.lockedKeys).toStrictEqual([]);
  });

  it("reverts paired admin swap together in a single undo step", () => {
    const baseState = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["theory-1", "prac-1"],
      selectedKeys: ["theory-1", "prac-1"],
    };

    const swapped = applySelectAdminPartner(dataset, baseState, "theory-2", 2);
    const undone = applyUndo(swapped);

    expect(swapped.history).toHaveLength(1);
    expect(undone.selectedKeys).toStrictEqual(["theory-1", "prac-1"]);
    expect(undone.lockedKeys).toStrictEqual(["theory-1", "prac-1"]);
  });

  it("auto-restores and re-locks paired practice when restoring admin theory preset", () => {
    const baseState = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["theory-1", "prac-1"],
      selectedKeys: ["theory-1", "prac-1"],
    };

    const swapped = applySelectAdminPartner(dataset, baseState, "theory-2", 2);
    const restored = applyRestoreAdminPreset(dataset, swapped, "theory-1");

    expect(restored.selectedKeys).toContain("theory-1");
    expect(restored.selectedKeys).toContain("prac-1");
    expect(restored.lockedKeys).toContain("theory-1");
    expect(restored.lockedKeys).toContain("prac-1");
  });

  it("auto-selects paired practice/theory course when self-picking an elective", () => {
    const electiveDs = buildIndexedDataset({
      blocks: ["专业方向选修课"],
      classes: [{ name: "会计251", count: 2 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 21,
          offerKey: "erp-theory",
          code: "E101",
          name: "ERP-财务管理",
          teacher: "刘老师",
          category: "2024专业教育课/专业方向课/选修课",
          block: "专业方向选修课",
          type: "elective",
          classCode: "001",
          adminClass: "会计251",
          classText: "会计251",
          weekday: 1,
          start: 1,
          end: 2,
        }),
        makeRow({
          id: 22,
          offerKey: "erp-lab",
          code: "E102",
          name: "ERP实验",
          teacher: "刘老师",
          category: "2024专业教育课/专业方向课/选修课",
          block: "专业方向选修课",
          type: "elective",
          classCode: "001",
          adminClass: "会计251",
          classText: "会计251",
          weekday: 3,
          start: 3,
          end: 4,
        }),
      ],
    });

    const baseState: UserState = {
      ...createDefaultState(),
      currentClass: "会计251",
    };

    const picked = applySelectKeyWithPair(electiveDs, baseState, "erp-theory", 21, false);

    const undone = applyUndo(picked);

    expect(picked.selectedKeys).toHaveLength(2);
    expect(picked.selectedKeys).toContain("erp-theory");
    expect(picked.selectedKeys).toContain("erp-lab");
    expect(picked.history).toHaveLength(1);
    expect(undone.selectedKeys).toStrictEqual([]);
  });
});

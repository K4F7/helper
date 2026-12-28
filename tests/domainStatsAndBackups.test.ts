import { describe, expect, it } from "vitest";

import { selectedExternalOnlineCredits, selectedSchoolMoocCredits } from "@/domain/candidates";
import { buildSelectionSummary } from "@/domain/selectionSummary";
import {
  applyAddBackup,
  applyRemoveBackup,
  applyRemoveKey,
  applyUndo,
  backupPrimaryId,
  buildIndexedDataset,
  createDefaultState,
  selectedStats,
} from "@/domain/selector";
import type { CourseDataset, UserState } from "@/domain/types";

import { makeRow } from "./domainTestHelpers";

const buildBackupFixture = () => {
  const dataset = buildIndexedDataset({
    blocks: ["公共任选课"],
    classes: [{ name: "示例251", count: 1 }],
    generalCourses: [
      {
        gid: "g-bak",
        block: "公共任选课",
        code: "1500000001",
        name: "备选网课",
        owner: "本校",
        credit: 2,
        online: true,
        forGrade24: true,
        searchText: "备选网课",
      },
    ],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "self-main",
        code: "E1",
        name: "主选公选",
        category: "公共任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "",
        classText: "",
      }),
      makeRow({
        id: 2,
        offerKey: "bak-1",
        code: "E2",
        name: "备选一",
        category: "公共任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "",
        classText: "",
      }),
      makeRow({
        id: 3,
        offerKey: "bak-2",
        code: "E3",
        name: "备选二",
        category: "公共任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "",
        classText: "",
      }),
      makeRow({
        id: 4,
        offerKey: "bak-4",
        code: "E4",
        name: "备选四",
        category: "公共任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "",
        classText: "",
      }),
    ],
  });

  const primaryId = backupPrimaryId("course", "self-main");

  const baseState: UserState = {
    ...createDefaultState(),
    currentClass: "示例251",
    selectedKeys: ["self-main"],
  };

  return { dataset, primaryId, baseState };
};

describe(selectedStats, () => {
  it("splits locked and elective credits, deduplicates repeated course identity, and counts MOOCs", () => {
    const raw: CourseDataset = {
      blocks: ["必修课", "美育选修"],
      classes: [{ name: "示例251", count: 2 }],
      schedule: [
        makeRow({
          id: 1,
          offerKey: "locked-1",
          code: "C1",
          name: "必修课A",
          credit: 3,
        }),
        makeRow({
          id: 2,
          offerKey: "dup-1",
          code: "C1",
          name: "必修课A",
          credit: 3,
        }),
        makeRow({
          id: 3,
          offerKey: "self-1",
          code: "1500000001",
          name: "校级慕课B",
          credit: 2,
          category: "通识选修/美育选修",
          block: "美育选修",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
          weeksRaw: "",
          weeks: [],
          place: "网络教学",
        }),
      ],
      generalCourses: [
        {
          gid: "g1",
          block: "美育选修",
          code: "1600000001",
          name: "外校网课C",
          owner: "平台",
          credit: 1,
          online: true,
          forGrade24: true,
          searchText: "外校网课C",
        },
        {
          gid: "g2",
          block: "美育选修",
          code: "1500000001",
          name: "校级慕课B",
          owner: "本校",
          credit: 2,
          online: true,
          forGrade24: true,
          searchText: "校级慕课B",
        },
        {
          gid: "g3",
          block: "科学、技术与方法选修",
          code: "1009999999",
          name: "其他线上课",
          owner: "本校",
          credit: 1,
          online: true,
          forGrade24: true,
          searchText: "其他线上课",
        },
      ],
    };

    const dataset = buildIndexedDataset(raw);

    const state = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["locked-1"],
      selectedKeys: ["locked-1", "dup-1", "self-1"],
      selectedMooc: ["g1", "g2", "g3"],
    };

    expect(selectedStats(dataset, state)).toStrictEqual({
      credits: 7,
      lockedCredits: 3,
      electiveCredits: 4,
      count: 4,
      lockedCount: 1,
      electiveCount: 3,
      offline: 1,
      online: 3,
    });
    expect(selectedExternalOnlineCredits(dataset, state)).toBe(1);
    expect(selectedSchoolMoocCredits(dataset, state)).toBe(2);
  });

  it("preserves prior progress when undoing a course action", () => {
    const initial = {
      ...createDefaultState(),
      priorExternalOnlineCredits: 0,
      priorSchoolMoocCredits: 0,
      completedModules: [],
      history: [createDefaultState()],
    };

    const updated = {
      ...initial,
      priorExternalOnlineCredits: 1.5,
      priorSchoolMoocCredits: 2,
      completedModules: ["美育选修"],
    };

    const undone = applyUndo(updated);

    expect(undone.priorExternalOnlineCredits).toBe(1.5);
    expect(undone.priorSchoolMoocCredits).toBe(2);
    expect(undone.completedModules).toStrictEqual(["美育选修"]);
  });

  it("reports droppedAdmin courses when an admin preset course is missing from selectedKeys", () => {
    const dataset = buildIndexedDataset({
      blocks: ["必修课"],
      classes: [{ name: "示例251", count: 2 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: "adm-1",
          code: "C1",
          name: "必修课A",
          credit: 3,
          adminClass: "示例251",
          classText: "示例251",
        }),
        makeRow({
          id: 2,
          offerKey: "adm-2",
          code: "C2",
          name: "必修课B",
          credit: 2,
          adminClass: "示例251",
          classText: "示例251",
          weekday: 2,
          periodRaw: "二[1-2节]",
        }),
      ],
    });

    const state = {
      ...createDefaultState(),
      currentClass: "示例251",
      lockedKeys: ["adm-1"],
      selectedKeys: ["adm-1"],
    };

    const summary = buildSelectionSummary(dataset, state);

    expect(summary.droppedAdmin.map((x) => x.name)).toStrictEqual(["必修课B"]);
    expect(summary.swappedAdmin).toStrictEqual([]);
    expect(summary.selfPicked).toStrictEqual([]);
  });

  it("ignores self-backups, deduplicates, caps backups at 3, and includes them in summary", () => {
    const { dataset, primaryId, baseState } = buildBackupFixture();

    const selfIgnored = applyAddBackup(baseState, primaryId, {
      kind: "course",
      key: "self-main",
    });

    let state = applyAddBackup(baseState, primaryId, {
      kind: "course",
      key: "bak-1",
    });

    state = applyAddBackup(state, primaryId, { kind: "course", key: "bak-1" });
    state = applyAddBackup(state, primaryId, { kind: "course", key: "bak-2" });
    state = applyAddBackup(state, primaryId, { kind: "general", key: "g-bak" });
    state = applyAddBackup(state, primaryId, { kind: "course", key: "bak-4" });

    const summary = buildSelectionSummary(dataset, state);

    expect(selfIgnored.backups[primaryId]).toBeUndefined();
    expect(state.backups[primaryId]).toHaveLength(3);
    expect(summary.selfPicked).toHaveLength(1);
    expect(summary.selfPicked[0].backups.map((b) => b.name)).toStrictEqual([
      "备选一",
      "备选二",
      "备选网课",
    ]);
  });

  it("removes backups with undo and prunes backups when dropping the primary course", () => {
    const { dataset, primaryId, baseState } = buildBackupFixture();

    let state = applyAddBackup(baseState, primaryId, {
      kind: "course",
      key: "bak-1",
    });

    state = applyAddBackup(state, primaryId, { kind: "course", key: "bak-2" });
    state = applyAddBackup(state, primaryId, { kind: "general", key: "g-bak" });

    const afterRemove = applyRemoveBackup(state, primaryId, {
      kind: "course",
      key: "bak-2",
    });

    const afterUndo = applyUndo(afterRemove);
    const afterDrop = applyRemoveKey(dataset, state, "self-main");

    expect(afterRemove.backups[primaryId]).toHaveLength(2);
    expect(afterUndo.backups[primaryId]).toHaveLength(3);
    expect(afterDrop.backups[primaryId]).toBeUndefined();
  });
});

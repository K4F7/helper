import { describe, expect, it } from "vitest";

import {
  applyAddBackup,
  applyLoadClass,
  applySelectKey,
  backupPrimaryId,
  buildIndexedDataset,
  createDefaultState,
  reconcileStateForDataset,
  resolveClassInput,
  selectedRows,
} from "@/domain/selector";
import type { CourseDataset, UserState } from "@/domain/types";
import { shouldRefreshRemoteDataset } from "@/services/datasetRepo";
import { isNewerRemoteVersion } from "@/services/useAppUpdate";

import { makeRow } from "./domainTestHelpers";

const makeRefreshDataset = (
  source: "empty" | "local-excel" | "local-json" | "remote-json",
  updatedAt: string,
  exam: string
) =>
  ({
    blocks: ["必修课"],
    classes: [{ name: "软件工程257", count: 1 }],
    generalCourses: [],
    schedule: [makeRow({ id: 1, offerKey: "r1", exam })],
    meta: { label: "test", source, updatedAt },
  }) satisfies CourseDataset;

const buildReconcileFixture = () => {
  const prevDataset = buildIndexedDataset({
    blocks: ["必修课", "专业方向选修课", "公共任选课"],
    classes: [{ name: "国际经济发展合作261", count: 3 }],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "1004703434|001|王数学",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        classCode: "001",
        adminClass: "国际经济发展合作261",
        classText: "国际经济发展合作261",
        weekday: 1,
        start: 1,
        end: 2,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 2,
        offerKey: "1004703434|001|王数学",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        classCode: "001",
        adminClass: "国际经济发展合作261",
        classText: "国际经济发展合作261",
        weekday: 4,
        start: 3,
        end: 4,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 3,
        offerKey: "1004703434|037|李数学",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        classCode: "037",
        adminClass: "国际经济发展合作261,电子商务261",
        classText: "国际经济发展合作261,电子商务261",
        weekday: 2,
        start: 1,
        end: 2,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 4,
        offerKey: "1005406883|001|曹重华",
        code: "1005406883",
        name: "AGI全栈开发",
        credit: 3,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        classCode: "001",
        adminClass: "国际经济发展合作261",
        classText: "国际经济发展合作261",
        weekday: 3,
        start: 6,
        end: 8,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 5,
        offerKey: "1012100692|001|徐爱华",
        code: "1012100692",
        name: "红色财经概论",
        credit: 2,
        category: "公共课/任选课",
        block: "公共任选课",
        classCode: "001",
        adminClass: "国际经济发展合作261",
        classText: "国际经济发展合作261",
        weekday: 5,
        start: 1,
        end: 2,
        campus: "麦庐校区",
      }),
    ],
  });

  const nextDataset = buildIndexedDataset({
    blocks: ["必修课", "专业方向选修课", "公共任选课"],
    classes: [
      { name: "国际经济发展合作261", count: 3 },
      { name: "网络空间安全231", count: 1 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "1009999999|001|新老师",
        code: "1009999999",
        name: "新增插队课",
        classCode: "001",
        adminClass: "网络空间安全231",
        classText: "网络空间安全231",
        campus: "麦庐校区",
      }),
      makeRow({
        id: 2,
        offerKey: "1004703434|001|王数学",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        classCode: "001",
        adminClass: "国际经济发展合作261",
        classText: "国际经济发展合作261",
        weekday: 1,
        start: 1,
        end: 2,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 3,
        offerKey: "1004703434|001|王数学",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        classCode: "001",
        adminClass: "国际经济发展合作261",
        classText: "国际经济发展合作261",
        weekday: 4,
        start: 3,
        end: 4,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 4,
        offerKey: "1004703434|037|李数学",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        classCode: "037",
        adminClass: "电子商务261",
        classText: "电子商务261",
        weekday: 2,
        start: 1,
        end: 2,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 5,
        offerKey: "1005406883|001|曹雷",
        code: "1005406883",
        name: "AGI全栈开发",
        credit: 3,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        classCode: "001",
        adminClass: "国际经济发展合作261",
        classText: "国际经济发展合作261",
        weekday: 3,
        start: 6,
        end: 8,
        campus: "麦庐校区",
      }),
      makeRow({
        id: 6,
        offerKey: "1012100692|001|李德满",
        code: "1012100692",
        name: "红色财经概论",
        credit: 2,
        category: "公共课/任选课",
        block: "公共任选课",
        classCode: "001",
        adminClass: "国际经济发展合作261,网络空间安全231-1",
        classText: "国际经济发展合作261,网络空间安全231-1",
        weekday: 5,
        start: 10,
        end: 11,
        campus: "麦庐校区",
      }),
    ],
  });

  let userState = applyLoadClass(prevDataset, createDefaultState(), "国际经济发展合作261", false);

  userState = applySelectKey(prevDataset, userState, "1004703434|037|李数学", 3, false);
  userState = applySelectKey(prevDataset, userState, "1005406883|001|曹重华", 4, false);
  userState = applyAddBackup(userState, backupPrimaryId("course", "1005406883|001|曹重华"), {
    kind: "course",
    key: "1012100692|001|徐爱华",
  });

  return { prevDataset, nextDataset, userState };
};

describe("dataset refresh, version checks, and state reconciliation", () => {
  it("detects newer remote build version safely for distinct version strings", () => {
    expect(isNewerRemoteVersion("v1", { version: "v2" })).toBeTruthy();
    expect(isNewerRemoteVersion("v1", { version: "v1" })).toBeFalsy();
    expect(isNewerRemoteVersion("v1", { version: "" })).toBeFalsy();
    expect(isNewerRemoteVersion("v1", { version: "   " })).toBeFalsy();
  });

  it("rejects empty local version, null, and missing version fields", () => {
    expect(isNewerRemoteVersion("", { version: "v2" })).toBeFalsy();
    expect(isNewerRemoteVersion("v1", null)).toBeFalsy();
    expect(isNewerRemoteVersion("v1", {})).toBeFalsy();
  });

  it("refreshes stale remote-json datasets missing exam or with older updatedAt", () => {
    const remoteFresh = makeRefreshDataset("remote-json", "2026-12-26T00:00:00.000Z", "考试");

    const localNoExam = makeRefreshDataset("remote-json", "2026-12-26T00:00:00.000Z", "");

    const localOlder = makeRefreshDataset("remote-json", "2026-12-24T00:00:00.000Z", "考试");

    const localSame = makeRefreshDataset("remote-json", "2026-12-26T00:00:00.000Z", "考试");

    expect(shouldRefreshRemoteDataset(localNoExam, remoteFresh)).toBeTruthy();
    expect(shouldRefreshRemoteDataset(localOlder, remoteFresh)).toBeTruthy();
    expect(shouldRefreshRemoteDataset(localSame, remoteFresh)).toBeFalsy();
  });

  it("does not overwrite local imports or empty datasets on remote refresh check", () => {
    const remoteFresh = makeRefreshDataset("remote-json", "2026-12-26T00:00:00.000Z", "考试");

    const localExcel = makeRefreshDataset("local-excel", "2026-12-20T00:00:00.000Z", "");

    const localJson = makeRefreshDataset("local-json", "2026-12-20T00:00:00.000Z", "");

    const localEmpty: CourseDataset = {
      ...makeRefreshDataset("remote-json", "2026-12-26T00:00:00.000Z", ""),
      schedule: [],
    };

    expect(shouldRefreshRemoteDataset(localExcel, remoteFresh)).toBeFalsy();
    expect(shouldRefreshRemoteDataset(localJson, remoteFresh)).toBeFalsy();
    expect(shouldRefreshRemoteDataset(localEmpty, remoteFresh)).toBeFalsy();
  });

  it("reconciles hot-refreshed state across v4 teacher changes and shifted row IDs", () => {
    const { prevDataset, nextDataset, userState } = buildReconcileFixture();

    const hotReconciled = reconcileStateForDataset(nextDataset, userState, prevDataset);

    expect(resolveClassInput(nextDataset, "网络空间安全231-1").resolved).toBe("网络空间安全231");
    expect(hotReconciled.lockedKeys).toContain("1004703434|001|王数学");
    expect(hotReconciled.selectedKeys).toContain("1004703434|001|王数学");
    expect(hotReconciled.selectedKeys).not.toContain("1004703434|037|李数学");
    expect(hotReconciled.selectedKeys).toContain("1005406883|001|曹雷");
  });

  it("updates rowIds, backups, and rendered sessions on hot-refresh reconciliation", () => {
    const { prevDataset, nextDataset, userState } = buildReconcileFixture();

    const hotReconciled = reconcileStateForDataset(nextDataset, userState, prevDataset);

    expect(hotReconciled.selectedRowIds).toContain("5");
    expect(hotReconciled.backups[backupPrimaryId("course", "1005406883|001|曹雷")]).toStrictEqual([
      { kind: "course", key: "1012100692|001|李德满" },
    ]);
    expect(selectedRows(nextDataset, hotReconciled).map((r) => r.id)).toStrictEqual([2, 3, 5]);
  });

  it("reconciles cold-boot persisted state with stale shifted rowIds and disambiguated presets", () => {
    const { nextDataset } = buildReconcileFixture();

    const coldCorruptedState: UserState = {
      ...createDefaultState(),
      currentClass: "国际经济发展合作261",
      lockedKeys: [],
      selectedKeys: ["1004703434|037|李数学", "1005406883|001|曹重华"],
      pendingKeys: ["1004703434|001|王数学", "1004703434|037|李数学"],
      selectedRowIds: ["2"],
      backups: {
        "course:1005406883|001|曹重华": [{ kind: "course", key: "1012100692|001|徐爱华" }],
      },
    };

    const coldReconciled = reconcileStateForDataset(nextDataset, coldCorruptedState);

    expect(coldReconciled.lockedKeys).toStrictEqual(["1004703434|001|王数学"]);
    expect(coldReconciled.pendingKeys).toStrictEqual([]);
    expect(coldReconciled.selectedKeys).toStrictEqual([
      "1004703434|001|王数学",
      "1005406883|001|曹雷",
    ]);
    expect(selectedRows(nextDataset, coldReconciled).map((r) => r.id)).toStrictEqual([2, 3, 5]);
    expect(coldReconciled.backups["course:1005406883|001|曹雷"]).toStrictEqual([
      { kind: "course", key: "1012100692|001|李德满" },
    ]);
  });
});

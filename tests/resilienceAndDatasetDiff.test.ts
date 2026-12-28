import { describe, expect, it } from "vitest";

import type { CourseDataset, ScheduleRow } from "@/domain/types";
import {
  diffCourseDatasets,
  formatDatasetDiffReport,
} from "@/services/datasetDiff";
import { extractEmergencySelectionText } from "@/services/emergencySelection";
import {
  PRELOAD_RELOAD_COOLDOWN_MS,
  shouldAutoReloadForPreloadError,
} from "@/services/preloadRecovery";

const makeRow = (
  overrides: Partial<ScheduleRow> & { id: string; offerKey: string }
) =>
  ({
    id: overrides.id,
    offerKey: overrides.offerKey,
    code: overrides.code ?? "10001",
    classCode: overrides.classCode ?? "001",
    name: overrides.name ?? "博弈论",
    credit: overrides.credit ?? 2,
    teacher: overrides.teacher ?? "张老师",
    category: overrides.category ?? "通识选修",
    block: overrides.block ?? "科学技术",
    type: overrides.type ?? "通识",
    weeksRaw: overrides.weeksRaw ?? "1-16周",
    weeks: overrides.weeks ?? [1, 2, 3, 4],
    periodRaw: overrides.periodRaw ?? "一[3-4]",
    weekday: overrides.weekday ?? 1,
    start: overrides.start ?? 3,
    end: overrides.end ?? 4,
    place: overrides.place ?? "蛟南区0101",
    campus: overrides.campus ?? "蛟桥校区",
    adminClass: overrides.adminClass,
  }) satisfies ScheduleRow;

const makeDataset = (rows: ScheduleRow[], classNames = ["24会计1"]) =>
  ({
    blocks: ["科学技术"],
    classes: classNames.map((name) => ({ name, count: 1 })),
    schedule: rows,
    generalCourses: [],
  }) satisfies CourseDataset;

const buildRevisionDiff = () => {
  const prev = makeDataset([
    makeRow({
      id: "1",
      offerKey: "keep",
      code: "10001",
      classCode: "001",
      name: "保留课",
    }),
    makeRow({
      id: "2",
      offerKey: "drop",
      code: "10002",
      classCode: "001",
      name: "停开课",
    }),
    makeRow({
      id: "3",
      offerKey: "move",
      code: "10003",
      classCode: "002",
      name: "调课课程",
      weekday: 1,
      start: 3,
      end: 4,
      teacher: "旧老师",
    }),
  ]);

  const next = makeDataset(
    [
      makeRow({
        id: "1",
        offerKey: "keep",
        code: "10001",
        classCode: "001",
        name: "保留课",
      }),
      makeRow({
        id: "3",
        offerKey: "move",
        code: "10003",
        classCode: "002",
        name: "调课课程",
        weekday: 4,
        start: 5,
        end: 6,
        teacher: "新老师",
      }),
      makeRow({
        id: "4",
        offerKey: "add",
        code: "10004",
        classCode: "001",
        name: "新增课",
      }),
    ],
    ["24会计1", "24会计2"]
  );

  return diffCourseDatasets(prev, next);
};

describe("vite:preloadError auto-reload cooldown guard", () => {
  it("allows reload on first error or after cooldown, and blocks rapid reload loops", () => {
    const now = 100_000;

    expect(shouldAutoReloadForPreloadError(null, now)).toBeTruthy();
    expect(shouldAutoReloadForPreloadError("invalid", now)).toBeTruthy();
    expect(
      shouldAutoReloadForPreloadError(String(now - 3000), now)
    ).toBeFalsy();
    expect(
      shouldAutoReloadForPreloadError(
        String(now - PRELOAD_RELOAD_COOLDOWN_MS - 1),
        now
      )
    ).toBeTruthy();
  });
});

describe("AppErrorBoundary emergency localStorage rescue extractor", () => {
  it("extracts self-picked courses and MOOCs from Zustand persist envelope while excluding locked presets", () => {
    const zustandPayload = JSON.stringify({
      version: 2,
      state: {
        includeOverflow: false,
        state: {
          currentClass: "24会计1",
          lockedKeys: ["02011|001|王老师"],
          selectedKeys: ["02011|001|王老师", "13055|002|李老师"],
          selectedMooc: ["150099|中国传统文化"],
        },
      },
    });

    const text = extractEmergencySelectionText(zustandPayload);

    expect(text).toContain("班级：24会计1");
    expect(text).toContain("13055 · 002 · 李老师");
    expect(text).toContain("150099 · 中国传统文化");
    expect(text).not.toContain("02011 · 001 · 王老师");
  });

  it("handles empty or corrupted storage payloads without throwing", () => {
    expect(extractEmergencySelectionText(null)).toContain("暂未检测到");
    expect(extractEmergencySelectionText("{broken-json")).toContain("格式异常");
  });
});

describe("Course dataset diff analyzer for schedule revisions", () => {
  it("identifies added, removed, and modified offering keys", () => {
    const diff = buildRevisionDiff();

    expect(diff.addedOfferings.map((o) => o.offerKey)).toStrictEqual(["add"]);
    expect(diff.removedOfferings.map((o) => o.offerKey)).toStrictEqual([
      "drop",
    ]);
    expect(diff.modifiedOfferings).toHaveLength(1);
    expect(diff.modifiedOfferings[0].offerKey).toBe("move");
  });

  it("describes schedule and teacher changes on modified offerings", () => {
    const diff = buildRevisionDiff();
    const changeText = diff.modifiedOfferings[0].changes.join(" ");

    expect(changeText).toContain("周一[3-4节]");
    expect(changeText).toContain("周四[5-6节]");
    expect(changeText).toContain("旧老师 → 新老师");
  });

  it("formats added, removed, and modified counts in the diff report", () => {
    const formatted = formatDatasetDiffReport(buildRevisionDiff());

    expect(formatted).toContain("[-] 停开/移除教学班 (1)");
    expect(formatted).toContain("[+] 新增教学班 (1)");
    expect(formatted).toContain("[~] 调课/变更教学班 (1)");
  });
});

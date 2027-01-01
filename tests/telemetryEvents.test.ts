import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildDetailDrawerSignature,
  resolveDetailSheetViewModel,
} from "@/components/detailSheetHelpers";
import { backupPrimaryId, buildIndexedDataset, createDefaultState } from "@/domain/selector";
import {
  maskSensitiveInput,
  noteCourseSelection,
  resetQuickRevertStateForTest,
  sanitizeTelemetryProperties,
  setTelemetryClientForTest,
  setTelemetryContext,
  trackEvent,
  trackFeatureUsed,
} from "@/services/telemetry";
import type { TelemetryProperties } from "@/services/telemetry";
import { useCourseZustandStore } from "@/store/useCourseStore";

interface CapturedCall {
  readonly event: string;
  readonly properties?: TelemetryProperties;
}

const createWindowStub = (webdriver: boolean) => ({
  navigator: { webdriver },
  innerWidth: 1280,
  innerHeight: 800,
});

const SAMPLE_DATASET = buildIndexedDataset({
  blocks: ["专业教育课"],
  classes: [{ name: "软工251", count: 2 }],
  schedule: [
    {
      id: 101,
      offerKey: "1001|001|丁小辉",
      code: "1001",
      name: "C#程序设计语言",
      credit: 3,
      teacher: "丁小辉",
      category: "专业教育课/选修课",
      block: "专业教育课",
      type: "elective",
      classCode: "001",
      adminClass: "软工251",
      weeksRaw: "1-16",
      weeks: [1, 2, 3, 4],
      periodRaw: "一[6-8节]",
      weekday: 1,
      start: 6,
      end: 8,
      place: "麦庐S402",
      campus: "麦庐校区",
    },
    {
      id: 102,
      offerKey: "1001|002|丁小辉",
      code: "1001",
      name: "C#程序设计语言",
      credit: 3,
      teacher: "丁小辉",
      category: "专业教育课/选修课",
      block: "专业教育课",
      type: "elective",
      classCode: "002",
      adminClass: "软工251",
      weeksRaw: "1-16",
      weeks: [1, 2, 3, 4],
      periodRaw: "三[6-8节]",
      weekday: 3,
      start: 6,
      end: 8,
      place: "麦庐S403",
      campus: "麦庐校区",
    },
  ],
  generalCourses: [
    {
      gid: "g1",
      code: "160001",
      name: "网络通识",
      credit: 2,
      block: "科学",
      owner: "平台",
      online: true,
      forGrade24: false,
    },
  ],
});

describe("telemetry event & feature capture", () => {
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  const captured: CapturedCall[] = [];
  const registered: TelemetryProperties[] = [];
  const initialStoreSnapshot = useCourseZustandStore.getState();

  beforeEach(() => {
    captured.length = 0;
    registered.length = 0;
    resetQuickRevertStateForTest();
    useCourseZustandStore.setState({
      ...initialStoreSnapshot,
      dataset: SAMPLE_DATASET,
      state: { ...createDefaultState(), currentClass: "软工251" },
      includeOverflow: false,
      localUpdatedAt: 0,
      _localMutationSeq: 0,
    });
    Object.defineProperty(globalThis, "window", {
      value: createWindowStub(false),
      configurable: true,
      writable: true,
    });
    setTelemetryClientForTest({
      capture: (event, properties) => {
        captured.push({ event, properties });
      },
      register: (properties) => {
        registered.push(properties);
      },
    });
  });

  afterEach(() => {
    setTelemetryClientForTest(null);
    resetQuickRevertStateForTest();
    useCourseZustandStore.setState(initialStoreSnapshot);

    if (originalWindowDescriptor === undefined) {
      Reflect.deleteProperty(globalThis, "window");
    } else {
      Object.defineProperty(globalThis, "window", originalWindowDescriptor);
    }
  });

  it("captures new review and detail events while stripping $ip and redacting #sync=", () => {
    trackEvent("detail_sheet_opened", {
      source: "single_row",
      active_tab: "round1",
      drawer_kind: "offer",
      has_review: true,
      fact_count: 5,
      slot_count: 1,
      teacher: "丁小辉",
      course_code: "1001",
      $ip: "203.0.113.9",
      ref: "https://pick.sein.moe/#sync=superSecretToken123",
    });

    trackEvent("teacher_review_source_clicked", {
      teacher: "丁小辉",
      course_code: "1001",
      fact_label: "课堂",
      fact_date: "2026-12",
      active_tab: "round1",
    });

    trackEvent("course_code_copied", {
      has_section_suffix: true,
      source: "detail_slot_list",
    });

    expect(captured).toHaveLength(3);
    expect(captured[0].event).toBe("detail_sheet_opened");
    expect(captured[0].properties?.$ip).toBeUndefined();
    expect(captured[0].properties?.ref).toBe("https://pick.sein.moe/#sync=[REDACTED]");
    expect(captured[1]).toStrictEqual({
      event: "teacher_review_source_clicked",
      properties: {
        teacher: "丁小辉",
        course_code: "1001",
        fact_label: "课堂",
        fact_date: "2026-12",
        active_tab: "round1",
      },
    });
    expect(captured[2]).toStrictEqual({
      event: "course_code_copied",
      properties: {
        has_section_suffix: true,
        source: "detail_slot_list",
      },
    });
  });

  it("captures all new feature_used names through trackFeatureUsed", () => {
    const features = [
      "cross_tab_search_jump",
      "mobile_timetable_jump",
      "guide_open",
      "share_export",
      "cloud_sync_restore",
      "catalog_filter",
      "card_mark",
      "class_switch",
    ] as const;

    for (const feature of features) {
      trackFeatureUsed(feature, { active_tab: "round1" });
    }

    expect(captured.map((entry) => entry.event)).toStrictEqual(features.map(() => "feature_used"));
    expect(captured.map((entry) => entry.properties?.feature)).toStrictEqual([...features]);
  });

  it("skips capturing when navigator.webdriver is true", () => {
    Object.defineProperty(globalThis, "window", {
      value: createWindowStub(true),
      configurable: true,
      writable: true,
    });

    trackEvent("detail_sheet_opened", { source: "single_row" });
    trackFeatureUsed("guide_open", { tab: "usage" });

    expect(captured).toStrictEqual([]);
  });

  it("builds stable drawer signatures and resolves view models across all drawer kinds", () => {
    const closed = { kind: "closed" } as const;
    const row = { kind: "row", rowId: 101, source: "timetable_block" } as const;
    const offer = { kind: "offer", offerKey: "1001|001|丁小辉", source: "single_row" } as const;
    const offers = {
      kind: "offers",
      offerKeys: ["1001|001|丁小辉", "1001|002|丁小辉"],
      source: "teacher_panel_info",
    } as const;
    const general = { kind: "general", key: "g1", source: "single_row" } as const;

    expect(buildDetailDrawerSignature(closed)).toBe("");
    expect(buildDetailDrawerSignature(row)).toBe("row:101");
    expect(buildDetailDrawerSignature(offer)).toBe("offer:1001|001|丁小辉");
    expect(buildDetailDrawerSignature(offers)).toBe("offers:1001|001|丁小辉,1001|002|丁小辉");
    expect(buildDetailDrawerSignature(general)).toBe("general:g1");

    expect(resolveDetailSheetViewModel(closed, SAMPLE_DATASET)).toBeNull();
    expect(resolveDetailSheetViewModel(row, SAMPLE_DATASET)?.teacher).toBe("丁小辉");
    expect(resolveDetailSheetViewModel(offer, SAMPLE_DATASET)?.codeStr).toBe("1001-001");
    expect(resolveDetailSheetViewModel(offers, SAMPLE_DATASET)?.slotEntries).toHaveLength(2);
    expect(resolveDetailSheetViewModel(general, SAMPLE_DATASET)?.title).toBe("网络通识");
  });

  it("recursively strips nested $ip, redacts nested #sync=, and masks emails", () => {
    const cleanProps = { ok: true, count: 2, nested: { label: "normal" } };
    expect(sanitizeTelemetryProperties(cleanProps)).toBe(cleanProps);

    const dirtyProps = {
      $ip: "198.51.100.1",
      $exception_list: [
        {
          value: "Error at https://pick.sein.moe/#sync=secretOne",
          $ip: "198.51.100.2",
          stacktrace: {
            frames: [
              {
                filename: "https://pick.sein.moe/app.js#sync=secretTwo",
                vars: { ipLeak: "ok", $ip: "198.51.100.3" },
              },
            ],
          },
        },
      ],
    };

    expect(sanitizeTelemetryProperties(dirtyProps)).toStrictEqual({
      $exception_list: [
        {
          value: "Error at https://pick.sein.moe/#sync=[REDACTED]",
          stacktrace: {
            frames: [
              {
                filename: "https://pick.sein.moe/app.js#sync=[REDACTED]",
                vars: { ipLeak: "ok" },
              },
            ],
          },
        },
      ],
    });

    expect(maskSensitiveInput("联系 1901603866@qq.com 或 test.user+1@jxufe.edu.cn")).toBe(
      `联系 ${"*".repeat("1901603866@qq.com".length)} 或 ${"*".repeat("test.user+1@jxufe.edu.cn".length)}`
    );
  });

  it("registers super-property context with deduplication, updates, and redaction", () => {
    setTelemetryContext({
      grade: "25",
      active_tab: "round1",
      ref: "https://pick.sein.moe/#sync=topSecret",
      $ip: "203.0.113.5",
    });
    setTelemetryContext({
      grade: "25",
      active_tab: "round1",
      ref: "https://pick.sein.moe/#sync=topSecret",
      $ip: "203.0.113.5",
    });
    setTelemetryContext({
      grade: "25",
      active_tab: "round2",
      ref: "https://pick.sein.moe/#sync=topSecret",
    });

    expect(registered).toStrictEqual([
      {
        grade: "25",
        active_tab: "round1",
        ref: "https://pick.sein.moe/#sync=[REDACTED]",
      },
      {
        grade: "25",
        active_tab: "round2",
        ref: "https://pick.sein.moe/#sync=[REDACTED]",
      },
    ]);
  });

  it("emits selection, backup, quick revert, and removal events across store lifecycle", () => {
    const primaryKey = "1001|001|丁小辉";
    const backupKey = "1001|002|丁小辉";
    const primaryId = backupPrimaryId("course", primaryKey);
    const store = useCourseZustandStore.getState();

    noteCourseSelection(primaryKey, "round1");
    store.selectKey(primaryKey, 101);
    store.addBackup(primaryId, { kind: "course", key: backupKey });
    store.removeBackup(primaryId, { kind: "course", key: backupKey });
    store.removeSelectedRow(101);

    expect(captured.map((entry) => entry.event)).toStrictEqual([
      "course_selected",
      "backup_changed",
      "backup_changed",
      "course_quick_revert",
      "course_removed",
    ]);
    expect(captured[0].properties).toStrictEqual({
      kind: "course",
      mode: "select",
      course_code: "1001",
      credit: 3,
      is_overflow: false,
      paired_auto_synced: false,
      selected_total: 1,
    });
    expect(captured[1].properties).toStrictEqual({
      action: "add",
      target_kind: "course",
      backup_count: 1,
    });
    expect(captured[2].properties).toStrictEqual({
      action: "remove",
      target_kind: "course",
      backup_count: 0,
    });
    expect(captured[3].properties?.action).toBe("remove");
    expect(captured[3].properties?.active_tab).toBe("round1");
    expect(captured[4].properties).toStrictEqual({
      kind: "course",
      source: "timetable_block",
      course_code: "1001",
      backup_count: 0,
    });
  });
});

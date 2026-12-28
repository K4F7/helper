import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { CourseDatasetSchema } from "@/domain/types";
import {
  expandWeeks,
  parseTimePlaceSessions,
  parseUploadedFile,
  parseWorkbookToDataset,
} from "@/services/excelParser";

const writeWorkbookBuffer = (wb: XLSX.WorkBook, bookType: "biff8" | "xlsx") => {
  const output: unknown = XLSX.write(wb, { type: "array", bookType });

  if (output instanceof ArrayBuffer) {
    return output;
  }

  if (output instanceof Uint8Array) {
    return new Uint8Array(output).buffer;
  }

  throw new Error(`Expected ArrayBuffer or Uint8Array for ${bookType}`);
};

describe(expandWeeks, () => {
  it("expands ranges and Chinese separators with per-segment parity", () => {
    expect(expandWeeks("1-6周")).toStrictEqual([1, 2, 3, 4, 5, 6]);
    expect(expandWeeks("1-6(单)")).toStrictEqual([1, 3, 5]);
    expect(expandWeeks("2—6，8双")).toStrictEqual([2, 3, 4, 5, 6, 8]);
    expect(expandWeeks("3至5，8-10(双)")).toStrictEqual([3, 4, 5, 8, 10]);
  });

  it("handles mixed ranges, trailing parity lists, deduplication, and bounds", () => {
    expect(expandWeeks("2,3-7(单)")).toStrictEqual([2, 3, 5, 7]);
    expect(expandWeeks("1,2,3,4(单)")).toStrictEqual([1, 3]);
    expect(expandWeeks("10,2,2,99,0")).toStrictEqual([2, 10]);
  });
});

describe(parseTimePlaceSessions, () => {
  it("parses multi-segment, fullwidth comma, and untimed entries", () => {
    const multi = parseTimePlaceSessions(
      "1-8周 一[6-9] 教学楼A101，2-10(双)周 三[1-2] 实验楼B202"
    );

    expect(multi).toHaveLength(2);
    expect(multi[0]).toMatchObject({
      weekday: 1,
      start: 6,
      end: 9,
      periodRaw: "一[6-9节]",
      place: "教学楼A101",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8],
    });
    expect(multi[1]).toMatchObject({
      weekday: 3,
      start: 1,
      end: 2,
      periodRaw: "三[1-2节]",
      place: "实验楼B202",
      weeks: [2, 4, 6, 8, 10],
    });

    const untimed = parseTimePlaceSessions("2-9周 [] 线上");

    expect(untimed).toStrictEqual([
      {
        weeksRaw: "2-9",
        weeks: [2, 3, 4, 5, 6, 7, 8, 9],
        weekday: 0,
        start: 0,
        end: 0,
        periodRaw: "",
        place: "线上",
      },
    ]);
  });
});

describe("SheetJS 0.20.x BIFF8 .xls & Zod schema validation", () => {
  it("parses a synthetic BIFF8 .xls workbook into a valid CourseDataset", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      [
        "承担单位",
        "课程",
        "学分",
        "课程类别一",
        "课程类别二",
        "上课班号",
        "任课教师",
        "合班信息",
        "上课时间地点",
        "校区",
      ],
      [
        "示例学院",
        "[1000000001]示例课程",
        2,
        "必修课",
        "专业必修",
        "001",
        "张老师",
        "示例251",
        "1-8周 一[1-2] 教学楼101",
        "主校区",
      ],
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "课表");

    const biff8Buffer = writeWorkbookBuffer(wb, "biff8");
    const dataset = parseWorkbookToDataset(XLSX, biff8Buffer, "synthetic.xls");

    expect(dataset.schedule).toHaveLength(1);
    expect(dataset.schedule[0]).toMatchObject({
      code: "1000000001",
      name: "示例课程",
      classCode: "001",
      weekday: 1,
      start: 1,
      end: 2,
      campus: "主校区",
    });
    expect(CourseDatasetSchema.safeParse(dataset).success).toBeTruthy();
    expect(
      CourseDatasetSchema.safeParse({ blocks: "bad" }).success
    ).toBeFalsy();
  });

  it("preserves leading zeros and ranges when reading CSV via parseUploadedFile", async () => {
    const csv = [
      "课程代码,课程,学分,上课班号,任课教师,合班信息,上课时间地点,校区",
      "001234,示例CSV课,2,001,李老师,示例251,1-8周 二[3-4] 教室202,主校区",
    ].join("\n");

    const csvFile = new File([`\uFEFF${csv}`], "synthetic.csv", {
      type: "text/csv",
    });

    const result = await parseUploadedFile(csvFile);

    expect(result.ok).toBeTruthy();

    if (!result.ok) {
      return;
    }

    expect(result.data.schedule[0]?.code).toBe("001234");
    expect(result.data.schedule[0]?.classCode).toBe("001");
    expect(result.data.schedule[0]?.weeks).toStrictEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  it("strips UTF-8 BOM for JSON imports and rejects files over 30 MB", async () => {
    const payload = JSON.stringify({
      blocks: ["必修课"],
      classes: [],
      schedule: [],
      generalCourses: [],
    });

    const jsonFile = new File([`\uFEFF${payload}`], "synthetic.json", {
      type: "application/json",
    });

    const okResult = await parseUploadedFile(jsonFile);

    expect(okResult.ok).toBeTruthy();

    const oversized = new File(["x"], "huge.xlsx");
    Object.defineProperty(oversized, "size", { value: 31 * 1024 * 1024 });

    const errResult = await parseUploadedFile(oversized);

    expect(errResult.ok).toBeFalsy();

    if (errResult.ok) {
      return;
    }

    expect(errResult.error.kind).toBe("ExcelParseError");
  });

  it("excludes phantom -0 class tokens when their real base class exists while keeping -1 classes", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      [
        "课程",
        "学分",
        "课程类别一",
        "课程类别二",
        "上课班号",
        "任课教师",
        "合班信息",
        "上课时间地点",
      ],
      [
        "[1004002834]高级财务会计",
        4,
        "必修课",
        "2024专业教育课",
        "001",
        "张老师",
        "会计学(国际会计)241",
        "1-16周 一[1-2] 教室101",
      ],
      [
        "[1004900001]通识公选课",
        2,
        "任选课",
        "公共课",
        "001",
        "李老师",
        "会计学(国际会计)241-0,网络空间安全231-1",
        "1-16周 二[3-4] 教室102",
      ],
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "课表");

    const buf = writeWorkbookBuffer(wb, "xlsx");
    const dataset = parseWorkbookToDataset(XLSX, buf, "phantom-dash-zero.xlsx");
    const names = dataset.classes.map((c) => c.name);

    expect(names).toContain("会计学(国际会计)241");
    expect(names).not.toContain("会计学(国际会计)241-0");
    expect(names).toContain("网络空间安全231-1");
  });

  it("normalizes v4 园校区 suffixes, clears placeholder campus on 16*/1002300011, and classifies 1006001621 as 必修课", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      [
        "承担单位",
        "课程",
        "学分",
        "总学时",
        "课程类别一",
        "课程类别二",
        "上课班号",
        "上课班级名称",
        "任课教师",
        "合班信息",
        "上课时间地点",
        "校区",
      ],
      [
        "公共管理学院",
        "[1006001621]国家安全教育",
        1,
        16,
        "选修课",
        "2026综合素养拓展/公共课/国家安全教育",
        "001",
        "",
        "张老师",
        "会计学261",
        "1-8周 二[3-4] 麦一教1101(60)",
        "麦庐园校区",
      ],
      [
        "教务处",
        "[1002300011]当代大学生国家安全教育",
        1,
        16,
        "必修课",
        "2026综合素养拓展/公共课/国家安全教育",
        "001",
        "",
        "线上团队",
        "会计学261",
        "2-9周 []",
        "枫林园校区",
      ],
      [
        "教务处",
        "[1602300101]《时间简史》导读(尔雅网络课程)",
        1,
        16,
        "任选课",
        "公共课",
        "001",
        "",
        "尔雅",
        "经济学(拔尖基地班)231",
        "2-13周 []",
        "蛟桥园校区",
      ],
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, "Sheet1");

    const buf = writeWorkbookBuffer(wb, "xlsx");
    const dataset = parseWorkbookToDataset(XLSX, buf, "262学期课表v4.xls");

    expect(dataset.schedule).toHaveLength(3);
    expect(dataset.schedule[0]).toMatchObject({
      code: "1006001621",
      campus: "麦庐校区",
      block: "必修课",
    });
    expect(dataset.schedule[1]).toMatchObject({
      code: "1002300011",
      campus: "",
      block: "必修课",
    });
    expect(dataset.schedule[2]).toMatchObject({
      code: "1602300101",
      campus: "",
      block: "公共任选课",
    });
  });
});

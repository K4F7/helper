import type { ScheduleRow } from "@/domain/types";

export const makeRow = (
  overrides: Partial<ScheduleRow> & { id: number | string; offerKey: string }
) =>
  ({
    code: "1000000001",
    name: "示例课程",
    credit: 2,
    teacher: "张老师",
    category: "专业必修/必修课",
    block: "必修课",
    type: "major",
    classCode: "001",
    adminClass: "示例251",
    classText: "示例251",
    weeksRaw: "1-16",
    weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    periodRaw: "一[1-2节]",
    weekday: 1,
    start: 1,
    end: 2,
    place: "教学楼101",
    campus: "主校区",
    searchText: "1000000001 示例课程 张老师",
    ...overrides,
  }) satisfies ScheduleRow;

import { describe, expect, it } from "vitest";

import { isMinorTextRow, rowOptionLabel } from "@/domain/classification";
import { crossCampusWarnings } from "@/domain/risks";
import {
  applyAddBackup,
  applyLoadClass,
  applySelectKey,
  backupPrimaryId,
  buildIndexedDataset,
  classifyClassCohort,
  createDefaultState,
  getCohortPolicy,
  isFreshmanRegularUndergradClass,
  isYukeClass,
  primaryCampusForState,
  selectedRows,
} from "@/domain/selector";
import type { UserState } from "@/domain/types";

import { makeRow } from "./domainTestHelpers";

const buildClassSwitchDataset = () =>
  buildIndexedDataset({
    blocks: ["必修课", "公共任选课"],
    classes: [
      { name: "软件工程257", count: 1 },
      { name: "会计学251", count: 1 },
      { name: "会计学261", count: 1 },
    ],
    generalCourses: [
      {
        gid: "g-1",
        block: "公共任选课",
        code: "1600000001",
        name: "外校网课A",
        owner: "超星",
        credit: 2,
        online: true,
        forGrade24: true,
        searchText: "外校网课A",
      },
    ],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "pub-a",
        code: "E1",
        name: "公选A",
        category: "公共课/任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "",
        classText: "",
      }),
      makeRow({
        id: 2,
        offerKey: "pub-b",
        code: "E2",
        name: "公选B",
        category: "公共课/任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "",
        classText: "",
        weekday: 2,
        periodRaw: "二[1-2节]",
      }),
    ],
  });

describe("cohorts, classification metadata, and campus stability", () => {
  it("classifies regular undergrad, dual degree, freshman, and zhuanshengben cohorts", () => {
    expect(classifyClassCohort("软件工程257")).toBe("regular_undergrad");
    expect(classifyClassCohort("法学(法学和金融学双学士学位)")).toBe("regular_undergrad");
    expect(classifyClassCohort("会计学261")).toBe("regular_freshman");
    expect(classifyClassCohort("26工商管理(VR管理)UC1班")).toBe("zhuanshengben");
    expect(classifyClassCohort("25会计学S1班")).toBe("zhuanshengben");
  });

  it("classifies international and yuke cohorts and returns declarative CohortPolicy", () => {
    expect(classifyClassCohort("金融学(留)261")).toBe("international");
    expect(classifyClassCohort("国际商务(中)261")).toBe("international");
    expect(classifyClassCohort("预科261")).toBe("yuke");
    expect(getCohortPolicy("26工商管理(VR管理)UC1班").allowRound2).toBeTruthy();
    expect(getCohortPolicy("金融学(留)261").allowOnline).toBeTruthy();
  });

  it("returns full CohortPolicy shapes for regular undergrad, freshman, and yuke", () => {
    expect(getCohortPolicy("软件工程257")).toStrictEqual({
      kind: "regular_undergrad",
      allowRound2: true,
      allowOnline: true,
      allowOverflow: true,
      defaultTab: "round1",
    });
    expect(getCohortPolicy("会计学261")).toStrictEqual({
      kind: "regular_freshman",
      allowRound2: false,
      allowOnline: false,
      allowOverflow: false,
      defaultTab: "round1",
    });
    expect(getCohortPolicy("预科261")).toStrictEqual({
      kind: "yuke",
      allowRound2: false,
      allowOnline: false,
      allowOverflow: false,
      defaultTab: "locked",
    });
  });

  it("distinguishes regular freshman undergrads from international, S-class, and yuke", () => {
    expect(isFreshmanRegularUndergradClass("会计学261")).toBeTruthy();
    expect(isFreshmanRegularUndergradClass("金融学(留)261")).toBeFalsy();
    expect(isFreshmanRegularUndergradClass("国际商务(中)261")).toBeFalsy();
    expect(isFreshmanRegularUndergradClass("26应用统计学S1班")).toBeFalsy();
    expect(isFreshmanRegularUndergradClass("预科261")).toBeFalsy();
  });

  it("identifies yuke classes accurately", () => {
    expect(isYukeClass("预科261")).toBeTruthy();
    expect(isYukeClass("会计学261")).toBeFalsy();
  });

  it("clears selectedMooc on non-append class switch or switching into non-online cohorts", () => {
    const dataset = buildClassSwitchDataset();

    const base: UserState = {
      ...applyLoadClass(dataset, createDefaultState(), "软件工程257", false),
      selectedMooc: ["g-1"],
    };

    expect(applyLoadClass(dataset, base, "会计学251", false).selectedMooc).toStrictEqual([]);
    expect(applyLoadClass(dataset, base, "会计学251", true).selectedMooc).toStrictEqual(["g-1"]);
    expect(applyLoadClass(dataset, base, "会计学261", true).selectedMooc).toStrictEqual([]);
  });

  it("prunes a backup automatically when promoted to primary", () => {
    const dataset = buildClassSwitchDataset();

    let s = applySelectKey(dataset, createDefaultState(), "pub-a", 1, true);
    s = applyAddBackup(s, backupPrimaryId("course", "pub-a"), {
      kind: "course",
      key: "pub-b",
    });

    const beforePromote = s.backups["course:pub-a"];
    const afterPromote = applySelectKey(dataset, s, "pub-b", 2, true);

    expect(beforePromote).toHaveLength(1);
    expect(afterPromote.backups["course:pub-a"]).toBeUndefined();
  });

  it("ignores v4 辅修+/主干+/思政+ metadata tags in minor detection while preserving genuine 辅修班", () => {
    expect(
      isMinorTextRow({
        category: "2024专业教育课/学科基础课/必修课",
        className: "辅修+主干+",
        adminClass: "财务管理251",
        classText: "辅修+主干+ 财务管理251",
      })
    ).toBeFalsy();
    expect(
      isMinorTextRow({
        category: "2024专业教育课/学科开放课/选修课",
        className: "辅修+",
        adminClass: "会计学(智能会计)251",
        classText: "辅修+ 会计学(智能会计)251",
      })
    ).toBeFalsy();
    expect(
      isMinorTextRow({
        category: "2024专业教育课/专业必修课/必修课",
        className: "主干+辅修班",
        adminClass: "法学(纪检监察)241",
        classText: "主干+辅修班 法学(纪检监察)241",
      })
    ).toBeTruthy();
    expect(
      rowOptionLabel({
        category: "2024公共课/体育/必修课",
        unit: "体育学院",
        name: "体育管理学",
        className: "主干+体育管理学",
        adminClass: "社会体育指导与管理251",
        classText: "主干+体育管理学 社会体育指导与管理251",
        classGroup: "",
      })
    ).toBe("体育管理学");
    expect(
      rowOptionLabel({
        category: "2024公共课/体育/必修课",
        unit: "体育学院",
        name: "体育管理学",
        className: "主干+",
        adminClass: "社会体育指导与管理251",
        classText: "主干+ 社会体育指导与管理251",
        classGroup: "",
      })
    ).toBe("社会体育指导与管理251");
  });

  it("prevents untimed roomless or online courses from triggering cross-campus warnings or hijacking primary campus", () => {
    const dataset = buildIndexedDataset({
      blocks: ["必修课", "公共任选课"],
      classes: [
        { name: "汉语国际教育(中)241", count: 2 },
        { name: "日语(商务方向)231", count: 1 },
      ],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: "1004907772|001|王老师",
          code: "1004907772",
          name: "商务汉语",
          category: "2024专业教育课/专业必修课/必修课",
          adminClass: "汉语国际教育(中)241",
          classText: "汉语国际教育(中)241",
          campus: "麦庐校区",
          place: "麦一教1307(24)",
          weekday: 4,
          start: 6,
          end: 7,
        }),
        makeRow({
          id: 2,
          offerKey: "1012200010|106|李老师",
          code: "1012200010",
          name: "就业指导",
          category: "2024实践教育课/就业指导/必修课",
          adminClass: "汉语国际教育(中)241",
          classText: "汉语国际教育(中)241",
          campus: "蛟桥校区",
          place: "",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
        }),
        makeRow({
          id: 3,
          offerKey: "1004609999|001|山本",
          code: "1004609999",
          name: "商务日语阅读",
          category: "2024专业教育课/专业方向课/选修课",
          block: "专业方向选修课",
          adminClass: "日语(商务方向)231",
          classText: "日语(商务方向)231",
          campus: "麦庐校区",
          place: "麦外语楼201",
          weekday: 2,
          start: 3,
          end: 4,
        }),
        makeRow({
          id: 4,
          offerKey: "1602300101|001|尔雅",
          code: "1602300101",
          name: "《时间简史》导读(尔雅网络课程)",
          category: "公共课/任选课",
          block: "历史、政治与社会选修",
          adminClass: "经济学(拔尖基地班)231",
          classText: "经济学(拔尖基地班)231",
          campus: "蛟桥校区",
          place: "",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
        }),
      ],
    });

    const hanyu = applyLoadClass(dataset, createDefaultState(), "汉语国际教育(中)241", false);

    const jpInitial = applyLoadClass(dataset, createDefaultState(), "日语(商务方向)231", false);

    const jpWithOnline = applySelectKey(dataset, jpInitial, "1602300101|001|尔雅", 4, false);

    expect(crossCampusWarnings(selectedRows(dataset, hanyu))).toStrictEqual([]);
    expect(primaryCampusForState(dataset, hanyu)).toBe("麦庐校区");
    expect(jpInitial.lockedKeys).toStrictEqual([]);
    expect(primaryCampusForState(dataset, jpInitial)).toBe("麦庐校区");
    expect(primaryCampusForState(dataset, jpWithOnline)).toBe("麦庐校区");
  });

  it("keeps primary campus stable when picking an untimed roomless course from another campus", () => {
    const dataset = buildIndexedDataset({
      blocks: ["必修课", "公共任选课"],
      classes: [{ name: "日语(商务方向)231", count: 1 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 2,
          offerKey: "1012200010|106|李老师",
          code: "1012200010",
          name: "就业指导",
          category: "2024实践教育课/就业指导/必修课",
          adminClass: "汉语国际教育(中)241",
          classText: "汉语国际教育(中)241",
          campus: "蛟桥校区",
          place: "",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
        }),
        makeRow({
          id: 3,
          offerKey: "1004609999|001|山本",
          code: "1004609999",
          name: "商务日语阅读",
          category: "2024专业教育课/专业方向课/选修课",
          block: "专业方向选修课",
          adminClass: "日语(商务方向)231",
          classText: "日语(商务方向)231",
          campus: "麦庐校区",
          place: "麦外语楼201",
          weekday: 2,
          start: 3,
          end: 4,
        }),
        makeRow({
          id: 4,
          offerKey: "1602300101|001|尔雅",
          code: "1602300101",
          name: "《时间简史》导读(尔雅网络课程)",
          category: "公共课/任选课",
          block: "历史、政治与社会选修",
          adminClass: "经济学(拔尖基地班)231",
          classText: "经济学(拔尖基地班)231",
          campus: "蛟桥校区",
          place: "",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
        }),
      ],
    });

    const jpInitial = applyLoadClass(dataset, createDefaultState(), "日语(商务方向)231", false);

    const jpWithOnline = applySelectKey(dataset, jpInitial, "1602300101|001|尔雅", 4, false);

    const jpWithRoomless = applySelectKey(dataset, jpWithOnline, "1012200010|106|李老师", 2, true);

    expect(primaryCampusForState(dataset, jpWithRoomless)).toBe("麦庐校区");
  });
});

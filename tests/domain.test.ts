import { describe, expect, it } from "vitest";

import {
  retakeCandidates,
  selectedExternalOnlineCredits,
  selectedSchoolMoocCredits,
  workflowCandidates,
} from "@/domain/candidates";
import { isMinorTextRow, rowOptionLabel } from "@/domain/classification";
import { assignBlockStacks } from "@/domain/courseMeta";
import { computeCreditDimensionLedger } from "@/domain/creditDimensions";
import { resolveCurriculumPlan } from "@/domain/curriculumPlans";
import {
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  applySelectKeyWithPair,
  findMatchingPartnerOffering,
  findPairedAdminCourse,
} from "@/domain/pairing";
import {
  conflictWarnings,
  crossCampusWarnings,
  currentConflictKeys,
} from "@/domain/risks";
import { buildSelectionSummary } from "@/domain/selectionSummary";
import {
  applyAddBackup,
  applyClearMajorOverflowSelections,
  applyLoadClass,
  applyRemoveBackup,
  applyRemoveKey,
  applySelectKey,
  applyUndo,
  backupPrimaryId,
  buildIndexedDataset,
  classifyClassCohort,
  createDefaultState,
  getCohortPolicy,
  hasMajorOverflowSelections,
  inferMoocRowCampus,
  isFreshmanRegularUndergradClass,
  isYukeClass,
  primaryCampusForState,
  pruneStaleMajorElectiveSelections,
  reconcileStateForDataset,
  resolveClassInput,
  selectedRows,
  selectedStats,
} from "@/domain/selector";
import type { CourseDataset, ScheduleRow, UserState } from "@/domain/types";
import { shouldRefreshRemoteDataset } from "@/services/datasetRepo";
import { isNewerRemoteVersion } from "@/services/useAppUpdate";

const makeRow = (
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

  const state = applyLoadClass(
    dataset,
    createDefaultState(),
    "软件工程253",
    false
  );

  return { dataset, state };
};

const buildRoundTagDataset = () =>
  buildIndexedDataset({
    blocks: [
      "必修课",
      "体育",
      "专业方向选修课",
      "公共外语选修课",
      "公共任选课",
    ],
    classes: [
      { name: "软件工程257", count: 5 },
      { name: "软件工程261", count: 2 },
      { name: "金融学251", count: 1 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "calc2-261",
        code: "1004703434",
        name: "微积分II",
        credit: 4,
        category: "2026专业核心基础/公共课/公共数学课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程261",
        classText: "软件工程261",
      }),
      makeRow({
        id: 2,
        offerKey: "pe2-261",
        code: "1005000651",
        name: "体育2",
        credit: 1,
        category: "公共课/体育/必修课",
        block: "体育",
        type: "pe",
        adminClass: "软件工程261",
        classText: "软件工程261",
        weekday: 2,
        periodRaw: "二[1-2节]",
      }),
      makeRow({
        id: 3,
        offerKey: "fin-elec-251",
        code: "1004200100",
        name: "金融市场学",
        credit: 2,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "金融学251",
        classText: "金融学251",
        weekday: 3,
        periodRaw: "三[1-2节]",
      }),
      makeRow({
        id: 4,
        offerKey: "tax-005",
        code: "1004009999",
        name: "税法",
        credit: 3,
        classCode: "005",
        teacher: "张老师",
        category: "2024专业教育课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 4,
        periodRaw: "四[1-2节]",
      }),
      makeRow({
        id: 5,
        offerKey: "tax-006",
        code: "1004009999",
        name: "税法",
        credit: 3,
        classCode: "006",
        teacher: "李老师",
        category: "2024专业教育课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 4,
        periodRaw: "四[3-4节]",
      }),
      makeRow({
        id: 6,
        offerKey: "pe4-257",
        code: "1005000671",
        name: "体育4",
        credit: 1,
        category: "公共课/体育/必修课",
        block: "体育",
        type: "pe",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 5,
        periodRaw: "五[1-2节]",
      }),
      makeRow({
        id: 7,
        offerKey: "se-elec-257",
        code: "1005404612",
        name: "人工智能导论",
        credit: 2,
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 5,
        periodRaw: "五[3-4节]",
      }),
      makeRow({
        id: 8,
        offerKey: "lang-257",
        code: "1004601702",
        name: "六级英语专题",
        credit: 2,
        category: "2024公共课/公共外语课/选修课",
        block: "公共外语选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
        weekday: 5,
        periodRaw: "五[6-7节]",
      }),
      makeRow({
        id: 9,
        offerKey: "minor-fin",
        code: "1004000774",
        name: "财务管理",
        credit: 3,
        category: "辅修/专业教育课/必修课",
        block: "必修课",
        type: "minor",
        className: "财务管理辅修班",
        adminClass: "辅修班",
        classText: "辅修班",
        weekday: 6,
        periodRaw: "六[2-5节]",
      }),
      makeRow({
        id: 10,
        offerKey: "guoan-261",
        code: "1006001621",
        name: "国家安全教育",
        credit: 1,
        category: "2026公共课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "软件工程261",
        classText: "软件工程261",
        weekday: 1,
        periodRaw: "一[6-7节]",
      }),
      makeRow({
        id: 11,
        offerKey: "guoan-other",
        code: "1006001621",
        name: "国家安全教育",
        credit: 1,
        classCode: "002",
        category: "2026公共课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "金融学261",
        classText: "金融学261",
        weekday: 1,
        periodRaw: "一[8-9节]",
      }),
      makeRow({
        id: 12,
        offerKey: "gen-r2",
        code: "1004901234",
        name: "围棋艺术",
        credit: 2,
        category: "公共课/任选课",
        block: "美育选修",
        type: "elective",
        adminClass: "新闻学251",
        classText: "新闻学251",
        weekday: 3,
        periodRaw: "三[6-7节]",
      }),
    ],
  });

const buildS25RoundTagSummary = () => {
  const dataset = buildRoundTagDataset();

  let s25 = applyLoadClass(dataset, createDefaultState(), "软件工程257", false);

  s25 = applySelectKey(dataset, s25, "calc2-261", 1, true);
  s25 = applySelectKey(dataset, s25, "fin-elec-251", 3, true);
  s25 = applySelectKey(dataset, s25, "tax-005", 4, false);
  s25 = applySelectKey(dataset, s25, "pe4-257", 6, false);
  s25 = applySelectKey(dataset, s25, "se-elec-257", 7, false);
  s25 = applySelectKey(dataset, s25, "lang-257", 8, false);
  s25 = applySelectKey(dataset, s25, "minor-fin", 9, true);
  s25 = applySelectKey(dataset, s25, "guoan-261", 10, true);
  s25 = applySelectKey(dataset, s25, "gen-r2", 12, false);

  return new Map(
    buildSelectionSummary(dataset, s25).selfPicked.map((x) => [x.key, x])
  );
};

const buildCreditLedgerFixture = () => {
  const dataset = buildIndexedDataset({
    blocks: [
      "必修课",
      "体育",
      "专业方向选修课",
      "学科开放选修课",
      "公共外语选修课",
      "历史、政治与社会选修",
      "美育选修",
      "公共任选课",
    ],
    classes: [
      { name: "财政学241", count: 6 },
      { name: "财政学242", count: 2 },
      { name: "金融学241", count: 1 },
    ],
    generalCourses: [
      {
        gid: "g-art",
        block: "美育选修",
        code: "1600000001",
        name: "艺术导论",
        owner: "尔雅",
        credit: 2,
        online: true,
        forGrade24: true,
        searchText: "艺术导论",
      },
      {
        gid: "g-open",
        block: "公共任选课",
        code: "1504102233",
        name: "概率论与数理统计（MOOC）",
        owner: "本校",
        credit: 3,
        online: true,
        forGrade24: true,
        searchText: "概率论与数理统计",
      },
    ],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "req-preset",
        code: "1004000001",
        name: "财政学原理",
        credit: 3,
        category: "2024专业教育课/必修课",
        block: "必修课",
        type: "major",
        adminClass: "财政学241",
        classText: "财政学241",
      }),
      makeRow({
        id: 2,
        offerKey: "guoan-mis",
        code: "1006001621",
        name: "国家安全教育",
        credit: 1,
        category: "2026综合素养拓展/公共课/国家安全教育/选修课",
        block: "其他",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 1,
        periodRaw: "一[3-4节]",
      }),
      makeRow({
        id: 3,
        offerKey: "major-lim",
        code: "1004100001",
        name: "政府预算管理",
        credit: 2,
        category: "2024专业教育课/专业限选课/限选课",
        block: "其他",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 2,
        periodRaw: "二[1-2节]",
      }),
      makeRow({
        id: 4,
        offerKey: "macro-241",
        code: "1005102333",
        name: "中级宏观经济学",
        credit: 3,
        classCode: "001",
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 2,
        periodRaw: "二[3-4节]",
      }),
      makeRow({
        id: 5,
        offerKey: "macro-242",
        code: "1005102333",
        name: "中级宏观经济学",
        credit: 3,
        classCode: "002",
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "财政学242",
        classText: "财政学242",
        weekday: 3,
        periodRaw: "三[1-2节]",
      }),
      makeRow({
        id: 6,
        offerKey: "fin-cross",
        code: "1004200100",
        name: "金融市场学",
        credit: 2,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "金融学241",
        classText: "金融学241",
        weekday: 3,
        periodRaw: "三[3-4节]",
      }),
      makeRow({
        id: 7,
        offerKey: "minor-law",
        code: "1005301123",
        name: "民法总论",
        credit: 3,
        category: "辅修/专业教育课/必修课",
        block: "必修课",
        type: "minor",
        className: "辅修班",
        adminClass: "辅修班",
        classText: "辅修班",
        weekday: 6,
        periodRaw: "六[2-5节]",
      }),
      makeRow({
        id: 8,
        offerKey: "jp-open",
        code: "1004609999",
        name: "大学日语II",
        credit: 2,
        category: "公共课/任选课",
        block: "公共任选课",
        type: "open",
        adminClass: "新闻学251",
        classText: "新闻学251",
        weekday: 4,
        periodRaw: "四[1-2节]",
      }),
      makeRow({
        id: 9,
        offerKey: "industry-241",
        code: "1004100009",
        name: "财税实务产教融合",
        credit: 1,
        category: "2024专业教育课/专业方向课/产教融合课",
        block: "其他",
        type: "elective",
        adminClass: "财政学241",
        classText: "财政学241",
        weekday: 4,
        periodRaw: "四[3-4节]",
      }),
    ],
  });

  let state = applyLoadClass(dataset, createDefaultState(), "财政学241", false);

  state = applySelectKey(dataset, state, "guoan-mis", 2, false);
  state = applySelectKey(dataset, state, "major-lim", 3, false);
  state = applySelectKey(dataset, state, "macro-242", 5, true);
  state = applySelectKey(dataset, state, "fin-cross", 6, true);
  state = applySelectKey(dataset, state, "minor-law", 7, true);
  state = applySelectKey(dataset, state, "jp-open", 8, false);
  state = applySelectKey(dataset, state, "industry-241", 9, false);
  state = {
    ...state,
    selectedMooc: ["g-art", "g-open"],
    completedModules: ["公共外语选修课"],
  };

  const ledger = computeCreditDimensionLedger(dataset, state);
  const byBlock = new Map(ledger.rows.map((r) => [r.block, r]));

  return { dataset, state, ledger, byBlock };
};

const buildCurriculumPlanFixture = () => {
  const planDataset = buildIndexedDataset({
    blocks: ["学科开放选修课", "专业方向选修课"],
    classes: [
      { name: "软件工程257", count: 2 },
      { name: "会计学251", count: 1 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "open-3cr-se",
        code: "1005401643",
        name: "互联网+创新创业方法",
        credit: 3,
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
      }),
      makeRow({
        id: 2,
        offerKey: "major-3cr-se",
        code: "1005400203",
        name: "C++程序设计语言",
        credit: 3,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
      }),
      makeRow({
        id: 3,
        offerKey: "open-3cr-acc",
        code: "1004009993",
        name: "智能会计开放课",
        credit: 3,
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "会计学251",
        classText: "会计学251",
      }),
    ],
  });

  let seState: UserState = {
    ...createDefaultState(),
    currentClass: "软件工程257",
    priorModuleCredits: { 专业方向选修课: 3 },
  };

  seState = applySelectKey(planDataset, seState, "open-3cr-se", 1, false);
  seState = applySelectKey(planDataset, seState, "major-3cr-se", 2, false);

  return { planDataset, seState };
};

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

  let userState = applyLoadClass(
    prevDataset,
    createDefaultState(),
    "国际经济发展合作261",
    false
  );

  userState = applySelectKey(
    prevDataset,
    userState,
    "1004703434|037|李数学",
    3,
    false
  );
  userState = applySelectKey(
    prevDataset,
    userState,
    "1005406883|001|曹重华",
    4,
    false
  );
  userState = applyAddBackup(
    userState,
    backupPrimaryId("course", "1005406883|001|曹重华"),
    {
      kind: "course",
      key: "1012100692|001|徐爱华",
    }
  );

  return { prevDataset, nextDataset, userState };
};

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
    expect(conflictWarnings([a, c], 1)).toStrictEqual([
      "周一 第1-2节：课程A / 课程C",
    ]);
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

    expect(crossCampusWarnings([r1, r2])).toStrictEqual([
      "周二 二[1-2节] 东区 → 二[3-4节] 西区",
    ]);
    expect(crossCampusWarnings([r1, rSameCampus])).toStrictEqual([]);
    expect(crossCampusWarnings([r1, rDisjointWeek])).toStrictEqual([
      "不允许跨校区：东区 / 西区",
    ]);
    expect(crossCampusWarnings([r1, rOtherDay])).toStrictEqual([
      "不允许跨校区：东区 / 西区",
    ]);
    expect(crossCampusWarnings([r1, rOverlapSlot])).toStrictEqual([
      "不允许跨校区：东区 / 西区",
    ]);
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

    const matched = findMatchingPartnerOffering(
      dataset,
      theoryCurrent,
      pracPreset
    );

    const pairInfo = findPairedAdminCourse(
      dataset,
      state,
      theoryPreset,
      theoryCurrent
    );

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

    const picked = applySelectKeyWithPair(
      electiveDs,
      baseState,
      "erp-theory",
      21,
      false
    );

    const undone = applyUndo(picked);

    expect(picked.selectedKeys).toHaveLength(2);
    expect(picked.selectedKeys).toContain("erp-theory");
    expect(picked.selectedKeys).toContain("erp-lab");
    expect(picked.history).toHaveLength(1);
    expect(undone.selectedKeys).toStrictEqual([]);
  });
});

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

    const withOverflow = workflowCandidates(
      dataset,
      state,
      "round1",
      "",
      undefined,
      true
    );

    const [{ sessions }] = withOverflow;

    expect(withOverflow).toHaveLength(1);
    expect(sessions.map((s) => s.offerKey).sort()).toStrictEqual([
      "ai-251",
      "ai-257",
    ]);
    expect(
      sessions.find((s) => s.offerKey === "ai-257")?.isOverflow
    ).toBeFalsy();
    expect(
      sessions.find((s) => s.offerKey === "ai-251")?.isOverflow
    ).toBeTruthy();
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

    const withOverflowBackup = applyAddBackup(
      cleared,
      backupPrimaryId("course", "other-major"),
      { kind: "course", key: "ai-251" }
    );

    const clearedBackup = applyClearMajorOverflowSelections(
      dataset,
      withOverflowBackup
    );

    expect(hasMajorOverflowSelections(dataset, restored)).toBeTruthy();
    expect(
      hasMajorOverflowSelections(dataset, withOverflowBackup)
    ).toBeTruthy();
    expect(hasMajorOverflowSelections(dataset, clearedBackup)).toBeFalsy();
  });
});

describe("262 official course-selection rules alignment", () => {
  it("shows same-campus offline 公共课/任选课 in round2 and ignores placeholder class queries", () => {
    const { dataset, state } = buildRound2CampusFixture();
    const round2 = workflowCandidates(dataset, state, "round2", "");

    expect(round2.map((c) => c.name)).toStrictEqual(["围棋艺术"]);
    expect(
      workflowCandidates(dataset, state, "round2", "新闻学")
    ).toStrictEqual([]);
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
    expect(online[0].sessions.map((s) => s.offerKey)).toStrictEqual([
      "mooc-002",
    ]);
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
    expect(round1[0].sessions.map((s) => s.offerKey)).toStrictEqual([
      "cet6-257",
    ]);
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

    expect(round1.map((c) => c.code).sort()).toStrictEqual([
      "1002300011",
      "1006001621",
    ]);
    expect(workflowCandidates(dataset, state, "round2", "")).toStrictEqual([]);
    expect(workflowCandidates(dataset, state, "online", "")).toStrictEqual([]);
    expect(afterOnline.selectedKeys).toStrictEqual(["ns-online"]);
    expect(afterOffline.selectedKeys).toStrictEqual(["ns-offline"]);
  });

  it("blocks minor classes from main tabs", () => {
    const { dataset, state } = buildMinorFixture();

    expect(state.lockedKeys).not.toContain("fin-minor");
    expect(
      workflowCandidates(dataset, state, "round1", "").map((c) => c.code)
    ).not.toContain("1004000774");
    expect(workflowCandidates(dataset, state, "round2", "")).toStrictEqual([]);
    expect(workflowCandidates(dataset, state, "online", "")).toStrictEqual([]);
  });

  it("searches, labels, selects, and preserves minor classes in retake flow", () => {
    const { dataset, state } = buildMinorFixture();
    const hits = retakeCandidates(dataset, state, "财务管理 辅修");
    const withMinor = applySelectKey(dataset, state, "fin-minor", 1, true);

    expect(hits).toHaveLength(1);
    expect(hits[0].sessions[0].option).toBe("辅修班");
    expect(selectedRows(dataset, withMinor).map((r) => r.offerKey)).toContain(
      "fin-minor"
    );
    expect(selectedStats(dataset, withMinor).credits).toBe(3);
    expect(
      pruneStaleMajorElectiveSelections(dataset, withMinor).selectedKeys
    ).toContain("fin-minor");
  });

  it("detects conflict warnings between selected minor class and overlapping Saturday elective", () => {
    const { dataset, state } = buildMinorFixture();
    const withMinor = applySelectKey(dataset, state, "fin-minor", 1, true);

    const withSatBoth = applySelectKey(
      dataset,
      withMinor,
      "sat-elective",
      2,
      false
    );

    const warns = conflictWarnings(selectedRows(dataset, withSatBoth));

    expect(warns.length).toBeGreaterThan(0);
    expect(warns[0]).toContain("财务管理");
    expect(warns[0]).toContain("学科竞赛指导");
  });

  it("stacks overlapping minor block side-by-side and tags minor summary entries as 辅修", () => {
    const { dataset, state } = buildMinorFixture();
    const withMinor = applySelectKey(dataset, state, "fin-minor", 1, true);

    const withSatBoth = applySelectKey(
      dataset,
      withMinor,
      "sat-elective",
      2,
      false
    );

    const stacked = assignBlockStacks(
      selectedRows(dataset, withSatBoth).map((r) => ({ ...r, _pending: false }))
    );

    const minorSummary = buildSelectionSummary(dataset, withMinor);

    expect(stacked).toHaveLength(2);
    expect(stacked.every((b) => b._stackTotal === 2)).toBeTruthy();
    expect(new Set(stacked.map((b) => b._stack))).toStrictEqual(
      new Set([0, 1])
    );
    expect(minorSummary.selfPicked[0]?.roundTag).toBe("辅修");
    expect(minorSummary.selfPicked[0]?.roundOrder).toBe(1);
  });

  it("tags freshman national-security choice as 大一 (roundOrder 0) in selection summary", () => {
    const dataset = buildIndexedDataset({
      blocks: ["必修课", "公共任选课"],
      classes: [{ name: "软件工程261", count: 1 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: "guoan-online",
          code: "1002300011",
          name: "当代大学生国家安全教育",
          credit: 1,
          category: "公共课/任选课",
          block: "公共任选课",
          type: "open",
          adminClass: "软件工程261",
          classText: "软件工程261",
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: "",
        }),
      ],
    });

    const state = applySelectKey(
      dataset,
      applyLoadClass(dataset, createDefaultState(), "软件工程261", false),
      "guoan-online",
      1,
      false
    );

    const summary = buildSelectionSummary(dataset, state);

    expect(summary.selfPicked[0]?.roundTag).toBe("大一");
    expect(summary.selfPicked[0]?.roundOrder).toBe(0);
  });

  it("classifies regular undergrad, dual degree, freshman, and zhuanshengben cohorts", () => {
    expect(classifyClassCohort("软件工程257")).toBe("regular_undergrad");
    expect(classifyClassCohort("法学(法学和金融学双学士学位)")).toBe(
      "regular_undergrad"
    );
    expect(classifyClassCohort("会计学261")).toBe("regular_freshman");
    expect(classifyClassCohort("26工商管理(VR管理)UC1班")).toBe(
      "zhuanshengben"
    );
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

    expect(
      applyLoadClass(dataset, base, "会计学251", false).selectedMooc
    ).toStrictEqual([]);
    expect(
      applyLoadClass(dataset, base, "会计学251", true).selectedMooc
    ).toStrictEqual(["g-1"]);
    expect(
      applyLoadClass(dataset, base, "会计学261", true).selectedMooc
    ).toStrictEqual([]);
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

  it("tags cross-scope retakes, electives, and guoan as 二轮 with isCrossScope", () => {
    const byKey = buildS25RoundTagSummary();

    expect(byKey.get("calc2-261")?.roundTag).toBe("二轮");
    expect(byKey.get("calc2-261")?.isCrossScope).toBeTruthy();
    expect(byKey.get("fin-elec-251")?.roundTag).toBe("二轮");
    expect(byKey.get("fin-elec-251")?.isCrossScope).toBeTruthy();
    expect(byKey.get("guoan-261")?.roundTag).toBe("二轮");
  });

  it("tags in-scope round2 and own-class round1 entries accurately", () => {
    const byKey = buildS25RoundTagSummary();

    expect(byKey.get("guoan-261")?.isCrossScope).toBeTruthy();
    expect(byKey.get("gen-r2")?.roundTag).toBe("二轮");
    expect(byKey.get("gen-r2")?.isCrossScope).toBeUndefined();
    expect(byKey.get("tax-005")?.roundTag).toBe("一轮");
    expect(byKey.get("tax-005")?.isCrossScope).toBeUndefined();
  });

  it("tags own-class PE, major elective, foreign language elective, and minor entries accurately", () => {
    const byKey = buildS25RoundTagSummary();

    expect(byKey.get("pe4-257")?.roundTag).toBe("一轮");
    expect(byKey.get("se-elec-257")?.roundTag).toBe("一轮");
    expect(byKey.get("lang-257")?.roundTag).toBe("一轮");
    expect(byKey.get("minor-fin")?.roundTag).toBe("辅修");
    expect(byKey.get("minor-fin")?.roundOrder).toBe(1);
  });

  it("tags cross-grade PE as 二轮 and distinguishes own vs other freshman national security", () => {
    const dataset = buildRoundTagDataset();

    const s25Pe2 = applySelectKey(
      dataset,
      applyLoadClass(dataset, createDefaultState(), "软件工程257", false),
      "pe2-261",
      2,
      true
    );

    const pe2Entry = buildSelectionSummary(dataset, s25Pe2).selfPicked.find(
      (x) => x.key === "pe2-261"
    );

    const s26Base = applyLoadClass(
      dataset,
      createDefaultState(),
      "软件工程261",
      false
    );

    const ownGuoan = buildSelectionSummary(
      dataset,
      applySelectKey(dataset, s26Base, "guoan-261", 10, false)
    ).selfPicked.find((x) => x.key === "guoan-261");

    expect(pe2Entry?.roundTag).toBe("二轮");
    expect(pe2Entry?.isCrossScope).toBeTruthy();
    expect(ownGuoan?.roundTag).toBe("大一");
    expect(ownGuoan?.roundOrder).toBe(0);
    expect(ownGuoan?.isCrossScope).toBeUndefined();
  });

  it("tags another class's freshman national security as 二轮 with isCrossScope", () => {
    const dataset = buildRoundTagDataset();

    const s26Base = applyLoadClass(
      dataset,
      createDefaultState(),
      "软件工程261",
      false
    );

    const otherGuoan = buildSelectionSummary(
      dataset,
      applySelectKey(dataset, s26Base, "guoan-other", 11, true)
    ).selfPicked.find((x) => x.key === "guoan-other");

    expect(otherGuoan?.roundTag).toBe("二轮");
    expect(otherGuoan?.isCrossScope).toBeTruthy();
  });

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

  it("normalizes rowBlock fixes directly on indexed rows for credit ledger", () => {
    const { dataset } = buildCreditLedgerFixture();

    expect(dataset.offerMap.get("guoan-mis")?.block).toBe("必修课");
    expect(dataset.offerMap.get("major-lim")?.block).toBe("专业方向选修课");
    expect(dataset.offerMap.get("industry-241")?.block).toBe("专业方向选修课");
  });

  it("computes own-class priority for 专业方向选修课 without fixed target on non-preset majors", () => {
    const { byBlock } = buildCreditLedgerFixture();

    expect(byBlock.get("专业方向选修课")?.current).toBe(6);
    expect(byBlock.get("专业方向选修课")?.toggleable).toBeFalsy();
    expect(byBlock.get("专业方向选修课")?.required).toBeNull();
  });

  it("isolates cross-major credits from 学科开放选修课 and respects completedModules", () => {
    const { dataset, state, byBlock } = buildCreditLedgerFixture();

    const ledgerWithOpenDone = computeCreditDimensionLedger(dataset, {
      ...state,
      completedModules: [...state.completedModules, "学科开放选修课"],
    });

    expect(byBlock.get("学科开放选修课")?.current).toBe(0);
    expect(byBlock.get("学科开放选修课")?.toggleable).toBeTruthy();
    expect(byBlock.get("学科开放选修课")?.required).toBeNull();
    expect(byBlock.get("学科开放选修课")?.satisfied).toBeFalsy();
    expect(
      ledgerWithOpenDone.rows.find((r) => r.block === "学科开放选修课")
        ?.satisfied
    ).toBeTruthy();
  });

  it("resolves built-in 25级软件工程 curriculum plan strictly for regular classes", () => {
    expect(resolveCurriculumPlan("软件工程257")?.label).toBe("25级软件工程");
    expect(resolveCurriculumPlan("软件工程251")?.targets).toStrictEqual({
      专业方向选修课: 21,
      学科开放选修课: 2,
    });
    expect(resolveCurriculumPlan("会计学251")).toBeNull();
    expect(resolveCurriculumPlan("软件工程241")).toBeNull();
  });

  it("does not apply plain 25级软件工程 preset to specializations or non-regular cohorts", () => {
    expect(resolveCurriculumPlan("软件工程(VR软件开发)251")).toBeNull();
    expect(resolveCurriculumPlan("软件工程(中外合作办学)251")).toBeNull();
    expect(resolveCurriculumPlan("25软件工程(VR)UC1班")).toBeNull();
  });

  it("applies 25级软件工程 preset targets to 专业方向选修课 ledger row", () => {
    const { planDataset, seState } = buildCurriculumPlanFixture();
    const seLedger = computeCreditDimensionLedger(planDataset, seState);
    const seMajor = seLedger.rows.find((r) => r.block === "专业方向选修课");

    expect(seLedger.planLabel).toBe("25级软件工程");
    expect(seLedger.rows.reduce((sum, r) => sum + (r.required ?? 0), 0)).toBe(
      33
    );
    expect(seMajor?.prior).toBe(3);
    expect(seMajor?.current).toBe(3);
    expect(seMajor?.earned).toBe(6);
  });

  it("computes remaining and auto-satisfaction under 25级软件工程 preset", () => {
    const { planDataset, seState } = buildCurriculumPlanFixture();
    const seLedger = computeCreditDimensionLedger(planDataset, seState);
    const seMajor = seLedger.rows.find((r) => r.block === "专业方向选修课");
    const seOpen = seLedger.rows.find((r) => r.block === "学科开放选修课");

    expect(seMajor?.required).toBe(21);
    expect(seMajor?.remaining).toBe(15);
    expect(seMajor?.satisfied).toBeFalsy();
    expect(seOpen?.required).toBe(2);
    expect(seOpen?.autoSatisfied).toBeTruthy();
  });

  it("marks 学科开放选修课 satisfied at 2 credits and preserves custom req on undo", () => {
    const { planDataset, seState } = buildCurriculumPlanFixture();
    const seLedger = computeCreditDimensionLedger(planDataset, seState);
    const seOpen = seLedger.rows.find((r) => r.block === "学科开放选修课");

    const undoneSe = applyUndo({
      ...seState,
      req: { 专业方向选修课: 24 },
      priorModuleCredits: { 专业方向选修课: 5 },
    });

    expect(seOpen?.satisfied).toBeTruthy();
    expect(seOpen?.remaining).toBe(0);
    expect(undoneSe.req).toStrictEqual({ 专业方向选修课: 24 });
    expect(undoneSe.priorModuleCredits).toStrictEqual({ 专业方向选修课: 5 });
  });

  it("keeps non-preset 学科开放选修课 unset by default until user configures req", () => {
    const { planDataset } = buildCurriculumPlanFixture();

    const accPicked = applySelectKey(
      planDataset,
      { ...createDefaultState(), currentClass: "会计学251" },
      "open-3cr-acc",
      3,
      false
    );

    const accDefaultLedger = computeCreditDimensionLedger(
      planDataset,
      accPicked
    );

    const accOpenDefault = accDefaultLedger.rows.find(
      (r) => r.block === "学科开放选修课"
    );

    expect(accDefaultLedger.planLabel).toBeNull();
    expect(accOpenDefault?.current).toBe(3);
    expect(accOpenDefault?.required).toBeNull();
    expect(accOpenDefault?.autoSatisfied).toBeFalsy();
    expect(accOpenDefault?.satisfied).toBeFalsy();
  });

  it("applies custom req and priorModuleCredits on non-preset majors", () => {
    const { planDataset } = buildCurriculumPlanFixture();

    const accPicked = applySelectKey(
      planDataset,
      { ...createDefaultState(), currentClass: "会计学251" },
      "open-3cr-acc",
      3,
      false
    );

    const accCustomLedger = computeCreditDimensionLedger(planDataset, {
      ...accPicked,
      req: { 专业方向选修课: 18, 学科开放选修课: 4 },
      priorModuleCredits: { 专业方向选修课: 6 },
    });

    const accOpenCustom = accCustomLedger.rows.find(
      (r) => r.block === "学科开放选修课"
    );

    expect(
      accCustomLedger.rows.find((r) => r.block === "专业方向选修课")?.remaining
    ).toBe(12);
    expect(accOpenCustom?.required).toBe(4);
    expect(accOpenCustom?.remaining).toBe(1);
    expect(accOpenCustom?.autoSatisfied).toBeFalsy();
  });

  it("tracks fixed-target general modules across manual completion and MOOCs", () => {
    const { byBlock } = buildCreditLedgerFixture();

    expect(byBlock.get("公共外语选修课")?.toggleable).toBeTruthy();
    expect(byBlock.get("公共外语选修课")?.required).toBe(2);
    expect(byBlock.get("公共外语选修课")?.satisfied).toBeTruthy();
    expect(byBlock.get("美育选修")?.current).toBe(2);
    expect(byBlock.get("美育选修")?.required).toBe(2);
  });

  it("closes the total credit reconciliation identity with selectedStats.credits", () => {
    const { ledger, byBlock } = buildCreditLedgerFixture();

    expect(byBlock.get("美育选修")?.satisfied).toBeTruthy();
    expect(byBlock.get("历史、政治与社会选修")?.required).toBe(2);
    expect(byBlock.get("历史、政治与社会选修")?.satisfied).toBeFalsy();
    expect(ledger.requiredAndPeCredits).toBe(4);
    expect(ledger.openGeneralCredits).toBe(5);
  });

  it("matches ledger sum including cross-major/minor credits to selectedStats.credits", () => {
    const { dataset, state, ledger } = buildCreditLedgerFixture();
    const stats = selectedStats(dataset, state);

    expect(ledger.crossMajorOrMinorCredits).toBe(5);
    expect(ledger.totalSelectedCredits).toBe(stats.credits);
    expect(
      ledger.electiveCurrentTotal +
        ledger.requiredAndPeCredits +
        ledger.openGeneralCredits +
        ledger.crossMajorOrMinorCredits
    ).toBe(stats.credits);
  });

  it("refreshes stale remote-json datasets missing exam or with older updatedAt", () => {
    const remoteFresh = makeRefreshDataset(
      "remote-json",
      "2026-12-26T00:00:00.000Z",
      "考试"
    );

    const localNoExam = makeRefreshDataset(
      "remote-json",
      "2026-12-26T00:00:00.000Z",
      ""
    );

    const localOlder = makeRefreshDataset(
      "remote-json",
      "2026-12-24T00:00:00.000Z",
      "考试"
    );

    const localSame = makeRefreshDataset(
      "remote-json",
      "2026-12-26T00:00:00.000Z",
      "考试"
    );

    expect(shouldRefreshRemoteDataset(localNoExam, remoteFresh)).toBeTruthy();
    expect(shouldRefreshRemoteDataset(localOlder, remoteFresh)).toBeTruthy();
    expect(shouldRefreshRemoteDataset(localSame, remoteFresh)).toBeFalsy();
  });

  it("does not overwrite local imports or empty datasets on remote refresh check", () => {
    const remoteFresh = makeRefreshDataset(
      "remote-json",
      "2026-12-26T00:00:00.000Z",
      "考试"
    );

    const localExcel = makeRefreshDataset(
      "local-excel",
      "2026-12-20T00:00:00.000Z",
      ""
    );

    const localJson = makeRefreshDataset(
      "local-json",
      "2026-12-20T00:00:00.000Z",
      ""
    );

    const localEmpty: CourseDataset = {
      ...makeRefreshDataset("remote-json", "2026-12-26T00:00:00.000Z", ""),
      schedule: [],
    };

    expect(shouldRefreshRemoteDataset(localExcel, remoteFresh)).toBeFalsy();
    expect(shouldRefreshRemoteDataset(localJson, remoteFresh)).toBeFalsy();
    expect(shouldRefreshRemoteDataset(localEmpty, remoteFresh)).toBeFalsy();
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

    const hanyu = applyLoadClass(
      dataset,
      createDefaultState(),
      "汉语国际教育(中)241",
      false
    );

    const jpInitial = applyLoadClass(
      dataset,
      createDefaultState(),
      "日语(商务方向)231",
      false
    );

    const jpWithOnline = applySelectKey(
      dataset,
      jpInitial,
      "1602300101|001|尔雅",
      4,
      false
    );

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

    const jpInitial = applyLoadClass(
      dataset,
      createDefaultState(),
      "日语(商务方向)231",
      false
    );

    const jpWithOnline = applySelectKey(
      dataset,
      jpInitial,
      "1602300101|001|尔雅",
      4,
      false
    );

    const jpWithRoomless = applySelectKey(
      dataset,
      jpWithOnline,
      "1012200010|106|李老师",
      2,
      true
    );

    expect(primaryCampusForState(dataset, jpWithRoomless)).toBe("麦庐校区");
  });

  it("reconciles hot-refreshed state across v4 teacher changes and shifted row IDs", () => {
    const { prevDataset, nextDataset, userState } = buildReconcileFixture();

    const hotReconciled = reconcileStateForDataset(
      nextDataset,
      userState,
      prevDataset
    );

    expect(resolveClassInput(nextDataset, "网络空间安全231-1").resolved).toBe(
      "网络空间安全231"
    );
    expect(hotReconciled.lockedKeys).toContain("1004703434|001|王数学");
    expect(hotReconciled.selectedKeys).toContain("1004703434|001|王数学");
    expect(hotReconciled.selectedKeys).not.toContain("1004703434|037|李数学");
    expect(hotReconciled.selectedKeys).toContain("1005406883|001|曹雷");
  });

  it("updates rowIds, backups, and rendered sessions on hot-refresh reconciliation", () => {
    const { prevDataset, nextDataset, userState } = buildReconcileFixture();

    const hotReconciled = reconcileStateForDataset(
      nextDataset,
      userState,
      prevDataset
    );

    expect(hotReconciled.selectedRowIds).toContain("5");
    expect(
      hotReconciled.backups[backupPrimaryId("course", "1005406883|001|曹雷")]
    ).toStrictEqual([{ kind: "course", key: "1012100692|001|李德满" }]);
    expect(
      selectedRows(nextDataset, hotReconciled).map((r) => r.id)
    ).toStrictEqual([2, 3, 5]);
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
        "course:1005406883|001|曹重华": [
          { kind: "course", key: "1012100692|001|徐爱华" },
        ],
      },
    };

    const coldReconciled = reconcileStateForDataset(
      nextDataset,
      coldCorruptedState
    );

    expect(coldReconciled.lockedKeys).toStrictEqual(["1004703434|001|王数学"]);
    expect(coldReconciled.pendingKeys).toStrictEqual([]);
    expect(coldReconciled.selectedKeys).toStrictEqual([
      "1004703434|001|王数学",
      "1005406883|001|曹雷",
    ]);
    expect(
      selectedRows(nextDataset, coldReconciled).map((r) => r.id)
    ).toStrictEqual([2, 3, 5]);
    expect(coldReconciled.backups["course:1005406883|001|曹雷"]).toStrictEqual([
      { kind: "course", key: "1012100692|001|李德满" },
    ]);
  });
});

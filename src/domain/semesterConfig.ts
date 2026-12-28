const FRESHMAN_CONFIG = {
  grade: "26",
  nationalSecurityOfflineCode: "1006001621",
  nationalSecurityOnlineCode: "1002300011",
  presetPeCode: "1005000651",
} as const;

/**
 * 单一学期规则配置源（每学期更新新选课通知与附件时，仅需同步更新此文件与 docs/rules-*.md）
 */
export const SEMESTER_CONFIG = {
  term: "262",
  termLabel: "2026-2027 第二学期",
  portalUrl: "http://xk.jxufe.edu.cn/",
  defaultCreditLimit: 26,
  externalOnlineCreditLimit: 2,
  schoolMoocCreditLimit: 5,
  schoolMoocPostgradCreditLimit: 3,
  schoolMoocOfflineExamCredit: 3,
  fixedElectiveModuleTargetCredit: 2,
  freshman: FRESHMAN_CONFIG,
  schedule: {
    selectionDate: "12 月 26 日",
    round1: {
      mailuFenglin: "14:00 – 15:00",
      jiaoqiao: "9:00 – 10:00",
    },
    round2: {
      mailuFenglin: "15:30 – 17:00",
      jiaoqiao: "10:30 – 12:00",
    },
    freshman: "12 月 30 日 12:30 – 14:00",
    dropAdd: "2 月 22–26 日",
    capacityExpansion: "2 月 22–24 日",
    externalOnlineStudy: "2027.3.8–6.11",
    externalOnlineExam: "6.12–6.18",
  },
  /** 附件5：线下课程代码 ↔ 校级慕课（或对应线下课）代码互斥映射，严禁重复选修 */
  equivalentCoursePairs: [
    ["1014300154", "1014301753"], // 程序设计基础
    ["1004201913", "1504203393"], // 金融学 ↔ 货币银行学（MOOC）
    ["1004201203", "1504203413"], // 货币银行学（双语） ↔ MOOC
    ["1004200743", "1504203443"], // 公司金融 ↔ MOOC
    ["1004200313", "1504200263"], // 保险学 ↔ 保险理论与实务（MOOC）
    ["1004200903", "1504200934"], // 国际金融 ↔ MOOC
    ["1005101903", "1505102583"], // 微观经济学 ↔ MOOC
    ["1004101763", "1504101224"], // 统计学 ↔ 轻松学统计（MOOC）
    ["1004100513", "1504102233"], // 概率论 ↔ 概率论与数理统计（MOOC）
    ["1004100543", "1504102233"], // 概率论与数理统计(3分) ↔ MOOC
    ["1004100554", "1504102233"], // 概率论与数理统计(4分) ↔ MOOC
    ["1004700914", "1504102233"], // 概率论与数理统计(理工4分) ↔ MOOC
    ["1004706164", "1504102233"], // 概率论与数理统计(留4分) ↔ MOOC
    ["1004704803", "1014300203"], // 数据库系统原理
    ["1004203083", "1504203403"], // 证券投资学 ↔ MOOC
    ["1005102333", "1505102593"], // 中级宏观经济学 ↔ MOOC
    ["1004004154", "1504002014"], // 会计学原理 ↔ MOOC
    ["1004703434", "1504704354"], // 微积分II ↔ MOOC
    ["1005405113", "1005406863"], // C++程序设计II
    ["1004001082", "1504001112"], // 成本会计 ↔ 成本会计学（MOOC）
    [
      FRESHMAN_CONFIG.nationalSecurityOfflineCode,
      FRESHMAN_CONFIG.nationalSecurityOnlineCode,
    ], // 大一二选一：国家安全教育（线下） ↔ 当代大学生国家安全教育（线上）
  ] as ReadonlyArray<readonly [string, string]>,
} as const;

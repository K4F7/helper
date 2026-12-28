import { SEMESTER_CONFIG } from "./semesterConfig";

export const STORAGE_KEY = "course-helper-v4";

export const DEFAULT_CREDIT_LIMIT = SEMESTER_CONFIG.defaultCreditLimit;

export const MAX_BACKUPS_PER_COURSE = 3;

export const MAX_PRIOR_CREDITS = 30;
export const MAX_MODULE_CREDITS = 60;

export const FIXED_ELECTIVE_MODULE_TARGET_CREDIT =
  SEMESTER_CONFIG.fixedElectiveModuleTargetCredit;

export const EXTERNAL_ONLINE_CREDIT_LIMIT =
  SEMESTER_CONFIG.externalOnlineCreditLimit;

export const SCHOOL_MOOC_CREDIT_LIMIT = SEMESTER_CONFIG.schoolMoocCreditLimit;

export const SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT =
  SEMESTER_CONFIG.schoolMoocPostgradCreditLimit;

export const SCHOOL_MOOC_OFFLINE_EXAM_CREDIT =
  SEMESTER_CONFIG.schoolMoocOfflineExamCredit;

export const EQUIVALENT_COURSE_PAIRS = SEMESTER_CONFIG.equivalentCoursePairs;

export const DAYS = [
  "",
  "周一",
  "周二",
  "周三",
  "周四",
  "周五",
  "周六",
  "周日",
] as const;

export const DEFAULT_BLOCKS: readonly string[] = [
  "必修课",
  "公共外语选修课",
  "美育选修",
  "科学、技术与方法选修",
  "历史、政治与社会选修",
  "哲学、思维与语言选修",
  "学科开放选修课",
  "专业方向选修课",
  "公共任选课",
  "体育",
  "其他课程",
];

export const OPEN_CHOICE_BLOCKS = new Set([
  "公共外语选修课",
  "美育选修",
  "科学、技术与方法选修",
  "历史、政治与社会选修",
  "哲学、思维与语言选修",
  "公共任选课",
]);

export const MAJOR_ELECTIVE_BLOCK = "专业方向选修课";
export const OPEN_ELECTIVE_BLOCK = "学科开放选修课";

export const MAJOR_CHOICE_BLOCKS = new Set([
  MAJOR_ELECTIVE_BLOCK,
  OPEN_ELECTIVE_BLOCK,
]);

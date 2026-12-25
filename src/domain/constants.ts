export const STORAGE_KEY = 'course-helper-v4';

export const DEFAULT_CREDIT_LIMIT = 26;

export const MAX_BACKUPS_PER_COURSE = 3;

export const EXTERNAL_ONLINE_CREDIT_LIMIT = 2;

export const SCHOOL_MOOC_CREDIT_LIMIT = 5;
export const SCHOOL_MOOC_POSTGRAD_CREDIT_LIMIT = 3;
export const SCHOOL_MOOC_OFFLINE_EXAM_CREDIT = 3;

/**
 * 附件5：线下课程代码 ↔ 校级慕课（或对应线下课）代码互斥映射，严禁重复选修
 */
export const EQUIVALENT_COURSE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['1014300154', '1014301753'], // 程序设计基础
  ['1004201913', '1504203393'], // 金融学 ↔ 货币银行学（MOOC）
  ['1004201203', '1504203413'], // 货币银行学（双语） ↔ MOOC
  ['1004200743', '1504203443'], // 公司金融 ↔ MOOC
  ['1004200313', '1504200263'], // 保险学 ↔ 保险理论与实务（MOOC）
  ['1004200903', '1504200934'], // 国际金融 ↔ MOOC
  ['1005101903', '1505102583'], // 微观经济学 ↔ MOOC
  ['1004101763', '1504101224'], // 统计学 ↔ 轻松学统计（MOOC）
  ['1004100513', '1504102233'], // 概率论 ↔ 概率论与数理统计（MOOC）
  ['1004704803', '1014300203'], // 数据库系统原理
  ['1004203083', '1504203403'], // 证券投资学 ↔ MOOC
  ['1005102333', '1505102593'], // 中级宏观经济学 ↔ MOOC
  ['1004004154', '1504002014'], // 会计学原理 ↔ MOOC
  ['1004703434', '1504704354'], // 微积分II ↔ MOOC
  ['1005405113', '1005406863'], // C++程序设计II
  ['1004001082', '1504001112'], // 成本会计 ↔ 成本会计学（MOOC）
  ['1006001621', '1002300011'], // 26级大一二选一：国家安全教育（线下） ↔ 当代大学生国家安全教育（线上）
];

export const DAYS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const;

export const DEFAULT_BLOCKS: readonly string[] = [
  '必修课',
  '公共外语选修课',
  '美育选修',
  '科学、技术与方法选修',
  '历史、政治与社会选修',
  '哲学、思维与语言选修',
  '学科开放选修课',
  '专业方向选修课',
  '公共任选课',
  '体育',
  '其他课程',
];

export const OPEN_CHOICE_BLOCKS = new Set([
  '公共外语选修课',
  '美育选修',
  '科学、技术与方法选修',
  '历史、政治与社会选修',
  '哲学、思维与语言选修',
  '公共任选课',
]);

export const MAJOR_CHOICE_BLOCKS = new Set(['专业方向选修课', '学科开放选修课']);

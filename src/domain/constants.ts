export const STORAGE_KEY = 'course-helper-v4';

export const DEFAULT_CREDIT_LIMIT = 26;

export const EXTERNAL_ONLINE_CREDIT_LIMIT = 2;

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

export const MAJOR_CHOICE_BLOCKS = new Set([
  '专业方向选修课',
  '学科开放选修课',
]);

/** 方案 B（暖纸学术风）：低饱和柔色课表块配色映射 */
export interface CourseTypePalette {
  readonly bg: string;
  readonly border: string;
  readonly bar: string;
  readonly text: string;
  readonly sub: string;
}

export const SCHEME_B_TYPE_PALETTES: Record<string, CourseTypePalette> = {
  major: {
    bg: '#eff6ff',
    border: '#bfdbfe',
    bar: '#3b82f6',
    text: '#1e3a8a',
    sub: '#2563eb',
  },
  elective: {
    bg: '#ecfdf5',
    border: '#a7f3d0',
    bar: '#10b981',
    text: '#065f46',
    sub: '#059669',
  },
  general: {
    bg: '#f5f3ff',
    border: '#ddd6fe',
    bar: '#8b5cf6',
    text: '#4c1d95',
    sub: '#6d28d9',
  },
  public: {
    bg: '#fefce8',
    border: '#fde68a',
    bar: '#d97706',
    text: '#78350f',
    sub: '#b45309',
  },
  pe: {
    bg: '#fff1f2',
    border: '#fecdd3',
    bar: '#f43f5e',
    text: '#881337',
    sub: '#e11d48',
  },
  language: {
    bg: '#eff6ff',
    border: '#bfdbfe',
    bar: '#3b82f6',
    text: '#1e3a8a',
    sub: '#1d4ed8',
  },
  politics: {
    bg: '#fff7ed',
    border: '#fed7aa',
    bar: '#f97316',
    text: '#7c2d12',
    sub: '#c2410c',
  },
  minor: {
    bg: '#eef2ff',
    border: '#c7d2fe',
    bar: '#6366f1',
    text: '#312e81',
    sub: '#4f46e5',
  },
  other: {
    bg: '#f5f5f4',
    border: '#d6d3d1',
    bar: '#78716c',
    text: '#292524',
    sub: '#57534e',
  },
};

export const PENDING_PALETTE: CourseTypePalette = {
  bg: '#fff7ed',
  border: '#fb923c',
  bar: '#f97316',
  text: '#9a3412',
  sub: '#c2410c',
};

export const CONFLICT_PALETTE: CourseTypePalette = {
  bg: '#fff1f2',
  border: '#fb7185',
  bar: '#e11d48',
  text: '#881337',
  sub: '#be123c',
};

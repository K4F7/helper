export const STORAGE_KEY = 'course-helper-v4';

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
    bg: '#f0fdfa',
    border: '#99f6e4',
    bar: '#14b8a6',
    text: '#134e4a',
    sub: '#0f766e',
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

export const STORAGE_KEY = 'course-helper-v3';
export const COURSE_LIMIT = 40;

export const DAYS = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export const TYPE_NAME = {
  major: '专业/必修',
  elective: '选修',
  public: '公共课',
  general: '通识课',
  pe: '体育',
  language: '外语',
  politics: '思政',
  minor: '辅修',
  other: '其他',
};

export const DEFAULT_BLOCKS = [
  '公共外语选修课',
  '美育选修',
  '科学、技术与方法选修',
  '历史、政治与社会选修',
  '哲学、思维与语言选修',
  '学科开放选修课',
  '专业方向选修课',
  '辅修课程',
  '其他',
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

export const COURSE_PALETTE = [
  '#dbeafe',
  '#dcfce7',
  '#fef3c7',
  '#ede9fe',
  '#ffe4e6',
  '#ccfbf1',
  '#ffedd5',
  '#e0e7ff',
  '#fce7f3',
  '#e0f2fe',
  '#ecfccb',
  '#fae8ff',
];

import { MAJOR_CHOICE_BLOCKS, OPEN_CHOICE_BLOCKS } from './constants';
import type { CandidateItem, CourseOffering, GeneralCourse, ScheduleRow } from './types';

export function isSchoolMoocCode(code: string | undefined): boolean {
  return String(code || '').trim().startsWith('15');
}

export function isExternalOnlineCode(code: string | undefined): boolean {
  return String(code || '').trim().startsWith('16');
}

export type ExternalOnlinePlatform = 'erya' | 'zhihuishu' | '';

export function externalPlatformOf(
  code: string | undefined,
  name: string | undefined,
): ExternalOnlinePlatform {
  if (!isExternalOnlineCode(code)) return '';
  const text = String(name || '');
  if (/尔雅/.test(text)) return 'erya';
  if (/智慧树/.test(text)) return 'zhihuishu';
  return '';
}

export function stripOnlinePlatformSuffix(name: string): string {
  return String(name || '')
    .replace(/\s*[（(]\s*(?:超星)?(?:尔雅|智慧树)网络课程\s*[)）]\s*$/u, '')
    .trim();
}

export const GENERAL_MODULE_OPTIONS: ReadonlyArray<{
  readonly block: string;
  readonly short: string;
}> = [
  { block: '历史、政治与社会选修', short: '历史政治' },
  { block: '哲学、思维与语言选修', short: '哲学语言' },
  { block: '科学、技术与方法选修', short: '科学技术' },
  { block: '美育选修', short: '美育' },
];

const GENERAL_MODULE_SHORT_MAP = new Map(
  GENERAL_MODULE_OPTIONS.map((item) => [item.block, item.short]),
);

export function generalModuleShortLabel(block: string | undefined): string {
  return GENERAL_MODULE_SHORT_MAP.get(String(block || '').trim()) || '';
}

export type WorkflowGroup = 'locked' | 'round1' | 'round2' | 'online';

export function isMajorElectiveRow(row: Pick<ScheduleRow, 'category' | 'block'>): boolean {
  const cat = String(row.category || '');
  return (
    cat.includes('专业方向') ||
    cat.includes('学科开放') ||
    cat.includes('专业限选') ||
    cat.includes('专业选修') ||
    row.block === '专业方向选修课' ||
    row.block === '学科开放选修课'
  );
}

export function isPeRow(row: Pick<ScheduleRow, 'category' | 'unit' | 'name'>): boolean {
  const cat = String(row.category || '');
  const unit = String(row.unit || '');
  const name = String(row.name || '');
  if (/体育(课)?\/必修课|公共课\/体育|模块六:艺术与体育/.test(cat)) return true;
  if (unit.includes('体育学院') && /体育\d*$/.test(name.trim())) return true;
  return false;
}

export function inferRowType(row: Pick<ScheduleRow, 'category' | 'block' | 'name' | 'unit' | 'className'>): string {
  if (isMinorTextRow(row)) return 'minor';
  if (isPeRow(row)) return 'pe';
  const cat = String(row.category || '');
  if (cat.includes('思想政治') || cat.includes('国情教育')) return 'politics';
  if (cat.includes('公共外语') || cat.includes('语言与文化')) return 'language';
  if (cat.includes('通识')) return 'general';
  if (cat.includes('必修课') && !cat.includes('选修')) return 'major';
  if (cat.includes('选修') || cat.includes('任选') || cat.includes('限选')) return 'elective';
  if (cat.includes('公共课')) return 'public';
  return 'other';
}

export function rowBlock(row: Pick<ScheduleRow, 'category' | 'block' | 'name' | 'classText' | 'unit' | 'className'>): string {
  const cat = String(row.category || '');
  const block = String(row.block || '');
  const text = `${row.name || ''}${cat}${row.classText || ''}`;

  if (isPeRow(row)) return '体育';
  if (cat.includes('公共外语') && (cat.includes('选修') || cat.includes('任选'))) {
    return '公共外语选修课';
  }
  if (cat.includes('学科开放') && cat.includes('选修')) return '学科开放选修课';
  if (cat.includes('专业方向') && cat.includes('选修')) return '专业方向选修课';
  if (cat.includes('必修课') && !cat.includes('选修课')) return '必修课';
  if (/MOOC|慕课/.test(text) && block && block !== '其他') return block;
  if (block && block !== '其他') return block;
  if (cat.includes('美育') || cat.includes('艺术与审美')) return '美育选修';
  if (cat.includes('科学') || cat.includes('技术') || cat.includes('数学与科技')) {
    return '科学、技术与方法选修';
  }
  if (cat.includes('历史') || cat.includes('政治') || cat.includes('社会')) {
    return '历史、政治与社会选修';
  }
  if (cat.includes('哲学') || cat.includes('思维') || cat.includes('语言')) {
    return '哲学、思维与语言选修';
  }
  if (cat.includes('公共课/任选课') || (cat.includes('公共课') && cat.includes('任选'))) {
    return '公共任选课';
  }
  return '其他课程';
}

export function normalizeBlocks(list: readonly string[]): string[] {
  const out: string[] = [];
  for (const block of list) {
    if (block && block !== '其他' && !out.includes(block)) {
      out.push(block);
    }
  }
  if (!out.includes('体育')) out.push('体育');
  if (!out.includes('其他课程')) out.push('其他课程');
  return out;
}

export function generalBlock(course: Pick<GeneralCourse, 'block' | 'module'>): string {
  const block = String(course.block || '').trim();
  if (block && block !== '其他') return block;
  const moduleName = String(course.module || '');
  if (moduleName.includes('美育')) return '美育选修';
  if (moduleName.includes('科学') || moduleName.includes('技术')) return '科学、技术与方法选修';
  if (moduleName.includes('历史') || moduleName.includes('政治') || moduleName.includes('社会')) {
    return '历史、政治与社会选修';
  }
  if (moduleName.includes('哲学') || moduleName.includes('思维') || moduleName.includes('语言')) {
    return '哲学、思维与语言选修';
  }
  return '其他课程';
}

export function blockTitle(block: string): string {
  return block === '其他' ? '其他课程' : block;
}

export function isUnavailableGeneral(course: Pick<GeneralCourse, 'remark'>): boolean {
  return /不再纳入选课系统供学生选修/.test(String(course.remark || ''));
}

export function isRequiredCourse(row: Pick<ScheduleRow, 'category'>): boolean {
  const cat = String(row.category || '');
  return cat.includes('必修') && !cat.includes('选修') && !cat.includes('任选');
}

export function isMinorTextRow(
  row: Partial<Pick<ScheduleRow, 'category' | 'className' | 'classGroup' | 'mainClass' | 'groupName' | 'adminClass' | 'classText'>>,
): boolean {
  const text = [
    row.category,
    row.className,
    row.classGroup,
    row.mainClass,
    row.groupName,
    row.adminClass,
    row.classText,
  ]
    .map((x) => String(x || ''))
    .join(' ');
  return /辅修/.test(text);
}

export function classTokenCount(text: string | undefined): number {
  return String(text || '')
    .split(/[,;\s，；]+/)
    .map((x) => x.trim())
    .filter((x) => /\d{3}/.test(x)).length;
}

export function isRequiredAutoCourse(row: ScheduleRow): boolean {
  if (!isRequiredCourse(row) || isPeRow(row) || isMinorTextRow(row)) return false;
  const count = classTokenCount(row.classText);
  return count === 0 || count <= 12;
}

export type BlockScopeMode = 'open' | 'major' | 'class';

export function blockScopeMode(block: string): BlockScopeMode {
  if (OPEN_CHOICE_BLOCKS.has(block)) return 'open';
  if (MAJOR_CHOICE_BLOCKS.has(block)) return 'major';
  return 'class';
}

export function blockUsesClassScope(block: string): boolean {
  return blockScopeMode(block) === 'class';
}

export function isOnlineRows(rows: readonly ScheduleRow[]): boolean {
  if (!rows.length) return false;
  const text = rows
    .map((r) => [r.name, r.category, r.method, r.classText, r.place].join(' '))
    .join(' ');
  return /MOOC|慕课|网课|网络课程|线上|在线/.test(text);
}

export function deliveryLabel(item: Pick<CandidateItem, 'online' | 'webType'>): string {
  return item.online ? item.webType || '线上' : '线下';
}

export function hasTimedRows(rows: readonly ScheduleRow[]): boolean {
  return rows.some((r) => Number(r.weekday) > 0 && Number(r.start) > 0 && Number(r.end) > 0);
}

export function rowOptionLabel(row: Pick<ScheduleRow, 'category' | 'unit' | 'name' | 'className' | 'classText'>): string {
  if (!isPeRow(row)) return '';
  const className = String(row.className || '').trim();
  if (className && !/辅修/.test(className)) return className;
  const text = String(row.classText || '').trim();
  const match = text.match(/^([^\s,，;；]+)/);
  return match ? match[1] : '';
}

export function optionLabel(offering: Pick<CourseOffering, 'name'>, rows: readonly ScheduleRow[]): string {
  const firstClassName = String(rows[0]?.className || '').trim();
  if (String(offering.name || '').includes('体育')) {
    if (firstClassName) return firstClassName;
    const text = String(rows[0]?.classText || '').trim();
    const match = text.match(/^([^\s,，;；]+)/);
    return match ? match[1] : '体育项目';
  }
  return '';
}

export function examLabel(item: Pick<CandidateItem, 'exam' | 'category' | 'online'>): string {
  const text = String(item.exam || item.category || '');
  if (text.includes('考试')) return '考试';
  if (text.includes('考查') || text.includes('考察')) return '考查';
  if (item.online) return '';
  return String(item.exam || '');
}

import { MAJOR_CHOICE_BLOCKS, OPEN_CHOICE_BLOCKS } from '../constants.js';

export function isPeRow(row) {
  return /公共课\/体育\/必修课/.test(String(row?.category || ''));
}

export function rowBlock(row) {
  const cat = String(row?.category || '');
  const block = String(row?.block || '');
  const text = String(row?.name || '') + cat + String(row?.classText || '');

  if (isPeRow(row)) return '体育';
  if (cat.includes('学科开放') && cat.includes('选修')) return '学科开放选修课';
  if (cat.includes('专业方向') && cat.includes('选修')) return '专业方向选修课';
  if (cat.includes('必修课') && !cat.includes('选修课')) return '必修课';
  if (/MOOC|慕课/.test(text) && block && block !== '其他') return block;
  if (block && block !== '其他') return block;
  if (cat.includes('公共课/任选课')) return '公共任选课';
  return '其他课程';
}

export function normalizeBlocks(list) {
  const out = [];
  for (const block of list || []) {
    if (block && block !== '其他' && !out.includes(block)) {
      out.push(block);
    }
  }
  if (!out.includes('体育')) out.push('体育');
  if (!out.includes('其他课程')) out.push('其他课程');
  return out;
}

export function generalBlock(course) {
  const block = String(course?.block || '').trim();
  if (block) return block;
  const moduleName = String(course?.module || '');
  if (moduleName.includes('美育')) return '美育选修';
  if (moduleName.includes('科学') || moduleName.includes('技术')) return '科学、技术与方法选修';
  if (moduleName.includes('历史') || moduleName.includes('政治') || moduleName.includes('社会')) {
    return '历史、政治与社会选修';
  }
  if (moduleName.includes('哲学') || moduleName.includes('思维') || moduleName.includes('语言')) {
    return '哲学、思维与语言选修';
  }
  return '其他';
}

export function blockTitle(block) {
  return block === '其他' ? '其他课程' : block;
}

export function isUnavailableGeneral(course) {
  return /不再纳入选课系统供学生选修/.test(String(course?.remark || ''));
}

export function isRequiredCourse(row) {
  const cat = String(row?.category || '');
  return cat.includes('必修') && !cat.includes('选修') && !cat.includes('任选');
}

export function isMinorTextRow(row) {
  const text = [
    row?.category,
    row?.className,
    row?.classGroup,
    row?.mainClass,
    row?.groupName,
    row?.adminClass,
    row?.classText,
  ]
    .map((x) => String(x || ''))
    .join(' ');
  return /辅修/.test(text);
}

export function isAuxiliaryRow(row) {
  return isMinorTextRow(row) || Number(row?.weekday) >= 6;
}

export function classTokenCount(text) {
  return String(text || '')
    .split(/[,;\s，；]+/)
    .map((x) => x.trim())
    .filter((x) => /\d{3}/.test(x)).length;
}

export function isRequiredAutoCourse(row) {
  if (!isRequiredCourse(row) || isPeRow(row) || isMinorTextRow(row)) return false;
  const count = classTokenCount(row?.classText);
  return count === 0 || count <= 12;
}

export function blockScopeMode(block) {
  const name = String(block || '');
  if (OPEN_CHOICE_BLOCKS.has(name)) return 'open';
  if (MAJOR_CHOICE_BLOCKS.has(name)) return 'major';
  return 'class';
}

export function blockUsesClassScope(block) {
  return blockScopeMode(block) === 'class';
}

export function isOnlineRows(rows) {
  if (!rows?.length) return false;
  const text = rows
    .map((r) => [r.name, r.category, r.method, r.classText, r.place].join(' '))
    .join(' ');
  return /MOOC|慕课|网课|网络课程|线上|在线/.test(text);
}

export function deliveryLabel(item) {
  return item.online ? item.webType || '线上' : '线下';
}

export function hasTimedRows(rows) {
  return (rows || []).some((r) => Number(r.weekday) && Number(r.start) && Number(r.end));
}

export function rowOptionLabel(row) {
  if (!isPeRow(row)) return '';
  const text = String(row?.classText || '').trim();
  const match = text.match(/^([^\s,，;；]+)/);
  return match ? match[1] : '';
}

export function optionLabel(offering, rows) {
  const text = String(rows?.[0]?.classText || '').trim();
  if (String(offering?.name || '').includes('体育')) {
    const match = text.match(/^([^\s,，;；]+)/);
    return match ? match[1] : '体育项目';
  }
  return '';
}

export function examLabel(item) {
  const text = String(item?.exam || item?.category || '');
  if (text.includes('考试')) return '考试';
  if (text.includes('考查') || text.includes('考察')) return '考查';
  if (item?.online) return '';
  return String(item?.exam || '未列明');
}

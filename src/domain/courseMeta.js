import { COURSE_PALETTE, DAYS } from '../constants.js';
import { hashText, uniq } from '../utils/format.js';
import { isPeRow, rowBlock, rowOptionLabel } from './classification.js';

export function courseIdentity(course) {
  return [(course?.code || '').trim(), (course?.name || '').trim()].join('|');
}

export function candidateIdentity(item) {
  return [(item?.code || '').trim(), (item?.name || '').trim()].join('|');
}

export function teachingClassRawKey(row) {
  return String(row?.classGroup || row?.classCode || row?.offerKey || '').trim();
}

export function teachingClassKey(row) {
  const rawKey = teachingClassRawKey(row);
  if (row && rawKey) {
    return [(row.code || '').trim(), (row.name || '').trim(), rawKey].join('|');
  }
  return row?.offerKey || '';
}

export function isAmbiguousSameCourseGroup(rows) {
  const teachingGroups = uniq((rows || []).map(teachingClassKey).filter(Boolean));
  return teachingGroups.length > 1;
}

export function formatPeriod(row) {
  const raw = String(row?.periodRaw || '').trim();
  const day = DAYS[row?.weekday] || '';
  if (!raw) return day || '无固定';
  if (/^[一二三四五六日]\[/.test(raw)) return raw;
  return day ? `${day} ${raw}` : raw;
}

export function compactCandidateRows(rows) {
  const map = new Map();
  for (const row of rows) {
    const key = [
      row.weekday,
      row.periodRaw,
      row.weeksRaw,
      row.campus,
      row.place,
      isPeRow(row) ? rowOptionLabel(row) : '',
    ].join('|');
    map.set(key, row);
  }
  return [...map.values()].sort(
    (a, b) =>
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      String(a.place || '').localeCompare(String(b.place || ''), 'zh-Hans-CN'),
  );
}

export function compactRows(rows) {
  const map = new Map();
  for (const row of rows) {
    map.set([row.weekday, row.periodRaw, row.weeksRaw, row.campus, row.place].join('|'), row);
  }
  return [...map.values()].sort(
    (a, b) =>
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'),
  );
}

export function sessionParts(row) {
  return {
    period: formatPeriod(row),
    weeks: row?.weeksRaw ? `${row.weeksRaw}周` : '周次待定',
    place: [row?.campus, row?.place || '地点待定'].filter(Boolean).join(' · '),
    weekday: Number(row?.weekday) || 0,
    start: Number(row?.start) || 0,
    end: Number(row?.end) || 0,
  };
}

export function dedupe(list) {
  const map = new Map();
  for (const row of list) {
    map.set([row.offerKey, row.periodRaw, row.place].join('|'), row);
  }
  return [...map.values()];
}

export function courseColor(row) {
  const idx = hashText(`${row.code || ''}|${row.name || ''}`) % COURSE_PALETTE.length;
  return COURSE_PALETTE[idx];
}

export function assignCourseColors(blocks) {
  const keys = uniq(blocks.map((r) => `${r.code || ''}|${r.name || ''}`));
  const colorMap = new Map();
  keys.forEach((key, index) => {
    const hue = Math.round((index * 137.508) % 360);
    colorMap.set(key, `hsl(${hue} 78% 88%)`);
  });
  for (const row of blocks) {
    row._courseColor = colorMap.get(`${row.code || ''}|${row.name || ''}`) || courseColor(row);
  }
}

export function pendingSlotGroupKey(row) {
  return [
    row._pending ? 'pending' : 'selected',
    row.weekday,
    row.start,
    row.end,
    row.code || '',
    row.name || '',
    rowBlock(row),
  ].join('|');
}

export function groupPendingBlocks(blocks) {
  const groups = new Map();
  const out = [];

  for (const row of blocks) {
    if (!row._pending) {
      out.push(row);
      continue;
    }
    const key = pendingSlotGroupKey(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    const first = { ...group[0] };
    first._pendingGroup = true;
    first._groupRows = group;
    first._groupCount = group.length;
    first.id = group.map((r) => r.id).join(',');
    first.offerKey = group.map((r) => r.offerKey).join(',');
    first.teacher = uniq(group.map((r) => r.teacher).filter(Boolean)).slice(0, 3).join('、');
    first.place = uniq(group.map((r) => r.place).filter(Boolean)).slice(0, 2).join('、');
    out.push(first);
  }

  return out;
}

export function assignBlockStacks(blocks) {
  const groups = new Map();
  for (const row of blocks) {
    const key = [row.weekday, row.start, row.end].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  for (const group of groups.values()) {
    group.sort((a, b) =>
      String(rowOptionLabel(a) || a.name).localeCompare(
        String(rowOptionLabel(b) || b.name),
        'zh-Hans-CN',
      ),
    );
    group.forEach((row, index) => {
      row._stack = index;
      row._stackTotal = group.length;
    });
  }
}

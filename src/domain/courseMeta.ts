import { DAYS } from './constants';
import { isPeRow, rowBlock, rowOptionLabel } from './classification';
import { uniq } from './format';
import type { GridScheduleRow, IndexedScheduleRow, ScheduleRow, SessionPart } from './types';

export function courseIdentity(course: { readonly code?: string; readonly name?: string } | undefined): string {
  return [(course?.code || '').trim(), (course?.name || '').trim()].join('|');
}

export function teachingClassRawKey(row: ScheduleRow): string {
  return String(row.classGroup || row.classCode || row.offerKey || '').trim();
}

export function teachingClassKey(row: ScheduleRow): string {
  const rawKey = teachingClassRawKey(row);
  if (rawKey) {
    return [(row.code || '').trim(), (row.name || '').trim(), rawKey].join('|');
  }
  return row.offerKey || '';
}

export function isAmbiguousSameCourseGroup(rows: readonly ScheduleRow[]): boolean {
  const teachingGroups = uniq(rows.map(teachingClassKey));
  return teachingGroups.length > 1;
}

export function formatPeriod(
  row: Pick<ScheduleRow, 'periodRaw' | 'weekday'> & Partial<Pick<ScheduleRow, 'start' | 'end'>>,
): string {
  const day = DAYS[row.weekday] || '';
  if (day && row.start && row.end) {
    return row.start === row.end ? `${day} 第${row.start}节` : `${day} 第${row.start}-${row.end}节`;
  }
  const raw = String(row.periodRaw || '').trim();
  if (!raw) return day || '无固定';
  const match = raw.match(/([一二三四五六日])\[(\d+)(?:-(\d+))?节?\]/);
  if (match) {
    const [, d, s, e] = match;
    return e && e !== s ? `周${d} 第${s}-${e}节` : `周${d} 第${s}节`;
  }
  return day ? `${day} ${raw}` : raw;
}

export function compactCandidateRows(rows: readonly IndexedScheduleRow[]): IndexedScheduleRow[] {
  const map = new Map<string, IndexedScheduleRow>();
  for (const row of rows) {
    const key = [
      row.offerKey,
      row.teacher,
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
      String(a.teacher || '').localeCompare(String(b.teacher || ''), 'zh-Hans-CN') ||
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      String(a.place || '').localeCompare(String(b.place || ''), 'zh-Hans-CN'),
  );
}

export function compactRows(rows: readonly IndexedScheduleRow[]): IndexedScheduleRow[] {
  const map = new Map<string, IndexedScheduleRow>();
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

export function sessionParts(row: ScheduleRow): SessionPart {
  return {
    rowId: row.id,
    offerKey: row.offerKey,
    teacher: row.teacher || '未列教师',
    option: rowOptionLabel(row),
    period: formatPeriod(row),
    weeks: row.weeksRaw ? `${row.weeksRaw}周` : '周次待定',
    weekNumbers: row.weeks,
    place: [row.campus, row.place || '地点待定'].filter(Boolean).join(' · '),
    campus: row.campus || '',
    weekday: Number(row.weekday) || 0,
    start: Number(row.start) || 0,
    end: Number(row.end) || 0,
  };
}

export function dedupeRows<T extends ScheduleRow>(list: readonly T[]): T[] {
  const map = new Map<string, T>();
  for (const row of list) {
    map.set([row.offerKey, row.periodRaw, row.place].join('|'), row);
  }
  return [...map.values()];
}

function pendingSlotGroupKey(row: GridScheduleRow): string {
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

export function groupPendingBlocks(blocks: readonly GridScheduleRow[]): GridScheduleRow[] {
  const groups = new Map<string, GridScheduleRow[]>();
  const out: GridScheduleRow[] = [];

  for (const row of blocks) {
    if (!row._pending) {
      out.push(row);
      continue;
    }
    const key = pendingSlotGroupKey(row);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    const first = group[0];
    out.push({
      ...first,
      _pendingGroup: true,
      _groupRows: group,
      _groupCount: group.length,
      id: group.map((r) => r.id).join(','),
      offerKey: group.map((r) => r.offerKey).join(','),
      teacher: uniq(group.map((r) => r.teacher)).slice(0, 3).join('、'),
      place: uniq(group.map((r) => r.place)).slice(0, 2).join('、'),
    });
  }

  return out;
}

export function assignBlockStacks(blocks: readonly GridScheduleRow[]): GridScheduleRow[] {
  const groups = new Map<string, GridScheduleRow[]>();
  for (const row of blocks) {
    const key = [row.weekday, row.start, row.end].join('|');
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const stackInfo = new Map<GridScheduleRow, { stack: number; total: number }>();
  for (const group of groups.values()) {
    group.sort((a, b) =>
      String(rowOptionLabel(a) || a.name).localeCompare(
        String(rowOptionLabel(b) || b.name),
        'zh-Hans-CN',
      ),
    );
    group.forEach((row, index) => {
      stackInfo.set(row, { stack: index, total: group.length });
    });
  }

  return blocks.map((row) => {
    const info = stackInfo.get(row);
    return info ? { ...row, _stack: info.stack, _stackTotal: info.total } : row;
  });
}

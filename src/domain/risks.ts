import { DAYS } from './constants';
import { dedupeRows } from './courseMeta';
import { compactPeriods, uniq } from './format';
import type { ScheduleRow } from './types';

export function conflictWarnings(rows: readonly ScheduleRow[]): string[] {
  const byCell = new Map<string, { day: number; period: number; rows: ScheduleRow[] }>();
  const groups = new Map<string, { day: number; periods: number[]; names: string[] }>();

  for (const row of rows) {
    if (!row.weekday || !row.start || !row.end) continue;
    for (let period = row.start; period <= row.end; period += 1) {
      const key = `${row.weekday}-${period}`;
      const cell = byCell.get(key) ?? { day: row.weekday, period, rows: [] };
      cell.rows.push(row);
      byCell.set(key, cell);
    }
  }

  for (const cell of byCell.values()) {
    const list = dedupeRows(cell.rows);
    const ids = uniq(list.map((x) => x.offerKey));
    if (ids.length > 1) {
      const key = `${cell.day}|${ids.join('|')}`;
      const group = groups.get(key) ?? {
        day: cell.day,
        periods: [],
        names: uniq(list.map((x) => x.name)).slice(0, 4),
      };
      group.periods.push(cell.period);
      groups.set(key, group);
    }
  }

  return [...groups.values()].map(
    (g) => `${DAYS[g.day]} 第${compactPeriods(g.periods)}节：${g.names.join(' / ')}`,
  );
}

export function currentConflictKeys(rows: readonly ScheduleRow[]): Set<string> {
  const byCell = new Map<string, ScheduleRow[]>();
  const keys = new Set<string>();

  for (const row of rows) {
    if (!row.weekday || !row.start || !row.end) continue;
    for (let period = row.start; period <= row.end; period += 1) {
      const key = `${row.weekday}-${period}`;
      const list = byCell.get(key) ?? [];
      list.push(row);
      byCell.set(key, list);
    }
  }

  for (const list of byCell.values()) {
    const ids = new Set(list.map((x) => x.offerKey));
    if (ids.size > 1) {
      ids.forEach((key) => keys.add(key));
    }
  }

  return keys;
}

export function crossCampusWarnings(rows: readonly ScheduleRow[]): string[] {
  const sorted = rows
    .filter((r) => r.weekday && r.start && r.campus)
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);

  const out: string[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev.weekday === curr.weekday && prev.campus !== curr.campus && curr.start - prev.end <= 2) {
      out.push(`${DAYS[curr.weekday]} ${prev.periodRaw} ${prev.campus} → ${curr.periodRaw} ${curr.campus}`);
    }
  }

  return out;
}

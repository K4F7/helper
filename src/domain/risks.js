import { DAYS } from '../constants.js';
import { compactPeriods, uniq } from '../utils/format.js';
import { dedupe } from './courseMeta.js';

export function conflictWarnings(rows) {
  const byCell = new Map();
  const groups = new Map();

  for (const row of rows) {
    if (!row.weekday || !row.start || !row.end) continue;
    for (let period = row.start; period <= row.end; period += 1) {
      const key = `${row.weekday}-${period}`;
      if (!byCell.has(key)) byCell.set(key, { day: row.weekday, period, rows: [] });
      byCell.get(key).rows.push(row);
    }
  }

  for (const cell of byCell.values()) {
    const list = dedupe(cell.rows);
    const ids = uniq(list.map((x) => x.offerKey));
    if (ids.length > 1) {
      const key = `${cell.day}|${ids.join('|')}`;
      if (!groups.has(key)) {
        groups.set(key, {
          day: cell.day,
          periods: [],
          names: uniq(list.map((x) => x.name)).slice(0, 4),
        });
      }
      groups.get(key).periods.push(cell.period);
    }
  }

  return [...groups.values()].map(
    (g) => `${DAYS[g.day]} 第${compactPeriods(g.periods)}节：${g.names.join(' / ')}`,
  );
}

export function currentConflictKeys(rows) {
  const byCell = new Map();
  const keys = new Set();

  for (const row of rows) {
    if (!row.weekday || !row.start || !row.end) continue;
    for (let period = row.start; period <= row.end; period += 1) {
      const key = `${row.weekday}-${period}`;
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key).push(row);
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

export function crossCampusWarnings(rows) {
  const sorted = rows
    .filter((r) => r.weekday && r.start && r.campus)
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);

  const out = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev.weekday === curr.weekday && prev.campus !== curr.campus && curr.start - prev.end <= 2) {
      out.push(`${DAYS[curr.weekday]} ${prev.periodRaw} ${prev.campus} → ${curr.periodRaw} ${curr.campus}`);
    }
  }

  return out;
}

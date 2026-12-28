import { isPhysicalCampusRow } from "./classification";
import { DAYS } from "./constants";
import { compactPeriods, uniq, uniqNumbers } from "./format";
import type { ScheduleRow } from "./types";

function sharedWeeks(
  a: ScheduleRow,
  b: ScheduleRow
): { overlaps: boolean; weeks: readonly number[] } {
  if (!a.weeks.length && !b.weeks.length) {
    return { overlaps: true, weeks: [] };
  }

  if (!a.weeks.length) {
    return { overlaps: true, weeks: b.weeks };
  }

  if (!b.weeks.length) {
    return { overlaps: true, weeks: a.weeks };
  }

  const setB = new Set(b.weeks);
  const common = a.weeks.filter((w) => setB.has(w));

  return { overlaps: common.length > 0, weeks: common };
}

function formatWeeksLabel(weeks: readonly number[]): string {
  const nums = uniqNumbers(weeks);

  if (nums.length >= 3) {
    const isStep2 = nums.every((n, i) => i === 0 || n - nums[i - 1] === 2);

    if (isStep2) {
      const parity = nums[0] % 2 === 0 ? "双" : "单";

      return `第 ${nums[0]}-${nums.at(-1)} 周(${parity})`;
    }
  }

  return `第 ${compactPeriods(nums)} 周`;
}

export function conflictWarnings(
  rows: readonly ScheduleRow[],
  currentWeek?: number
): string[] {
  const timed = rows.filter(
    (r) => r.weekday >= 1 && r.weekday <= 7 && r.start > 0 && r.end > 0
  );

  const groups = new Map<
    string,
    {
      day: number;
      periods: number[];
      names: string[];
      weeks: number[];
      hasUnbounded: boolean;
    }
  >();

  for (let i = 0; i < timed.length; i += 1) {
    const a = timed[i];

    for (let j = i + 1; j < timed.length; j += 1) {
      const b = timed[j];

      if (a.offerKey === b.offerKey) {
        continue;
      }

      if (a.weekday !== b.weekday) {
        continue;
      }

      const pStart = Math.max(a.start, b.start);
      const pEnd = Math.min(a.end, b.end);

      if (pStart > pEnd) {
        continue;
      }

      const { overlaps, weeks } = sharedWeeks(a, b);

      if (!overlaps) {
        continue;
      }

      const pairIds = uniq([a.offerKey, b.offerKey]);
      const key = `${a.weekday}|${pairIds.join("|")}`;

      const group = groups.get(key) ?? {
        day: a.weekday,
        periods: [],
        names: uniq([a.name, b.name]),
        weeks: [],
        hasUnbounded: false,
      };

      for (let p = pStart; p <= pEnd; p += 1) {
        group.periods.push(p);
      }

      if (weeks.length === 0) {
        group.hasUnbounded = true;
      } else {
        group.weeks.push(...weeks);
      }

      groups.set(key, group);
    }
  }

  return [...groups.values()].map((g) => {
    const base = `${DAYS[g.day]} 第${compactPeriods(g.periods)}节：${g.names.join(" / ")}`;

    if (currentWeek !== undefined && !g.hasUnbounded && g.weeks.length > 0) {
      const merged = uniqNumbers(g.weeks);

      if (!merged.includes(currentWeek)) {
        return `${base}（${formatWeeksLabel(merged)}）`;
      }
    }

    return base;
  });
}

export function currentConflictKeys(rows: readonly ScheduleRow[]): Set<string> {
  const timed = rows.filter(
    (r) => r.weekday >= 1 && r.weekday <= 7 && r.start > 0 && r.end > 0
  );

  const keys = new Set<string>();

  for (let i = 0; i < timed.length; i += 1) {
    const a = timed[i];

    for (let j = i + 1; j < timed.length; j += 1) {
      const b = timed[j];

      if (a.offerKey === b.offerKey) {
        continue;
      }

      if (a.weekday !== b.weekday) {
        continue;
      }

      if (Math.max(a.start, b.start) > Math.min(a.end, b.end)) {
        continue;
      }

      if (!sharedWeeks(a, b).overlaps) {
        continue;
      }

      keys.add(a.offerKey);
      keys.add(b.offerKey);
    }
  }

  return keys;
}

export function crossCampusWarnings(rows: readonly ScheduleRow[]): string[] {
  const physical = rows.filter(isPhysicalCampusRow);
  const campuses = uniq(physical.map((r) => r.campus.trim()));

  if (campuses.length < 2) {
    return [];
  }

  const timed = physical
    .filter((r) => r.weekday >= 1 && r.weekday <= 7 && r.start > 0 && r.end > 0)
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);

  const out = new Set<string>();
  const coveredPairs = new Set<string>();
  const pairKey = (a: string, b: string) => [a, b].sort().join("|");

  for (let i = 0; i < timed.length; i += 1) {
    const prev = timed[i];
    const prevCampus = prev.campus.trim();

    for (let j = i + 1; j < timed.length; j += 1) {
      const curr = timed[j];

      if (curr.weekday !== prev.weekday) {
        break;
      }

      const gap = curr.start - prev.end;

      if (gap > 2) {
        break;
      }

      const currCampus = curr.campus.trim();

      // Skip overlapping slots (already flagged as time conflicts) or non-overlapping weeks
      if (gap <= 0 || prevCampus === currCampus) {
        continue;
      }

      if (!sharedWeeks(prev, curr).overlaps) {
        continue;
      }

      coveredPairs.add(pairKey(prevCampus, currCampus));
      out.add(
        `${DAYS[curr.weekday]} ${prev.periodRaw} ${prevCampus} → ${curr.periodRaw} ${currCampus}`
      );
    }
  }

  let hasUncoveredPair = false;

  for (let i = 0; i < campuses.length; i += 1) {
    for (let j = i + 1; j < campuses.length; j += 1) {
      if (!coveredPairs.has(pairKey(campuses[i], campuses[j]))) {
        hasUncoveredPair = true;
        break;
      }
    }

    if (hasUncoveredPair) {
      break;
    }
  }

  if (hasUncoveredPair) {
    out.add(`不允许跨校区：${campuses.join(" / ")}`);
  }

  return [...out];
}

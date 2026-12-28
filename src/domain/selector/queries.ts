import { isOnlineRows } from "../classification";
import { classHitRank, classMatchesSearch, classSearchNorm } from "../classMatch";
import { courseIdentity, teachingClassKey } from "../courseMeta";
import { norm, uniq } from "../format";
import { EMPTY_FILTERS } from "../stateHelpers";
import type { IndexedDataset, IndexedScheduleRow, ScheduleRow, UserState } from "../types";
import { normalizePhantomClassName } from "./dataset";
import { getOffersByCourseIdMap } from "./indexes";
import {
  adminPresetCourseIds,
  offerAllowedForActiveClass,
  rowAllowedForActiveClass,
  rowsForOfferingScoped,
  unlockedAdminCourseIds,
} from "./scope";
import { selectedGeneral, selectedOfferings } from "./selection";

export const classHits = (dataset: IndexedDataset, query: string) => {
  if (!norm(query)) {
    return [];
  }

  return dataset.classes
    .filter((c) => classMatchesSearch(c.name, query))
    .sort(
      (a, b) =>
        classHitRank(a.name, query) - classHitRank(b.name, query) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name, "zh-Hans-CN")
    )
    .slice(0, 30);
};

export const resolveClassInput = (dataset: IndexedDataset, query: string) => {
  const normalizedQuery = normalizePhantomClassName(dataset, query);

  const exact = dataset.classes.find(
    (c) =>
      norm(c.name) === norm(normalizedQuery) ||
      classSearchNorm(c.name) === classSearchNorm(normalizedQuery)
  );

  if (exact) {
    return { resolved: exact.name };
  }

  const hits = classHits(dataset, normalizedQuery);

  if (hits.length === 1) {
    return { resolved: hits[0].name };
  }

  if (hits.length > 1) {
    return { resolved: "", ambiguous: hits.slice(0, 8) };
  }

  return { resolved: normalizedQuery };
};

export const pendingOfferKeys = (dataset: IndexedDataset, state: UserState) => {
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const selectedSet = new Set(state.selectedKeys);

  return uniq(
    state.pendingKeys.filter((key) => {
      const offer = dataset.offerMap.get(key);

      return Boolean(
        offer &&
        offerAllowedForActiveClass(dataset, offer, state, EMPTY_FILTERS, unlockedIds) &&
        !selectedSet.has(key)
      );
    })
  );
};

export const teachingClassRows = (dataset: IndexedDataset, state: UserState, row: ScheduleRow) => {
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const key = teachingClassKey(row);

  const courseOffers = getOffersByCourseIdMap(dataset).get(courseIdentity(row)) ?? [];

  const rows: IndexedScheduleRow[] = [];

  for (const offer of courseOffers) {
    for (const x of offer.rows) {
      if (teachingClassKey(x) === key && rowAllowedForActiveClass(dataset, x, state, unlockedIds)) {
        rows.push(x);
      }
    }
  }

  return rows.sort(
    (a, b) =>
      (a.weekday || 9) - (b.weekday || 9) ||
      (a.start || 99) - (b.start || 99) ||
      a.periodRaw.localeCompare(b.periodRaw, "zh-Hans-CN")
  );
};

export const selectedStats = (dataset: IndexedDataset, state: UserState) => {
  const off = selectedOfferings(dataset, state);
  const mo = selectedGeneral(dataset, state);
  const lockedSet = new Set(state.lockedKeys);
  const seen = new Set<string>();
  let credits = 0;
  let lockedCredits = 0;
  let electiveCredits = 0;
  let count = 0;
  let lockedCount = 0;
  let electiveCount = 0;
  let offline = 0;
  let online = 0;

  const presetIds = adminPresetCourseIds(dataset, state);

  for (const o of off) {
    const code = o.code.trim();
    const name = o.name.trim();

    if (!code && !name) {
      continue;
    }

    const key = `${code}|${name}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    const c = Number.isFinite(o.credit) ? o.credit : 0;
    credits += c;
    count += 1;

    if (lockedSet.has(o.offerKey)) {
      lockedCredits += c;
      lockedCount += 1;
    } else {
      electiveCredits += c;
      electiveCount += 1;
    }

    const rows = rowsForOfferingScoped(dataset, o, state, EMPTY_FILTERS, false, presetIds);

    if (isOnlineRows(rows.length > 0 ? rows : o.rows)) {
      online += 1;
    } else {
      offline += 1;
    }
  }

  for (const g of mo) {
    const code = g.code.trim();
    const name = g.name.trim();
    const key = code || name ? `${code}|${name}` : `mooc|${g.gid}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    const c = Number.isFinite(g.credit) ? g.credit : 0;
    credits += c;
    electiveCredits += c;
    count += 1;
    electiveCount += 1;

    if (g.online) {
      online += 1;
    } else {
      offline += 1;
    }
  }

  return {
    credits,
    lockedCredits,
    electiveCredits,
    count,
    lockedCount,
    electiveCount,
    offline,
    online,
  };
};

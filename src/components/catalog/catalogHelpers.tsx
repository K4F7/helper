import { findSessionConflicts, type selectedRows } from '@/domain/selector';
import type { CandidateItem, SessionPart } from '@/domain/types';

export interface TimetablePreview {
  readonly code: string;
  readonly courseName: string;
  readonly block: string;
  readonly name: string;
  readonly teacher: string;
  readonly sessions: readonly SessionPart[];
  readonly excludeOfferKeys?: readonly string[];
}

export interface GroupedOfferRow {
  readonly offerKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly campus: string;
  readonly sessions: SessionPart[];
  readonly conflicts: string[];
  readonly isCrossCampus: boolean;
  readonly partnerConflicts?: string[];
  readonly partnerLabel?: string;
  readonly partnerTime?: string;
}

interface TeacherBucket {
  readonly bucketKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly offers: GroupedOfferRow[];
  readonly freeCount: number;
  readonly pickedOffer: GroupedOfferRow | null;
}

export const TABLE_GRID_COLS = 'grid-cols-[minmax(180px,1.35fr)_132px_minmax(120px,0.85fr)_236px]';

export const ROW_ACTION_BTN =
  'inline-flex h-7 w-[64px] shrink-0 items-center justify-center rounded-lg border text-xs font-semibold transition';

export function groupByOffer(
  item: Pick<CandidateItem, 'code' | 'name' | 'block' | 'sessions'>,
  pickedRows: ReturnType<typeof selectedRows>,
  mainCampus: string,
  lockedSet: ReadonlySet<string>,
): GroupedOfferRow[] {
  const map = new Map<
    string,
    { offerKey: string; teacher: string; option: string; campus: string; sessions: SessionPart[] }
  >();
  for (const s of item.sessions) {
    const key = s.offerKey || `${s.teacher}|${s.option}`;
    const existing = map.get(key);
    if (existing) {
      existing.sessions.push(s);
    } else {
      map.set(key, {
        offerKey: s.offerKey,
        teacher: s.teacher,
        option: s.option,
        campus: s.campus,
        sessions: [s],
      });
    }
  }

  return [...map.values()].map((g) => ({
    ...g,
    conflicts: findSessionConflicts(pickedRows, g.sessions, {
      offerKey: g.offerKey,
      code: item.code,
      name: item.name,
      block: item.block,
      lockedKeys: lockedSet,
    }),
    isCrossCampus: Boolean(mainCampus && g.campus && g.campus !== mainCampus),
  }));
}

export function compactPeriodText(sessions: readonly SessionPart[]): string {
  return [...new Set(sessions.map((s) => s.period).filter(Boolean))].join(' / ');
}

export function groupOffersByTeacher(
  groups: readonly GroupedOfferRow[],
  selectedKeySet: ReadonlySet<string>,
): TeacherBucket[] {
  const map = new Map<string, { teacher: string; option: string; offers: GroupedOfferRow[] }>();

  for (const g of groups) {
    const key = g.option ? `${g.option}|${g.teacher}` : g.teacher;
    const existing = map.get(key);
    if (existing) {
      existing.offers.push(g);
    } else {
      map.set(key, {
        teacher: g.teacher,
        option: g.option,
        offers: [g],
      });
    }
  }

  return [...map.entries()]
    .map(([bucketKey, b]) => {
      const sortedOffers = [...b.offers].sort((a, c) => {
        const as = a.sessions[0];
        const cs = c.sessions[0];
        return (as?.weekday || 9) - (cs?.weekday || 9) || (as?.start || 99) - (cs?.start || 99);
      });
      const pickedOffer = sortedOffers.find((o) => selectedKeySet.has(o.offerKey)) ?? null;
      const freeCount = sortedOffers.filter(
        (o) => o.conflicts.length === 0 && !o.partnerConflicts?.length,
      ).length;
      return {
        bucketKey,
        teacher: b.teacher,
        option: b.option,
        offers: sortedOffers,
        freeCount,
        pickedOffer,
      };
    })
    .sort(
      (a, b) =>
        String(a.option || '').localeCompare(String(b.option || ''), 'zh-Hans-CN') ||
        a.teacher.localeCompare(b.teacher, 'zh-Hans-CN'),
    );
}

export function sharedTimeLabelOf(groups: readonly GroupedOfferRow[]): string | null {
  if (groups.length < 2) return null;
  const first = groups[0].sessions.some((s) => s.weekday > 0)
    ? compactPeriodText(groups[0].sessions)
    : '';
  if (!first) return null;
  const allSame = groups.every(
    (g) => g.sessions.some((s) => s.weekday > 0) && compactPeriodText(g.sessions) === first,
  );
  return allSame ? first : null;
}

export function shortPlace(sessions: readonly SessionPart[]): string {
  const first = sessions[0]?.place || '';
  return first
    .replace(/^[^·]+·\s*/, '')
    .replace(/\(\d+\)$/, '')
    .trim();
}

export function renderExamTag(exam: string) {
  if (exam === '考试') {
    return (
      <span className="shrink-0 rounded bg-warn-soft px-1.5 py-0.5 text-[10px] font-semibold text-warn">
        考试
      </span>
    );
  }
  if (exam === '考查') {
    return (
      <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
        考查
      </span>
    );
  }
  return null;
}

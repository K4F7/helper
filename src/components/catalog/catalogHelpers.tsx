import { findSessionConflicts } from "@/domain/selector";
import type { selectedRows } from "@/domain/selector";
import type { BackupTarget, CandidateItem, SessionPart } from "@/domain/types";

export interface BackupPickingContext {
  readonly primaryId: string;
  readonly primaryOfferKey: string | null;
  readonly primaryName: string;
  readonly primaryCredit: number;
  readonly existingBackupKeys: ReadonlySet<string>;
  readonly isFull: boolean;
  readonly onToggleBackup: (target: BackupTarget) => void;
}

export interface TimetablePreview {
  readonly code: string;
  readonly courseName: string;
  readonly block: string;
  readonly name: string;
  readonly teacher: string;
  readonly sessions: readonly SessionPart[];
  readonly excludeOfferKeys?: readonly string[];
  readonly strictConflict?: boolean;
}

export interface GroupedOfferRow {
  readonly offerKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly campus: string;
  readonly sessions: SessionPart[];
  readonly conflicts: string[];
  readonly isCrossCampus: boolean;
  readonly isEarlyEight: boolean;
  readonly isOverflow: boolean;
  readonly isMinor: boolean;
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
  readonly allOverflow: boolean;
}

export interface SlotFilter {
  readonly weekday: number;
  readonly start: number;
  readonly end: number;
}

export type CreditFilter = "all" | "fit" | "le1" | "2" | "ge3";

export type ExamFilter = "all" | "考查" | "考试";

export const sessionMatchesSlot = (
  session: SessionPart,
  slot: SlotFilter | null
) => {
  if (!slot || (slot.weekday === 0 && slot.start === 0)) {
    return true;
  }

  if (session.weekday <= 0 || session.start <= 0 || session.end <= 0) {
    return false;
  }

  if (slot.weekday > 0 && session.weekday !== slot.weekday) {
    return false;
  }

  if (slot.start > 0 && slot.end > 0) {
    return (
      Math.max(session.start, slot.start) <= Math.min(session.end, slot.end)
    );
  }

  return true;
};

export const creditMatchesFilter = (
  credit: number,
  filter: CreditFilter,
  remainingCredits: number
) => {
  if (filter === "all") {
    return true;
  }

  switch (filter) {
    case "fit": {
      return credit <= remainingCredits + 1e-6;
    }

    case "le1": {
      return credit <= 1 + 1e-6;
    }

    case "2": {
      return Math.abs(credit - 2) < 1e-6;
    }

    case "ge3": {
      return credit >= 3 - 1e-6;
    }

    default: {
      return true;
    }
  }
};

export type SlotPreset = "all" | "am" | "pm" | "eve" | "custom";

export const slotPresetOf = (slot: SlotFilter | null) => {
  if (!slot || slot.start === 0) {
    return "all" satisfies SlotPreset;
  }

  if (slot.start === 1 && slot.end === 5) {
    return "am" satisfies SlotPreset;
  }

  if (slot.start === 6 && slot.end === 9) {
    return "pm" satisfies SlotPreset;
  }

  if (slot.start === 10 && slot.end === 13) {
    return "eve" satisfies SlotPreset;
  }

  return "custom" satisfies SlotPreset;
};

export const formatPeriodRangeLabel = (start: number, end: number) =>
  start === end ? `第${start}节` : `第${start}-${end}节`;

export const TABLE_GRID_COLS =
  "grid-cols-[minmax(210px,1.75fr)_112px_minmax(108px,0.75fr)_232px]";

export const ROW_ACTION_BTN =
  "inline-flex h-7 w-[64px] shrink-0 items-center justify-center rounded-lg border text-xs font-semibold transition";

export const groupByOffer = (
  item: Pick<CandidateItem, "code" | "name" | "block" | "sessions">,
  pickedRows: ReturnType<typeof selectedRows>,
  mainCampus: string,
  lockedSet: ReadonlySet<string>,
  strictConflict = false
) => {
  const map = new Map<
    string,
    {
      offerKey: string;
      teacher: string;
      option: string;
      campus: string;
      sessions: SessionPart[];
    }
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

  return [...map.values()]
    .map((g) => ({
      ...g,
      conflicts: findSessionConflicts(
        pickedRows,
        g.sessions,
        strictConflict
          ? undefined
          : {
              offerKey: g.offerKey,
              code: item.code,
              name: item.name,
              block: item.block,
              lockedKeys: lockedSet,
            }
      ),
      isCrossCampus: Boolean(mainCampus && g.campus && g.campus !== mainCampus),
      isEarlyEight: g.sessions.some((s) => s.weekday > 0 && s.start === 1),
      isOverflow: g.sessions.some((s) => Boolean(s.isOverflow)),
      isMinor:
        g.sessions.length > 0 && g.sessions.every((s) => Boolean(s.isMinor)),
    }))
    .sort(
      (a, b) => Number(a.isOverflow) - Number(b.isOverflow)
    ) satisfies GroupedOfferRow[];
};

export const filterVisibleOfferGroups = (
  allGroups: readonly GroupedOfferRow[],
  options: {
    activeTab: string;
    selectedKeySet: ReadonlySet<string>;
    hideConflicts: boolean;
    hideEarlyEight: boolean;
    slotFilter: SlotFilter | null;
  }
) => {
  const {
    activeTab,
    selectedKeySet,
    hideConflicts,
    hideEarlyEight,
    slotFilter,
  } = options;

  return allGroups.filter((g) => {
    if (selectedKeySet.has(g.offerKey)) {
      return true;
    }

    if (hideConflicts && g.conflicts.length > 0) {
      return false;
    }

    if (hideEarlyEight && activeTab !== "online" && g.isEarlyEight) {
      return false;
    }

    if (activeTab !== "online" && g.isCrossCampus) {
      return false;
    }

    if (
      slotFilter &&
      activeTab !== "online" &&
      !g.sessions.some((s) => sessionMatchesSlot(s, slotFilter))
    ) {
      return false;
    }

    return true;
  });
};

export const compactPeriodText = (sessions: readonly SessionPart[]) =>
  [...new Set(sessions.flatMap((s) => (s.period ? [s.period] : [])))].join(
    " / "
  );

export const groupOffersByTeacher = (
  groups: readonly GroupedOfferRow[],
  selectedKeySet: ReadonlySet<string>
) => {
  const map = new Map<
    string,
    { teacher: string; option: string; offers: GroupedOfferRow[] }
  >();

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
        const ov = Number(a.isOverflow) - Number(c.isOverflow);

        if (ov !== 0) {
          return ov;
        }

        const [firstA] = a.sessions;
        const [firstC] = c.sessions;

        const weekdayA =
          firstA !== undefined && firstA.weekday !== 0 ? firstA.weekday : 9;

        const weekdayC =
          firstC !== undefined && firstC.weekday !== 0 ? firstC.weekday : 9;

        const startA =
          firstA !== undefined && firstA.start !== 0 ? firstA.start : 99;

        const startC =
          firstC !== undefined && firstC.start !== 0 ? firstC.start : 99;

        return weekdayA - weekdayC || startA - startC;
      });

      const pickedOffer =
        sortedOffers.find((o) => selectedKeySet.has(o.offerKey)) ?? null;

      const freeCount = sortedOffers.filter(
        (o) =>
          o.conflicts.length === 0 && (o.partnerConflicts?.length ?? 0) === 0
      ).length;

      const allOverflow =
        sortedOffers.length > 0 && sortedOffers.every((o) => o.isOverflow);

      return {
        bucketKey,
        teacher: b.teacher,
        option: b.option,
        offers: sortedOffers,
        freeCount,
        pickedOffer,
        allOverflow,
      };
    })
    .sort(
      (a, b) =>
        Number(a.allOverflow) - Number(b.allOverflow) ||
        a.option.localeCompare(b.option, "zh-Hans-CN") ||
        a.teacher.localeCompare(b.teacher, "zh-Hans-CN")
    ) satisfies TeacherBucket[];
};

export const sharedTimeLabelOf = (groups: readonly GroupedOfferRow[]) => {
  if (groups.length < 2) {
    return null;
  }

  const first = groups[0].sessions.some((s) => s.weekday > 0)
    ? compactPeriodText(groups[0].sessions)
    : "";

  if (!first) {
    return null;
  }

  const allSame = groups.every(
    (g) =>
      g.sessions.some((s) => s.weekday > 0) &&
      compactPeriodText(g.sessions) === first
  );

  return allSame ? first : null;
};

export const shortPlace = (sessions: readonly SessionPart[]) => {
  const first = sessions.at(0)?.place ?? "";

  return first
    .replace(/^[^·]+·\s*/u, "")
    .replace(/\(\d+\)$/u, "")
    .trim();
};

export const renderExamTag = (exam: string) => {
  if (exam === "考试") {
    return (
      <span className="bg-warn-soft text-warn shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
        考试
      </span>
    );
  }

  if (exam === "考查") {
    return (
      <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
        考查
      </span>
    );
  }

  return null;
};

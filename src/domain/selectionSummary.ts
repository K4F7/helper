import {
  buildEquivalentDupMap,
  isExternalOnlineCode,
  isFreshmanNationalSecurityCode,
  isMajorElectiveRow,
  isMinorCourseRow,
  isPeRow,
  isPublicForeignLangElectiveRow,
  isRequiredCourse,
  isSchoolMoocCode,
  rowOptionLabel,
} from './classification';
import { courseIdentity, formatPeriod } from './courseMeta';
import {
  backupPrimaryId,
  isFreshmanRegularUndergradClass,
  keysForClass,
  rowMatchesMajorOverflow,
  selectedGeneral,
  selectedOfferings,
  unlockedAdminCourseIds,
} from './selector';
import type {
  BackupTarget,
  CourseOffering,
  GeneralCourse,
  IndexedDataset,
  UserState,
} from './types';

export interface SelectionEntry {
  readonly kind: 'course' | 'general';
  readonly key: string;
  readonly code: string;
  readonly classCode: string;
  readonly name: string;
  readonly option: string;
  readonly teacher: string;
  readonly credit: number;
  readonly time: string;
  readonly place: string;
  readonly isOverflow?: boolean;
}

export interface SelfPickedEntry extends SelectionEntry {
  readonly primaryId: string;
  readonly roundTag?: '大一' | '一轮' | '二轮' | '网课' | '辅修';
  readonly roundOrder?: number;
  readonly dupEquivalent?: string;
  readonly backups: readonly SelectionEntry[];
}

export interface SwappedAdminEntry extends SelectionEntry {
  readonly kind: 'course';
  readonly oldOfferKey: string;
  readonly oldCode: string;
  readonly oldClassCode: string;
  readonly oldTeacher: string;
  readonly oldTime: string;
  readonly oldPlace: string;
}

function offeringTimeLabel(offer: CourseOffering): string {
  return [...new Set(offer.rows.map((r) => formatPeriod(r)))].filter(Boolean).join(' / ') || '线上';
}

function offeringPlaceLabel(offer: CourseOffering): string {
  return [...new Set(offer.rows.map((r) => r.place).filter(Boolean))].join('、');
}

function offeringToEntry(
  dataset: IndexedDataset,
  o: CourseOffering,
  state?: UserState,
  unlockedIds?: ReadonlySet<string>,
): SelectionEntry {
  const firstRow = o.rows[0];
  const isOverflow = state
    ? o.rows.some((r) => rowMatchesMajorOverflow(dataset, r, state, unlockedIds))
    : false;
  return {
    kind: 'course',
    key: o.offerKey,
    code: o.code || '',
    classCode: String(firstRow?.classCode || '').trim(),
    name: o.name,
    option: firstRow ? rowOptionLabel(firstRow) : '',
    teacher: o.teacher || '—',
    credit: o.credit,
    time: offeringTimeLabel(o),
    place: offeringPlaceLabel(o),
    ...(isOverflow ? { isOverflow: true } : {}),
  };
}

function generalToEntry(g: GeneralCourse): SelectionEntry {
  return {
    kind: 'general',
    key: g.gid,
    code: g.code || '',
    classCode: '',
    name: g.name,
    option: '',
    teacher: g.owner || '网课',
    credit: g.credit,
    time: '线上',
    place: '',
  };
}

function resolveBackups(
  dataset: IndexedDataset,
  generalByGid: ReadonlyMap<string, GeneralCourse>,
  targets: readonly BackupTarget[] | undefined,
  state: UserState,
  unlockedIds: ReadonlySet<string>,
): SelectionEntry[] {
  if (!targets?.length) return [];
  const out: SelectionEntry[] = [];
  const seen = new Set<string>();
  for (const t of targets) {
    const id = backupPrimaryId(t.kind, t.key);
    if (seen.has(id)) continue;
    if (t.kind === 'course') {
      const offer = dataset.offerMap.get(t.key);
      if (!offer) continue;
      seen.add(id);
      out.push(offeringToEntry(dataset, offer, state, unlockedIds));
    } else {
      const g = generalByGid.get(t.key);
      if (!g) continue;
      seen.add(id);
      out.push(generalToEntry(g));
    }
  }
  return out;
}

function classifySelfPickedRound(
  offering: CourseOffering,
  isFreshman: boolean,
  isOverflow: boolean,
): { readonly roundTag: NonNullable<SelfPickedEntry['roundTag']>; readonly roundOrder: number } {
  if (isFreshman && isFreshmanNationalSecurityCode(offering.code)) {
    return { roundTag: '大一', roundOrder: 0 };
  }
  if (offering.rows.length > 0 && offering.rows.every((r) => isMinorCourseRow(r))) {
    return { roundTag: '辅修', roundOrder: 1 };
  }
  if (isOverflow) {
    return { roundTag: '二轮', roundOrder: 3 };
  }
  if (isSchoolMoocCode(offering.code) || isExternalOnlineCode(offering.code)) {
    return { roundTag: '网课', roundOrder: 3 };
  }
  if (offering.rows.some(isPeRow)) {
    return { roundTag: '一轮', roundOrder: 0 };
  }
  if (
    isFreshmanNationalSecurityCode(offering.code) ||
    offering.rows.some(isMajorElectiveRow) ||
    offering.rows.some(isPublicForeignLangElectiveRow) ||
    offering.rows.some((r) => isRequiredCourse(r))
  ) {
    return { roundTag: '一轮', roundOrder: 1 };
  }
  return { roundTag: '二轮', roundOrder: 2 };
}

export function buildSelectionSummary(
  dataset: IndexedDataset,
  state: UserState,
): {
  selfPicked: SelfPickedEntry[];
  swappedAdmin: SwappedAdminEntry[];
  droppedAdmin: SelectionEntry[];
  selfPickedCredits: number;
} {
  const lockedSet = new Set(state.lockedKeys);
  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const presetKeys = keysForClass(dataset, state.currentClass);
  const presetKeySet = new Set(presetKeys);
  const presetById = new Map<string, CourseOffering>();
  for (const key of presetKeys) {
    const offer = dataset.offerMap.get(key);
    if (!offer) continue;
    const id = courseIdentity(offer);
    if (!presetById.has(id)) {
      presetById.set(id, offer);
    }
  }

  const generalByGid = new Map<string, GeneralCourse>();
  for (const g of dataset.general) {
    generalByGid.set(g.gid, g);
  }

  const off = selectedOfferings(dataset, state);
  const mo = selectedGeneral(dataset, state);
  const dupByCode = buildEquivalentDupMap(off, true);
  const isFreshman = isFreshmanRegularUndergradClass(state.currentClass);

  const selfPicked: SelfPickedEntry[] = [];
  const swappedAdmin: SwappedAdminEntry[] = [];
  const droppedAdmin: SelectionEntry[] = [];
  const seen = new Set<string>();

  for (const o of off) {
    const id = courseIdentity(o);
    if (seen.has(id)) continue;
    seen.add(id);

    const base = offeringToEntry(dataset, o, state, unlockedIds);

    const presetOffer = presetById.get(id);
    if (presetOffer) {
      if (!presetKeySet.has(o.offerKey)) {
        swappedAdmin.push({
          ...base,
          kind: 'course',
          oldOfferKey: presetOffer.offerKey,
          oldCode: presetOffer.code || '',
          oldClassCode: String(presetOffer.rows[0]?.classCode || '').trim(),
          oldTeacher: presetOffer.teacher || '—',
          oldTime: offeringTimeLabel(presetOffer),
          oldPlace: offeringPlaceLabel(presetOffer),
        });
      }
      continue;
    }

    if (!lockedSet.has(o.offerKey)) {
      const primaryId = backupPrimaryId('course', o.offerKey);
      const { roundTag, roundOrder } = classifySelfPickedRound(
        o,
        isFreshman,
        Boolean(base.isOverflow),
      );
      const dupEquivalent = dupByCode.get(o.code.trim());
      selfPicked.push({
        ...base,
        primaryId,
        roundTag,
        roundOrder,
        ...(dupEquivalent ? { dupEquivalent } : {}),
        backups: resolveBackups(
          dataset,
          generalByGid,
          state.backups[primaryId],
          state,
          unlockedIds,
        ),
      });
    }
  }

  for (const g of mo) {
    const id = `mooc|${g.code || g.gid}|${g.name}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const primaryId = backupPrimaryId('general', g.gid);
    selfPicked.push({
      ...generalToEntry(g),
      primaryId,
      roundTag: '网课',
      roundOrder: 3,
      backups: resolveBackups(dataset, generalByGid, state.backups[primaryId], state, unlockedIds),
    });
  }

  selfPicked.sort(
    (a, b) =>
      (a.roundOrder ?? 9) - (b.roundOrder ?? 9) || a.name.localeCompare(b.name, 'zh-Hans-CN'),
  );

  for (const [id, presetOffer] of presetById) {
    if (seen.has(id)) continue;
    droppedAdmin.push(offeringToEntry(dataset, presetOffer));
  }

  const selfPickedCredits = selfPicked.reduce((sum, item) => sum + (Number(item.credit) || 0), 0);
  return { selfPicked, swappedAdmin, droppedAdmin, selfPickedCredits };
}

export function formatCourseCode(code: string, classCode: string): string {
  if (!code) return '';
  return classCode ? `${code}-${classCode}` : code;
}

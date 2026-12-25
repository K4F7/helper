import { courseIdentity, formatPeriod } from './courseMeta';
import { backupPrimaryId, keysForClass, selectedGeneral, selectedOfferings } from './selector';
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
}

export interface SelfPickedEntry extends SelectionEntry {
  readonly primaryId: string;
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

function offeringToEntry(o: CourseOffering): SelectionEntry {
  const firstRow = o.rows[0];
  return {
    kind: 'course',
    key: o.offerKey,
    code: o.code || '',
    classCode: String(firstRow?.classCode || '').trim(),
    name: o.name,
    option: String(firstRow?.className || '').trim(),
    teacher: o.teacher || '—',
    credit: o.credit,
    time: offeringTimeLabel(o),
    place: offeringPlaceLabel(o),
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
      out.push(offeringToEntry(offer));
    } else {
      const g = generalByGid.get(t.key);
      if (!g) continue;
      seen.add(id);
      out.push(generalToEntry(g));
    }
  }
  return out;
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
  const selfPicked: SelfPickedEntry[] = [];
  const swappedAdmin: SwappedAdminEntry[] = [];
  const droppedAdmin: SelectionEntry[] = [];
  const seen = new Set<string>();

  for (const o of off) {
    const id = courseIdentity(o);
    if (seen.has(id)) continue;
    seen.add(id);

    const base = offeringToEntry(o);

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
      selfPicked.push({
        ...base,
        primaryId,
        backups: resolveBackups(dataset, generalByGid, state.backups[primaryId]),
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
      backups: resolveBackups(dataset, generalByGid, state.backups[primaryId]),
    });
  }

  for (const [id, presetOffer] of presetById) {
    if (seen.has(id)) continue;
    droppedAdmin.push(offeringToEntry(presetOffer));
  }

  const selfPickedCredits = selfPicked.reduce((sum, item) => sum + (Number(item.credit) || 0), 0);
  return { selfPicked, swappedAdmin, droppedAdmin, selfPickedCredits };
}

export function formatCourseCode(code: string, classCode: string): string {
  if (!code) return '';
  return classCode ? `${code}-${classCode}` : code;
}

import { courseIdentity, formatPeriod } from './courseMeta';
import { keysForClass, selectedGeneral, selectedOfferings } from './selector';
import type { CourseOffering, IndexedDataset, UserState } from './types';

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

export function buildSelectionSummary(
  dataset: IndexedDataset,
  state: UserState,
): {
  selfPicked: SelectionEntry[];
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

  const off = selectedOfferings(dataset, state);
  const mo = selectedGeneral(dataset, state);
  const selfPicked: SelectionEntry[] = [];
  const swappedAdmin: SwappedAdminEntry[] = [];
  const droppedAdmin: SelectionEntry[] = [];
  const seen = new Set<string>();

  for (const o of off) {
    const id = courseIdentity(o);
    if (seen.has(id)) continue;
    seen.add(id);

    const firstRow = o.rows[0];
    const base: SelectionEntry = {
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
      selfPicked.push(base);
    }
  }

  for (const g of mo) {
    const id = `mooc|${g.code || g.gid}|${g.name}`;
    if (seen.has(id)) continue;
    seen.add(id);
    selfPicked.push({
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
    });
  }

  for (const [id, presetOffer] of presetById) {
    if (seen.has(id)) continue;
    const firstRow = presetOffer.rows[0];
    droppedAdmin.push({
      kind: 'course',
      key: presetOffer.offerKey,
      code: presetOffer.code || '',
      classCode: String(firstRow?.classCode || '').trim(),
      name: presetOffer.name,
      option: String(firstRow?.className || '').trim(),
      teacher: presetOffer.teacher || '—',
      credit: presetOffer.credit,
      time: offeringTimeLabel(presetOffer),
      place: offeringPlaceLabel(presetOffer),
    });
  }

  const selfPickedCredits = selfPicked.reduce((sum, item) => sum + (Number(item.credit) || 0), 0);
  return { selfPicked, swappedAdmin, droppedAdmin, selfPickedCredits };
}

export function formatCourseCode(code: string, classCode: string): string {
  if (!code) return '';
  return classCode ? `${code}-${classCode}` : code;
}

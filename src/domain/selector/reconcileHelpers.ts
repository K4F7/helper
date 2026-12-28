import { courseIdentity } from "../courseMeta";
import { uniq } from "../format";
import { backupPrimaryId, parseBackupPrimaryId } from "../stateHelpers";
import type {
  BackupTarget,
  CourseOffering,
  IndexedDataset,
  IndexedScheduleRow,
  UserState,
} from "../types";
import { findScheduleRowById } from "./indexes";
import { keysForClass, offerAllowedForActiveClass } from "./scope";

const offerCodeSectionKey = (offer: CourseOffering) => {
  const code = offer.code.trim();
  const classCode = (offer.rows[0]?.classCode ?? "").trim();

  return code && classCode ? `${code}|${classCode}` : "";
};

const parseOfferKeyCodeSection = (offerKey: string) => {
  const parts = offerKey.split("|");

  if (parts.length < 2) {
    return "";
  }

  const code = parts[0].trim();
  const classCode = parts[1].trim();

  return code && classCode ? `${code}|${classCode}` : "";
};

export const createOfferKeyRemapper = (
  nextDataset: IndexedDataset,
  prevDataset: IndexedDataset | undefined
) => {
  const byCodeSection = new Map<string, CourseOffering>();

  for (const offer of nextDataset.offerings) {
    const cc = offerCodeSectionKey(offer);

    if (cc && !byCodeSection.has(cc)) {
      byCodeSection.set(cc, offer);
    }
  }

  return (key: string) => {
    if (nextDataset.offerMap.has(key)) {
      return key;
    }

    const prevOffer = prevDataset?.offerMap.get(key);

    const cc = prevOffer ? offerCodeSectionKey(prevOffer) : parseOfferKeyCodeSection(key);

    if (!cc) {
      return null;
    }

    return byCodeSection.get(cc)?.offerKey ?? null;
  };
};

export const syncDisambiguatedPresets = (
  nextDataset: IndexedDataset,
  prevDataset: IndexedDataset | undefined,
  state: UserState,
  normalizedClass: string,
  initialLockedKeys: string[],
  initialSelectedKeys: string[],
  initialPendingKeys: string[]
) => {
  let nextLockedKeys = initialLockedKeys;
  let nextSelectedKeys = initialSelectedKeys;
  let nextPendingKeys = initialPendingKeys;

  const prevPresetIds = prevDataset
    ? new Set(
        keysForClass(prevDataset, normalizedClass).flatMap((k) => {
          const o = prevDataset.offerMap.get(k);

          return o ? [courseIdentity(o)] : [];
        })
      )
    : null;

  const lockedSet = new Set(nextLockedKeys);

  const pendingCourseIds = new Set(
    nextPendingKeys.flatMap((k) => {
      const o = nextDataset.offerMap.get(k);

      return o ? [courseIdentity(o)] : [];
    })
  );

  const baseStateForScope: UserState = {
    ...state,
    currentClass: normalizedClass,
    lockedKeys: nextLockedKeys,
  };

  for (const presetKey of keysForClass(nextDataset, normalizedClass)) {
    const presetOffer = nextDataset.offerMap.get(presetKey);

    if (!presetOffer || lockedSet.has(presetKey)) {
      continue;
    }

    const cid = courseIdentity(presetOffer);

    const hasOutOfScopePick = nextSelectedKeys.some((k) => {
      const o = nextDataset.offerMap.get(k);

      return Boolean(
        o &&
        courseIdentity(o) === cid &&
        !offerAllowedForActiveClass(nextDataset, o, baseStateForScope)
      );
    });

    const isNewlyDisambiguated = prevPresetIds
      ? !prevPresetIds.has(cid)
      : pendingCourseIds.has(cid) || hasOutOfScopePick;

    if (!isNewlyDisambiguated) {
      continue;
    }

    lockedSet.add(presetKey);
    nextLockedKeys = uniq([...nextLockedKeys, presetKey]);
    nextSelectedKeys = nextSelectedKeys.filter((k) => {
      const o = nextDataset.offerMap.get(k);

      if (!o || courseIdentity(o) !== cid) {
        return true;
      }

      return offerAllowedForActiveClass(nextDataset, o, baseStateForScope);
    });

    const alreadyHasValidPick = nextSelectedKeys.some((k) => {
      const o = nextDataset.offerMap.get(k);

      return Boolean(o && courseIdentity(o) === cid);
    });

    if (!alreadyHasValidPick) {
      nextSelectedKeys = uniq([...nextSelectedKeys, presetKey]);
    }

    nextPendingKeys = nextPendingKeys.filter((k) => {
      const o = nextDataset.offerMap.get(k);

      return !o || courseIdentity(o) !== cid;
    });
  }

  return { nextLockedKeys, nextSelectedKeys, nextPendingKeys };
};

const collectMappedRowIds = (
  nextDataset: IndexedDataset,
  prevDataset: IndexedDataset | undefined,
  nextRowMap: ReadonlyMap<string, IndexedScheduleRow>,
  remapKey: (key: string) => string | null,
  rawIds: readonly string[],
  allowedOfferKeys: ReadonlySet<string>
) => {
  const byOffer = new Map<string, string[]>();

  const pushMapped = (offerKey: string, rowId: string) => {
    const list = byOffer.get(offerKey);

    if (list) {
      list.push(rowId);
    } else {
      byOffer.set(offerKey, [rowId]);
    }
  };

  if (!prevDataset) {
    for (const id of rawIds) {
      const row = nextRowMap.get(id);

      if (row && allowedOfferKeys.has(row.offerKey)) {
        pushMapped(row.offerKey, String(row.id));
      }
    }

    return byOffer;
  }

  for (const id of rawIds) {
    const oldRow = findScheduleRowById(prevDataset, id);

    if (!oldRow) {
      continue;
    }

    const mappedKey = remapKey(oldRow.offerKey);

    if (mappedKey === null || !allowedOfferKeys.has(mappedKey)) {
      continue;
    }

    const nextOffer = nextDataset.offerMap.get(mappedKey);

    if (!nextOffer) {
      continue;
    }

    const exact = nextOffer.rows.find(
      (r) =>
        r.weekday === oldRow.weekday &&
        r.start === oldRow.start &&
        r.end === oldRow.end &&
        r.weeksRaw === oldRow.weeksRaw
    );

    if (exact) {
      pushMapped(mappedKey, String(exact.id));
    } else {
      for (const r of nextOffer.rows) {
        pushMapped(mappedKey, String(r.id));
      }
    }
  }

  return byOffer;
};

export const remapRowIdsForDataset = (
  nextDataset: IndexedDataset,
  prevDataset: IndexedDataset | undefined,
  nextRowMap: ReadonlyMap<string, IndexedScheduleRow>,
  remapKey: (key: string) => string | null,
  rawIds: readonly string[],
  allowedOfferKeys: ReadonlySet<string>,
  expandFullOfferOnPartial: boolean
) => {
  if (!rawIds.length) {
    return [];
  }

  const byOffer = collectMappedRowIds(
    nextDataset,
    prevDataset,
    nextRowMap,
    remapKey,
    rawIds,
    allowedOfferKeys
  );

  const out: string[] = [];

  for (const [offerKey, pickedIds] of byOffer) {
    const offer = nextDataset.offerMap.get(offerKey);

    if (!offer) {
      continue;
    }

    const deduped = uniq(pickedIds);

    if (expandFullOfferOnPartial && deduped.length < offer.rows.length) {
      out.push(...offer.rows.map((r) => String(r.id)));
    } else {
      out.push(...deduped);
    }
  }

  return uniq(out);
};

export const remapBackupsForDataset = (
  backups: Readonly<Record<string, readonly BackupTarget[]>>,
  remapKey: (key: string) => string | null
) => {
  const remappedBackups: Record<string, BackupTarget[]> = {};

  for (const [primaryId, list] of Object.entries(backups)) {
    const parsed = parseBackupPrimaryId(primaryId);

    if (!parsed) {
      continue;
    }

    let nextPrimaryId = primaryId;

    if (parsed.kind === "course") {
      const mappedPrimary = remapKey(parsed.key);

      if (mappedPrimary === null) {
        continue;
      }

      nextPrimaryId = backupPrimaryId("course", mappedPrimary);
    }

    const targets: BackupTarget[] = [];

    for (const item of list) {
      if (item.kind === "course") {
        const mappedTarget = remapKey(item.key);

        if (mappedTarget !== null) {
          targets.push({ kind: "course", key: mappedTarget });
        }
      } else {
        targets.push({ kind: "general", key: item.key });
      }
    }

    if (targets.length > 0) {
      remappedBackups[nextPrimaryId] = [...(remappedBackups[nextPrimaryId] ?? []), ...targets];
    }
  }

  return remappedBackups;
};

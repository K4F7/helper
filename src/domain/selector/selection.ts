import { isPhysicalCampusRow } from "../classification";
import { baseMajorName, parseClassMeta } from "../classMatch";
import type { CourseOffering, IndexedDataset, IndexedScheduleRow, UserState } from "../types";
import { activeClassQuery, firstNonEmptyOptional, weekOK } from "./dataset";
import { getCampusInferenceMaps, getRowByIdMap } from "./indexes";

export const selectedOfferings = (dataset: IndexedDataset, state: UserState) =>
  state.selectedKeys
    .map((key) => dataset.offerMap.get(key))
    .filter((o): o is CourseOffering => Boolean(o && o.rows.length > 0));

export const selectedRows = (dataset: IndexedDataset, state: UserState) => {
  if (!state.selectedKeys.length) {
    return [];
  }

  const rowMap = getRowByIdMap(dataset);
  const rowSet = new Set(state.selectedRowIds.map(String));
  const offersWithPickedRows = new Set<string>();

  for (const id of rowSet) {
    const row = rowMap.get(id);

    if (row) {
      offersWithPickedRows.add(row.offerKey);
    }
  }

  const seenOfferKeys = new Set<string>();
  const out: IndexedScheduleRow[] = [];

  for (const offerKey of state.selectedKeys) {
    if (seenOfferKeys.has(offerKey)) {
      continue;
    }

    seenOfferKeys.add(offerKey);
    const offer = dataset.offerMap.get(offerKey);

    if (!offer) {
      continue;
    }

    const filterByRowId = offersWithPickedRows.has(offerKey);

    for (const r of offer.rows) {
      if (filterByRowId && !rowSet.has(String(r.id))) {
        continue;
      }

      out.push(r);
    }
  }

  return out;
};

export const selectedGeneral = (dataset: IndexedDataset, state: UserState) => {
  const set = new Set(state.selectedMooc);

  return dataset.general.filter((g) => set.has(g.gid));
};

export const visibleRows = (dataset: IndexedDataset, state: UserState) =>
  selectedRows(dataset, state).filter((r) => weekOK(r, state.week));

export const selectedPrimaryCampus = (dataset: IndexedDataset, state: UserState) => {
  const physicalRows = selectedRows(dataset, state).filter(isPhysicalCampusRow);

  if (!physicalRows.length) {
    return "";
  }

  const counts = new Map<string, number>();
  const lockedSet = new Set(state.lockedKeys);

  for (const r of physicalRows) {
    const campus = r.campus.trim();
    const weight = lockedSet.has(r.offerKey) ? 3 : 1;
    counts.set(campus, (counts.get(campus) ?? 0) + weight);
  }

  let best = "";
  let max = 0;

  for (const [campus, count] of counts) {
    if (count > max) {
      best = campus;
      max = count;
    }
  }

  return best;
};

export const resolveUserCampus = (dataset: IndexedDataset, state: UserState) => {
  const fromSelected = selectedPrimaryCampus(dataset, state);

  if (fromSelected) {
    return fromSelected;
  }

  const cls = activeClassQuery(state, dataset);

  if (!cls) {
    return "";
  }

  const { classToCampus, wideClassToCampus, majorToCampus } = getCampusInferenceMaps(dataset);

  const direct = classToCampus.get(cls);

  if (direct !== undefined && direct !== "") {
    return direct;
  }

  const wide = wideClassToCampus.get(cls);

  if (wide !== undefined && wide !== "") {
    return wide;
  }

  const meta = parseClassMeta(cls);

  return firstNonEmptyOptional(
    majorToCampus.get(meta.major),
    majorToCampus.get(baseMajorName(meta.major))
  );
};

/** Detect the student's primary campus from their locked admin preset courses, or infer from class metadata */
export const primaryCampusForState = (dataset: IndexedDataset, state: UserState) =>
  selectedPrimaryCampus(dataset, state) || resolveUserCampus(dataset, state);

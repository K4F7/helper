import { generalBlock, normalizeBlocks, rowBlock } from '../domain/classification.js';
import { createEmptyDataset } from './emptyDataset.js';

const datasetState = {
  raw: createEmptyDataset(),
  schedule: [],
  general: [],
  classes: [],
  blocks: [],
  offerMap: new Map(),
  offerings: [],
};

export function setDataset(rawData) {
  const base = createEmptyDataset();
  const raw = {
    ...base,
    ...(rawData || {}),
    blocks: Array.isArray(rawData?.blocks) ? rawData.blocks : base.blocks,
    classes: Array.isArray(rawData?.classes) ? rawData.classes : [],
    schedule: Array.isArray(rawData?.schedule) ? rawData.schedule : [],
    generalCourses: Array.isArray(rawData?.generalCourses) ? rawData.generalCourses : [],
  };

  const offerMap = new Map();
  const schedule = raw.schedule.map((item) => {
    const row = { ...item };
    row.displayBlock = rowBlock(row);

    let offer = offerMap.get(row.offerKey);
    if (!offer) {
      offer = {
        offerKey: row.offerKey,
        code: row.code,
        name: row.name,
        credit: Number(row.credit) || 0,
        teacher: row.teacher,
        category: row.category,
        block: row.displayBlock,
        type: row.type,
        exam: row.exam,
        classText: row.classText,
        searchText: '',
        rows: [],
        campus: new Set(),
        places: new Set(),
        times: new Set(),
      };
      offerMap.set(row.offerKey, offer);
    }

    offer.rows.push(row);
    offer.searchText += ` ${row.searchText || ''}`;
    offer.campus.add(row.campus);
    offer.places.add(row.place);
    if (row.periodRaw) {
      offer.times.add(`${row.weeksRaw || ''} ${row.periodRaw}`);
    }

    return row;
  });

  const offerings = [...offerMap.values()].map((offer) => ({
    ...offer,
    campus: [...offer.campus].filter(Boolean),
    places: [...offer.places].filter(Boolean),
    times: [...offer.times].filter(Boolean),
  }));

  const general = raw.generalCourses;
  const blocks = normalizeBlocks([
    ...raw.blocks,
    ...schedule.map((r) => r.displayBlock),
    ...general.map((g) => generalBlock(g)),
  ]);

  datasetState.raw = raw;
  datasetState.schedule = schedule;
  datasetState.general = general;
  datasetState.classes = raw.classes;
  datasetState.blocks = blocks;
  datasetState.offerMap = offerMap;
  datasetState.offerings = offerings;

  return datasetState;
}

export function resetDataset() {
  return setDataset(createEmptyDataset());
}

export function getDataset() {
  return datasetState;
}

export async function loadOptionalJsonDataset(url = './data/courses.json') {
  if (typeof fetch !== 'function') return false;
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return false;
    const json = await response.json();
    setDataset(json);
    return true;
  } catch {
    return false;
  }
}

setDataset(createEmptyDataset());

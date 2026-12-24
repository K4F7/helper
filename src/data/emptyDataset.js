import { DEFAULT_BLOCKS } from '../constants.js';

export function createEmptyDataset() {
  return {
    blocks: [...DEFAULT_BLOCKS],
    stats: {
      scheduleRows: 0,
      generalRows: 0,
      grade24GeneralRows: 0,
      uniqueCourses: 0,
      campusCounts: {},
    },
    classes: [],
    schedule: [],
    generalCourses: [],
  };
}

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { getDataset, resetDataset, setDataset } from '../src/data/loader.js';
import {
  blockScopeMode,
  generalBlock,
  isOnlineRows,
  isPeRow,
  isRequiredAutoCourse,
  rowBlock,
} from '../src/domain/classification.js';
import { classMajorToken, classMatchesSearch } from '../src/domain/classMatch.js';
import { compactPeriods } from '../src/utils/format.js';
import { conflictWarnings, crossCampusWarnings } from '../src/domain/risks.js';
import {
  addDone,
  addMooc,
  addPendingCourse,
  loadClass,
  removeKey,
  selectKey,
  undo,
} from '../src/services/actions.js';
import {
  blockCandidates,
  pendingCourseGroups,
  selectedCreditStats,
  selectedOfferings,
  selectedRows,
} from '../src/services/queries.js';
import { defaultState, replaceState, state } from '../src/state/store.js';

const SYNTHETIC_DATASET = {
  blocks: ['美育选修', '专业方向选修课', '其他'],
  classes: [
    { name: '测试专业241', count: 3 },
    { name: '测试专业242', count: 1 },
  ],
  schedule: [
    {
      id: 1,
      offerKey: 'offer-req-1',
      code: 'C1001',
      name: '核心必修课',
      credit: 3,
      teacher: '张老师',
      category: '2024专业教育课/专业必修课/必修课',
      block: '其他',
      type: 'major',
      exam: '考试',
      classCode: '001-01',
      classGroup: 'G1',
      adminClass: '测试专业241',
      classText: '测试专业241',
      weeksRaw: '1-16',
      weeks: [1, 2, 3, 4],
      periodRaw: '一[1-2节]',
      weekday: 1,
      start: 1,
      end: 2,
      place: '教学楼A101',
      campus: '东校区',
      searchText: 'C1001 核心必修课 张老师 测试专业241',
    },
    {
      id: 2,
      offerKey: 'offer-pe-1',
      code: 'C2001',
      name: '大学体育',
      credit: 1,
      teacher: '李老师',
      category: '2024公共课/体育/必修课',
      block: '其他',
      type: 'pe',
      exam: '考查',
      classCode: '002-01',
      classGroup: 'PE1',
      adminClass: '测试专业241',
      classText: '羽毛球 测试专业241',
      weeksRaw: '1-16',
      weeks: [1, 2, 3, 4],
      periodRaw: '一[3-4节]',
      weekday: 1,
      start: 3,
      end: 4,
      place: '体育馆',
      campus: '西校区',
      searchText: 'C2001 大学体育 羽毛球 李老师',
    },
    {
      id: 3,
      offerKey: 'offer-pe-2',
      code: 'C2001',
      name: '大学体育',
      credit: 1,
      teacher: '王老师',
      category: '2024公共课/体育/必修课',
      block: '其他',
      type: 'pe',
      exam: '考查',
      classCode: '002-02',
      classGroup: 'PE2',
      adminClass: '测试专业241',
      classText: '篮球 测试专业241',
      weeksRaw: '1-16',
      weeks: [1, 2, 3, 4],
      periodRaw: '三[3-4节]',
      weekday: 3,
      start: 3,
      end: 4,
      place: '操场',
      campus: '东校区',
      searchText: 'C2001 大学体育 篮球 王老师',
    },
    {
      id: 4,
      offerKey: 'offer-elec-1',
      code: 'C3001',
      name: '艺术鉴赏',
      credit: 2,
      teacher: '赵老师',
      category: '公共课/任选课',
      block: '美育选修',
      type: 'general',
      exam: '考查',
      classCode: '003-01',
      classGroup: '',
      adminClass: '',
      classText: '',
      weeksRaw: '1-8',
      weeks: [1, 2, 3, 4],
      periodRaw: '一[1-2节]',
      weekday: 1,
      start: 1,
      end: 2,
      place: '艺术楼202',
      campus: '东校区',
      searchText: 'C3001 艺术鉴赏 赵老师',
    },
  ],
  generalCourses: [
    {
      gid: 'mooc-1',
      code: 'M001',
      name: '线上音乐导论',
      owner: '慕课平台',
      credit: 1.5,
      module: '美育模块',
      block: '美育选修',
      remark: '',
      online: true,
      forGrade24: true,
      searchText: 'M001 线上音乐导论 慕课平台 美育选修',
    },
  ],
};

describe('Empty dataset default (no built-in Excel data)', () => {
  it('starts with zero schedule, class, and general rows', () => {
    resetDataset();
    const ds = getDataset();
    assert.equal(ds.schedule.length, 0);
    assert.equal(ds.classes.length, 0);
    assert.equal(ds.general.length, 0);
    assert.ok(ds.blocks.includes('体育'));
    assert.ok(ds.blocks.includes('其他课程'));
  });
});

describe('Domain classification and matching', () => {
  it('classifies blocks and scopes accurately', () => {
    assert.equal(isPeRow({ category: '2024公共课/体育/必修课' }), true);
    assert.equal(rowBlock({ category: '2024公共课/体育/必修课' }), '体育');
    assert.equal(rowBlock({ category: '2024专业教育课/专业必修课/必修课' }), '必修课');
    assert.equal(generalBlock({ module: '历史、政治与社会' }), '历史、政治与社会选修');
    assert.equal(blockScopeMode('美育选修'), 'open');
    assert.equal(blockScopeMode('专业方向选修课'), 'major');
    assert.equal(blockScopeMode('必修课'), 'class');
    assert.equal(isRequiredAutoCourse(SYNTHETIC_DATASET.schedule[0]), true);
    assert.equal(isRequiredAutoCourse(SYNTHETIC_DATASET.schedule[1]), false);
    assert.equal(isOnlineRows([{ name: 'AI导论(MOOC)', place: '' }]), true);
  });

  it('matches classes loosely and extracts major token', () => {
    assert.equal(classMatchesSearch('测试专业241', '测241'), true);
    assert.equal(classMajorToken('测试专业241'), '测试专业');
    assert.equal(compactPeriods([1, 2, 3, 5, 6]), '1-3、5-6');
  });
});

describe('Selection workflow, risk detection, and undo', () => {
  beforeEach(() => {
    replaceState(defaultState());
    setDataset(SYNTHETIC_DATASET);
  });

  it('loads class required courses into selected and PE into pending', () => {
    const resolved = loadClass('测试专业241', {
      append: false,
      alertFn: () => {},
      confirmFn: () => true,
    });
    assert.equal(resolved, '测试专业241');
    assert.deepEqual(state.selectedKeys, ['offer-req-1']);
    assert.equal(pendingCourseGroups().length, 1);
    assert.equal(pendingCourseGroups()[0].name, '大学体育');
  });

  it('confirms pending slot, detects cross-campus & conflict risks, and supports undo', () => {
    loadClass('测试专业241', { alertFn: () => {}, confirmFn: () => true });

    // Confirm PE slot on Monday 3-4 at West Campus -> cross-campus risk after Mon 1-2 East Campus
    selectKey('offer-pe-1', 2, { alertFn: () => {} });
    assert.equal(pendingCourseGroups().length, 0);
    assert.equal(crossCampusWarnings(selectedRows()).length, 1);

    // Add elective conflicting with Monday 1-2
    addPendingCourse('offer-elec-1', { alertFn: () => {}, confirmFn: () => true });
    selectKey('offer-elec-1', 4, { alertFn: () => {} });
    assert.equal(conflictWarnings(selectedRows()).length, 1);

    // Add MOOC and check credits
    addMooc('mooc-1');
    const stats = selectedCreditStats(selectedOfferings(), getDataset().general);
    assert.equal(stats.credits, 7.5);
    assert.equal(stats.count, 4);

    // Block candidates include both offline and external online course
    const aesthetic = blockCandidates('美育选修', '');
    assert.equal(aesthetic.length, 2);

    // Undo restores previous state
    assert.equal(undo(), true);
    assert.equal(state.selectedMooc.length, 0);

    // Done & remove work cleanly
    assert.equal(addDone({ name: '已修课程', credit: 2, block: '美育选修' }), true);
    assert.equal(state.done.length, 1);
    removeKey('offer-elec-1');
    assert.equal(conflictWarnings(selectedRows()).length, 0);
  });
});

import { describe, expect, it } from 'vitest';
import {
  selectedExternalOnlineCredits,
  selectedSchoolMoocCredits,
  workflowCandidates,
} from '@/domain/candidates';
import {
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  findMatchingPartnerOffering,
  findPairedAdminCourse,
} from '@/domain/pairing';
import { conflictWarnings, crossCampusWarnings, currentConflictKeys } from '@/domain/risks';
import { buildSelectionSummary } from '@/domain/selectionSummary';
import {
  applyAddBackup,
  applyRemoveBackup,
  applyRemoveKey,
  applyUndo,
  backupPrimaryId,
  buildIndexedDataset,
  createDefaultState,
  pruneStaleMajorElectiveSelections,
  selectedStats,
} from '@/domain/selector';
import type { CourseDataset, ScheduleRow, UserState } from '@/domain/types';

function makeRow(
  overrides: Partial<ScheduleRow> & { id: number | string; offerKey: string },
): ScheduleRow {
  return {
    code: '1000000001',
    name: '示例课程',
    credit: 2,
    teacher: '张老师',
    category: '专业必修/必修课',
    block: '必修课',
    type: 'major',
    classCode: '001',
    adminClass: '示例251',
    classText: '示例251',
    weeksRaw: '1-16',
    weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    periodRaw: '一[1-2节]',
    weekday: 1,
    start: 1,
    end: 2,
    place: '教学楼101',
    campus: '主校区',
    searchText: '1000000001 示例课程 张老师',
    ...overrides,
  };
}

describe('risks', () => {
  it('detects overlapping weeks and skips disjoint odd/even weeks', () => {
    const a = makeRow({ id: 1, offerKey: 'a', name: '课程A', weeks: [1, 3, 5, 7] });
    const b = makeRow({ id: 2, offerKey: 'b', name: '课程B', weeks: [2, 4, 6, 8] });
    const c = makeRow({ id: 3, offerKey: 'c', name: '课程C', weeks: [1, 3, 5, 7, 9] });

    expect(currentConflictKeys([a, b]).size).toBe(0);
    expect(conflictWarnings([a, b], 1)).toEqual([]);

    const keys = currentConflictKeys([a, c]);
    expect(keys.has('a')).toBe(true);
    expect(keys.has('c')).toBe(true);
    expect(conflictWarnings([a, c], 2)).toEqual(['周一 第1-2节：课程A / 课程C（第 1-7 周(单)）']);
    expect(conflictWarnings([a, c], 1)).toEqual(['周一 第1-2节：课程A / 课程C']);
  });

  it('flags tight consecutive cross-campus classes and general cross-campus pairs across days or weeks', () => {
    const r1 = makeRow({
      id: 1,
      offerKey: 'a',
      weekday: 2,
      start: 1,
      end: 2,
      periodRaw: '二[1-2节]',
      campus: '东区',
      weeks: [1, 2, 3],
    });
    const r2 = makeRow({
      id: 2,
      offerKey: 'b',
      weekday: 2,
      start: 3,
      end: 4,
      periodRaw: '二[3-4节]',
      campus: '西区',
      weeks: [3, 4],
    });
    const rSameCampus = makeRow({
      id: 3,
      offerKey: 'c',
      weekday: 2,
      start: 3,
      end: 4,
      periodRaw: '二[3-4节]',
      campus: '东区',
      weeks: [1, 2],
    });
    const rDisjointWeek = makeRow({
      id: 4,
      offerKey: 'd',
      weekday: 2,
      start: 3,
      end: 4,
      periodRaw: '二[3-4节]',
      campus: '西区',
      weeks: [10, 11],
    });
    const rOtherDay = makeRow({
      id: 6,
      offerKey: 'f',
      weekday: 4,
      start: 5,
      end: 6,
      periodRaw: '四[5-6节]',
      campus: '西区',
      weeks: [1, 2],
    });
    const rOverlapSlot = makeRow({
      id: 5,
      offerKey: 'e',
      weekday: 2,
      start: 2,
      end: 3,
      periodRaw: '二[2-3节]',
      campus: '西区',
      weeks: [1, 2],
    });

    expect(crossCampusWarnings([r1, r2])).toEqual(['周二 二[1-2节] 东区 → 二[3-4节] 西区']);
    expect(crossCampusWarnings([r1, rSameCampus])).toEqual([]);
    expect(crossCampusWarnings([r1, rDisjointWeek])).toEqual(['不允许跨校区：东区 / 西区']);
    expect(crossCampusWarnings([r1, rOtherDay])).toEqual(['不允许跨校区：东区 / 西区']);
    expect(crossCampusWarnings([r1, rOverlapSlot])).toEqual(['不允许跨校区：东区 / 西区']);
  });
});

describe('pairing', () => {
  const dataset = buildIndexedDataset({
    blocks: ['必修课'],
    classes: [
      { name: '示例251', count: 2 },
      { name: '示例252', count: 2 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: 'theory-1',
        code: 'T1',
        name: '软件设计原理',
        credit: 2,
        teacher: '李老师',
        classCode: '001',
        adminClass: '示例251',
        classText: '示例251',
      }),
      makeRow({
        id: 2,
        offerKey: 'theory-2',
        code: 'T1',
        name: '软件设计原理',
        credit: 2,
        teacher: '王老师',
        classCode: '002',
        adminClass: '示例252',
        classText: '示例252',
        weekday: 3,
        periodRaw: '三[1-2节]',
      }),
      makeRow({
        id: 3,
        offerKey: 'prac-1',
        code: 'P1',
        name: '软件设计原理实践',
        credit: 1,
        teacher: '李老师',
        classCode: '001',
        adminClass: '示例251',
        classText: '示例251',
        weekday: 2,
        periodRaw: '二[3-4节]',
        start: 3,
        end: 4,
      }),
      makeRow({
        id: 4,
        offerKey: 'prac-2',
        code: 'P1',
        name: '软件设计原理实践',
        credit: 1,
        teacher: '王老师',
        classCode: '002',
        adminClass: '示例252',
        classText: '示例252',
        weekday: 4,
        periodRaw: '四[3-4节]',
        start: 3,
        end: 4,
      }),
    ],
  });

  it('pairs theory and practice presets and matches swapped partner class', () => {
    const state = {
      ...createDefaultState(),
      currentClass: '示例251',
      lockedKeys: ['theory-1', 'prac-1'],
      selectedKeys: ['theory-2', 'prac-1'],
    };
    const theoryPreset = dataset.offerMap.get('theory-1')!;
    const theoryCurrent = dataset.offerMap.get('theory-2')!;
    const pracPreset = dataset.offerMap.get('prac-1')!;

    const matched = findMatchingPartnerOffering(dataset, theoryCurrent, pracPreset);
    expect(matched?.offerKey).toBe('prac-2');

    const pairInfo = findPairedAdminCourse(dataset, state, theoryPreset, theoryCurrent);
    expect(pairInfo?.partnerPreset.offerKey).toBe('prac-1');
    expect(pairInfo?.partnerIsPractice).toBe(true);
    expect(pairInfo?.matchedOffering?.offerKey).toBe('prac-2');
    expect(pairInfo?.isMatched).toBe(false);
  });

  it('switches paired partner with single-step undo and restores preset with re-lock', () => {
    const baseState = {
      ...createDefaultState(),
      currentClass: '示例251',
      lockedKeys: ['prac-1'],
      selectedKeys: ['theory-2', 'prac-1'],
    };

    const synced = applySelectAdminPartner(dataset, baseState, 'prac-2');
    expect(synced.selectedKeys).toContain('prac-2');
    expect(synced.selectedKeys).not.toContain('prac-1');
    expect(synced.lockedKeys).not.toContain('prac-1');
    expect(synced.history.length).toBe(1);

    const restored = applyRestoreAdminPreset(dataset, synced, 'prac-1');
    expect(restored.selectedKeys).toContain('prac-1');
    expect(restored.selectedKeys).not.toContain('prac-2');
    expect(restored.lockedKeys).toContain('prac-1');
    expect(restored.history.length).toBe(2);
  });
});

describe('selectedStats', () => {
  it('splits locked and elective credits, deduplicates repeated course identity, and counts MOOCs', () => {
    const raw: CourseDataset = {
      blocks: ['必修课', '美育选修'],
      classes: [{ name: '示例251', count: 2 }],
      schedule: [
        makeRow({ id: 1, offerKey: 'locked-1', code: 'C1', name: '必修课A', credit: 3 }),
        makeRow({ id: 2, offerKey: 'dup-1', code: 'C1', name: '必修课A', credit: 3 }),
        makeRow({
          id: 3,
          offerKey: 'self-1',
          code: '1500000001',
          name: '校级慕课B',
          credit: 2,
          category: '通识选修/美育选修',
          block: '美育选修',
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: '',
          weeksRaw: '',
          weeks: [],
          place: '网络教学',
        }),
      ],
      generalCourses: [
        {
          gid: 'g1',
          block: '美育选修',
          code: '1600000001',
          name: '外校网课C',
          owner: '平台',
          credit: 1,
          online: true,
          forGrade24: true,
          searchText: '外校网课C',
        },
        {
          gid: 'g2',
          block: '美育选修',
          code: '1500000001',
          name: '校级慕课B',
          owner: '本校',
          credit: 2,
          online: true,
          forGrade24: true,
          searchText: '校级慕课B',
        },
        {
          gid: 'g3',
          block: '科学、技术与方法选修',
          code: '1009999999',
          name: '其他线上课',
          owner: '本校',
          credit: 1,
          online: true,
          forGrade24: true,
          searchText: '其他线上课',
        },
      ],
    };

    const dataset = buildIndexedDataset(raw);
    const state = {
      ...createDefaultState(),
      currentClass: '示例251',
      lockedKeys: ['locked-1'],
      selectedKeys: ['locked-1', 'dup-1', 'self-1'],
      selectedMooc: ['g1', 'g2', 'g3'],
    };

    expect(selectedStats(dataset, state)).toEqual({
      credits: 7,
      lockedCredits: 3,
      electiveCredits: 4,
      count: 4,
      lockedCount: 1,
      electiveCount: 3,
      offline: 1,
      online: 3,
    });
    expect(selectedExternalOnlineCredits(dataset, state)).toBe(1);
    expect(selectedSchoolMoocCredits(dataset, state)).toBe(2);
  });

  it('preserves prior progress when undoing a course action', () => {
    const initial = {
      ...createDefaultState(),
      priorExternalOnlineCredits: 0,
      priorSchoolMoocCredits: 0,
      completedModules: [],
      history: [createDefaultState()],
    };
    const updated = {
      ...initial,
      priorExternalOnlineCredits: 1.5,
      priorSchoolMoocCredits: 2,
      completedModules: ['美育选修'],
    };
    const undone = applyUndo(updated);
    expect(undone.priorExternalOnlineCredits).toBe(1.5);
    expect(undone.priorSchoolMoocCredits).toBe(2);
    expect(undone.completedModules).toEqual(['美育选修']);
  });

  it('reports droppedAdmin courses when an admin preset course is missing from selectedKeys', () => {
    const dataset = buildIndexedDataset({
      blocks: ['必修课'],
      classes: [{ name: '示例251', count: 2 }],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: 'adm-1',
          code: 'C1',
          name: '必修课A',
          credit: 3,
          adminClass: '示例251',
          classText: '示例251',
        }),
        makeRow({
          id: 2,
          offerKey: 'adm-2',
          code: 'C2',
          name: '必修课B',
          credit: 2,
          adminClass: '示例251',
          classText: '示例251',
          weekday: 2,
          periodRaw: '二[1-2节]',
        }),
      ],
    });
    const state = {
      ...createDefaultState(),
      currentClass: '示例251',
      lockedKeys: ['adm-1'],
      selectedKeys: ['adm-1'],
    };

    const summary = buildSelectionSummary(dataset, state);
    expect(summary.droppedAdmin.map((x) => x.name)).toEqual(['必修课B']);
    expect(summary.swappedAdmin).toEqual([]);
    expect(summary.selfPicked).toEqual([]);
  });

  it('supports adding up to 3 backups per self-picked course, removing, undoing, and pruning on drop', () => {
    const dataset = buildIndexedDataset({
      blocks: ['公共任选课'],
      classes: [{ name: '示例251', count: 1 }],
      generalCourses: [
        {
          gid: 'g-bak',
          block: '公共任选课',
          code: '1500000001',
          name: '备选网课',
          owner: '本校',
          credit: 2,
          online: true,
          forGrade24: true,
          searchText: '备选网课',
        },
      ],
      schedule: [
        makeRow({
          id: 1,
          offerKey: 'self-main',
          code: 'E1',
          name: '主选公选',
          category: '公共任选课',
          block: '公共任选课',
          type: 'open',
          adminClass: '',
          classText: '',
        }),
        makeRow({
          id: 2,
          offerKey: 'bak-1',
          code: 'E2',
          name: '备选一',
          category: '公共任选课',
          block: '公共任选课',
          type: 'open',
          adminClass: '',
          classText: '',
        }),
        makeRow({
          id: 3,
          offerKey: 'bak-2',
          code: 'E3',
          name: '备选二',
          category: '公共任选课',
          block: '公共任选课',
          type: 'open',
          adminClass: '',
          classText: '',
        }),
        makeRow({
          id: 4,
          offerKey: 'bak-4',
          code: 'E4',
          name: '备选四',
          category: '公共任选课',
          block: '公共任选课',
          type: 'open',
          adminClass: '',
          classText: '',
        }),
      ],
    });

    const primaryId = backupPrimaryId('course', 'self-main');
    let state: UserState = {
      ...createDefaultState(),
      currentClass: '示例251',
      selectedKeys: ['self-main'],
    };

    // Self-backup ignored
    state = applyAddBackup(state, primaryId, { kind: 'course', key: 'self-main' });
    expect(state.backups[primaryId]).toBeUndefined();

    // Add 3 backups (course + general)
    state = applyAddBackup(state, primaryId, { kind: 'course', key: 'bak-1' });
    state = applyAddBackup(state, primaryId, { kind: 'course', key: 'bak-1' }); // duplicate ignored
    state = applyAddBackup(state, primaryId, { kind: 'course', key: 'bak-2' });
    state = applyAddBackup(state, primaryId, { kind: 'general', key: 'g-bak' });
    // 4th backup capped at 3
    state = applyAddBackup(state, primaryId, { kind: 'course', key: 'bak-4' });
    expect(state.backups[primaryId]).toHaveLength(3);

    const summary = buildSelectionSummary(dataset, state);
    expect(summary.selfPicked).toHaveLength(1);
    expect(summary.selfPicked[0].backups.map((b) => b.name)).toEqual([
      '备选一',
      '备选二',
      '备选网课',
    ]);

    // Remove one backup and undo
    const afterRemove = applyRemoveBackup(state, primaryId, { kind: 'course', key: 'bak-2' });
    expect(afterRemove.backups[primaryId]).toHaveLength(2);
    const afterUndo = applyUndo(afterRemove);
    expect(afterUndo.backups[primaryId]).toHaveLength(3);

    // Dropping primary prunes its backups
    const afterDrop = applyRemoveKey(dataset, state, 'self-main');
    expect(afterDrop.backups[primaryId]).toBeUndefined();
  });
});

describe('strict class scope for round1 major electives', () => {
  it('only shows teaching classes whose 合班信息 explicitly includes the active class', () => {
    const dataset = buildIndexedDataset({
      blocks: ['学科开放选修课', '专业方向选修课'],
      classes: [
        { name: '软件工程251', count: 2 },
        { name: '软件工程257', count: 2 },
      ],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 1,
          offerKey: 'ai-251',
          code: '1005404612',
          name: '人工智能导论',
          teacher: '张迎梅',
          category: '2024专业教育课/学科开放课/选修课',
          block: '学科开放选修课',
          type: 'elective',
          adminClass: '软件工程251,软件工程2510',
          classText: '软件工程251,软件工程2510',
          weekday: 2,
          start: 6,
          end: 7,
          periodRaw: '二[6-7节]',
        }),
        makeRow({
          id: 2,
          offerKey: 'ai-257',
          code: '1005404612',
          name: '人工智能导论',
          teacher: '胡蓉',
          category: '2024专业教育课/学科开放课/选修课',
          block: '学科开放选修课',
          type: 'elective',
          adminClass: '软件工程257',
          classText: '软件工程257',
          weekday: 4,
          start: 6,
          end: 7,
          periodRaw: '四[6-7节]',
        }),
        makeRow({
          id: 3,
          offerKey: 'ext-16',
          code: '1602300101',
          name: '《时间简史》导读(尔雅网络课程)',
          teacher: '网课老师',
          category: '公共课/任选课',
          block: '科学、技术与方法选修',
          type: 'elective',
          adminClass: '经济学(拔尖基地班)231',
          classText: '经济学(拔尖基地班)231',
          weekday: 0,
          start: 0,
          end: 0,
          periodRaw: '',
        }),
      ],
    });

    const state: UserState = {
      ...createDefaultState(),
      currentClass: '软件工程257',
    };

    const round1 = workflowCandidates(dataset, state, 'round1', '');
    expect(round1).toHaveLength(1);
    expect(round1[0].name).toBe('人工智能导论');
    expect(round1[0].teacher).toBe('胡蓉');
    expect(round1[0].sessions).toHaveLength(1);
    expect(round1[0].sessions[0].offerKey).toBe('ai-257');

    // External 16* online courses remain open university-wide
    const online = workflowCandidates(dataset, state, 'online', '');
    expect(online.map((c) => c.code)).toContain('1602300101');
  });

  it('prunes stale non-class major electives from persisted state while keeping valid picks and retakes', () => {
    const dataset = buildIndexedDataset({
      blocks: ['学科开放选修课', '必修课'],
      classes: [
        { name: '软件工程251', count: 1 },
        { name: '软件工程257', count: 1 },
      ],
      generalCourses: [],
      schedule: [
        makeRow({
          id: 10,
          offerKey: 'ai-251',
          code: '1005404612',
          name: '人工智能导论',
          teacher: '张迎梅',
          category: '2024专业教育课/学科开放课/选修课',
          block: '学科开放选修课',
          type: 'elective',
          adminClass: '软件工程251,软件工程2510',
          classText: '软件工程251,软件工程2510',
        }),
        makeRow({
          id: 11,
          offerKey: 'ai-257',
          code: '1005404612',
          name: '人工智能导论',
          teacher: '胡蓉',
          category: '2024专业教育课/学科开放课/选修课',
          block: '学科开放选修课',
          type: 'elective',
          adminClass: '软件工程257',
          classText: '软件工程257',
        }),
        makeRow({
          id: 12,
          offerKey: 'calc-retake',
          code: '1004703434',
          name: '微积分II',
          teacher: '李小侠',
          category: '2026专业核心基础/公共课/公共数学课/必修课',
          block: '必修课',
          type: 'major',
          adminClass: '金融学261',
          classText: '金融学261',
        }),
      ],
    });

    const staleState: UserState = {
      ...createDefaultState(),
      currentClass: '软件工程257',
      selectedKeys: ['ai-251', 'ai-257', 'calc-retake'],
      selectedRowIds: ['10', '11', '12'],
      pendingKeys: ['ai-251'],
      backups: {
        'course:ai-251': [{ kind: 'course', key: 'ai-257' }],
        'course:ai-257': [{ kind: 'course', key: 'ai-251' }],
      },
    };

    const cleaned = pruneStaleMajorElectiveSelections(dataset, staleState);
    expect(cleaned.selectedKeys).toEqual(['ai-257', 'calc-retake']);
    expect(cleaned.selectedRowIds).toEqual(['11', '12']);
    expect(cleaned.pendingKeys).toEqual([]);
    expect(cleaned.backups).toEqual({});
  });
});

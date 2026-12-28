import { isMinorTextRow } from "./classification";
import { courseIdentity } from "./courseMeta";
import { uniq } from "./format";
import {
  applyAddKey,
  applySelectKey,
  dropCourseFrom,
  dropRowIdsForCourse,
  EMPTY_FILTERS,
  getOffersByCourseIdMap,
  keysForClass,
  offerAllowedForActiveClass,
  pruneOrphanBackups,
  pushUndo,
} from "./selector";
import type { CourseOffering, IndexedDataset, UserState } from "./types";

const PRACTICE_NAME_RE =
  /(?:实践|实验|实训|上机|排练)(?:[IVX\d]+|（.*?）|\(.*?\))?$/iu;

const isPracticeCourseName = (name: string) =>
  PRACTICE_NAME_RE.test(name.trim());

const commonPrefixLength = (a: string, b: string) => {
  const s1 = a.trim();
  const s2 = b.trim();
  const len = Math.min(s1.length, s2.length);
  let i = 0;

  while (i < len && s1[i] === s2[i]) {
    i += 1;
  }

  return i;
};

const offerClassCode = (offer: CourseOffering) =>
  (offer.rows[0]?.classCode ?? "").trim();

const rowClassSource = (adminClass: string | undefined, classText: string) => {
  if (adminClass !== undefined && adminClass !== "") {
    return adminClass;
  }

  return classText;
};

const offerClassTokens = (offer: CourseOffering) => {
  const raw = offer.rows
    .map((r) => rowClassSource(r.adminClass, r.classText))
    .join(",");

  return raw
    .split(/[,，;；、\s]+/u)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s !== "无");
};

const minPrefixThreshold = (name: string) =>
  /^[A-Za-z0-9]/u.test(name.trim()) ? 2 : 3;

const scoreOfferMatch = (
  chosenTokens: ReadonlySet<string>,
  chosenCode: string,
  chosenTeacher: string,
  cand: CourseOffering
) => {
  const candCode = offerClassCode(cand);
  const candTokens = offerClassTokens(cand);
  const candTeacher = cand.teacher.trim();

  const sameClassToken =
    chosenTokens.size > 0 && candTokens.some((t) => chosenTokens.has(t));

  const sameCode = Boolean(chosenCode && candCode && chosenCode === candCode);

  const sameTeacher = Boolean(
    chosenTeacher && candTeacher && chosenTeacher === candTeacher
  );

  const score =
    (sameClassToken ? 100 : 0) + (sameCode ? 60 : 0) + (sameTeacher ? 25 : 0);

  return { score, sameClassToken, sameCode, sameTeacher };
};

/** 依据上课班号 / 合班信息 / 任课教师，找出与已选班同班的配套课程教学班 */
export const findMatchingPartnerOffering = (
  dataset: IndexedDataset,
  chosenOffer: CourseOffering,
  partnerPreset: CourseOffering
) => {
  const partnerId = courseIdentity(partnerPreset);
  const candidates = getOffersByCourseIdMap(dataset).get(partnerId) ?? [];

  if (!candidates.length) {
    return null;
  }

  const chosenCode = offerClassCode(chosenOffer);
  const chosenTokens = new Set(offerClassTokens(chosenOffer));
  const chosenTeacher = chosenOffer.teacher.trim();

  let best: CourseOffering | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    const { score } = scoreOfferMatch(
      chosenTokens,
      chosenCode,
      chosenTeacher,
      cand
    );

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return bestScore >= 60 ? best : null;
};

/**
 * 查找某门行政预选课的配套课程（如：
 * 《需求工程》↔《需求工程建模实践》、
 * 《数据库系统原理》↔《数据库设计实践》、
 * 《大学物理I》↔《大学物理实验I》、
 * 《ERP-财务管理》↔《ERP实验》、
 * 《合唱II》↔《合唱排练II》等）
 *
 * 按「合班行政班一致 + 任课教师一致 + 公共前缀 + 理论/实践后缀区分」配对，避免因班号不一致漏配。
 */
export const findPairedAdminCourse = (
  dataset: IndexedDataset,
  state: UserState,
  basePreset: CourseOffering,
  currentOffer: CourseOffering | null
) => {
  const baseId = courseIdentity(basePreset);
  const baseIsPractice = isPracticeCourseName(basePreset.name);
  const baseTokens = new Set(offerClassTokens(basePreset));

  const presets = keysForClass(dataset, state.currentClass)
    .map((k) => dataset.offerMap.get(k))
    .filter((o): o is CourseOffering => Boolean(o));

  const partnerPreset = presets.find((p) => {
    if (courseIdentity(p) === baseId) {
      return false;
    }

    if (isPracticeCourseName(p.name) === baseIsPractice) {
      return false;
    }

    const pfxLen = commonPrefixLength(basePreset.name, p.name);

    if (pfxLen < minPrefixThreshold(basePreset.name)) {
      return false;
    }

    if (basePreset.teacher && p.teacher && p.teacher !== basePreset.teacher) {
      return false;
    }

    const pTokens = offerClassTokens(p);

    if (
      baseTokens.size > 0 &&
      pTokens.length > 0 &&
      !pTokens.some((t) => baseTokens.has(t))
    ) {
      return false;
    }

    return true;
  });

  if (!partnerPreset) {
    return null;
  }

  const partnerId = courseIdentity(partnerPreset);

  const partnerCurrentKey = state.selectedKeys.find((k) => {
    const o = dataset.offerMap.get(k);

    return Boolean(o && courseIdentity(o) === partnerId);
  });

  const partnerCurrentOffering =
    partnerCurrentKey === undefined
      ? null
      : (dataset.offerMap.get(partnerCurrentKey) ?? null);

  const matchedOffering = currentOffer
    ? findMatchingPartnerOffering(dataset, currentOffer, partnerPreset)
    : null;

  const isMatched = Boolean(
    matchedOffering &&
    partnerCurrentOffering &&
    matchedOffering.offerKey === partnerCurrentOffering.offerKey
  );

  return {
    partnerPreset,
    partnerIsPractice: isPracticeCourseName(partnerPreset.name),
    matchedOffering,
    partnerCurrentOffering,
    isMatched,
  };
};

/**
 * 通用配套教学班查找（同时适用于行政预选换班与自选/重修选课）：
 * 为已选教学班查找对应的理论/实践配套教学班（需满足同合班或同班号+同教师）。
 */
export const findMatchingPairedOffering = (
  dataset: IndexedDataset,
  chosenOffer: CourseOffering
) => {
  const chosenId = courseIdentity(chosenOffer);
  const chosenIsPractice = isPracticeCourseName(chosenOffer.name);
  const chosenTokens = new Set(offerClassTokens(chosenOffer));
  const chosenCode = offerClassCode(chosenOffer);
  const chosenTeacher = chosenOffer.teacher.trim();
  const minPfx = minPrefixThreshold(chosenOffer.name);

  let best: CourseOffering | null = null;
  let bestScore = 0;

  for (const cand of dataset.offerings) {
    if (
      courseIdentity(cand) === chosenId ||
      cand.rows.every((r) => isMinorTextRow(r)) ||
      isPracticeCourseName(cand.name) === chosenIsPractice
    ) {
      continue;
    }

    const pfxLen = commonPrefixLength(chosenOffer.name, cand.name);

    if (pfxLen < minPfx) {
      continue;
    }

    const match = scoreOfferMatch(
      chosenTokens,
      chosenCode,
      chosenTeacher,
      cand
    );

    if (!match.sameClassToken && !(match.sameCode && match.sameTeacher)) {
      continue;
    }

    const score = match.score + pfxLen;

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best;
};

/**
 * 一键解锁并切换行政预选课到指定教学班；若存在配套理论/实践课，自动同步切换至同班（单步可撤销）。
 */
export const applySelectAdminPartner = (
  dataset: IndexedDataset,
  state: UserState,
  partnerOfferKey: string,
  rowId?: string | number
) => {
  const base = dataset.offerMap.get(partnerOfferKey);

  if (!base) {
    return state;
  }

  const id = courseIdentity(base);

  const presets = keysForClass(dataset, state.currentClass)
    .map((k) => dataset.offerMap.get(k))
    .filter((o): o is CourseOffering => Boolean(o));

  const basePreset = presets.find((p) => courseIdentity(p) === id) ?? null;

  const pairedInfo = basePreset
    ? findPairedAdminCourse(dataset, state, basePreset, base)
    : null;

  const autoPartner =
    pairedInfo?.matchedOffering ?? findMatchingPairedOffering(dataset, base);

  const unlockIds = new Set<string>([id]);

  if (autoPartner) {
    unlockIds.add(courseIdentity(autoPartner));
  }

  const unlockedState: UserState = {
    ...state,
    lockedKeys: state.lockedKeys.filter((k) => {
      const o = dataset.offerMap.get(k);

      return !o || !unlockIds.has(courseIdentity(o));
    }),
  };

  let next = applySelectKey(
    dataset,
    unlockedState,
    partnerOfferKey,
    rowId,
    true
  );

  if (autoPartner && !next.selectedKeys.includes(autoPartner.offerKey)) {
    next = applySelectKey(
      dataset,
      next,
      autoPartner.offerKey,
      autoPartner.rows[0]?.id,
      true
    );
  }

  return {
    ...next,
    backups: pruneOrphanBackups(
      next.backups,
      next.selectedKeys,
      next.selectedMooc
    ),
    history: pushUndo(state),
  };
};

const applyKeyWithPair = (
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  allowCrossScope: boolean,
  applyPrimary: (s: UserState) => UserState,
  applyPartner: (s: UserState, partner: CourseOffering) => UserState
) => {
  const next = applyPrimary(state);

  if (next === state) {
    return state;
  }

  const chosen = dataset.offerMap.get(offerKey);

  if (!chosen) {
    return next;
  }

  const partner = findMatchingPairedOffering(dataset, chosen);

  if (
    !partner ||
    next.selectedKeys.includes(partner.offerKey) ||
    next.lockedKeys.includes(partner.offerKey)
  ) {
    return next;
  }

  if (
    !allowCrossScope &&
    !offerAllowedForActiveClass(dataset, partner, next, EMPTY_FILTERS)
  ) {
    return next;
  }

  const pairedNext = applyPartner(next, partner);

  return {
    ...pairedNext,
    history: pushUndo(state),
  };
};

/**
 * 自选课选定教学班：若存在同班/同教师配套理论或实践课且在可选范围内，自动一并选中（单步可撤销）。
 */
export const applySelectKeyWithPair = (
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  rowId?: string | number,
  allowCrossScope = false
) =>
  applyKeyWithPair(
    dataset,
    state,
    offerKey,
    allowCrossScope,
    (s) => applySelectKey(dataset, s, offerKey, rowId, allowCrossScope),
    (s, partner) =>
      applySelectKey(
        dataset,
        s,
        partner.offerKey,
        partner.rows[0]?.id,
        allowCrossScope
      )
  );

/**
 * 自选课快速加入：若存在配套理论或实践课且在可选范围内，自动一并加入（单步可撤销）。
 */
export const applyAddKeyWithPair = (
  dataset: IndexedDataset,
  state: UserState,
  offerKey: string,
  allowCrossScope = false
) =>
  applyKeyWithPair(
    dataset,
    state,
    offerKey,
    allowCrossScope,
    (s) => applyAddKey(dataset, s, offerKey, allowCrossScope),
    (s, partner) => applyAddKey(dataset, s, partner.offerKey, allowCrossScope)
  );

const restoreSinglePreset = (
  dataset: IndexedDataset,
  state: UserState,
  preset: CourseOffering
) => {
  const id = courseIdentity(preset);

  return {
    ...state,
    selectedKeys: uniq([
      ...dropCourseFrom(dataset, state.selectedKeys, id),
      preset.offerKey,
    ]),
    selectedRowIds: dropRowIdsForCourse(dataset, state.selectedRowIds, id),
    pendingKeys: dropCourseFrom(dataset, state.pendingKeys, id),
    hiddenPendingRowIds: dropRowIdsForCourse(
      dataset,
      state.hiddenPendingRowIds,
      id
    ),
    lockedKeys: uniq([
      ...state.lockedKeys.filter((k) => {
        const o = dataset.offerMap.get(k);

        return !o || courseIdentity(o) !== id;
      }),
      preset.offerKey,
    ]),
  };
};

/** 单步恢复某门行政预选课至原预设教学班并重新加入 lockedKeys；若有配套行政预选课也同步恢复 */
export const applyRestoreAdminPreset = (
  dataset: IndexedDataset,
  state: UserState,
  presetOfferKey: string
) => {
  const base = dataset.offerMap.get(presetOfferKey);

  if (!base) {
    return state;
  }

  let next = restoreSinglePreset(dataset, state, base);
  const paired = findPairedAdminCourse(dataset, state, base, base);

  if (paired) {
    next = restoreSinglePreset(dataset, next, paired.partnerPreset);
  }

  return {
    ...next,
    backups: pruneOrphanBackups(
      next.backups,
      next.selectedKeys,
      next.selectedMooc
    ),
    history: pushUndo(state),
  };
};

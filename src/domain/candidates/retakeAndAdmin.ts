import {
  isExternalOnlineCode,
  isMinorTextRow,
  isOnlineRows,
  isSchoolMoocCode,
  optionLabel,
  rowOptionLabel,
} from "../classification";
import { compactCandidateRows, courseIdentity, sessionParts } from "../courseMeta";
import { hasAllQ, norm, uniq } from "../format";
import { getOffersByCourseIdMap, selectedGeneral, selectedOfferings } from "../selector";
import type { CourseOffering, IndexedDataset, UserState } from "../types";
import {
  buildSelectedIdSet,
  isCrossScopeSelectedOffering,
  toCandidateItem,
  webTypeFor,
  ZH_COLLATOR,
} from "./shared";
import type { GroupedCourse } from "./shared";

/**
 * 重修 / 跨专业 / 辅修全校搜索（官方附件1/附件6：可按课程名、代码或「辅修」搜索全校本学期开课）。
 * - 未输入关键词时：仅返回当前已选的跨作用域课程（含重修、跨专业与主动选入的辅修班）。
 * - 输入关键词后：搜索全校所有开课班级（含周末/晚间辅修班）。
 */
export const retakeCandidates = (dataset: IndexedDataset, state: UserState, query: string) => {
  const lockedSet = new Set(state.lockedKeys);
  const trimmed = norm(query);
  const selectedCrossIds = new Set<string>();

  for (const k of state.selectedKeys) {
    const o = dataset.offerMap.get(k);

    if (o && isCrossScopeSelectedOffering(dataset, state, o)) {
      selectedCrossIds.add(courseIdentity(o));
    }
  }

  if (!trimmed && selectedCrossIds.size === 0) {
    return [];
  }

  const grouped = new Map<string, GroupedCourse>();

  for (const offer of dataset.offerings) {
    if (lockedSet.has(offer.offerKey)) {
      continue;
    }

    const id = courseIdentity(offer);
    const { rows } = offer;

    if (!rows.length) {
      continue;
    }

    if (!trimmed) {
      if (!selectedCrossIds.has(id)) {
        continue;
      }
    } else if (
      !hasAllQ(
        [
          offer.name,
          offer.code,
          offer.teacher,
          offer.category,
          offer.exam,
          ...rows.flatMap((r) => [
            r.classCode ?? "",
            r.className ?? "",
            rowOptionLabel(r),
            r.place,
            r.unit,
            r.campus,
          ]),
        ],
        query
      )
    ) {
      continue;
    }

    const group = grouped.get(id) ?? {
      base: offer,
      rows: [],
      teachers: [],
      keys: [],
    };

    group.rows.push(...rows);
    group.teachers.push(offer.teacher);
    group.keys.push(offer.offerKey);
    grouped.set(id, group);
  }

  const selectedIds = buildSelectedIdSet(dataset, state);

  return [...grouped.values()]
    .map((g) => toCandidateItem(g, selectedIds, { optionSuffix: "项目/班" }))
    .sort((a, b) => {
      const aSel = a.selected ? 0 : 1;
      const bSel = b.selected ? 0 : 1;

      if (aSel !== bSel) {
        return aSel - bSel;
      }

      return ZH_COLLATOR.compare(a.name, b.name);
    });
};

/** 获取某门行政预选课的同课全部教学班候选（不同老师、不同时间），用于直接换班 */
export const adminCourseCandidate = (
  dataset: IndexedDataset,
  state: UserState,
  baseOffer: CourseOffering
) => {
  const id = courseIdentity(baseOffer);
  const allOffers = getOffersByCourseIdMap(dataset).get(id) ?? [];

  const allRows = compactCandidateRows(
    allOffers.flatMap((o) => o.rows.filter((r) => !isMinorTextRow(r)))
  );

  const campus = uniq(allRows.map((r) => r.campus));
  const places = uniq(allRows.map((r) => r.place)).slice(0, 3);
  const classTexts = uniq(allRows.map((r) => r.classText));
  const isExt = isExternalOnlineCode(baseOffer.code);
  const isMooc = isSchoolMoocCode(baseOffer.code);
  const online = isExt || isMooc || isOnlineRows(allRows);
  const opts = uniq(allRows.map((r) => rowOptionLabel(r)));

  return {
    kind: "course" as const,
    key: baseOffer.offerKey,
    code: baseOffer.code,
    name: baseOffer.name,
    teacher: uniq(allOffers.map((o) => o.teacher)).join("、") || "未列教师",
    credit: baseOffer.credit,
    block: baseOffer.block,
    category: baseOffer.category,
    exam: baseOffer.exam,
    option: opts.length > 1 ? `${opts.length} 个项目/班` : optionLabel(baseOffer, allRows),
    online,
    webType: webTypeFor(isExt, isMooc, online),
    sessions: allRows.map(sessionParts),
    place: [campus.join("/"), places.join("、")].filter(Boolean).join(" · "),
    classText: classTexts.join("；"),
    classScoped: false,
    pending: false,
    selected: buildSelectedIdSet(dataset, state).has(id),
  };
};

const sumSelectedOnlineCredits = (
  dataset: IndexedDataset,
  state: UserState,
  matchCode: (code: string | undefined) => boolean
) => {
  const seen = new Set<string>();
  let total = 0;

  for (const o of selectedOfferings(dataset, state)) {
    if (!matchCode(o.code)) {
      continue;
    }

    const id = courseIdentity(o);

    if (seen.has(id)) {
      continue;
    }

    seen.add(id);
    total += o.credit;
  }

  for (const g of selectedGeneral(dataset, state)) {
    if (!matchCode(g.code)) {
      continue;
    }

    const id = courseIdentity(g);

    if (seen.has(id)) {
      continue;
    }

    seen.add(id);
    total += g.credit;
  }

  return total;
};

/** 计算已选的 16 开头外校网络通识课总学分（毕业学分不设上限，四年最高 2 学分计入加权） */
export const selectedExternalOnlineCredits = (dataset: IndexedDataset, state: UserState) =>
  sumSelectedOnlineCredits(dataset, state, isExternalOnlineCode);

/** 计算已选的 15 开头校级慕课总学分（毕业学分不设上限，四年最高 5 学分计课程加权、3 学分计推免加权） */
export const selectedSchoolMoocCredits = (dataset: IndexedDataset, state: UserState) =>
  sumSelectedOnlineCredits(dataset, state, isSchoolMoocCode);

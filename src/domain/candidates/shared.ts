import {
  isExternalOnlineCode,
  isOnlineRows,
  isSchoolMoocCode,
  optionLabel,
  rowOptionLabel,
} from "../classification";
import { compactCandidateRows, courseIdentity, sessionParts } from "../courseMeta";
import { uniq } from "../format";
import { adminPresetCourseIds, EMPTY_FILTERS, offerAllowedForActiveClass } from "../selector";
import type {
  CandidateItem,
  CourseOffering,
  IndexedDataset,
  IndexedScheduleRow,
  UserState,
} from "../types";

export type WorkflowTab = "locked" | "round1" | "round2" | "online" | "retake";

export const directSelectCandidate = (item: CandidateItem) =>
  item.kind === "course" &&
  item.online &&
  !item.sessions.some((s) => s.weekday > 0 && s.start > 0 && s.end > 0);

export const ZH_COLLATOR = new Intl.Collator("zh-Hans-CN");

export const webTypeFor = (isExt: boolean, isMooc: boolean, online: boolean) => {
  if (isExt) {
    return "校外网课" as const;
  }

  if (isMooc || online) {
    return "校内网课" as const;
  }

  return "" as const;
};

/** 判断某门已选课程是否属于重修/跨年级选课（不在本班正常作用域内） */
export const isCrossScopeSelectedOffering = (
  dataset: IndexedDataset,
  state: UserState,
  offer: CourseOffering
) => {
  if (state.lockedKeys.includes(offer.offerKey)) {
    return false;
  }

  const presetIds = adminPresetCourseIds(dataset, state);

  return !offerAllowedForActiveClass(dataset, offer, state, EMPTY_FILTERS, presetIds);
};

export interface GroupedCourse {
  base: CourseOffering;
  rows: IndexedScheduleRow[];
  overflowRowIds?: Set<string>;
  teachers: string[];
  keys: string[];
}

export const buildSelectedIdSet = (dataset: IndexedDataset, state: UserState) => {
  const ids = new Set<string>();

  for (const k of state.selectedKeys) {
    const o = dataset.offerMap.get(k);

    if (o) {
      ids.add(courseIdentity(o));
    }
  }

  return ids;
};

export const toCandidateItem = (
  group: GroupedCourse,
  selectedIds: ReadonlySet<string>,
  options: {
    optionSuffix: string;
    onlineOverride?: boolean;
    classScoped?: boolean;
    pendingIds?: ReadonlySet<string>;
  }
) => {
  const offer = group.base;
  const rows = compactCandidateRows(group.rows);
  const campus = uniq(rows.map((r) => r.campus));
  const places = uniq(rows.map((r) => r.place)).slice(0, 3);
  const isExt = isExternalOnlineCode(offer.code);
  const isMooc = isSchoolMoocCode(offer.code);

  const online = options.onlineOverride ?? (isExt || isMooc || isOnlineRows(rows));

  const opts = uniq(rows.map((r) => rowOptionLabel(r)));
  const id = courseIdentity(offer);

  return {
    kind: "course" as const,
    key: offer.offerKey,
    code: offer.code,
    name: offer.name,
    teacher: uniq(group.teachers).join("、") || "未列教师",
    credit: offer.credit,
    block: offer.block,
    category: offer.category,
    exam: offer.exam,
    option: opts.length > 1 ? `${opts.length} 个${options.optionSuffix}` : optionLabel(offer, rows),
    online,
    webType: webTypeFor(isExt, isMooc, online),
    sessions: rows.map((r) => {
      const part = sessionParts(r);

      return group.overflowRowIds?.has(String(r.id)) === true
        ? { ...part, isOverflow: true }
        : part;
    }),
    place: [campus.join("/"), places.join("、")].filter(Boolean).join(" · "),
    classText: uniq(rows.map((r) => r.classText)).join("；"),
    classScoped: options.classScoped ?? false,
    pending: options.pendingIds !== undefined && options.pendingIds.has(id),
    selected: selectedIds.has(id),
  };
};

import {
  blockTitle,
  examLabel,
  isExternalOnlineCode,
  isOnlineRows,
  isSchoolMoocCode,
  rowBlock,
  rowOptionLabel,
} from "@/domain/classification";
import { compactRows, formatPeriod } from "@/domain/courseMeta";
import { fmtCredit } from "@/domain/format";
import { formatCourseCode } from "@/domain/selectionSummary";
import { findScheduleRowById } from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { CourseOffering, IndexedDataset, IndexedScheduleRow } from "@/domain/types";

export type DetailOpenSource =
  | "single_row"
  | "multi_row_picked_info"
  | "multi_row_single_teacher_info"
  | "admin_row"
  | "admin_row_info"
  | "bucket_card_info"
  | "flat_card_info"
  | "teacher_panel_info"
  | "timetable_block";

export type DetailDrawerState =
  | { readonly kind: "closed" }
  | {
      readonly kind: "row";
      readonly rowId: string | number;
      readonly source?: DetailOpenSource;
    }
  | {
      readonly kind: "offer";
      readonly offerKey: string;
      readonly allowCrossScope?: boolean;
      readonly source?: DetailOpenSource;
    }
  | {
      readonly kind: "offers";
      readonly offerKeys: readonly string[];
      readonly source?: DetailOpenSource;
    }
  | {
      readonly kind: "general";
      readonly key: string;
      readonly source?: DetailOpenSource;
    };

export const buildDetailDrawerSignature = (drawer: DetailDrawerState): string => {
  if (drawer.kind === "closed") {
    return "";
  }

  if (drawer.kind === "row") {
    return `row:${String(drawer.rowId)}`;
  }

  if (drawer.kind === "offer") {
    return `offer:${drawer.offerKey}`;
  }

  if (drawer.kind === "offers") {
    return `offers:${drawer.offerKeys.join(",")}`;
  }

  return `general:${drawer.key}`;
};

interface DetailSlotEntry {
  readonly offerKey: string;
  readonly codeStr: string;
  readonly rawCode: string;
  readonly timeText: string;
  readonly placeText: string;
}

export interface DetailSheetViewModel {
  readonly title: string;
  readonly courseName: string;
  readonly subtitle: string;
  readonly codeStr: string;
  readonly rawCode: string;
  readonly teacher: string;
  readonly exam: string;
  readonly timeText: string;
  readonly weeksText: string;
  readonly placeText: string;
  readonly blockText: string;
  readonly slotEntries?: readonly DetailSlotEntry[];
}

const joinUnique = (values: readonly string[]) => [...new Set(values.filter(Boolean))];

const formatOfferTimeText = (timedLabels: readonly string[], online: boolean) => {
  if (timedLabels.length > 0) {
    return timedLabels.join(" / ");
  }

  return online ? "线上" : "—";
};

const formatOfferPlaceText = (placesList: readonly string[], online: boolean) => {
  if (placesList.length > 0) {
    return placesList.join(" / ");
  }

  return online ? "线上" : "—";
};

const resolveOfferViewModel = (
  offer: CourseOffering,
  fallbackRow?: IndexedScheduleRow
): DetailSheetViewModel => {
  const rows = compactRows(offer.rows);
  const firstRow: IndexedScheduleRow | undefined = fallbackRow ?? rows.at(0);
  const opt = firstRow === undefined ? "" : rowOptionLabel(firstRow);
  const online =
    isOnlineRows(offer.rows) ||
    isSchoolMoocCode(offer.code) ||
    isExternalOnlineCode(offer.code) ||
    offer.code.trim() === SEMESTER_CONFIG.freshman.nationalSecurityOnlineCode;

  const exam = examLabel({
    exam: offer.exam || (firstRow?.exam ?? ""),
    category: offer.category,
    online,
  });

  const codeStr = formatCourseCode(offer.code, (firstRow?.classCode ?? "").trim());

  const timedLabels = joinUnique(
    rows.flatMap((r) => (r.weekday > 0 && r.start > 0 ? [formatPeriod(r)] : []))
  );

  const weeksList = joinUnique(rows.map((r) => r.weeksRaw));
  const weeksText = weeksList.length > 0 ? `${weeksList.join(" / ")}周` : "未标明";

  const placesList = joinUnique(rows.map((r) => [r.campus, r.place].filter(Boolean).join(" · ")));

  return {
    title: opt ? `${offer.name} · ${opt}` : offer.name,
    courseName: offer.name,
    subtitle: `${offer.teacher || "—"} · ${fmtCredit(offer.credit)}学分`,
    codeStr,
    rawCode: offer.code,
    teacher: offer.teacher || "—",
    exam: exam || "未标明",
    timeText: formatOfferTimeText(timedLabels, online),
    weeksText,
    placeText: formatOfferPlaceText(placesList, online),
    blockText: blockTitle(firstRow === undefined ? offer.block : rowBlock(firstRow)),
  };
};

const resolveGeneralViewModel = (
  key: string,
  dataset: IndexedDataset
): DetailSheetViewModel | null => {
  const general = dataset.general.find((g) => g.gid === key);

  if (!general) {
    return null;
  }

  const exam = examLabel({
    exam: "",
    category: general.block,
    online: general.online,
  });

  return {
    title: general.name,
    courseName: general.name,
    subtitle: `${general.owner || "—"} · ${fmtCredit(general.credit)}学分`,
    codeStr: general.code,
    rawCode: general.code,
    teacher: general.owner || "—",
    exam: exam || "未标明",
    timeText: general.online ? "线上" : "—",
    weeksText: "—",
    placeText: general.online ? "线上" : "—",
    blockText: blockTitle(general.block),
  };
};

const resolveRowViewModel = (
  rowId: string | number,
  dataset: IndexedDataset
): DetailSheetViewModel | null => {
  const row = findScheduleRowById(dataset, rowId);

  if (!row) {
    return null;
  }

  const fullOffer = dataset.offerMap.get(row.offerKey);

  if (fullOffer) {
    return resolveOfferViewModel(fullOffer, row);
  }

  const opt = rowOptionLabel(row);
  const online = isOnlineRows([row]);
  const exam = examLabel({
    exam: row.exam ?? "",
    category: row.category,
    online,
  });

  return {
    title: opt ? `${row.name} · ${opt}` : row.name,
    courseName: row.name,
    subtitle: `${row.teacher || "—"} · ${fmtCredit(row.credit)}学分`,
    codeStr: formatCourseCode(row.code, (row.classCode ?? "").trim()),
    rawCode: row.code,
    teacher: row.teacher || "—",
    exam: exam || "未标明",
    timeText: row.weekday > 0 && row.start > 0 ? formatPeriod(row) : "—",
    weeksText: row.weeksRaw ? `${row.weeksRaw}周` : "未标明",
    placeText: [row.campus, row.place].filter(Boolean).join(" · ") || "—",
    blockText: blockTitle(rowBlock(row)),
  };
};

const resolveOffersBucketViewModel = (
  offerKeys: readonly string[],
  dataset: IndexedDataset
): DetailSheetViewModel | null => {
  const offers: CourseOffering[] = [];

  for (const key of offerKeys) {
    const found = dataset.offerMap.get(key);

    if (found !== undefined) {
      offers.push(found);
    }
  }

  const [firstOffer] = offers;

  if (firstOffer === undefined) {
    return null;
  }

  if (offers.length === 1) {
    return resolveOfferViewModel(firstOffer);
  }

  const base = resolveOfferViewModel(firstOffer);
  const allRows = offers.flatMap((o) => compactRows(o.rows));
  const weeksList = joinUnique(allRows.map((r) => r.weeksRaw));
  const slotEntries: DetailSlotEntry[] = offers.map((offer) => {
    const singleVm = resolveOfferViewModel(offer);

    return {
      offerKey: offer.offerKey,
      codeStr: singleVm.codeStr,
      rawCode: singleVm.rawCode,
      timeText: singleVm.timeText,
      placeText: singleVm.placeText,
    };
  });

  return {
    ...base,
    subtitle: `${base.subtitle} · ${offers.length}个班次`,
    weeksText: weeksList.length > 0 ? `${weeksList.join(" / ")}周` : base.weeksText,
    slotEntries,
  };
};

const POSITIVE_TAGS = new Set(["推荐", "首选"]);

const DANGER_TAGS = new Set([
  "避雷",
  "慎选",
  "给分偏低",
  "会挂人",
  "不捞人",
  "考勤严",
  "要求严",
  "考核严",
  "任务多",
  "高频提问",
  "不划重点",
  "讲课难懂",
  "易拖堂",
  "难联系",
]);

export type ReviewTagTone = "brand" | "danger" | "neutral";

export const getReviewTagTone = (tag: string): ReviewTagTone => {
  const clean = tag.trim();

  if (POSITIVE_TAGS.has(clean)) {
    return "brand";
  }

  if (DANGER_TAGS.has(clean)) {
    return "danger";
  }

  return "neutral";
};

export const resolveDetailSheetViewModel = (
  drawer: DetailDrawerState,
  dataset: IndexedDataset
): DetailSheetViewModel | null => {
  if (drawer.kind === "closed") {
    return null;
  }

  if (drawer.kind === "general") {
    return resolveGeneralViewModel(drawer.key, dataset);
  }

  if (drawer.kind === "offers") {
    return resolveOffersBucketViewModel(drawer.offerKeys, dataset);
  }

  if (drawer.kind === "offer") {
    const offer = dataset.offerMap.get(drawer.offerKey);

    if (!offer) {
      return null;
    }

    return resolveOfferViewModel(offer);
  }

  return resolveRowViewModel(drawer.rowId, dataset);
};

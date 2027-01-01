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
import type { CourseOffering, IndexedDataset, IndexedScheduleRow, UserState } from "@/domain/types";

export type DetailDrawerState =
  | { readonly kind: "closed" }
  | { readonly kind: "row"; readonly rowId: string | number }
  | {
      readonly kind: "offer";
      readonly offerKey: string;
      readonly allowCrossScope?: boolean;
    }
  | { readonly kind: "general"; readonly key: string };

type DetailSheetAction =
  | { readonly kind: "locked" }
  | { readonly kind: "selected_row"; readonly rowId: string | number }
  | { readonly kind: "selected_offer"; readonly offerKey: string }
  | {
      readonly kind: "unselected_offer";
      readonly offerKey: string;
      readonly rowId?: string | number;
      readonly allowCrossScope?: boolean;
    }
  | { readonly kind: "selected_general"; readonly key: string }
  | { readonly kind: "unselected_general"; readonly key: string };

export interface DetailSheetViewModel {
  readonly title: string;
  readonly subtitle: string;
  readonly codeStr: string;
  readonly rawCode: string;
  readonly teacher: string;
  readonly exam: string;
  readonly timeText: string;
  readonly weeksText: string;
  readonly placeText: string;
  readonly blockText: string;
  readonly action: DetailSheetAction;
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
  state: UserState,
  action: DetailSheetAction,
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

  const isLocked = state.lockedKeys.includes(offer.offerKey);

  return {
    title: opt ? `${offer.name} · ${opt}` : offer.name,
    subtitle: `${offer.teacher || "—"} · ${fmtCredit(offer.credit)}学分`,
    codeStr,
    rawCode: offer.code,
    teacher: offer.teacher || "—",
    exam: exam || "未标明",
    timeText: formatOfferTimeText(timedLabels, online),
    weeksText,
    placeText: formatOfferPlaceText(placesList, online),
    blockText: blockTitle(firstRow === undefined ? offer.block : rowBlock(firstRow)),
    action: isLocked ? { kind: "locked" } : action,
  };
};

const resolveGeneralViewModel = (
  key: string,
  dataset: IndexedDataset,
  state: UserState
): DetailSheetViewModel | null => {
  const general = dataset.general.find((g) => g.gid === key);

  if (!general) {
    return null;
  }

  const isSelected = state.selectedMooc.includes(general.gid);
  const exam = examLabel({
    exam: "",
    category: general.block,
    online: general.online,
  });

  return {
    title: general.name,
    subtitle: `${general.owner || "—"} · ${fmtCredit(general.credit)}学分`,
    codeStr: general.code,
    rawCode: general.code,
    teacher: general.owner || "—",
    exam: exam || "未标明",
    timeText: general.online ? "线上" : "—",
    weeksText: "—",
    placeText: general.online ? "线上" : "—",
    blockText: blockTitle(general.block),
    action: isSelected
      ? { kind: "selected_general", key: general.gid }
      : { kind: "unselected_general", key: general.gid },
  };
};

const resolveRowViewModel = (
  rowId: string | number,
  dataset: IndexedDataset,
  state: UserState
): DetailSheetViewModel | null => {
  const row = findScheduleRowById(dataset, rowId);

  if (!row) {
    return null;
  }

  const isSelected = state.selectedKeys.includes(row.offerKey);
  const fullOffer = dataset.offerMap.get(row.offerKey);
  const action: DetailSheetAction = isSelected
    ? { kind: "selected_row", rowId: row.id }
    : {
        kind: "unselected_offer",
        offerKey: row.offerKey,
        rowId: row.id,
      };

  if (fullOffer) {
    return resolveOfferViewModel(fullOffer, state, action, row);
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
    subtitle: `${row.teacher || "—"} · ${fmtCredit(row.credit)}学分`,
    codeStr: formatCourseCode(row.code, (row.classCode ?? "").trim()),
    rawCode: row.code,
    teacher: row.teacher || "—",
    exam: exam || "未标明",
    timeText: row.weekday > 0 && row.start > 0 ? formatPeriod(row) : "—",
    weeksText: row.weeksRaw ? `${row.weeksRaw}周` : "未标明",
    placeText: [row.campus, row.place].filter(Boolean).join(" · ") || "—",
    blockText: blockTitle(rowBlock(row)),
    action: state.lockedKeys.includes(row.offerKey) ? { kind: "locked" } : action,
  };
};

export const resolveDetailSheetViewModel = (
  drawer: DetailDrawerState,
  dataset: IndexedDataset,
  state: UserState
): DetailSheetViewModel | null => {
  if (drawer.kind === "closed") {
    return null;
  }

  if (drawer.kind === "general") {
    return resolveGeneralViewModel(drawer.key, dataset, state);
  }

  if (drawer.kind === "offer") {
    const offer = dataset.offerMap.get(drawer.offerKey);

    if (!offer) {
      return null;
    }

    const isSelected = state.selectedKeys.includes(offer.offerKey);
    const action: DetailSheetAction = isSelected
      ? { kind: "selected_offer", offerKey: offer.offerKey }
      : {
          kind: "unselected_offer",
          offerKey: offer.offerKey,
          rowId: offer.rows[0]?.id,
          allowCrossScope: drawer.allowCrossScope,
        };

    return resolveOfferViewModel(offer, state, action);
  }

  return resolveRowViewModel(drawer.rowId, dataset, state);
};

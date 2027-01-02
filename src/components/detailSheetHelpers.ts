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

const NEUTRAL_SAFE_TAG_RE =
  /^(?:不严|不严格|不算严|不怎么严|抓得不严|温和不严|随堂考不严|课堂不严|不卡分|不卡考勤|不压分|不挂人|不挂科|不易挂科|挂科少|挂科率低|不点名|不点名提问|不点人|不点人回答|不签到|不抓考勤|不查考勤|不常点名|不太点名|不提问|不怎么提问|上课不提问|提问不多|较少提问|较少点人|少点人提问|偶尔提问|偶有提问|偶有点名|偶尔点名|偶尔点名提问|很少提问|少点名|点名少|考勤不严|管理不严|要求不严|要求不多|监考不严|考试不严|平时不严|上课不严|作业少|作业不算多|作业较少|作业简单|无作业|基本无作业|无大作业|无pre无作业|偶有作业|事少|事情少|事情不多|平时事少|难度不高|好请假|请假宽松|雷人语录|冷幽默|提问加分|发言加分)$/u;

const POSITIVE_TAG_RE = /^(?:推荐|首选|力荐|强推)$/u;

const DANGER_TAG_RE =
  /慎选|避雷|不推荐|劝退|负评|负面|偏负|差评|脾气较?差|口碑差|别选|快跑|难评|极差|很差|难过|难修|难拿高分|挂科率?高|会挂人|挂科争议|有挂科反馈|逃课挂科|不捞人|一般不捞|捞人少|难捞|压分|扣分|不给补签|不让补考|给分(?:偏?低|不高|一般偏低|不理想|偏?严|严格|差)|分不高|考勤(?:较?严|严格)|看重考勤|重考勤|考勤查书|签到签退|喜欢点名|随机点名|管得(?:较?严|严)|管理(?:较?严|严|严格)|要求(?:较?严|严|严格|高|多变|较多|繁多)|较严格|纪律严|学术严格|技术严格|认真严格|较严厉|较严肃|有点严|略严格|平时(?:略?严|严格)|课堂(?:偏?严|较?严|严|严格)|上课(?:略?严|较?严|严|严格)|考核(?:偏?严|较?严|严|严格)|考试(?:偏?严|较?严|严|严格)|期中严|监考严|改卷严|查重严|严查AI|忌用AI|禁玩手机|禁用手机|忌玩手机|不给玩手机|不让玩手机|收手机|禁坐后排|早读打卡|高频提问|常提问|爱提问|上课常提问|课堂爱提问|课堂提问|提问多|课上提问|课前提问|随机提问|按序提问|抽人提问|课堂抽问|课堂点人|课上点人|爱点名提问|常点人提问|后期点名提问|人少会点人|任务(?:多|较?多|偏多|重|较重|繁重)|作业(?:多|较?多|偏多|繁琐|难|较难|严|查重严)|小组作业多|必修作业多|每次课有作业|每周作业|常查作业|事多|平时事多|事情较多|压力大|压力较大|强度大|强度高|上课较累|每次演讲|脱稿演讲|四次演讲|不划重点|不画重点|不给重点|重点范围广|题量大|考题偏难|易拖堂|会拖堂|爱拖堂|经常拖堂|讲课难懂|课堂(?:较?难懂)|有口音难懂|讲课偏枯燥|需自学|靠自学|期末靠自学|靠网课自学|偏自学|较难联系/u;

export type ReviewTagTone = "brand" | "danger" | "neutral";

export const getReviewTagTone = (tag: string): ReviewTagTone => {
  const clean = tag.trim();

  if (POSITIVE_TAG_RE.test(clean)) {
    return "brand";
  }

  if (NEUTRAL_SAFE_TAG_RE.test(clean)) {
    return "neutral";
  }

  if (DANGER_TAG_RE.test(clean)) {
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

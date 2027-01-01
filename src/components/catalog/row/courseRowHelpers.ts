import type { WorkflowTab } from "@/domain/candidates";
import type { externalPlatformOf } from "@/domain/classification";
import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";
import type { CandidateItem } from "@/domain/types";

import type { DetailDrawerState } from "../../DetailSheet";
import { compactPeriodText } from "../catalogHelpers";
import type { BackupPickingContext, GroupedOfferRow, TimetablePreview } from "../catalogHelpers";
import type { useCardMarks } from "../useCardMarks";

export interface CourseRowProps {
  item: CandidateItem;
  visibleGroups: GroupedOfferRow[];
  activeTab: WorkflowTab;
  allowCrossScope: boolean;
  lockedSet: ReadonlySet<string>;
  selectedKeySet: ReadonlySet<string>;
  selectedMoocSet: ReadonlySet<string>;
  dupEquivalent: string | null;
  isDupOnlineName: boolean;
  remainingCredits: number;
  backupMode: BackupPickingContext | null;
  isExpanded: boolean;
  focusedTeacherKey: string | null;
  sportFilter: string;
  teacherDayFilter: number;
  cardMarks: ReturnType<typeof useCardMarks>;
  onToggleExpand: (rowIdKey: string) => void;
  onSetFocusedTeacherKey: (key: string | null) => void;
  onSetSportFilter: (sport: string) => void;
  onSetTeacherDayFilter: (day: number) => void;
  onSelectKey: (offerKey: string, rowId?: string | number, allowCrossScope?: boolean) => void;
  onAddKey: (offerKey: string, allowCrossScope?: boolean) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onSelectAdminPartner: (offerKey: string, rowId?: string | number) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
  onOpenDrawer: (drawer: DetailDrawerState) => void;
}

export interface SharedRowMeta {
  allowCross: boolean;
  isDirect: boolean;
  isDirectSelected: boolean;
  isGeneralAdded: boolean;
  alreadySelected: boolean;
  exam: string;
  isExt: boolean;
  isMooc: boolean;
  isFreshmanGuoan: boolean;
  isOfflineExamRisk: boolean;
  extPlatform: ReturnType<typeof externalPlatformOf>;
  displayName: string;
  moduleShort: string;
  exceedsCap: boolean;
}

const SHORT_PLACE_SUFFIX_RE = /[（(]\d+[)）]\s*$/u;

export const extPlatformLabel = (platform: ReturnType<typeof externalPlatformOf>) => {
  if (platform === "erya") {
    return "尔雅";
  }

  if (platform === "zhihuishu") {
    return "智慧树";
  }

  return "外校";
};

export const buildPlaceInfo = (single: GroupedOfferRow | undefined) => {
  if (single === undefined) {
    return { placeTooltip: "", shortPlace: "" };
  }

  const fullPlaces = new Set<string>();
  const shortPlaces = new Set<string>();

  for (const session of single.sessions) {
    if (session.place !== "") {
      fullPlaces.add(session.place);
    }

    const cleaned = session.place.replace(SHORT_PLACE_SUFFIX_RE, "").trim();

    if (cleaned !== "") {
      shortPlaces.add(cleaned);
    }
  }

  return {
    placeTooltip: [...fullPlaces].join("；"),
    shortPlace: [...shortPlaces].join(" / "),
  };
};

export const getSingleTeacherText = (
  single: GroupedOfferRow | undefined,
  fallbackTeacher: string
) => {
  if (single === undefined) {
    return fallbackTeacher;
  }

  return single.option === "" ? single.teacher : `${single.teacher} · ${single.option}`;
};

export const getSingleTimeText = (
  single: GroupedOfferRow | undefined,
  isExt: boolean,
  isMooc: boolean
) => {
  if (single !== undefined && single.sessions.some((s) => s.weekday > 0)) {
    return compactPeriodText(single.sessions);
  }

  if (isExt) {
    return "外校网课";
  }

  return isMooc ? "校级慕课" : "线上";
};

export const getSingleRowBgClass = (
  isBackedUp: boolean,
  alreadySelected: boolean,
  dupEquivalent: string | null,
  hasConflict: boolean
) => {
  if (isBackedUp) {
    return "bg-amber-50/75";
  }

  if (alreadySelected) {
    return "bg-brand-soft/45";
  }

  if (dupEquivalent !== null || hasConflict) {
    return "bg-danger-soft/15 hover:bg-danger-soft/25";
  }

  return "hover:bg-subtle/60";
};

export const getBackupButtonClass = (isBlocked: boolean, isBackedUp: boolean) => {
  if (isBlocked) {
    return "border-line bg-subtle text-muted/60 cursor-not-allowed";
  }

  if (isBackedUp) {
    return "cursor-pointer border-amber-500 bg-amber-500 text-white hover:bg-amber-600";
  }

  return "bg-surface cursor-pointer border-amber-400/80 text-amber-800 hover:border-amber-500 hover:bg-amber-50";
};

export const getBackupButtonTitle = (
  isBackedUp: boolean,
  hasConflict: boolean,
  isFull: boolean,
  single: GroupedOfferRow | undefined
) => {
  if (isBackedUp) {
    return "";
  }

  if (hasConflict) {
    return `与课表内其他主选课冲突：${single?.conflicts.join("、")}`;
  }

  if (isFull) {
    return `每门课最多设 ${MAX_BACKUPS_PER_COURSE} 个备选`;
  }

  return "";
};

export const getBackupButtonLabel = (isBackedUp: boolean, isFull: boolean) => {
  if (isBackedUp) {
    return "已备选";
  }

  return isFull ? `已满${MAX_BACKUPS_PER_COURSE}` : "设备选";
};

export const getSelectButtonClass = (
  isOverflow: boolean,
  alreadySelected: boolean,
  hasWarning: boolean
) => {
  if (isOverflow) {
    if (alreadySelected) {
      return "border-orange-500 bg-orange-500 text-white hover:bg-orange-600";
    }

    if (hasWarning) {
      return "border-danger-border text-danger hover:bg-danger-soft bg-orange-50/60";
    }

    return "border-orange-400 bg-orange-50 text-orange-800 hover:border-orange-500 hover:bg-orange-100";
  }

  if (alreadySelected) {
    return "border-brand bg-brand hover:bg-brand-hover text-white";
  }

  if (hasWarning) {
    return "border-danger-border bg-surface text-danger hover:bg-danger-soft";
  }

  return "border-line-strong bg-surface text-ink hover:border-brand hover:text-brand";
};

export const getSelectButtonLabel = (isOverflow: boolean, alreadySelected: boolean) => {
  if (isOverflow) {
    return alreadySelected ? "已捡漏" : "捡漏";
  }

  return alreadySelected ? "已选" : "选课";
};

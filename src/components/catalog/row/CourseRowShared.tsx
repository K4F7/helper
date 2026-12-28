import type { WorkflowTab } from "@/domain/candidates";
import type { externalPlatformOf } from "@/domain/classification";
import { SCHOOL_MOOC_OFFLINE_EXAM_CREDIT } from "@/domain/constants";
import { fmtCredit } from "@/domain/format";
import type { CandidateItem } from "@/domain/types";

import { QuickTip } from "../../ui/tooltip";
import { ROW_ACTION_BTN, renderExamTag } from "../catalogHelpers";
import type { BackupPickingContext, GroupedOfferRow } from "../catalogHelpers";
import {
  extPlatformLabel,
  getBackupButtonClass,
  getBackupButtonLabel,
  getBackupButtonTitle,
  getSelectButtonClass,
  getSelectButtonLabel,
} from "./courseRowHelpers";

interface DupBadgeProps {
  dupEquivalent: string | null;
  isFreshmanGuoan: boolean;
}

export const DupBadge = ({ dupEquivalent, isFreshmanGuoan }: DupBadgeProps) => {
  if (dupEquivalent === null) {
    return null;
  }

  if (isFreshmanGuoan) {
    return (
      <QuickTip content={`与已选《${dupEquivalent}》二选一，点选后将自动替换`}>
        <span className="text-brand text-[11px] font-medium">二选一</span>
      </QuickTip>
    );
  }

  return (
    <QuickTip content={`与已选《${dupEquivalent}》互斥，不可重复选修`}>
      <span className="text-danger text-[11px] font-semibold">重复课</span>
    </QuickTip>
  );
};

interface CourseBadgesProps {
  item: CandidateItem;
  displayName: string;
  moduleShort: string;
  isOfflineExamRisk: boolean;
  exam: string;
  isMooc: boolean;
  isExt: boolean;
  extPlatform: ReturnType<typeof externalPlatformOf>;
  showOnlineOriginBadge: boolean;
}

export const CourseBadges = ({
  item,
  displayName,
  moduleShort,
  isOfflineExamRisk,
  exam,
  isMooc,
  isExt,
  extPlatform,
  showOnlineOriginBadge,
}: CourseBadgesProps) => (
  <>
    <span className="text-ink truncate text-[13px] font-semibold" title={item.name}>
      {displayName}
    </span>
    {moduleShort === "" ? null : (
      <span className="bg-subtle text-muted shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium">
        {moduleShort}
      </span>
    )}
    {showOnlineOriginBadge && isMooc ? (
      <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
        校级
      </span>
    ) : null}
    {showOnlineOriginBadge && !isMooc && isExt ? (
      <span className="bg-warn-soft text-warn shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
        {extPlatformLabel(extPlatform)}
      </span>
    ) : null}
    <span className="text-muted shrink-0 text-[11px] tabular-nums">{fmtCredit(item.credit)}分</span>
    {isOfflineExamRisk ? (
      <QuickTip content={`${SCHOOL_MOOC_OFFLINE_EXAM_CREDIT} 学分及以上校级慕课通常需线下期末考`}>
        <span className="bg-warn-soft text-warn shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold">
          常线下考
        </span>
      </QuickTip>
    ) : null}
    {renderExamTag(exam)}
  </>
);

export const OverCapBadge = ({ exceedsCap }: { exceedsCap: boolean }) =>
  exceedsCap ? (
    <QuickTip content="选修此课将超过本学期可修学分上限">
      <span className="text-danger text-[11px] font-medium whitespace-nowrap">超可修学分上限</span>
    </QuickTip>
  ) : null;

interface SingleTimeCellProps {
  activeTab: WorkflowTab;
  extPlatform: ReturnType<typeof externalPlatformOf>;
  isExt: boolean;
  isMooc: boolean;
  shortPlace: string;
  placeTooltip: string;
  timeText: string;
}

export const SingleTimeCell = ({
  activeTab,
  extPlatform,
  isExt,
  isMooc,
  shortPlace,
  placeTooltip,
  timeText,
}: SingleTimeCellProps) => {
  if (activeTab === "online") {
    if (extPlatform === "erya") {
      return (
        <span className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          尔雅
        </span>
      );
    }

    if (extPlatform === "zhihuishu") {
      return (
        <span className="bg-warn-soft text-warn inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
          智慧树
        </span>
      );
    }

    if (isExt) {
      return (
        <span className="bg-warn-soft text-warn inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
          外校网课
        </span>
      );
    }

    if (isMooc) {
      return (
        <span className="bg-brand-soft text-brand inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold">
          校级慕课
        </span>
      );
    }

    return <span className="text-muted">线上</span>;
  }

  if (shortPlace !== "") {
    return (
      <QuickTip content={placeTooltip === "" ? shortPlace : placeTooltip}>
        <div className="min-w-0">
          <div className="text-brand truncate">{timeText}</div>
          <div className="text-muted truncate text-[10px]">{shortPlace}</div>
        </div>
      </QuickTip>
    );
  }

  return <span className="text-brand">{timeText}</span>;
};

interface SingleActionButtonProps {
  isLocked: boolean;
  backupMode: BackupPickingContext | null;
  isBackupPrimarySelf: boolean;
  isBackedUp: boolean;
  alreadySelected: boolean;
  hasConflict: boolean;
  dupEquivalent: string | null;
  single: GroupedOfferRow | undefined;
  onSelect: () => void;
  onToggleBackup: () => void;
}

export const SingleActionButton = ({
  isLocked,
  backupMode,
  isBackupPrimarySelf,
  isBackedUp,
  alreadySelected,
  hasConflict,
  dupEquivalent,
  single,
  onSelect,
  onToggleBackup,
}: SingleActionButtonProps) => {
  if (isLocked) {
    return (
      <span className={`${ROW_ACTION_BTN} border-line bg-subtle text-muted font-medium`}>
        已预选
      </span>
    );
  }

  if (backupMode !== null) {
    if (isBackupPrimarySelf) {
      return (
        <span
          className={`${ROW_ACTION_BTN} border-brand-border bg-brand-soft text-brand font-medium`}
        >
          当前主选
        </span>
      );
    }

    if (alreadySelected) {
      return (
        <span
          title="已在当前主课表中"
          className={`${ROW_ACTION_BTN} border-line bg-subtle text-muted font-medium`}
        >
          已选
        </span>
      );
    }

    const isBlocked = !isBackedUp && (backupMode.isFull || hasConflict);

    const backupTitle = getBackupButtonTitle(isBackedUp, hasConflict, backupMode.isFull, single);

    return (
      <button
        type="button"
        disabled={isBlocked}
        title={backupTitle === "" ? undefined : backupTitle}
        onClick={onToggleBackup}
        className={`${ROW_ACTION_BTN} ${getBackupButtonClass(isBlocked, isBackedUp)}`}
      >
        {getBackupButtonLabel(isBackedUp, backupMode.isFull)}
      </button>
    );
  }

  const isOverflow = single?.isOverflow === true;

  return (
    <button
      type="button"
      title={isOverflow ? "外班班次：第一轮不对本班开放，需第二轮选课有余位时捡漏" : undefined}
      onClick={onSelect}
      className={`${ROW_ACTION_BTN} cursor-pointer ${getSelectButtonClass(
        isOverflow,
        alreadySelected,
        dupEquivalent !== null || hasConflict
      )}`}
    >
      {getSelectButtonLabel(isOverflow, alreadySelected)}
    </button>
  );
};

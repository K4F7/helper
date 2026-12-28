import { directSelectCandidate } from "@/domain/candidates";
import {
  dimensionShortLabel,
  examLabel,
  externalPlatformOf,
  isExternalOnlineCode,
  isFreshmanNationalSecurityCode,
  isSchoolMoocCode,
  stripOnlinePlatformSuffix,
} from "@/domain/classification";
import { SCHOOL_MOOC_OFFLINE_EXAM_CREDIT } from "@/domain/constants";

import type { CourseRowProps, SharedRowMeta } from "./row/courseRowHelpers";
import { MultiOfferRow } from "./row/MultiOfferRow";
import { SingleCourseRow } from "./row/SingleCourseRow";

export const CourseRow = (props: CourseRowProps) => {
  const {
    item,
    visibleGroups,
    activeTab,
    allowCrossScope,
    selectedKeySet,
    selectedMoocSet,
    remainingCredits,
  } = props;

  const isDirect = directSelectCandidate(item);
  const isMooc = isSchoolMoocCode(item.code);
  const extPlatform = externalPlatformOf(item.code, item.name);
  const pickedGroup = visibleGroups.find((g) => selectedKeySet.has(g.offerKey));
  const isDirectSelected = isDirect && selectedKeySet.has(item.key);

  const isGeneralAdded = item.kind === "general" && selectedMoocSet.has(item.key);

  const alreadySelected = pickedGroup !== undefined || isDirectSelected || isGeneralAdded;

  const meta: SharedRowMeta = {
    allowCross: allowCrossScope || activeTab === "retake",
    isDirect,
    isDirectSelected,
    isGeneralAdded,
    alreadySelected,
    exam: examLabel(item),
    isExt: isExternalOnlineCode(item.code),
    isMooc,
    isFreshmanGuoan: isFreshmanNationalSecurityCode(item.code),
    isOfflineExamRisk: isMooc && item.credit >= SCHOOL_MOOC_OFFLINE_EXAM_CREDIT,
    extPlatform,
    displayName:
      activeTab === "online" && extPlatform !== null
        ? stripOnlinePlatformSuffix(item.name)
        : item.name,
    moduleShort: dimensionShortLabel(item.block),
    exceedsCap: !alreadySelected && item.credit > remainingCredits,
  };

  if (item.kind === "general" || isDirect || visibleGroups.length <= 1) {
    return <SingleCourseRow props={props} meta={meta} />;
  }

  return (
    <MultiOfferRow
      props={props}
      meta={meta}
      rowIdKey={`${item.kind}-${item.key}`}
      pickedGroup={pickedGroup}
    />
  );
};

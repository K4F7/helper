export {
  blockTitle,
  blockUsesClassScope,
  generalBlock,
  inferRowType,
  normalizeBlocks,
  rowBlock,
} from "./classification/blocks";
export type { BlockScopeMode } from "./classification/blocks";
export {
  dimensionShortLabel,
  ELECTIVE_DIMENSION_OPTIONS,
  externalPlatformOf,
  FRESHMAN_NATIONAL_SECURITY_CODES,
  FRESHMAN_PRESET_PE_CODE,
  GENERAL_MODULE_OPTIONS,
  isExternalOnlineCode,
  isFreshmanNationalSecurityCode,
  isFreshmanPresetPeCode,
  isSchoolMoocCode,
  ROUND1_DIMENSION_OPTIONS,
  stripOnlinePlatformSuffix,
} from "./classification/codes";
export type { ElectiveDimensionOption, ExternalOnlinePlatform } from "./classification/codes";
export {
  buildEquivalentDupMap,
  examLabel,
  optionLabel,
  rowOptionLabel,
} from "./classification/labels";
export {
  classTokenCount,
  hasTimedRows,
  isCrossMajorMinorRequiredRow,
  isMajorElectiveRow,
  isMinorCourseRow,
  isMinorTextRow,
  isOnlineRows,
  isOpenGeneralElectiveRow,
  isPeRow,
  isPhysicalCampusRow,
  isPublicForeignLangElectiveRow,
  isRequiredAutoCourse,
  isRequiredCourse,
  stripCourseTagFlags,
} from "./classification/rows";

import { norm, queryTokens } from "./format";
import type { ScheduleRow } from "./types";

export const PHANTOM_DASH_ZERO_CLASS_RE = /^(?<base>.+\d{2,4})[-－]0$/u;
export const PHANTOM_DASH_DIGIT_CLASS_RE = /^(?<base>.+\d{2,4})[-－]\d+$/u;

const LEAD_CLASS_META_RE =
  /^(?<grade>\d{2})(?<major>.+?)(?:[A-Z]+\d+班|\d+班)$/u;

const TRAIL_CLASS_META_RE =
  /^(?<major>.+?)(?<grade>\d{2})\d{1,2}(?:[-－]\d+)?$/u;

const CLASS_SPLIT_RE = /[,;\s，；、/]+/u;
const CLASS_TOKEN_SPLIT_RE = /[,，;；、\s]+/u;

export const splitClassTokens = (text: string | undefined) => {
  const raw = (text ?? "").trim();

  if (!raw) {
    return [];
  }

  return raw.split(CLASS_TOKEN_SPLIT_RE).filter(Boolean);
};

const extractTrimmedBase = (match: RegExpExecArray | null) => {
  const base = match?.groups?.base;

  return base === undefined || base === "" ? null : base.trim();
};

/** 提取排课表占位班号尾部误带的 `-0`（如 `会计学(国际会计)241-0` -> `会计学(国际会计)241`） */
export const phantomDashZeroBase = (className: string | undefined) => {
  const trimmed = (className ?? "").trim();

  return extractTrimmedBase(PHANTOM_DASH_ZERO_CLASS_RE.exec(trimmed));
};

/** 提取排课表占位班号尾部带 `-数字` 的基班名（如 `网络空间安全231-1` -> `网络空间安全231`） */
export const phantomDashDigitBase = (className: string | undefined) => {
  const trimmed = (className ?? "").trim();

  return extractTrimmedBase(PHANTOM_DASH_DIGIT_CLASS_RE.exec(trimmed));
};

const pruneActiveNonZeroCandidates = (
  schedule: readonly Pick<
    ScheduleRow,
    "adminClass" | "classText" | "category"
  >[],
  candidateBases: Map<string, string>,
  nonZeroCandidates: ReadonlySet<string>
) => {
  if (nonZeroCandidates.size === 0) {
    return;
  }

  const hasNonGeneral = new Set<string>();

  for (const row of schedule) {
    const cat = row.category;

    if (
      !cat.includes("必修") &&
      !cat.includes("选修") &&
      !cat.includes("限选") &&
      !cat.includes("产教融合")
    ) {
      continue;
    }

    const src =
      row.adminClass !== undefined && row.adminClass !== ""
        ? row.adminClass
        : row.classText;

    for (const tok of splitClassTokens(src)) {
      const key = norm(tok);

      if (nonZeroCandidates.has(key)) {
        hasNonGeneral.add(key);
      }
    }
  }

  for (const key of hasNonGeneral) {
    candidateBases.delete(key);
  }
};

/**
 * 动态识别占位班号映射（phantom norm -> base class name）：
 * - `-0` 尾缀：只要基班存在即视为占位班；
 * - 其余 `-数字` 尾缀（如 `网络空间安全231-1`）：仅当基班存在且该 token 在课表中无任何非通识
 *   （必修/选修/限选/产教融合）排课行时视为占位班，避免误伤未来学期真实拆分行政班。
 */
export const collectPhantomClassMap = (
  schedule: readonly Pick<
    ScheduleRow,
    "adminClass" | "classText" | "category"
  >[],
  rawClassNames: Iterable<string>
) => {
  const byNorm = new Map<string, string>();

  for (const name of rawClassNames) {
    const key = norm(name);

    if (key && !byNorm.has(key)) {
      byNorm.set(key, name);
    }
  }

  const candidateBases = new Map<string, string>();
  const nonZeroCandidates = new Set<string>();

  for (const [key, name] of byNorm) {
    const base = phantomDashDigitBase(name);

    if (base === null) {
      continue;
    }

    const baseKey = norm(base);
    const baseName = baseKey ? byNorm.get(baseKey) : undefined;

    if (baseName === undefined) {
      continue;
    }

    if (phantomDashZeroBase(name) === null) {
      nonZeroCandidates.add(key);
    }

    candidateBases.set(key, baseName);
  }

  pruneActiveNonZeroCandidates(schedule, candidateBases, nonZeroCandidates);

  return candidateBases;
};

export const classFieldMatches = (text: string | undefined, query: string) => {
  const target = norm(query);

  if (!target) {
    return false;
  }

  const raw = text ?? "";

  const tokens = raw.split(CLASS_SPLIT_RE).map(norm).filter(Boolean);

  return tokens.includes(target) || norm(raw) === target;
};

export const classSearchNorm = (text: string) =>
  norm(text).replaceAll(/[()（）[\]【】{}《》<>·._\-－—]/gu, "");

export const isSubsequence = (needle: string, hay: string) => {
  let i = 0;

  for (const ch of hay) {
    if (ch === needle[i]) {
      i += 1;
    }

    if (i >= needle.length) {
      return true;
    }
  }

  return !needle.length;
};

export const classContainsLoose = (hay: string, needle: string) =>
  hay.includes(needle) || isSubsequence(needle, hay);

export const classMatchesSearch = (name: string, query: string) => {
  const tokens = queryTokens(query).flatMap((t) => {
    const normalized = classSearchNorm(t);

    return normalized ? [normalized] : [];
  });

  const hay = classSearchNorm(name);

  return Boolean(
    tokens.length && tokens.every((token) => classContainsLoose(hay, token))
  );
};

export const classHitRank = (name: string, query: string) => {
  const n = norm(name);
  const target = norm(query);
  const clean = classSearchNorm(name);
  const cleanTarget = classSearchNorm(query);

  if (n === target || clean === cleanTarget) {
    return 0;
  }

  if (n.startsWith(target) || clean.startsWith(cleanTarget)) {
    return 1;
  }

  return 2;
};

export const parseClassMeta = (text: string) => {
  const s = text.trim();

  if (!s) {
    return { grade: "", major: "" };
  }

  const lead = LEAD_CLASS_META_RE.exec(s);

  if (lead?.groups) {
    return {
      grade: lead.groups.grade,
      major: lead.groups.major.trim(),
    };
  }

  const trail = TRAIL_CLASS_META_RE.exec(s);

  if (trail?.groups) {
    return {
      grade: trail.groups.grade,
      major: trail.groups.major.trim(),
    };
  }

  return {
    grade: "",
    major: s
      .replace(/[-－]\d+$/u, "")
      .replace(/\d+$/u, "")
      .trim(),
  };
};

export const baseMajorName = (major: string) =>
  major.replace(/[（(].*$/u, "").trim();

export const classMajorToken = (text: string) => parseClassMeta(text).major;

export const classGradeToken = (text: string) => parseClassMeta(text).grade;

export const classFieldGradeMajorMatches = (
  text: string | undefined,
  major: string,
  grade: string
) => {
  const targetMajor = norm(major);

  if (!targetMajor) {
    return false;
  }

  const raw = text ?? "";

  const tokens = raw
    .split(CLASS_SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);

  return tokens.some((tok) => {
    const meta = parseClassMeta(tok);

    if (norm(meta.major) !== targetMajor) {
      return false;
    }

    if (grade && meta.grade && meta.grade !== grade) {
      return false;
    }

    return true;
  });
};

export const rowClassBlob = (row: ScheduleRow) =>
  [
    row.classText,
    row.adminClass,
    row.groupName,
    row.mainClass,
    row.className,
    row.classGroup,
  ]
    .map((x) => x ?? "")
    .join(" ");

const rowClassTokenSetCache = new WeakMap<ScheduleRow, ReadonlySet<string>>();

export const getRowClassTokenSet = (row: ScheduleRow) => {
  const cached = rowClassTokenSetCache.get(row);

  if (cached) {
    return cached;
  }

  const set = new Set<string>();

  const fields = [
    row.classText,
    row.adminClass,
    row.groupName,
    row.mainClass,
    row.className,
    row.classGroup,
  ];

  for (const field of fields) {
    const raw = field ?? "";
    const full = norm(raw);

    if (!full) {
      continue;
    }

    set.add(full);

    for (const part of raw.split(CLASS_SPLIT_RE)) {
      const tok = norm(part);

      if (tok) {
        set.add(tok);
      }
    }
  }

  rowClassTokenSetCache.set(row, set);

  return set;
};

export const rowMatchesClassQuery = (row: ScheduleRow, query: string) => {
  const target = norm(query);

  if (!target) {
    return false;
  }

  return getRowClassTokenSet(row).has(target);
};

export const rowMatchesGradeMajorQuery = (
  row: ScheduleRow,
  major: string,
  grade: string
) => {
  if (!major) {
    return true;
  }

  if (!rowClassBlob(row).trim()) {
    return true;
  }

  return [
    row.classText,
    row.adminClass,
    row.groupName,
    row.mainClass,
    row.className,
    row.classGroup,
  ].some((field) => classFieldGradeMajorMatches(field, major, grade));
};

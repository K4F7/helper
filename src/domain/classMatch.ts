import { norm, queryTokens } from "./format";
import type { ScheduleRow } from "./types";

export const PHANTOM_DASH_ZERO_CLASS_RE = /^(.+\d{2,4})[-－]0$/;
export const PHANTOM_DASH_DIGIT_CLASS_RE = /^(.+\d{2,4})[-－]\d+$/;

/** 提取排课表占位班号尾部误带的 `-0`（如 `会计学(国际会计)241-0` -> `会计学(国际会计)241`） */
export function phantomDashZeroBase(
  className: string | undefined
): string | null {
  const trimmed = String(className || "").trim();
  const match = trimmed.match(PHANTOM_DASH_ZERO_CLASS_RE);

  return match ? match[1].trim() : null;
}

/** 提取排课表占位班号尾部带 `-数字` 的基班名（如 `网络空间安全231-1` -> `网络空间安全231`） */
export function phantomDashDigitBase(
  className: string | undefined
): string | null {
  const trimmed = String(className || "").trim();
  const match = trimmed.match(PHANTOM_DASH_DIGIT_CLASS_RE);

  return match ? match[1].trim() : null;
}

/**
 * 动态识别占位班号映射（phantom norm -> base class name）：
 * - `-0` 尾缀：只要基班存在即视为占位班；
 * - 其余 `-数字` 尾缀（如 `网络空间安全231-1`）：仅当基班存在且该 token 在课表中无任何非通识
 *   （必修/选修/限选/产教融合）排课行时视为占位班，避免误伤未来学期真实拆分行政班。
 */
export function collectPhantomClassMap(
  schedule: readonly Pick<
    ScheduleRow,
    "adminClass" | "classText" | "category"
  >[],
  rawClassNames: Iterable<string>
): Map<string, string> {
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

    if (!base) {
      continue;
    }

    const baseKey = norm(base);

    if (!baseKey || !byNorm.has(baseKey)) {
      continue;
    }

    const baseName = byNorm.get(baseKey) ?? base;

    if (phantomDashZeroBase(name)) {
      candidateBases.set(key, baseName);
    } else {
      nonZeroCandidates.add(key);
      candidateBases.set(key, baseName);
    }
  }

  if (nonZeroCandidates.size > 0) {
    const hasNonGeneral = new Set<string>();

    for (const row of schedule) {
      const cat = String(row.category || "");

      if (
        !cat.includes("必修") &&
        !cat.includes("选修") &&
        !cat.includes("限选") &&
        !cat.includes("产教融合")
      ) {
        continue;
      }

      const tokens = splitClassTokens(row.adminClass || row.classText);

      for (const tok of tokens) {
        const key = norm(tok);

        if (nonZeroCandidates.has(key)) {
          hasNonGeneral.add(key);
        }
      }
    }

    for (const key of hasNonGeneral) {
      candidateBases.delete(key);
    }
  }

  return candidateBases;
}

export function classFieldMatches(
  text: string | undefined,
  query: string
): boolean {
  const target = norm(query);

  if (!target) {
    return false;
  }

  const raw = String(text || "");

  const tokens = raw
    .split(/[,;\s，；、/]+/)
    .map(norm)
    .filter(Boolean);

  return tokens.includes(target) || norm(raw) === target;
}

export function classSearchNorm(text: string): string {
  return norm(text).replaceAll(/[()（）[\]【】{}《》<>·._\-－—]/g, "");
}

export function isSubsequence(needle: string, hay: string): boolean {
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
}

export function classContainsLoose(hay: string, needle: string): boolean {
  return hay.includes(needle) || isSubsequence(needle, hay);
}

export function classMatchesSearch(name: string, query: string): boolean {
  const tokens = queryTokens(query).flatMap((t) => {
    const normalized = classSearchNorm(t);

    return normalized ? [normalized] : [];
  });

  const hay = classSearchNorm(name);

  return Boolean(
    tokens.length && tokens.every((token) => classContainsLoose(hay, token))
  );
}

export function classHitRank(name: string, query: string): number {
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
}

export function parseClassMeta(text: string): {
  readonly grade: string;
  readonly major: string;
} {
  const s = String(text || "").trim();

  if (!s) {
    return { grade: "", major: "" };
  }

  // Pattern 1: Leading 2-digit grade, e.g. "25会计学S1班", "25软件工程(VR)UC1班"
  const lead = s.match(/^(\d{2})(.+?)(?:[A-Z]+\d+班|\d+班)$/);

  if (lead) {
    return { grade: lead[1], major: lead[2].trim() };
  }

  // Pattern 2: Trailing grade+class digits, e.g. "软件工程241", "软件工程2512", "金融学(CFA方向)241-0"
  const trail = s.match(/^(.+?)(\d{2})\d{1,2}(?:[-－]\d+)?$/);

  if (trail) {
    return { grade: trail[2], major: trail[1].trim() };
  }

  return {
    grade: "",
    major: s
      .replace(/[-－]\d+$/, "")
      .replace(/\d+$/, "")
      .trim(),
  };
}

export function splitClassTokens(text: string | undefined): string[] {
  const raw = String(text || "").trim();

  if (!raw) {
    return [];
  }

  return raw.split(/[,，;；、\s]+/).filter(Boolean);
}

export function baseMajorName(major: string): string {
  return String(major || "")
    .replace(/[（(].*$/, "")
    .trim();
}

export function classMajorToken(text: string): string {
  return parseClassMeta(text).major;
}

export function classGradeToken(text: string): string {
  return parseClassMeta(text).grade;
}

export function classFieldGradeMajorMatches(
  text: string | undefined,
  major: string,
  grade: string
): boolean {
  const targetMajor = norm(major);

  if (!targetMajor) {
    return false;
  }

  const raw = String(text || "");

  const tokens = raw
    .split(/[,;\s，；、/]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return tokens.some((tok) => {
    const meta = parseClassMeta(tok);

    if (norm(meta.major) !== targetMajor) {
      return false;
    }

    // Strict grade isolation: never mix 24/25/26 grades!
    if (grade && meta.grade && meta.grade !== grade) {
      return false;
    }

    return true;
  });
}

export function rowClassBlob(row: ScheduleRow): string {
  return [
    row.classText,
    row.adminClass,
    row.groupName,
    row.mainClass,
    row.className,
    row.classGroup,
  ]
    .map((x) => String(x || ""))
    .join(" ");
}

const rowClassTokenSetCache = new WeakMap<ScheduleRow, ReadonlySet<string>>();

export function getRowClassTokenSet(row: ScheduleRow): ReadonlySet<string> {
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
    const raw = String(field || "");
    const full = norm(raw);

    if (!full) {
      continue;
    }

    set.add(full);

    for (const part of raw.split(/[,;\s，；、/]+/)) {
      const tok = norm(part);

      if (tok) {
        set.add(tok);
      }
    }
  }

  rowClassTokenSetCache.set(row, set);

  return set;
}

export function rowMatchesClassQuery(row: ScheduleRow, query: string): boolean {
  const target = norm(query);

  if (!target) {
    return false;
  }

  return getRowClassTokenSet(row).has(target);
}

export function rowMatchesGradeMajorQuery(
  row: ScheduleRow,
  major: string,
  grade: string
): boolean {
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
}

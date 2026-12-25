import { norm, queryTokens } from './format';
import type { ScheduleRow } from './types';

export function classFieldMatches(text: string | undefined, query: string): boolean {
  const target = norm(query);
  if (!target) return false;
  const raw = String(text || '');
  const tokens = raw
    .split(/[,;\s，；、/]+/)
    .map(norm)
    .filter(Boolean);
  return tokens.includes(target) || norm(raw) === target;
}

export function classSearchNorm(text: string): string {
  return norm(text).replace(/[()（）[\]【】{}《》<>·._\-－—]/g, '');
}

export function isSubsequence(needle: string, hay: string): boolean {
  let i = 0;
  for (const ch of hay) {
    if (ch === needle[i]) i += 1;
    if (i >= needle.length) return true;
  }
  return !needle.length;
}

export function classContainsLoose(hay: string, needle: string): boolean {
  return hay.includes(needle) || isSubsequence(needle, hay);
}

export function classMatchesSearch(name: string, query: string): boolean {
  const tokens = queryTokens(query).map(classSearchNorm).filter(Boolean);
  const hay = classSearchNorm(name);
  return Boolean(tokens.length && tokens.every((token) => classContainsLoose(hay, token)));
}

export function classHitRank(name: string, query: string): number {
  const n = norm(name);
  const target = norm(query);
  const clean = classSearchNorm(name);
  const cleanTarget = classSearchNorm(query);
  if (n === target || clean === cleanTarget) return 0;
  if (n.startsWith(target) || clean.startsWith(cleanTarget)) return 1;
  return 2;
}

export function parseClassMeta(text: string): { readonly grade: string; readonly major: string } {
  const s = String(text || '').trim();
  if (!s) return { grade: '', major: '' };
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
    grade: '',
    major: s
      .replace(/[-－]\d+$/, '')
      .replace(/\d+$/, '')
      .trim(),
  };
}

export function splitClassTokens(text: string | undefined): string[] {
  const raw = String(text || '').trim();
  if (!raw) return [];
  return raw.split(/[,，;；、\s]+/).filter(Boolean);
}

export function baseMajorName(major: string): string {
  return String(major || '')
    .replace(/[（(].*$/, '')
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
  grade: string,
): boolean {
  const targetMajor = norm(major);
  if (!targetMajor) return false;
  const raw = String(text || '');
  const tokens = raw
    .split(/[,;\s，；、/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return tokens.some((tok) => {
    const meta = parseClassMeta(tok);
    if (norm(meta.major) !== targetMajor) return false;
    // Strict grade isolation: never mix 24/25/26 grades!
    if (grade && meta.grade && meta.grade !== grade) return false;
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
    .map((x) => String(x || ''))
    .join(' ');
}

export function rowMatchesClassQuery(row: ScheduleRow, query: string): boolean {
  return [
    row.classText,
    row.adminClass,
    row.groupName,
    row.mainClass,
    row.className,
    row.classGroup,
  ].some((field) => classFieldMatches(field, query));
}

export function rowMatchesGradeMajorQuery(row: ScheduleRow, major: string, grade: string): boolean {
  if (!major) return true;
  if (!rowClassBlob(row).trim()) return true;
  return [
    row.classText,
    row.adminClass,
    row.groupName,
    row.mainClass,
    row.className,
    row.classGroup,
  ].some((field) => classFieldGradeMajorMatches(field, major, grade));
}

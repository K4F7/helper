import { norm, queryTokens } from './format';
import type { ScheduleRow } from './types';

export function classFieldMatches(text: string | undefined, query: string): boolean {
  const target = norm(query);
  if (!target) return false;
  const raw = String(text || '');
  const tokens = raw.split(/[,;\s，；、/]+/).map(norm).filter(Boolean);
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

export function classMajorToken(text: string): string {
  return String(text || '')
    .trim()
    .replace(/[-－]\d+$/, '')
    .replace(/\d+$/, '')
    .trim();
}

export function classFieldMajorMatches(text: string | undefined, major: string): boolean {
  const target = norm(major);
  if (!target) return false;
  const raw = String(text || '');
  const tokens = raw
    .split(/[,;\s，；、/]+/)
    .map((x) => classMajorToken(x))
    .filter(Boolean);
  return tokens.some((token) => norm(token) === target);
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

export function rowMatchesMajorQuery(row: ScheduleRow, major: string): boolean {
  if (!major) return true;
  if (!rowClassBlob(row).trim()) return true;
  return [
    row.classText,
    row.adminClass,
    row.groupName,
    row.mainClass,
    row.className,
    row.classGroup,
  ].some((field) => classFieldMajorMatches(field, major));
}

export function norm(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replaceAll(/\s+/g, "");
}

export function uniq(list: readonly (string | undefined | null)[]): string[] {
  return [...new Set(list.filter((x): x is string => Boolean(x)))].sort(
    (a, b) => a.localeCompare(b, "zh-Hans-CN")
  );
}

export function uniqNumbers(list: readonly number[]): number[] {
  return [...new Set(list.filter((n) => Number.isFinite(n)))].sort(
    (a, b) => a - b
  );
}

export function queryTokens(query: unknown): string[] {
  return String(query ?? "")
    .split(/[,;\s，；、/]+/)
    .map(norm)
    .filter(Boolean);
}

export function hasAllQ(
  fields: readonly (string | undefined | null)[],
  query: string
): boolean {
  const tokens = queryTokens(query);

  if (!tokens.length) {
    return true;
  }

  const hay = norm(fields.filter(Boolean).join(" "));

  return tokens.every((token) => hay.includes(token));
}

export function fmtCredit(num: number | undefined | null): string {
  return Number(num || 0)
    .toFixed(1)
    .replace(/\.0$/, "");
}

export function compactPeriods(periods: readonly number[]): string {
  const nums = uniqNumbers(periods);
  const ranges: string[] = [];
  let start: number | null = null;
  let last: number | null = null;

  for (const p of nums) {
    if (start === null) {
      start = p;
      last = p;
    } else if (last !== null && p === last + 1) {
      last = p;
    } else {
      ranges.push(start === last ? String(start) : `${start}-${last}`);
      start = p;
      last = p;
    }
  }

  if (start !== null) {
    ranges.push(start === last ? String(start) : `${start}-${last}`);
  }

  return ranges.join("、");
}

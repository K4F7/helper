export const norm = (value: string | null | undefined) =>
  (value ?? "").toLowerCase().replaceAll(/\s+/gu, "");

export const uniq = (list: readonly (string | undefined | null)[]) =>
  [...new Set(list.filter((x): x is string => Boolean(x)))].sort((a, b) =>
    a.localeCompare(b, "zh-Hans-CN")
  );

export const uniqNumbers = (list: readonly number[]) =>
  [...new Set(list.filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);

export const queryTokens = (query: string | null | undefined) =>
  (query ?? "")
    .split(/[,;\s，；、/]+/u)
    .map(norm)
    .filter(Boolean);

export const hasAllQ = (
  fields: readonly (string | undefined | null)[],
  query: string
) => {
  const tokens = queryTokens(query);

  if (!tokens.length) {
    return true;
  }

  const hay = norm(fields.filter(Boolean).join(" "));

  return tokens.every((token) => hay.includes(token));
};

export const fmtCredit = (num: number | undefined | null) => {
  const safe =
    num !== null && num !== undefined && Number.isFinite(num) ? num : 0;

  return safe.toFixed(1).replace(/\.0$/u, "");
};

export const compactPeriods = (periods: readonly number[]) => {
  const nums = uniqNumbers(periods);
  const ranges: string[] = [];
  let start: number | null = null;
  let last: number | null = null;

  for (const p of nums) {
    if (start === null) {
      start = p;
    } else if (last === null || p !== last + 1) {
      ranges.push(start === last ? String(start) : `${start}-${last}`);
      start = p;
    }

    last = p;
  }

  if (start !== null) {
    ranges.push(start === last ? String(start) : `${start}-${last}`);
  }

  return ranges.join("、");
};

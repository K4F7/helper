const WEEKDAY_MAP = new Map<string, number>([
  ["一", 1],
  ["二", 2],
  ["三", 3],
  ["四", 4],
  ["五", 5],
  ["六", 6],
  ["日", 7],
  ["天", 7],
]);

const WEEK_SPLIT_RE = /[,，、;；]+/u;
const PARITY_PAREN_RE = /[()（）单双]/gu;
const DIGITS_ONLY_RE = /^\d+$/u;
const WEEK_RANGE_RE = /^(?<start>\d+)\s*[-~—至]\s*(?<end>\d+)$/u;
const NEWLINE_RE = /\r?\n/gu;

export const WHITESPACE_RE = /\s+/gu;

const SESSION_RE =
  /(?<weeks>(?:\d+(?:\s*[-~—至]\s*\d+)?(?:\([单双]\)|[单双])?(?:\s*,\s*\d+(?:\s*[-~—至]\s*\d+)?(?:\([单双]\)|[单双])?)*)\s*(?:\([单双]\)|[单双])?\s*周?(?:\([单双]\)|[单双])?)\s+(?<day>[一二三四五六日天])\s*\[(?<start>\d+)(?:\s*[-~—至]\s*(?<end>\d+))?节?\]\s*(?<place>[^,，;；]*)/gu;

const UNTIMED_SESSION_RE = /^(?<weeks>.+?)\s*周?\s*\[\s*\]\s*(?<place>.*)$/u;

type WeekParity = "odd" | "even" | null;

const detectWeekParity = (part: string) => {
  if (part.includes("单")) {
    return "odd" as const;
  }

  return part.includes("双") ? ("even" as const) : null;
};

const matchesWeekParity = (week: number, parity: WeekParity) => {
  if (parity === "odd") {
    return week % 2 !== 0;
  }

  if (parity === "even") {
    return week % 2 !== 1;
  }

  return true;
};

const addWeeksForPart = (weeks: Set<number>, stripped: string, localParity: WeekParity) => {
  const rangeMatch = WEEK_RANGE_RE.exec(stripped);
  const startGroup = rangeMatch?.groups?.start;
  const endGroup = rangeMatch?.groups?.end;

  if (startGroup !== undefined && endGroup !== undefined) {
    const start = Number(startGroup);
    const end = Number(endGroup);

    if (start > 0 && end >= start && end <= 30) {
      for (let w = start; w <= end; w += 1) {
        if (matchesWeekParity(w, localParity)) {
          weeks.add(w);
        }
      }
    }

    return;
  }

  const single = Number(stripped);

  if (
    Number.isInteger(single) &&
    single > 0 &&
    single <= 30 &&
    matchesWeekParity(single, localParity)
  ) {
    weeks.add(single);
  }
};

export const expandWeeks = (raw: string) => {
  const cleaned = raw.replaceAll("周", "").trim();

  if (!cleaned) {
    return [];
  }

  const parts = cleaned.split(WEEK_SPLIT_RE).filter(Boolean);
  const partParities = parts.map(detectWeekParity);

  const allSingle = parts.every((p) =>
    DIGITS_ONLY_RE.test(p.replaceAll(PARITY_PAREN_RE, "").trim())
  );

  const distinctParities = new Set(partParities.filter(Boolean));
  const lastParity = partParities.at(-1) ?? null;

  const trailingParity = allSingle && distinctParities.size === 1 ? lastParity : null;

  const weeks = new Set<number>();

  for (let i = 0; i < parts.length; i += 1) {
    const stripped = parts[i].replaceAll(PARITY_PAREN_RE, "").trim();
    const localParity = partParities[i] ?? trailingParity;
    addWeeksForPart(weeks, stripped, localParity);
  }

  return [...weeks].sort((a, b) => a - b);
};

export interface ParsedSession {
  readonly weeksRaw: string;
  readonly weeks: readonly number[];
  readonly weekday: number;
  readonly start: number;
  readonly end: number;
  readonly periodRaw: string;
  readonly place: string;
}

const parseSessionMatch = (match: RegExpMatchArray) => {
  const rawWeeks = match.groups?.weeks ?? "";
  const dayChar = match.groups?.day ?? "";
  const start = Number(match.groups?.start ?? "0");
  const endGroup = match.groups?.end;

  const end = endGroup !== undefined && endGroup.length > 0 ? Number(endGroup) : start;

  const place = (match.groups?.place ?? "").trim();

  const weeksRaw = rawWeeks.replaceAll(WHITESPACE_RE, "").replaceAll("周", "");

  const weekday = WEEKDAY_MAP.get(dayChar) ?? 0;

  const periodRaw = `${dayChar}[${start === end ? start : `${start}-${end}`}节]`;

  return {
    weeksRaw,
    weeks: expandWeeks(weeksRaw),
    weekday,
    start,
    end,
    periodRaw,
    place,
  } satisfies ParsedSession;
};

/**
 * 解析 262 预排课表中的「上课时间地点」列，支持：
 * - 单段：`1-8周 一[6-9] 麦工商楼G205(35)`
 * - 多段逗号分隔：`1-16周 一[6-8] 麦一教1108(108),1-16周 二[3-5] 麦一教1108(108)`
 * - 分散周次：`3,4,8,9周 一[6-9] 蛟南区0502(50)`
 * - 单双周：`1-16(单)周 二[1-2] 麦三教3201(60)`
 */
export const parseTimePlaceSessions = (rawText: string) => {
  const normalized = rawText.replaceAll(NEWLINE_RE, ",").trim();

  if (!normalized) {
    return [];
  }

  const sessions: ParsedSession[] = [];

  for (const match of normalized.matchAll(SESSION_RE)) {
    sessions.push(parseSessionMatch(match));
  }

  if (sessions.length > 0) {
    return sessions;
  }

  const untimedMatch = UNTIMED_SESSION_RE.exec(normalized);
  const untimedWeeks = untimedMatch?.groups?.weeks;

  if (untimedWeeks !== undefined) {
    const weeksRaw = untimedWeeks.replaceAll(WHITESPACE_RE, "").replaceAll("周", "");

    return [
      {
        weeksRaw,
        weeks: expandWeeks(weeksRaw),
        weekday: 0,
        start: 0,
        end: 0,
        periodRaw: "",
        place: (untimedMatch?.groups?.place ?? "").trim(),
      },
    ];
  }

  return [];
};

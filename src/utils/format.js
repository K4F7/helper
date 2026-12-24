const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

export function norm(value) {
  return String(value ?? '').toLowerCase().replace(/\s+/g, '');
}

export function uniq(list) {
  return [...new Set((list || []).filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b), 'zh-Hans-CN'),
  );
}

export function arr(value) {
  if (value instanceof Set) return [...value];
  return Array.isArray(value) ? value : [];
}

export function queryTokens(query) {
  return String(query ?? '')
    .split(/[,;\s，；、/]+/)
    .map(norm)
    .filter(Boolean);
}

export function hasQ(text, query) {
  const tokens = queryTokens(query);
  if (!tokens.length) return true;
  const hay = norm(text);
  return tokens.every((token) => hay.includes(token));
}

export function hasAllQ(fields, query) {
  const tokens = queryTokens(query);
  if (!tokens.length) return true;
  const hay = norm(fields.join(' '));
  return tokens.every((token) => hay.includes(token));
}

export function fmt(num) {
  return Number(num || 0)
    .toFixed(1)
    .replace(/\.0$/, '');
}

export function hashText(text) {
  let hash = 0;
  const str = String(text || '');
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function compactPeriods(periods) {
  const nums = uniq(periods.map(Number)).sort((a, b) => a - b);
  const ranges = [];
  let start = null;
  let last = null;

  for (const p of nums) {
    if (start === null) {
      start = p;
      last = p;
    } else if (p === last + 1) {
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

  return ranges.join('、');
}

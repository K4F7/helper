import * as z from "zod/mini";

const SYNC_HASH_SECRET_RE = /(?<prefix>#sync=)[^&\s#]+/giu;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu;
const LONG_DIGIT_RUN_RE = /\d{6,}/gu;
const MAX_SANITIZE_DEPTH = 6;
const ALLOWED_IMPORT_EXTS = new Set(["xls", "xlsx", "csv", "json"]);
const StringValueSchema = z.string();

type SanitizablePrimitive = string | number | boolean | bigint | symbol | null | undefined;
interface SanitizableObject {
  [key: string]: SanitizableValue;
}
type SanitizableValue = SanitizablePrimitive | readonly SanitizableValue[] | SanitizableObject;

/** Scrub cloud-sync secret tokens (`#sync=<token>`) from any URL or free-form string. */
export const redactSyncHash = (input: string) => {
  if (!input.includes("#sync=")) {
    return input;
  }

  return input.replaceAll(SYNC_HASH_SECRET_RE, "$<prefix>[REDACTED]");
};

/**
 * Mask personal identifiers (explicitly tagged inputs, sync tokens, emails, or 6+ consecutive
 * digits such as student IDs / 10-digit campus cards / QQ / phone numbers) while preserving normal
 * course or major search terms in Session Replay.
 */
export const maskSensitiveInput = (text: string, element?: Pick<HTMLElement, "dataset">) => {
  if (!text) {
    return text;
  }

  if (element?.dataset.phMask === "true") {
    return "*".repeat(text.length);
  }

  const withoutSync = redactSyncHash(text);
  const withoutEmails = withoutSync.replaceAll(EMAIL_RE, (email) => "*".repeat(email.length));

  return withoutEmails.replaceAll(LONG_DIGIT_RUN_RE, (digits) => "*".repeat(digits.length));
};

const isSanitizableArray = (value: SanitizableValue): value is readonly SanitizableValue[] =>
  Array.isArray(value);

const isPlainObject = (value: SanitizableValue): value is SanitizableObject => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const proto = Reflect.getPrototypeOf(value);

  return proto === Object.prototype || proto === null;
};

const isPlainProperties = <T extends object>(value: T): value is T & SanitizableObject => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const proto = Reflect.getPrototypeOf(value);

  return proto === Object.prototype || proto === null;
};

const readSanitizableEntries = (record: SanitizableObject) => Object.entries(record);

const sanitizeNestedValue = (value: SanitizableValue, depth: number): SanitizableValue => {
  const parsedString = StringValueSchema.safeParse(value);

  if (parsedString.success) {
    return parsedString.data.includes("#sync=")
      ? redactSyncHash(parsedString.data)
      : parsedString.data;
  }

  if (depth > MAX_SANITIZE_DEPTH) {
    return value;
  }

  if (isSanitizableArray(value)) {
    let mutated = false;

    const next = value.map((item) => {
      const cleaned = sanitizeNestedValue(item, depth + 1);

      if (cleaned !== item) {
        mutated = true;
      }

      return cleaned;
    });

    return mutated ? next : value;
  }

  if (isPlainObject(value)) {
    let mutated = false;
    const copy = { ...value };

    if ("$ip" in copy) {
      Reflect.deleteProperty(copy, "$ip");
      mutated = true;
    }

    for (const [key, entryValue] of readSanitizableEntries(copy)) {
      const cleaned = sanitizeNestedValue(entryValue, depth + 1);

      if (cleaned !== entryValue) {
        Reflect.set(copy, key, cleaned);
        mutated = true;
      }
    }

    return mutated ? copy : value;
  }

  return value;
};

/**
 * Recursively sanitize outgoing event properties (including nested arrays and plain objects such
 * as `$exception_list`) so `#sync=` tokens and raw IPs never leave the browser.
 */
export const sanitizeTelemetryProperties = <T extends object>(properties: T): T => {
  if (!isPlainProperties(properties)) {
    return properties;
  }

  let mutated = false;
  const copy = { ...properties };

  if ("$ip" in copy) {
    Reflect.deleteProperty(copy, "$ip");
    mutated = true;
  }

  for (const [key, entryValue] of readSanitizableEntries(properties)) {
    if (key === "$ip") {
      continue;
    }

    const cleaned = sanitizeNestedValue(entryValue, 1);

    if (cleaned !== entryValue) {
      Reflect.set(copy, key, cleaned);
      mutated = true;
    }
  }

  return mutated ? copy : properties;
};

/** Redact ID-like numbers, emails, and sync hashes from zero-result search queries before capture. */
export const sanitizeSearchQueryForEvent = (rawQuery: string) => {
  const trimmed = rawQuery.trim().slice(0, 32);

  return maskSensitiveInput(trimmed);
};

export const isAutomatedTelemetryEnvironment = (
  nav?: { readonly webdriver?: boolean },
  win?: { readonly innerWidth?: number; readonly innerHeight?: number }
) => {
  if (nav?.webdriver === true) {
    return true;
  }

  if (win !== undefined) {
    const width = win.innerWidth ?? 1;
    const height = win.innerHeight ?? 1;

    if (width <= 0 || height <= 0) {
      return true;
    }
  }

  return false;
};

export const extractFileExtForTelemetry = (fileName: string) => {
  const trimmed = fileName.trim().toLowerCase();
  const dotIdx = trimmed.lastIndexOf(".");

  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return "none";
  }

  const ext = trimmed.slice(dotIdx + 1);

  return ALLOWED_IMPORT_EXTS.has(ext) ? ext : "other";
};

export const classifyImportErrorForTelemetry = (message: string | null = "") => {
  const text = message ?? "";

  if (text.includes("超过 30 MB")) {
    return "too_large";
  }

  if (text.includes("仅支持导入")) {
    return "unsupported_ext";
  }

  if (text.includes("表头")) {
    return "header_mismatch";
  }

  if (text.includes("没有任何工作表")) {
    return "empty_workbook";
  }

  if (text.includes("未解析出任何有效的排课记录")) {
    return "empty_schedule";
  }

  if (text.includes("JSON 格式无效")) {
    return "invalid_json";
  }

  if (text.includes("Schema")) {
    return "schema_invalid";
  }

  if (text.includes("IndexedDB") || text.includes("本地")) {
    return "storage_error";
  }

  if (text.includes("云端") || text.includes("HTTP") || text.includes("HTML")) {
    return "remote_fetch_error";
  }

  return "parse_error";
};

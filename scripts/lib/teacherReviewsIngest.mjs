import fs from "node:fs/promises";
import path from "node:path";

import { createServer } from "vite";
import * as z from "zod/mini";

const QQ_POST_PREFIX = "https://pd.qq.com/";

const RawFactInputSchema = z.object({
  label: z.optional(z.string()),
  text: z.optional(z.string()),
  url: z.optional(z.string()),
  date: z.optional(z.string()),
});

const RawCoreEntryInputSchema = z.object({
  status: z.optional(z.string()),
  tags: z.optional(z.array(z.string())),
  summary: z.optional(z.string()),
  updatedAt: z.optional(z.string()),
  facts: z.optional(z.array(RawFactInputSchema)),
});

const RawEntryInputSchema = z.object({
  teacher: z.optional(z.string()),
  status: z.optional(z.string()),
  tags: z.optional(z.array(z.string())),
  summary: z.optional(z.string()),
  updatedAt: z.optional(z.string()),
  facts: z.optional(z.array(RawFactInputSchema)),
  generalFacts: z.optional(z.array(RawFactInputSchema)),
  excludeCourses: z.optional(z.array(z.string())),
  courseOverrides: z.optional(z.record(z.string(), RawCoreEntryInputSchema)),
});

const RawResultsBatchSchema = z.object({
  results: z.array(RawEntryInputSchema),
});

const RawEnvelopeInputSchema = z.object({
  version: z.literal(1),
  updatedAt: z.optional(z.string()),
  reviews: z.record(z.string(), RawEntryInputSchema),
});

const RawMapInputSchema = z.record(z.string(), RawEntryInputSchema);

export const pathExists = async (target) => {
  try {
    await fs.access(target);

    return true;
  } catch {
    return false;
  }
};

const normalizeFacts = (rawFacts) => {
  if (!rawFacts) {
    return [];
  }

  const seen = new Set();
  const facts = [];

  for (const item of rawFacts) {
    const label = (item.label ?? "").trim();
    const text = (item.text ?? "").trim();
    const url = (item.url ?? "").trim();
    const rawDate = (item.date ?? "").trim();

    if (!label || !text || !url.startsWith(QQ_POST_PREFIX)) {
      continue;
    }

    const dedupKey = `${label}|${text}|${url}`;

    if (seen.has(dedupKey)) {
      continue;
    }

    seen.add(dedupKey);
    facts.push(rawDate ? { label, text, url, date: rawDate } : { label, text, url });
  }

  return facts.slice(0, 30);
};

const normalizeTags = (rawTags) => {
  if (!rawTags) {
    return [];
  }

  const seen = new Set();

  for (const raw of rawTags) {
    const trimmed = raw.trim();

    if (trimmed.length > 0) {
      seen.add(trimmed);
    }

    if (seen.size >= 8) {
      break;
    }
  }

  return [...seen];
};

const normalizeCoreEntry = (rawEntry, fallbackDate) => {
  if (rawEntry.status !== undefined && rawEntry.status !== "found") {
    return { skipped: true };
  }

  const summary = (rawEntry.summary ?? "").trim();
  const facts = normalizeFacts(rawEntry.facts);

  if (!summary || facts.length === 0) {
    return { skipped: true };
  }

  const tags = normalizeTags(rawEntry.tags);
  const rawUpdated = (rawEntry.updatedAt ?? "").trim();
  const updatedAt = rawUpdated.length > 0 ? rawUpdated : fallbackDate;

  return {
    skipped: false,
    entry: tags.length > 0 ? { tags, summary, updatedAt, facts } : { summary, updatedAt, facts },
  };
};

const normalizeExcludeCourses = (rawExclude) => {
  if (!rawExclude) {
    return [];
  }

  const seen = new Set();

  for (const raw of rawExclude) {
    const trimmed = raw.trim();

    if (trimmed.length > 0) {
      seen.add(trimmed);
    }

    if (seen.size >= 40) {
      break;
    }
  }

  return [...seen];
};

const normalizeFullEntry = (rawEntry, fallbackDate) => {
  const core = normalizeCoreEntry(rawEntry, fallbackDate);

  if (core.skipped) {
    return core;
  }

  const generalFacts = normalizeFacts(rawEntry.generalFacts).slice(0, 20);
  const excludeCourses = normalizeExcludeCourses(rawEntry.excludeCourses);
  const overrides = {};

  if (rawEntry.courseOverrides) {
    for (const [course, sub] of Object.entries(rawEntry.courseOverrides)) {
      const cleanCourse = course.trim();
      const subCore = normalizeCoreEntry(sub, core.entry.updatedAt);

      if (cleanCourse && !subCore.skipped) {
        overrides[cleanCourse] = subCore.entry;
      }
    }
  }

  const entry = { ...core.entry };

  if (generalFacts.length > 0) {
    entry.generalFacts = generalFacts;
  }

  if (excludeCourses.length > 0) {
    entry.excludeCourses = excludeCourses;
  }

  if (Object.keys(overrides).length > 0) {
    entry.courseOverrides = overrides;
  }

  return {
    skipped: false,
    entry,
  };
};

const putNormalizedEntry = (teacherRaw, rawEntry, targetMap, stats, fallbackDate) => {
  const teacher = teacherRaw.trim();

  if (!teacher) {
    return;
  }

  const res = normalizeFullEntry(rawEntry, fallbackDate);

  if (res.skipped) {
    stats.skipped += 1;

    return;
  }

  targetMap.set(teacher, res.entry);
  stats.ingested += 1;
};

const ingestUnknownJson = (rawJson, targetMap, stats, fallbackDate) => {
  const singleParsed = RawEntryInputSchema.safeParse(rawJson);

  if (singleParsed.success && singleParsed.data.teacher !== undefined) {
    putNormalizedEntry(
      singleParsed.data.teacher,
      singleParsed.data,
      targetMap,
      stats,
      fallbackDate
    );

    return;
  }

  const batchParsed = RawResultsBatchSchema.safeParse(rawJson);

  if (batchParsed.success) {
    for (const item of batchParsed.data.results) {
      if (item.teacher !== undefined) {
        putNormalizedEntry(item.teacher, item, targetMap, stats, fallbackDate);
      }
    }

    return;
  }

  const envelopeParsed = RawEnvelopeInputSchema.safeParse(rawJson);

  if (envelopeParsed.success) {
    for (const [teacherKey, entry] of Object.entries(envelopeParsed.data.reviews)) {
      putNormalizedEntry(teacherKey, entry, targetMap, stats, fallbackDate);
    }

    return;
  }

  const mapParsed = RawMapInputSchema.safeParse(rawJson);

  if (mapParsed.success) {
    for (const [teacherKey, entry] of Object.entries(mapParsed.data)) {
      putNormalizedEntry(teacherKey, entry, targetMap, stats, fallbackDate);
    }
  }
};

export const ingestInputPath = async (inputPath, targetMap, stats, fallbackDate) => {
  const stat = await fs.stat(inputPath);

  if (stat.isDirectory()) {
    const dirEntries = await fs.readdir(inputPath);
    const names = dirEntries.filter((n) => n.endsWith(".json")).sort();
    const contents = await Promise.all(
      names.map(async (name) => await fs.readFile(path.join(inputPath, name), "utf-8"))
    );

    for (const content of contents) {
      ingestUnknownJson(JSON.parse(content), targetMap, stats, fallbackDate);
    }

    return;
  }

  const content = await fs.readFile(inputPath, "utf-8");
  ingestUnknownJson(JSON.parse(content), targetMap, stats, fallbackDate);
};

export const loadExistingReviews = async (outPath, replace, fallbackDate) => {
  const map = new Map();

  if (replace || !(await pathExists(outPath))) {
    return map;
  }

  try {
    const content = await fs.readFile(outPath, "utf-8");
    ingestUnknownJson(JSON.parse(content), map, { ingested: 0, skipped: 0 }, fallbackDate);
  } catch {
    return map;
  }

  return map;
};

export const validateWithSchema = async (rootDir, payload) => {
  const vite = await createServer({
    configFile: false,
    root: rootDir,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { "@": path.join(rootDir, "src") } },
  });

  try {
    const { TeacherReviewsPayloadSchema } = await vite.ssrLoadModule("/src/data/teacherReviews.ts");
    const checked = TeacherReviewsPayloadSchema.safeParse(payload);

    if (!checked.success) {
      throw new Error(`TeacherReviewsPayloadSchema 校验失败: ${JSON.stringify(checked.error)}`);
    }

    return checked.data;
  } finally {
    await vite.close();
  }
};

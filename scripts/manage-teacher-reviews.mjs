#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  ingestInputPath,
  loadExistingReviews,
  pathExists,
  validateWithSchema,
} from "./lib/teacherReviewsIngest.mjs";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
const DEFAULT_OUT_PATH = path.join(ROOT_DIR, "public/teacher-reviews.json");
const DEFAULT_DATA_DIR =
  process.env.TEACHER_REVIEWS_DATA_DIR !== undefined &&
  process.env.TEACHER_REVIEWS_DATA_DIR.trim().length > 0
    ? path.resolve(process.env.TEACHER_REVIEWS_DATA_DIR)
    : path.join(os.homedir(), "Documents/选课器-data/teacher-reviews");
const DEFAULT_BUCKET = "course-schedule-assets";
const R2_BACKUP_PREFIX = "backups/teacher-reviews";
const R2_REVIEWS_KEY = "teacher-reviews.json";

const todayShanghai = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const timestampCompact = () => {
  const iso = new Date().toISOString().replaceAll(/[-:]/gu, "").replace(/\..*$/u, "");

  return iso.replace("T", "-");
};

const printUsage = () => {
  console.log(`用法:
  pnpm run reviews:archive [--from-scratch <scratch-dir>] [--raw <dir>] [--parsed <dir-or-json>] [--meta <file-or-dir>] [--data-dir <dir>]
  pnpm run reviews:build [extra-dir-or-json...] [--out <path>] [--data-dir <dir>] [--date <YYYY-MM-DD>] [--replace] [--dry-run]
  pnpm run reviews:backup [--data-dir <dir>] [--bucket <name>] [--local] [--local-only] [--dry-run]
  pnpm run reviews:publish [--out <path>] [--bucket <name>] [--local] [--dry-run]

默认仓外数据目录: ${DEFAULT_DATA_DIR}
`);
};

const consumeFlagValue = (argv, index) => (argv[index + 1] ?? "").trim();

const BOOLEAN_FLAG_MAP = {
  "--replace": "replace",
  "--dry-run": "dryRun",
  "--local": "local",
  "--local-only": "localOnly",
};

const LIST_FLAG_MAP = {
  "--raw": "rawSources",
  "--parsed": "parsedSources",
  "--meta": "metaSources",
};

const applyValueFlag = (state, flag, value) => {
  if (flag === "--from-scratch") {
    state.scratchDir = path.resolve(value);

    return true;
  }

  if (flag === "--out") {
    state.outPath = path.resolve(value);

    return true;
  }

  if (flag === "--data-dir") {
    state.dataDir = path.resolve(value);

    return true;
  }

  if (flag === "--bucket") {
    if (value.length > 0) {
      state.bucket = value;
    }

    return true;
  }

  if (flag === "--date") {
    if (value.length > 0) {
      state.date = value;
    }

    return true;
  }

  return false;
};

const parseArgs = (argv) => {
  const state = {
    command: argv[0] ?? "",
    inputs: [],
    scratchDir: "",
    rawSources: [],
    parsedSources: [],
    metaSources: [],
    outPath: DEFAULT_OUT_PATH,
    dataDir: DEFAULT_DATA_DIR,
    bucket: DEFAULT_BUCKET,
    date: todayShanghai(),
    replace: false,
    dryRun: false,
    local: false,
    localOnly: false,
  };

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--") {
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }

    const boolKey = BOOLEAN_FLAG_MAP[arg];

    if (boolKey !== undefined) {
      state[boolKey] = true;
      continue;
    }

    const listKey = LIST_FLAG_MAP[arg];

    if (listKey !== undefined) {
      state[listKey].push(path.resolve(consumeFlagValue(argv, i)));
      i += 1;
      continue;
    }

    if (applyValueFlag(state, arg, consumeFlagValue(argv, i))) {
      i += 1;
      continue;
    }

    if (!arg.startsWith("-")) {
      state.inputs.push(path.resolve(arg));
    }
  }

  return state;
};

const writeAtomicJson = async (filePath, payload) => {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}`;
  await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), "utf-8");
  await fs.rename(tmpPath, filePath);
};

const copyJsonTree = async (sourcePath, destDir) => {
  const stat = await fs.stat(sourcePath);
  await fs.mkdir(destDir, { recursive: true });

  if (stat.isFile()) {
    await fs.copyFile(sourcePath, path.join(destDir, path.basename(sourcePath)));

    return 1;
  }

  const entries = await fs.readdir(sourcePath);
  const files = entries.filter((n) => n.endsWith(".json") || n.endsWith(".jsonl")).sort();

  await Promise.all(
    files.map(async (name) => {
      await fs.copyFile(path.join(sourcePath, name), path.join(destDir, name));
    })
  );

  return files.length;
};

const expandScratchSources = async (scratchDir, rawSources, parsedSources, metaSources) => {
  if (!scratchDir) {
    return;
  }

  const rawDir = path.join(scratchDir, "raw_school");
  const parsedDir = path.join(scratchDir, "parsed_school_v2");

  if (await pathExists(rawDir)) {
    rawSources.push(rawDir);
  }

  if (await pathExists(parsedDir)) {
    parsedSources.push(parsedDir);
  }

  const metaCandidates = [
    "school_teachers_roster.json",
    "school_search_queue.json",
    "crawl_progress_v2.jsonl",
  ];

  for (const name of metaCandidates) {
    const candidate = path.join(scratchDir, name);

    if (await pathExists(candidate)) {
      metaSources.push(candidate);
    }
  }
};

const runArchive = async ({ scratchDir, rawSources, parsedSources, metaSources, dataDir }) => {
  await expandScratchSources(scratchDir, rawSources, parsedSources, metaSources);

  if (rawSources.length === 0 && parsedSources.length === 0 && metaSources.length === 0) {
    throw new Error("请至少传 --from-scratch <dir>、--raw <dir>、--parsed <dir> 或 --meta <path>");
  }

  let rawCopied = 0;
  let parsedCopied = 0;
  let metaCopied = 0;

  for (const src of rawSources) {
    rawCopied += await copyJsonTree(src, path.join(dataDir, "raw"));
  }

  for (const src of parsedSources) {
    parsedCopied += await copyJsonTree(src, path.join(dataDir, "parsed"));
  }

  for (const src of metaSources) {
    metaCopied += await copyJsonTree(src, path.join(dataDir, "meta"));
  }

  console.log(
    `已归档至 ${dataDir}（raw: ${rawCopied} 份, parsed: ${parsedCopied} 份, meta: ${metaCopied} 份）。`
  );
};

const runBuild = async ({ inputs, outPath, dataDir, date, replace, dryRun }) => {
  const defaultParsedDir = path.join(dataDir, "parsed");
  const effectiveInputs = [...inputs];

  if (await pathExists(defaultParsedDir)) {
    effectiveInputs.unshift(defaultParsedDir);
  }

  if (effectiveInputs.length === 0) {
    printUsage();
    process.exit(1);
  }

  const reviewMap = await loadExistingReviews(outPath, replace, date);
  const existingCount = reviewMap.size;
  const stats = { ingested: 0, skipped: 0 };

  for (const inputPath of effectiveInputs) {
    await ingestInputPath(inputPath, reviewMap, stats, date);
  }

  const sortedTeachers = [...reviewMap.keys()].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
  const reviews = {};

  for (const teacher of sortedTeachers) {
    reviews[teacher] = reviewMap.get(teacher);
  }

  const payload = await validateWithSchema(ROOT_DIR, {
    version: 1,
    updatedAt: date,
    reviews,
  });

  console.log(
    `构建完成: 原有 ${existingCount} 位，本次读入有效 ${stats.ingested} 条（跳过无实质评价 ${stats.skipped} 条），合并后共 ${sortedTeachers.length} 位老师。`
  );

  if (dryRun) {
    console.log("[--dry-run] 未写入输出文件。");

    return;
  }

  await writeAtomicJson(outPath, payload);
  await writeAtomicJson(path.join(dataDir, "teacher-reviews.json"), payload);
  const stat = await fs.stat(outPath);
  console.log(
    `已写入 ${path.relative(ROOT_DIR, outPath)} (${(stat.size / 1024).toFixed(1)} KiB)，并同步备份至 ${path.join(dataDir, "teacher-reviews.json")}。`
  );
};

const runBackup = async ({ dataDir, bucket, local, localOnly, dryRun }) => {
  const candidates = ["raw", "parsed", "meta", "teacher-reviews.json"];
  const present = [];

  for (const name of candidates) {
    if (await pathExists(path.join(dataDir, name))) {
      present.push(name);
    }
  }

  if (present.length === 0) {
    throw new Error(`数据目录 ${dataDir} 中未找到可备份的 raw / parsed / teacher-reviews.json`);
  }

  const backupsDir = path.join(dataDir, "backups");
  await fs.mkdir(backupsDir, { recursive: true });
  const archiveName = `teacher-reviews-${timestampCompact()}.tar.gz`;
  const archivePath = path.join(backupsDir, archiveName);
  const objectKey = `${R2_BACKUP_PREFIX}/${archiveName}`;

  if (dryRun) {
    console.log(
      `[--dry-run] 将打包 ${present.join(", ")} -> ${archivePath}，并上传至 R2 ${bucket}:${objectKey}`
    );

    return;
  }

  const tarRes = spawnSync("tar", ["-czf", archivePath, "-C", dataDir, ...present], {
    stdio: "inherit",
  });

  if (tarRes.status !== 0) {
    throw new Error("创建 tar.gz 冷备归档包失败");
  }

  const stat = await fs.stat(archivePath);
  console.log(`已创建本地冷备包: ${archivePath} (${(stat.size / 1024).toFixed(1)} KiB)`);

  if (localOnly) {
    console.log("[--local-only] 跳过 R2 上传。");

    return;
  }

  const cfArgs = [
    "exec",
    "cf",
    "r2",
    "objects",
    "put",
    objectKey,
    "--bucket-name",
    bucket,
    "--file",
    archivePath,
    "--content-type",
    "application/gzip",
  ];

  if (local) {
    cfArgs.push("--local");
  }

  const uploadRes = spawnSync("pnpm", cfArgs, { cwd: ROOT_DIR, stdio: "inherit" });

  if (uploadRes.status !== 0) {
    throw new Error(`上传 R2 冷备包失败 (${bucket}:${objectKey})`);
  }

  console.log(`已上传私有 R2 冷备: ${bucket}:${objectKey}`);
};

const runPublish = async ({ outPath, bucket, local, dryRun }) => {
  if (!(await pathExists(outPath))) {
    throw new Error(`未找到待发布文件: ${outPath}`);
  }

  const rawText = await fs.readFile(outPath, "utf-8");
  const payload = await validateWithSchema(ROOT_DIR, JSON.parse(rawText));
  const minified = JSON.stringify(payload);
  const teacherCount = Object.keys(payload.reviews).length;

  if (dryRun) {
    console.log(
      `[--dry-run] 将发布 ${outPath}（${teacherCount} 位老师，压缩 JSON ${(Buffer.byteLength(minified, "utf-8") / 1024).toFixed(1)} KiB）至 R2 ${bucket}:${R2_REVIEWS_KEY}`
    );

    return;
  }

  const tmpPath = path.join(os.tmpdir(), `teacher-reviews-publish-${process.pid}.json`);

  try {
    await fs.writeFile(tmpPath, minified, "utf-8");
    const cfArgs = [
      "exec",
      "cf",
      "r2",
      "objects",
      "put",
      R2_REVIEWS_KEY,
      "--bucket-name",
      bucket,
      "--file",
      tmpPath,
      "--content-type",
      "application/json; charset=utf-8",
    ];

    if (local) {
      cfArgs.push("--local");
    }

    const uploadRes = spawnSync("pnpm", cfArgs, { cwd: ROOT_DIR, stdio: "inherit" });

    if (uploadRes.status !== 0) {
      throw new Error(`发布 R2 失败 (${bucket}:${R2_REVIEWS_KEY})`);
    }

    console.log(
      `已发布 ${teacherCount} 位老师（${(Buffer.byteLength(minified, "utf-8") / 1024).toFixed(1)} KiB）至 R2 ${bucket}:${R2_REVIEWS_KEY}`
    );
  } finally {
    await fs.rm(tmpPath, { force: true });
  }
};

const main = async () => {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.command === "archive") {
    await runArchive(opts);

    return;
  }

  if (opts.command === "build") {
    await runBuild(opts);

    return;
  }

  if (opts.command === "backup") {
    await runBackup(opts);

    return;
  }

  if (opts.command === "publish") {
    await runPublish(opts);

    return;
  }

  printUsage();
  process.exit(opts.command === "" ? 0 : 1);
};

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}

#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

import { createServer } from "vite";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");

const DEFAULT_OUT_PATH = path.join(ROOT_DIR, "public/courses-262.json");

const printUsage = () => {
  console.log(`用法:
  pnpm run dataset:build <excel-or-csv-or-json-path> [选项]

选项:
  --out <path>    输出 JSON 路径（默认 public/courses-262.json）
  --label <name>  指定数据集 meta.label（默认取输入文件名）
  --dry-run       仅解析并与现有 JSON 做调课 Diff 对比，不写入文件、不跑测试
  --skip-audit    写入文件后跳过全校不变量审计测试
`);
};

const parseArgs = (argv) => {
  let inputPath = "";
  let outPath = DEFAULT_OUT_PATH;
  let label = "";
  let dryRun = false;
  let skipAudit = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }

    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (arg === "--skip-audit") {
      skipAudit = true;
      continue;
    }

    if (arg === "--out") {
      outPath = path.resolve(argv[i + 1] ?? "");
      i += 1;
      continue;
    }

    if (arg === "--label") {
      label = (argv[i + 1] ?? "").trim();
      i += 1;
      continue;
    }

    if (!arg.startsWith("-") && !inputPath) {
      inputPath = path.resolve(arg);
    }
  }

  return { inputPath, outPath, label, dryRun, skipAudit };
};

const readExistingDatasetIfPresent = async (outPath, CourseDatasetSchema) => {
  try {
    const raw = await fs.readFile(outPath, "utf-8");
    const parsed = CourseDatasetSchema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const main = async () => {
  const { inputPath, outPath, label, dryRun, skipAudit } = parseArgs(
    process.argv.slice(2)
  );

  if (!inputPath) {
    printUsage();
    process.exit(1);
  }

  const fileBytes = await fs.readFile(inputPath);
  const fileName = path.basename(inputPath);

  const vite = await createServer({
    configFile: false,
    root: ROOT_DIR,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: {
      alias: {
        "@": path.join(ROOT_DIR, "src"),
      },
    },
  });

  let cleanPayload;

  try {
    const { compactDataset, parseUploadedFile } = await vite.ssrLoadModule(
      "/src/services/excelParser.ts"
    );

    const { diffCourseDatasets, formatDatasetDiffReport } =
      await vite.ssrLoadModule("/src/services/datasetDiff.ts");

    const { CourseDatasetSchema } = await vite.ssrLoadModule(
      "/src/domain/types.ts"
    );

    const inputFile = new File([fileBytes], fileName);
    const parsedResult = await parseUploadedFile(inputFile);

    if (!parsedResult.ok) {
      console.error(`解析失败: ${parsedResult.error.message}`);
      process.exit(1);
    }

    const nextDataset = parsedResult.data;
    const rawLabel = label.length > 0 ? label : (nextDataset.meta?.label ?? "");

    const resolvedLabel =
      rawLabel.length > 0
        ? rawLabel
        : fileName.replace(/\.(?<ext>xlsx?|csv|json)$/iu, "");

    cleanPayload = compactDataset({
      ...nextDataset,
      meta: {
        label: resolvedLabel,
        source: "remote-json",
        updatedAt: new Date().toISOString(),
        fileName,
      },
    });

    const existing = await readExistingDatasetIfPresent(
      outPath,
      CourseDatasetSchema
    );

    if (existing) {
      const diff = diffCourseDatasets(existing, cleanPayload);
      console.log(formatDatasetDiffReport(diff));
    } else {
      console.log(
        `解析成功: ${cleanPayload.schedule.length} 条排课记录，${cleanPayload.classes.length} 个行政班（目标路径尚无旧版 JSON，跳过对比）。`
      );
    }
  } finally {
    await vite.close();
  }

  if (dryRun) {
    console.log("\n[--dry-run] 未写入输出文件。");

    return;
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp-${process.pid}`;
  await fs.writeFile(tmpPath, JSON.stringify(cleanPayload), "utf-8");
  await fs.rename(tmpPath, outPath);
  const stat = await fs.stat(outPath);
  console.log(
    `\n已写入 ${path.relative(ROOT_DIR, outPath)} (${(stat.size / 1024 / 1024).toFixed(2)} MiB)。`
  );

  if (!skipAudit) {
    console.log("\n正在执行全校课表不变量审计测试...");

    const res = spawnSync(
      "pnpm",
      [
        "exec",
        "vp",
        "test",
        "run",
        "tests/datasetInvariants.test.ts",
        "tests/fullDatasetAudit.test.ts",
      ],
      { cwd: ROOT_DIR, stdio: "inherit" }
    );

    if (res.status !== 0) {
      console.error(
        "\n课表不变量审计未通过！请检查上述报错后再执行 pnpm run dataset:upload。"
      );
      process.exit(res.status ?? 1);
    }
  }
};

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const WORKER_OUTPUT_DIR = path.resolve(".cloudflare/output/v1/workers/default");
const ASSETS_DIR = path.join(WORKER_OUTPUT_DIR, "assets");
const ASSET_CHUNKS_DIR = path.join(ASSETS_DIR, "assets");
const WORKER_BUNDLE_PATH = path.join(WORKER_OUTPUT_DIR, "bundle/index.js");

const ENTRY_JS_GZIP_LIMIT_BYTES = 100 * 1024;
const WORKER_RAW_LIMIT_BYTES = 100 * 1024;
const WORKER_GZIP_LIMIT_BYTES = 30 * 1024;

const formatBytes = (bytes) => `${(bytes / 1024).toFixed(2)} KiB`;

const fail = (message) => {
  console.error(`[bundle-budget] FAIL: ${message}`);
  process.exit(1);
};

const readGzipSize = (filePath) => {
  const raw = readFileSync(filePath);

  return { rawBytes: raw.byteLength, gzipBytes: gzipSync(raw).byteLength };
};

const indexHtmlPath = path.join(ASSETS_DIR, "index.html");

if (!existsSync(indexHtmlPath)) {
  fail(`Missing build artifact: ${indexHtmlPath}`);
}

if (!existsSync(WORKER_BUNDLE_PATH)) {
  fail(`Missing worker bundle: ${WORKER_BUNDLE_PATH}`);
}

const indexHtml = readFileSync(indexHtmlPath, "utf-8");
const eagerRefs = [];

const scriptPattern = /<script\b[^>]*\bsrc=["'](?<src>[^"']+)["'][^>]*>/giu;
const preloadPattern =
  /<link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref=["'](?<href>[^"']+)["'][^>]*>/giu;

for (const match of indexHtml.matchAll(scriptPattern)) {
  const src = match.groups?.src;

  if (src !== undefined && src.length > 0) {
    eagerRefs.push(src);
  }
}

for (const match of indexHtml.matchAll(preloadPattern)) {
  const href = match.groups?.href;

  if (href !== undefined && href.length > 0) {
    eagerRefs.push(href);
  }
}

const chunkFiles = existsSync(ASSET_CHUNKS_DIR) ? readdirSync(ASSET_CHUNKS_DIR) : [];
const entryChunkName = chunkFiles.find((name) => /^index-[^/]+\.js$/u.test(name));

if (entryChunkName === undefined) {
  fail(`Could not locate entry index-*.js chunk in ${ASSET_CHUNKS_DIR}`);
}

const entryStats = readGzipSize(path.join(ASSET_CHUNKS_DIR, entryChunkName));
const workerStats = {
  rawBytes: statSync(WORKER_BUNDLE_PATH).size,
  gzipBytes: readGzipSize(WORKER_BUNDLE_PATH).gzipBytes,
};

const errors = [];

if (entryStats.gzipBytes > ENTRY_JS_GZIP_LIMIT_BYTES) {
  errors.push(
    `Entry ${entryChunkName} gzip ${formatBytes(entryStats.gzipBytes)} exceeds budget ${formatBytes(ENTRY_JS_GZIP_LIMIT_BYTES)}`
  );
}

if (workerStats.rawBytes > WORKER_RAW_LIMIT_BYTES) {
  errors.push(
    `Worker bundle raw ${formatBytes(workerStats.rawBytes)} exceeds budget ${formatBytes(WORKER_RAW_LIMIT_BYTES)}`
  );
}

if (workerStats.gzipBytes > WORKER_GZIP_LIMIT_BYTES) {
  errors.push(
    `Worker bundle gzip ${formatBytes(workerStats.gzipBytes)} exceeds budget ${formatBytes(WORKER_GZIP_LIMIT_BYTES)}`
  );
}

const forbiddenLazyChunkRe = /(?:^|\/)(?:xlsx|module)-[^/]+\.js$/u;

for (const ref of eagerRefs) {
  if (forbiddenLazyChunkRe.test(ref)) {
    errors.push(`Lazy chunk must not be eagerly loaded or preloaded in index.html: ${ref}`);
  }
}

if (errors.length > 0) {
  for (const message of errors) {
    console.error(`[bundle-budget] FAIL: ${message}`);
  }

  process.exit(1);
}

console.log(
  `[bundle-budget] PASS: entry ${entryChunkName} raw=${formatBytes(entryStats.rawBytes)} gzip=${formatBytes(entryStats.gzipBytes)} (limit ${formatBytes(ENTRY_JS_GZIP_LIMIT_BYTES)})`
);
console.log(
  `[bundle-budget] PASS: worker bundle/index.js raw=${formatBytes(workerStats.rawBytes)} (limit ${formatBytes(WORKER_RAW_LIMIT_BYTES)}) gzip=${formatBytes(workerStats.gzipBytes)} (limit ${formatBytes(WORKER_GZIP_LIMIT_BYTES)})`
);
console.log(
  `[bundle-budget] PASS: index.html eager JS refs (${eagerRefs.length}): ${eagerRefs.join(", ")}`
);

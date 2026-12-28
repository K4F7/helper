#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const LOCKFILE_PATH = path.join(ROOT_DIR, "pnpm-lock.yaml");

const XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz";
const XLSX_SHA512 =
  "sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==";

const STRIPPED_SNIPPET = `  xlsx@${XLSX_URL}:\n    resolution: {tarball: ${XLSX_URL}}`;
const FIXED_SNIPPET = `  xlsx@${XLSX_URL}:\n    resolution: {integrity: ${XLSX_SHA512}, tarball: ${XLSX_URL}}`;

if (fs.existsSync(LOCKFILE_PATH)) {
  const raw = fs.readFileSync(LOCKFILE_PATH, "utf8");
  if (raw.includes(STRIPPED_SNIPPET)) {
    fs.writeFileSync(
      LOCKFILE_PATH,
      raw.replace(STRIPPED_SNIPPET, FIXED_SNIPPET),
      "utf8"
    );
    console.log(
      "[lockfile-guard] Restored SHA-512 integrity for SheetJS xlsx-0.20.3 tarball."
    );
  }
}

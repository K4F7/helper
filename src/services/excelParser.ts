import { CourseDatasetSchema } from "@/domain/types";
import type { CourseDataset } from "@/domain/types";

import { err, ok } from "./errors";
import { parseWorkbookToDataset } from "./excelWorkbook";

export { expandWeeks, parseTimePlaceSessions } from "./excelTimeParser";
export type { ParsedSession } from "./excelTimeParser";
export { parseWorkbookToDataset } from "./excelWorkbook";

const BOM_RE = /^\uFEFF/u;
const JSON_EXT_RE = /\.json$/iu;
const UNSAFE_FILENAME_CHARS_RE = /[\\/:*?"<>|\s]+/gu;
const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;

const decodeCsvText = (buffer: ArrayBuffer) => {
  const utf8 = new TextDecoder("utf-8").decode(buffer).replace(BOM_RE, "");

  if (!utf8.includes("\uFFFD")) {
    return utf8;
  }

  try {
    return new TextDecoder("gbk").decode(buffer).replace(BOM_RE, "");
  } catch {
    return utf8;
  }
};

export const parseUploadedFile = async (file: File) => {
  if (file.size > MAX_UPLOAD_BYTES) {
    return err({
      kind: "ExcelParseError",
      message: "文件超过 30 MB 上限，请确认是否选对了排课表",
    } as const);
  }

  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".json")) {
    let text: string;

    try {
      text = await file.text();
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "读取 JSON 文件失败",
        cause: error,
      } as const);
    }

    let rawJson: unknown;

    try {
      rawJson = JSON.parse(text.replace(BOM_RE, ""));
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "JSON 格式无效，无法解析",
        cause: error,
      } as const);
    }

    const parsed = CourseDatasetSchema.safeParse(rawJson);

    if (!parsed.success) {
      return err({
        kind: "ExcelParseError",
        message: "JSON 数据结构不符合课表 Schema 要求",
        cause: parsed.error,
      } as const);
    }

    const decoded = parsed.data;
    const rawLabel = decoded.meta?.label;

    const label =
      rawLabel !== undefined && rawLabel.length > 0 ? rawLabel : file.name.replace(JSON_EXT_RE, "");

    return ok({
      ...decoded,
      meta: {
        label,
        source: "local-json" as const,
        updatedAt: new Date().toISOString(),
        fileName: file.name,
      },
    });
  }

  if (lowerName.endsWith(".xls") || lowerName.endsWith(".xlsx") || lowerName.endsWith(".csv")) {
    let buffer: ArrayBuffer;

    try {
      buffer = await file.arrayBuffer();
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "读取 Excel 文件内容失败",
        cause: error,
      } as const);
    }

    let XLSX: typeof import("xlsx");

    try {
      XLSX = await import("xlsx");
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: "加载 Excel 解析引擎失败",
        cause: error,
      } as const);
    }

    try {
      if (lowerName.endsWith(".csv")) {
        const text = decodeCsvText(buffer);
        const csvWb = XLSX.read(text, { type: "string", raw: true });

        const out: unknown = XLSX.write(csvWb, {
          type: "array",
          bookType: "xlsx",
        });

        if (out instanceof ArrayBuffer) {
          return ok(parseWorkbookToDataset(XLSX, out, file.name));
        }

        if (ArrayBuffer.isView(out)) {
          const copy = new Uint8Array(out.buffer, out.byteOffset, out.byteLength);

          return ok(parseWorkbookToDataset(XLSX, new Uint8Array(copy).buffer, file.name));
        }

        throw new Error("CSV 转换为工作簿缓冲区失败");
      }

      return ok(parseWorkbookToDataset(XLSX, buffer, file.name));
    } catch (error) {
      return err({
        kind: "ExcelParseError",
        message: error instanceof Error ? error.message : "解析 Excel 课表失败",
        cause: error,
      } as const);
    }
  }

  return err({
    kind: "ExcelParseError",
    message: "仅支持导入 .xls / .xlsx / .csv 排课表或标准 .json 课表文件",
  } as const);
};

export const compactDataset = (dataset: CourseDataset) =>
  ({
    ...dataset,
    schedule: dataset.schedule.map(({ searchText: _s, classText, ...rest }) =>
      classText === undefined || classText === (rest.adminClass ?? "")
        ? rest
        : { ...rest, classText }
    ),
    generalCourses: dataset.generalCourses.map(({ searchText: _s, ...rest }) => rest),
  }) satisfies CourseDataset;

export const exportDatasetToJsonFile = (dataset: CourseDataset) => {
  const rawLabel = dataset.meta?.label;

  const label = rawLabel !== undefined && rawLabel.length > 0 ? rawLabel : "courses-export";

  const safeLabel = label.replaceAll(UNSAFE_FILENAME_CHARS_RE, "_");

  const cleanPayload: CourseDataset = compactDataset({
    ...dataset,
    meta: {
      label,
      source: "remote-json",
      updatedAt: new Date().toISOString(),
      fileName: dataset.meta?.fileName,
    },
  });

  const blob = new Blob([JSON.stringify(cleanPayload)], {
    type: "application/json;charset=utf-8",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safeLabel || "courses"}.json`;
  link.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};

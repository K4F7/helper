import { createEmptyDataset } from "@/domain/selector";
import { CourseDatasetSchema } from "@/domain/types";
import type { CourseDataset } from "@/domain/types";

import { err, ok } from "./errors";
import type { DatasetStorageError, RemoteDatasetError, Result } from "./errors";

const DB_NAME = "course-helper-idb";
const DB_VERSION = 1;
const STORE_NAME = "datasets";
const ACTIVE_KEY = "active-dataset-v2";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("无法打开 IndexedDB"));
    req.onblocked = () => reject(new Error("IndexedDB 被其他标签页阻塞"));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();

  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () =>
        reject(req.error ?? new Error("读取本地课表缓存失败"));
      tx.onabort = () => reject(tx.error ?? new Error("读取本地课表缓存中止"));
    });
  } finally {
    db.close();
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("写入本地课表缓存失败"));
      tx.onabort = () => reject(tx.error ?? new Error("写入本地课表缓存中止"));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDb();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("清除本地课表缓存失败"));
      tx.onabort = () => reject(tx.error ?? new Error("清除本地课表缓存中止"));
    });
  } finally {
    db.close();
  }
}

export async function loadLocalDataset(): Promise<
  Result<CourseDataset | null, DatasetStorageError>
> {
  let raw: unknown;

  try {
    raw = await idbGet<unknown>(ACTIVE_KEY);
  } catch (error) {
    return err({
      kind: "DatasetStorageError",
      message: "读取本地 IndexedDB 课表失败",
      cause: error,
    });
  }

  if (!raw) {
    return ok(null);
  }

  const parsed = CourseDatasetSchema.safeParse(raw);

  if (!parsed.success) {
    return err({
      kind: "DatasetStorageError",
      message: "本地缓存的课表格式已过期，请重新导入",
      cause: parsed.error,
    });
  }

  return ok(parsed.data);
}

export async function saveLocalDataset(
  dataset: CourseDataset
): Promise<Result<void, DatasetStorageError>> {
  try {
    await idbSet(ACTIVE_KEY, dataset);

    return ok(undefined);
  } catch (error) {
    return err({
      kind: "DatasetStorageError",
      message: "保存课表到本地 IndexedDB 失败",
      cause: error,
    });
  }
}

export async function clearLocalDataset(): Promise<
  Result<void, DatasetStorageError>
> {
  try {
    await idbDelete(ACTIVE_KEY);

    return ok(undefined);
  } catch (error) {
    return err({
      kind: "DatasetStorageError",
      message: "清除本地课表缓存失败",
      cause: error,
    });
  }
}

export function shouldRefreshRemoteDataset(
  local: CourseDataset,
  remote: CourseDataset
): boolean {
  if (local.meta?.source !== "remote-json") {
    return false;
  }

  if (local.schedule.length === 0 || remote.schedule.length === 0) {
    return false;
  }

  const localHasExam = local.schedule.some((r) => Boolean(r.exam?.trim()));
  const remoteHasExam = remote.schedule.some((r) => Boolean(r.exam?.trim()));

  if (!localHasExam && remoteHasExam) {
    return true;
  }

  const localTime = Date.parse(local.meta.updatedAt || "");
  const remoteTime = Date.parse(remote.meta?.updatedAt || "");

  if (
    Number.isFinite(remoteTime) &&
    (!Number.isFinite(localTime) || remoteTime > localTime)
  ) {
    return true;
  }

  return false;
}

export async function loadRemoteDataset(
  url: string,
  options?: { revalidate?: boolean }
): Promise<Result<CourseDataset, RemoteDatasetError>> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 15_000);

  try {
    let response: Response;

    try {
      response = await fetch(url, {
        signal: ctrl.signal,
        ...(options?.revalidate ? { cache: "no-cache" as RequestCache } : {}),
      });
    } catch (error) {
      return err({
        kind: "RemoteDatasetError",
        message: `拉取云端课表失败：${url}`,
        cause: error,
      });
    }

    if (!response.ok) {
      return err({
        kind: "RemoteDatasetError",
        message: `云端课表不可用（HTTP ${response.status}）`,
        status: response.status,
      });
    }

    const contentType = (
      response.headers.get("content-type") || ""
    ).toLowerCase();

    if (contentType.includes("text/html")) {
      return err({
        kind: "RemoteDatasetError",
        message: "未找到云端课表 JSON 文件（服务端返回了 HTML 页面）",
        status: response.status,
      });
    }

    let raw: unknown;

    try {
      raw = (await response.json()) as unknown;
    } catch (error) {
      return err({
        kind: "RemoteDatasetError",
        message: "云端课表 JSON 解析失败",
        cause: error,
      });
    }

    const parsed = CourseDatasetSchema.safeParse(raw);

    if (!parsed.success) {
      return err({
        kind: "RemoteDatasetError",
        message: "云端课表 JSON Schema 校验失败",
        cause: parsed.error,
      });
    }

    const decoded = parsed.data;

    return ok({
      ...decoded,
      meta: {
        label: decoded.meta?.label || "云端预置课表",
        source: "remote-json" as const,
        updatedAt: decoded.meta?.updatedAt || "",
        fileName: decoded.meta?.fileName,
      },
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function loadInitialDataset(
  remoteUrl?: string
): Promise<CourseDataset> {
  const local = await loadLocalDataset();

  if (
    local.ok &&
    local.data &&
    (local.data.schedule.length > 0 || local.data.generalCourses.length > 0)
  ) {
    return local.data;
  }

  if (remoteUrl) {
    const remote = await loadRemoteDataset(remoteUrl);

    if (remote.ok) {
      return remote.data;
    }
  }

  return createEmptyDataset();
}

import { createEmptyDataset } from "@/domain/selector";
import { CourseDatasetSchema } from "@/domain/types";
import type { CourseDataset } from "@/domain/types";

import { err, ok } from "./errors";

const DB_NAME = "course-helper-idb";
const DB_VERSION = 1;
const STORE_NAME = "datasets";
const ACTIVE_KEY = "active-dataset-v2";

const openDb = async () => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.addEventListener("upgradeneeded", () => {
      const opened = req.result;

      if (!opened.objectStoreNames.contains(STORE_NAME)) {
        opened.createObjectStore(STORE_NAME);
      }
    });

    req.addEventListener("success", () => {
      resolve(req.result);
    });
    req.addEventListener("error", () => {
      reject(req.error ?? new Error("无法打开 IndexedDB"));
    });
    req.addEventListener("blocked", () => {
      reject(new Error("IndexedDB 被其他标签页阻塞"));
    });
  });

  return db;
};

const idbGet = async (key: string) => {
  const db = await openDb();

  try {
    return await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);

      req.addEventListener("success", () => {
        resolve(req.result ?? null);
      });
      req.addEventListener("error", () => {
        reject(req.error ?? new Error("读取本地课表缓存失败"));
      });
      tx.addEventListener("abort", () => {
        reject(tx.error ?? new Error("读取本地课表缓存中止"));
      });
    });
  } finally {
    db.close();
  }
};

const idbSet = async (key: string, value: CourseDataset) => {
  const db = await openDb();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(value, key);

      tx.addEventListener("complete", () => {
        resolve();
      });
      tx.addEventListener("error", () => {
        reject(tx.error ?? new Error("写入本地课表缓存失败"));
      });
      tx.addEventListener("abort", () => {
        reject(tx.error ?? new Error("写入本地课表缓存中止"));
      });
    });
  } finally {
    db.close();
  }
};

const idbDelete = async (key: string) => {
  const db = await openDb();

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);

      tx.addEventListener("complete", () => {
        resolve();
      });
      tx.addEventListener("error", () => {
        reject(tx.error ?? new Error("清除本地课表缓存失败"));
      });
      tx.addEventListener("abort", () => {
        reject(tx.error ?? new Error("清除本地课表缓存中止"));
      });
    });
  } finally {
    db.close();
  }
};

const loadLocalDataset = async () => {
  let raw: unknown;

  try {
    raw = await idbGet(ACTIVE_KEY);
  } catch (error) {
    return err({
      kind: "DatasetStorageError",
      message: "读取本地 IndexedDB 课表失败",
      cause: error,
    } as const);
  }

  if (raw === null || raw === undefined) {
    return ok(null);
  }

  const parsed = CourseDatasetSchema.safeParse(raw);

  if (!parsed.success) {
    return err({
      kind: "DatasetStorageError",
      message: "本地缓存的课表格式已过期，请重新导入",
      cause: parsed.error,
    } as const);
  }

  return ok(parsed.data);
};

export const saveLocalDataset = async (dataset: CourseDataset) => {
  try {
    await idbSet(ACTIVE_KEY, dataset);

    return ok(undefined);
  } catch (error) {
    return err({
      kind: "DatasetStorageError",
      message: "保存课表到本地 IndexedDB 失败",
      cause: error,
    } as const);
  }
};

export const clearLocalDataset = async () => {
  try {
    await idbDelete(ACTIVE_KEY);

    return ok(undefined);
  } catch (error) {
    return err({
      kind: "DatasetStorageError",
      message: "清除本地课表缓存失败",
      cause: error,
    } as const);
  }
};

export const shouldRefreshRemoteDataset = (local: CourseDataset, remote: CourseDataset) => {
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

  const localTime = Date.parse(local.meta.updatedAt ?? "");
  const remoteTime = Date.parse(remote.meta?.updatedAt ?? "");

  if (Number.isFinite(remoteTime) && (!Number.isFinite(localTime) || remoteTime > localTime)) {
    return true;
  }

  return false;
};

export const loadRemoteDataset = async (url: string, options?: { revalidate?: boolean }) => {
  const ctrl = new AbortController();

  const timer = window.setTimeout(() => {
    ctrl.abort();
  }, 15_000);

  try {
    let response: Response;
    const init: RequestInit = { signal: ctrl.signal };

    if (options?.revalidate === true) {
      init.cache = "no-cache";
    }

    try {
      response = await fetch(url, init);
    } catch (error) {
      return err({
        kind: "RemoteDatasetError",
        message: `拉取云端课表失败：${url}`,
        cause: error,
      } as const);
    }

    if (!response.ok) {
      return err({
        kind: "RemoteDatasetError",
        message: `云端课表不可用（HTTP ${response.status}）`,
        status: response.status,
      } as const);
    }

    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();

    if (contentType.includes("text/html")) {
      return err({
        kind: "RemoteDatasetError",
        message: "未找到云端课表 JSON 文件（服务端返回了 HTML 页面）",
        status: response.status,
      } as const);
    }

    let raw: unknown;

    try {
      raw = await response.json();
    } catch (error) {
      return err({
        kind: "RemoteDatasetError",
        message: "云端课表 JSON 解析失败",
        cause: error,
      } as const);
    }

    const parsed = CourseDatasetSchema.safeParse(raw);

    if (!parsed.success) {
      return err({
        kind: "RemoteDatasetError",
        message: "云端课表 JSON Schema 校验失败",
        cause: parsed.error,
      } as const);
    }

    const decoded = parsed.data;
    const rawLabel = decoded.meta?.label;

    const label = rawLabel !== undefined && rawLabel.length > 0 ? rawLabel : "云端预置课表";

    return ok({
      ...decoded,
      meta: {
        label,
        source: "remote-json" as const,
        updatedAt: decoded.meta?.updatedAt ?? "",
        fileName: decoded.meta?.fileName,
      },
    });
  } finally {
    window.clearTimeout(timer);
  }
};

export const loadInitialDataset = async (remoteUrl?: string) => {
  const local = await loadLocalDataset();

  if (
    local.ok &&
    local.data &&
    (local.data.schedule.length > 0 || local.data.generalCourses.length > 0)
  ) {
    return { dataset: local.data, freshlyFetchedRemote: false };
  }

  if (remoteUrl !== undefined && remoteUrl.length > 0) {
    const remote = await loadRemoteDataset(remoteUrl);

    if (remote.ok) {
      await saveLocalDataset(remote.data);

      return { dataset: remote.data, freshlyFetchedRemote: true };
    }
  }

  return { dataset: createEmptyDataset(), freshlyFetchedRemote: false };
};

import { Context, Effect, Layer, Schema } from 'effect';
import { createEmptyDataset } from '@/domain/selector';
import { CourseDatasetSchema, type CourseDataset } from '@/domain/types';
import { DatasetStorageError, RemoteDatasetError } from './errors';

const DB_NAME = 'course-helper-idb';
const DB_VERSION = 1;
const STORE_NAME = 'datasets';
const ACTIVE_KEY = 'active-dataset-v2';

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
    req.onerror = () => reject(req.error ?? new Error('无法打开 IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB 被其他标签页阻塞'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('读取本地课表缓存失败'));
      tx.onabort = () => reject(tx.error ?? new Error('读取本地课表缓存中止'));
    });
  } finally {
    db.close();
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('写入本地课表缓存失败'));
      tx.onabort = () => reject(tx.error ?? new Error('写入本地课表缓存中止'));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('清除本地课表缓存失败'));
      tx.onabort = () => reject(tx.error ?? new Error('清除本地课表缓存中止'));
    });
  } finally {
    db.close();
  }
}

export interface DatasetRepositoryShape {
  readonly loadLocal: () => Effect.Effect<CourseDataset | null, DatasetStorageError>;
  readonly saveLocal: (dataset: CourseDataset) => Effect.Effect<void, DatasetStorageError>;
  readonly clearLocal: () => Effect.Effect<void, DatasetStorageError>;
  readonly loadRemote: (url: string) => Effect.Effect<CourseDataset, RemoteDatasetError>;
}

/**
 * Effect v4 Service 抽象：
 * - v1 本地自用：IndexedDB 存储上传解析后的 Excel
 * - v2 公开托管：无需改业务代码，只需配置云端 JSON URL（CF Pages 静态目录或 R2）即可优先/兜底拉取
 */
export class DatasetRepository extends Context.Service<
  DatasetRepository,
  DatasetRepositoryShape
>()('@course-helper/DatasetRepository') {}

export const BrowserDatasetRepositoryLive = Layer.succeed(DatasetRepository, {
  loadLocal: () =>
    Effect.gen(function* () {
      const raw = yield* Effect.tryPromise({
        try: () => idbGet<unknown>(ACTIVE_KEY),
        catch: (cause) => new DatasetStorageError({ message: '读取本地 IndexedDB 课表失败', cause }),
      });
      if (!raw) return null;
      return yield* Schema.decodeUnknownEffect(CourseDatasetSchema)(raw).pipe(
        Effect.mapError(
          (cause) => new DatasetStorageError({ message: '本地缓存的课表格式已过期，请重新导入', cause }),
        ),
      );
    }),

  saveLocal: (dataset) =>
    Effect.tryPromise({
      try: () => idbSet(ACTIVE_KEY, dataset),
      catch: (cause) => new DatasetStorageError({ message: '保存课表到本地 IndexedDB 失败', cause }),
    }),

  clearLocal: () =>
    Effect.tryPromise({
      try: () => idbDelete(ACTIVE_KEY),
      catch: (cause) => new DatasetStorageError({ message: '清除本地课表缓存失败', cause }),
    }),

  loadRemote: (url) =>
    Effect.gen(function* () {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 15_000);
      try {
        const response = yield* Effect.tryPromise({
          try: () => fetch(url, { signal: ctrl.signal }),
          catch: (cause) => new RemoteDatasetError({ message: `拉取云端课表失败：${url}`, cause }),
        });

        if (!response.ok) {
          return yield* Effect.fail(
            new RemoteDatasetError({
              message: `云端课表不可用（HTTP ${response.status}）`,
              status: response.status,
            }),
          );
        }

        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          return yield* Effect.fail(
            new RemoteDatasetError({
              message: '未找到云端课表 JSON 文件（服务端返回了 HTML 页面）',
              status: response.status,
            }),
          );
        }

        const raw = yield* Effect.tryPromise({
          try: () => response.json() as Promise<unknown>,
          catch: (cause) => new RemoteDatasetError({ message: '云端课表 JSON 解析失败', cause }),
        });

        const decoded = yield* Schema.decodeUnknownEffect(CourseDatasetSchema)(raw).pipe(
          Effect.mapError(
            (cause) => new RemoteDatasetError({ message: '云端课表 JSON Schema 校验失败', cause }),
          ),
        );

        return {
          ...decoded,
          meta: {
            label: decoded.meta?.label || '云端预置课表',
            source: 'remote-json' as const,
            updatedAt: decoded.meta?.updatedAt || new Date().toISOString(),
            fileName: decoded.meta?.fileName,
          },
        };
      } finally {
        window.clearTimeout(timer);
      }
    }),
});

export const loadInitialDataset = Effect.fn('loadInitialDataset')(function* (remoteUrl?: string) {
  const repo = yield* DatasetRepository;

  const local = yield* repo.loadLocal().pipe(Effect.catch(() => Effect.succeed(null)));
  if (local && (local.schedule.length > 0 || local.generalCourses.length > 0)) {
    return local;
  }

  if (remoteUrl) {
    const remote = yield* repo.loadRemote(remoteUrl).pipe(Effect.catch(() => Effect.succeed(null)));
    if (remote) return remote;
  }

  return createEmptyDataset();
});

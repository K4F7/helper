import { Effect, ManagedRuntime } from 'effect';
import type { CourseDataset } from '@/domain/types';
import {
  BrowserDatasetRepositoryLive,
  DatasetRepository,
  loadInitialDataset,
} from './datasetRepo';
import { parseUploadedFile } from './excelParser';

export const appRuntime = ManagedRuntime.make(BrowserDatasetRepositoryLive);

export const REMOTE_DATASET_URL: string =
  (import.meta.env.VITE_REMOTE_DATASET_URL as string | undefined) || '/courses-262.json';

export function runLoadInitialDataset(): Promise<CourseDataset> {
  // Prefer user's local IndexedDB dataset; keep onboarding Step 1 optional for remote JSON source
  return appRuntime.runPromise(loadInitialDataset(undefined));
}

export function runImportAndSaveFile(file: File): Promise<CourseDataset> {
  const program = Effect.gen(function* () {
    const dataset = yield* parseUploadedFile(file);
    const repo = yield* DatasetRepository;
    yield* repo.saveLocal(dataset).pipe(Effect.catch(() => Effect.void));
    return dataset;
  });
  return appRuntime.runPromise(program);
}

export function runLoadRemoteDataset(url: string): Promise<CourseDataset> {
  const program = Effect.gen(function* () {
    const repo = yield* DatasetRepository;
    const dataset = yield* repo.loadRemote(url);
    yield* repo.saveLocal(dataset).pipe(Effect.catch(() => Effect.void));
    return dataset;
  });
  return appRuntime.runPromise(program);
}

export function runClearLocalDataset(): Promise<void> {
  const program = Effect.gen(function* () {
    const repo = yield* DatasetRepository;
    yield* repo.clearLocal();
  });
  return appRuntime.runPromise(program);
}

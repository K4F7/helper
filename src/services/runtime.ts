import type { CourseDataset } from "@/domain/types";

import {
  clearLocalDataset,
  loadInitialDataset,
  loadRemoteDataset,
  saveLocalDataset,
} from "./datasetRepo";
import { err, ok } from "./errors";
import type {
  DatasetStorageError,
  ExcelParseError,
  RemoteDatasetError,
  Result,
} from "./errors";
import { parseUploadedFile } from "./excelParser";

export const REMOTE_DATASET_URL: string =
  import.meta.env.VITE_REMOTE_DATASET_URL || "/courses-262.json";

export function runLoadInitialDataset(): Promise<CourseDataset> {
  // Prefer user's local IndexedDB dataset; keep onboarding Step 1 optional for remote JSON source
  return loadInitialDataset(undefined);
}

export async function runImportAndSaveFile(
  file: File
): Promise<Result<CourseDataset, ExcelParseError>> {
  const parsed = await parseUploadedFile(file);

  if (!parsed.ok) {
    return err(parsed.error);
  }

  // Best-effort IndexedDB cache write; quota/private-mode errors must not block import
  await saveLocalDataset(parsed.data);

  return ok(parsed.data);
}

export async function runLoadRemoteDataset(
  url: string,
  options?: { revalidate?: boolean; skipSave?: boolean }
): Promise<Result<CourseDataset, RemoteDatasetError>> {
  const loaded = await loadRemoteDataset(url, {
    revalidate: options?.revalidate,
  });

  if (!loaded.ok) {
    return err(loaded.error);
  }

  if (!options?.skipSave) {
    // Best-effort IndexedDB cache write; quota/private-mode errors must not block load
    await saveLocalDataset(loaded.data);
  }

  return ok(loaded.data);
}

export async function runSaveLocalDataset(
  dataset: CourseDataset
): Promise<void> {
  await saveLocalDataset(dataset);
}

export { shouldRefreshRemoteDataset } from "./datasetRepo";

export function runClearLocalDataset(): Promise<
  Result<void, DatasetStorageError>
> {
  return clearLocalDataset();
}

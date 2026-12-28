import type { CourseDataset } from "@/domain/types";

import {
  clearLocalDataset,
  loadInitialDataset,
  loadRemoteDataset,
  saveLocalDataset,
} from "./datasetRepo";
import { err, ok } from "./errors";
import { parseUploadedFile } from "./excelParser";

const envRemoteDatasetUrl = import.meta.env.VITE_REMOTE_DATASET_URL;

export const REMOTE_DATASET_URL =
  envRemoteDatasetUrl !== undefined && envRemoteDatasetUrl.length > 0
    ? envRemoteDatasetUrl
    : "/courses-262.json";

export const runLoadInitialDataset = async () => {
  const dataset = await loadInitialDataset(undefined);

  return dataset;
};

export const runImportAndSaveFile = async (file: File) => {
  const parsed = await parseUploadedFile(file);

  if (!parsed.ok) {
    return err(parsed.error);
  }

  await saveLocalDataset(parsed.data);

  return ok(parsed.data);
};

export const runLoadRemoteDataset = async (
  url: string,
  options?: { revalidate?: boolean; skipSave?: boolean }
) => {
  const loaded = await loadRemoteDataset(url, {
    revalidate: options?.revalidate,
  });

  if (!loaded.ok) {
    return err(loaded.error);
  }

  if (options?.skipSave !== true) {
    await saveLocalDataset(loaded.data);
  }

  return ok(loaded.data);
};

export const runSaveLocalDataset = async (dataset: CourseDataset) => {
  await saveLocalDataset(dataset);
};

export { shouldRefreshRemoteDataset } from "./datasetRepo";

export const runClearLocalDataset = async () => {
  const result = await clearLocalDataset();

  return result;
};

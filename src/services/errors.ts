export interface ExcelParseError {
  readonly kind: "ExcelParseError";
  readonly message: string;
  readonly cause?: unknown;
}

export interface DatasetStorageError {
  readonly kind: "DatasetStorageError";
  readonly message: string;
  readonly cause?: unknown;
}

export interface RemoteDatasetError {
  readonly kind: "RemoteDatasetError";
  readonly message: string;
  readonly status?: number;
  readonly cause?: unknown;
}

export type AppError =
  | ExcelParseError
  | DatasetStorageError
  | RemoteDatasetError;

export type Result<T, E = AppError> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: E };

export const ok = <T>(data: T) =>
  ({ ok: true, data }) satisfies Result<T, never>;

export const err = <E>(error: E) =>
  ({ ok: false, error }) satisfies Result<never, E>;

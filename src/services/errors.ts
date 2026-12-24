import { Data } from 'effect';

export class ExcelParseError extends Data.TaggedError('ExcelParseError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export class DatasetStorageError extends Data.TaggedError('DatasetStorageError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export class RemoteDatasetError extends Data.TaggedError('RemoteDatasetError')<{
  readonly message: string;
  readonly status?: number;
  readonly cause?: unknown;
}> {}

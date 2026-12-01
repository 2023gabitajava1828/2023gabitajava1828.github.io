export type StorageErrorCode =
  | 'REVISION_CONFLICT'
  | 'COMMIT_ID_REUSED'
  | 'WORKSPACE_LOCKED'
  | 'WORKSPACE_NOT_FOUND'
  | 'INVALID_PASSPHRASE_OR_CORRUPT'
  | 'UNSUPPORTED_VERSION'
  | 'INVALID_JSON'
  | 'INVALID_DATA'
  | 'LIMIT_EXCEEDED'
  | 'CORRUPT_BACKUP'
  | 'INVALID_IMPORT_TOKEN'
  | 'QUOTA_EXCEEDED'
  | 'STORAGE_UNAVAILABLE'
  | 'STORAGE_BLOCKED'
  | 'DATABASE_CLOSED'
  | 'CRYPTO_UNAVAILABLE'
  | 'COMPRESSION_UNAVAILABLE'
  | 'TRANSACTION_FAILED'
  | 'OPERATION_ABORTED'
  | 'BACKUP_TOO_LARGE';

export interface StorageErrorDetails {
  readonly expectedRevision?: number | null;
  readonly actualRevision?: number | null;
  readonly limit?: string;
}

/** Stable code + nonsecret diagnostics. Imported data is never echoed. */
export class StorageError extends Error {
  readonly name = 'StorageError';
  readonly details: Readonly<StorageErrorDetails>;
  constructor(
    readonly code: StorageErrorCode,
    details: StorageErrorDetails = {},
  ) {
    super(code);
    this.details = Object.freeze({ ...details });
  }
}

export function storageFailure(error: unknown): StorageError {
  if (error instanceof StorageError) return error;
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  if (name === 'QuotaExceededError') return new StorageError('QUOTA_EXCEEDED');
  if (name === 'VersionError') return new StorageError('UNSUPPORTED_VERSION');
  if (name === 'InvalidStateError') return new StorageError('DATABASE_CLOSED');
  if (name === 'SecurityError' || name === 'NotSupportedError')
    return new StorageError('STORAGE_UNAVAILABLE');
  return new StorageError('TRANSACTION_FAILED');
}

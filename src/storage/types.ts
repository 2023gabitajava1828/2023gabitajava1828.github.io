/** Public storage contract. No domain, UI, browser I/O or secrets in these types. */
export const STORAGE_SCHEMA_VERSION = 1 as const;
/** Database layout version; serialized document/event versions stay 1. */
export const STORAGE_DATABASE_VERSION = 2 as const;
export const BACKUP_VERSION = 1 as const;
export type BackupEnvelopeVersion = 1 | 2;
export type BackupCompression = 'gzip';
export const COLLECTIONS = ['games', 'groups', 'presets', 'scenarios', 'settings', 'history'] as const;
export type Collection = (typeof COLLECTIONS)[number];
export type WritableCollection = Exclude<Collection, 'games'>;
export type ExpectedRevision = number | null;

export interface WorkspaceInfo {
  readonly id: string;
  readonly label: string;
  readonly protection: 'plain' | 'encrypted';
  readonly createdAt: string;
  readonly lockEpoch: number;
}

declare const sessionBrand: unique symbol;
/** Valid only in its owning LocalStore. The actual key is never on this object. */
export interface WorkspaceSession {
  readonly [sessionBrand]: true;
  readonly workspaceId: string;
  readonly encrypted: boolean;
}

export type WorkspaceProtection =
  | { readonly mode: 'plain' }
  | { readonly mode: 'encrypted'; readonly passphrase: string };

export interface StoredDocument<T = unknown> {
  readonly id: string;
  readonly revision: number;
  readonly value: T;
}

/** Only storage coordination headers are shared; payloads remain domain-owned. */
export interface GameSnapshotHeader {
  readonly id: string;
  readonly revision: number;
  readonly lastSequence: number;
}

export interface GameEventHeader {
  readonly id: string;
  readonly gameId: string;
  readonly commandId: string;
  readonly sequence: number;
  readonly revision: number;
  readonly index: number;
  readonly batchSize: number;
}

export interface GameCommitInput<
  S extends GameSnapshotHeader = GameSnapshotHeader,
  E extends GameEventHeader = GameEventHeader,
> {
  readonly gameId: string;
  readonly expectedRevision: ExpectedRevision;
  readonly snapshot: S;
  readonly events: readonly E[];
  readonly commitId: string;
}

export interface CommitResult {
  readonly revision: number;
  readonly lastSequence: number;
  readonly replayed: boolean;
}

export type StorageChange =
  | {
      readonly type: 'document-changed';
      readonly workspaceId: string;
      readonly collection: Collection;
      readonly id: string;
      readonly revision: number;
    }
  | { readonly type: 'workspace-created'; readonly workspaceId: string }
  | { readonly type: 'workspace-locked'; readonly workspaceId: string; readonly lockEpoch: number }
  | { readonly type: 'workspace-deleted'; readonly workspaceId: string }
  | { readonly type: 'data-reset' }
  | { readonly type: 'closed' };

export interface HistoryValidationContext {
  /** Forward to a Worker/other trusted cancellable validator. */
  readonly signal?: AbortSignal;
}

export interface OpenLocalStoreOptions {
  /** Override only for isolation, tests or an explicitly separate application. */
  readonly name?: string;
  /** Trusted, synchronous app validation. recordId is the actual storage key;
   * validate identity-bearing payloads against it. No mutation or I/O. */
  readonly validateDocument?: (collection: Collection, value: unknown, recordId: string) => void;
  /** Trusted event-version/domain validation, including events in a backup. */
  readonly validateEvent?: (value: unknown) => void;
  /** Trusted full replay + exact final snapshot comparison for backup boundaries. */
  readonly validateGameHistory?: (
    snapshot: unknown,
    events: readonly unknown[],
    context: HistoryValidationContext,
  ) => void | Promise<void>;
  /** Disabling notifications does not disable persisted revision/lock checks. */
  readonly broadcast?: boolean;
  readonly onBlocked?: () => void;
}

export type BackupSelection =
  | { readonly kind: 'workspaces'; readonly sessions: readonly WorkspaceSession[] }
  | { readonly kind: 'game'; readonly session: WorkspaceSession; readonly gameId: string }
  | {
      readonly kind: 'collections';
      readonly session: WorkspaceSession;
      readonly collections: readonly Collection[];
    };

export interface BackupExportOptions {
  readonly passphrase?: string;
  readonly compression?: BackupCompression;
  readonly signal?: AbortSignal;
}

export interface ImportSummary {
  readonly version: BackupEnvelopeVersion;
  readonly encrypted: boolean;
  readonly compression?: BackupCompression;
  readonly workspaceCount: number;
  readonly documentCount: number;
  readonly gameCount: number;
  readonly eventCount: number;
  readonly labels: readonly string[];
  /** Structural validity is not source authenticity or tested rule support. */
  readonly rulesRequireAppValidation: true;
}

declare const importBrand: unique symbol;
/** No caller-supplied payload or matching-looking object can authorize restore. */
export interface StagedImport {
  readonly [importBrand]: true;
  readonly summary: ImportSummary;
}

export interface StorageStatus {
  readonly usage?: number;
  readonly quota?: number;
  readonly persisted?: boolean;
}

export interface LocalStore {
  listWorkspaces(): Promise<WorkspaceInfo[]>;
  createWorkspace(input: { label: string; protection: WorkspaceProtection }): Promise<WorkspaceSession>;
  unlockWorkspace(workspaceId: string, passphrase?: string): Promise<WorkspaceSession>;
  /** Forget only this token/key reference in this instance; idempotent, no I/O,
   * no persisted lock epoch or notification, and no effect on other sessions. */
  discardSession(session: WorkspaceSession): void;
  lock(session: WorkspaceSession): Promise<void>;
  /** The app must obtain explicit user confirmation before calling deletion. */
  deleteWorkspace(session: WorkspaceSession): Promise<void>;
  /** Atomically clears this database only. Does not clear origin storage/cache. */
  resetAllData(): Promise<void>;
  refreshSession(session: WorkspaceSession): Promise<void>;
  read<T = unknown>(
    session: WorkspaceSession,
    collection: Collection,
    id: string,
  ): Promise<StoredDocument<T> | null>;
  list<T = unknown>(session: WorkspaceSession, collection: Collection): Promise<StoredDocument<T>[]>;
  put<T>(
    session: WorkspaceSession,
    collection: WritableCollection,
    id: string,
    value: T,
    options: { expectedRevision: ExpectedRevision },
  ): Promise<StoredDocument<T>>;
  delete(
    session: WorkspaceSession,
    collection: Collection,
    id: string,
    options: { expectedRevision: number },
  ): Promise<void>;
  commitGame<S extends GameSnapshotHeader, E extends GameEventHeader>(
    session: WorkspaceSession,
    input: GameCommitInput<S, E>,
  ): Promise<CommitResult>;
  readGameEvents<T = unknown>(
    session: WorkspaceSession,
    gameId: string,
    options?: { afterSequence?: number; limit?: number },
  ): Promise<T[]>;
  subscribe(listener: (change: StorageChange) => void): () => void;
  storageStatus(): Promise<StorageStatus>;
  requestPersistence(): Promise<boolean | undefined>;
  exportBackup(selection: BackupSelection, options?: BackupExportOptions): Promise<Blob>;
  stageImport(
    input: Blob | string,
    options?: { passphrase?: string; signal?: AbortSignal },
  ): Promise<StagedImport>;
  releaseImport(stage: StagedImport): void;
  restoreImport(
    stage: StagedImport,
    options: { protection: WorkspaceProtection; labelSuffix?: string; signal?: AbortSignal },
  ): Promise<WorkspaceInfo[]>;
  close(): void;
}

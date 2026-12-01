import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { StorageError, storageFailure } from './errors';
import {
  canonicalJson,
  cloneJson,
  collection,
  expectedRevision,
  freezeJson,
  id,
  integer,
  label,
  LIMITS,
  object,
  recordKey,
  type JsonValue,
} from './json';
import {
  createWorkspaceKey,
  decodeValue,
  encodeValue,
  randomId,
  sha256,
  unlockWorkspaceKey,
  type StoredProtection,
} from './crypto';
import {
  assertBatch,
  commitAad,
  documentAad,
  eventAad,
  eventHeader,
  resetEpochRow,
  snapshotHeader,
  workspaceInfo,
  workspaceRow,
  type CommitRow,
  type DocumentRow,
  type EventRow,
  type StorageDatabase,
  type WorkspaceRow,
} from './schema';
import {
  importSummary,
  parseBackup,
  serializeBackup,
  validateAppDocument,
  validateAppEvent,
  validateBundle,
  validateBundleHistories,
  type BackupBundle,
  type BackupDocument,
  type BackupWorkspace,
} from './backup';
import { awaitAbortable, checkAbort } from './operation';
import { STORAGE_DATABASE_VERSION } from './types';
import type {
  BackupSelection,
  BackupExportOptions,
  Collection,
  CommitResult,
  GameCommitInput,
  GameEventHeader,
  GameSnapshotHeader,
  LocalStore,
  OpenLocalStoreOptions,
  StagedImport,
  StorageChange,
  StoredDocument,
  WorkspaceInfo,
  WorkspaceProtection,
  WorkspaceSession,
  WritableCollection,
} from './types';

const USER_STORE_NAMES = ['workspaces', 'documents', 'events', 'commits'] as const;
const STORE_NAMES = [...USER_STORE_NAMES, 'metadata'] as const;
type Transaction<M extends 'readonly' | 'readwrite'> = IDBPTransaction<
  StorageDatabase,
  typeof STORE_NAMES,
  M
>;
interface SessionState {
  workspaceId: string;
  epoch: number;
  key: CryptoKey | undefined;
}
interface ImportState {
  bundle: BackupBundle;
  status: 'ready' | 'restoring';
  resetEpoch: number;
  controller?: AbortController;
}
interface BackupOperation {
  epoch: number;
  resetEpoch: number;
  controller: AbortController;
  signal: AbortSignal;
}
class ExistingReceipt extends Error {}

function compareRevision(row: DocumentRow | undefined, expected: number | null): void {
  const actual = row?.revision ?? null;
  if (actual !== expected || row?.deleted)
    throw new StorageError('REVISION_CONFLICT', { expectedRevision: expected, actualRevision: actual });
}

function nextRevision(expected: number | null): number {
  const result = expected === null ? 1 : expected + 1;
  integer(result, 1);
  return result;
}

function checkDocumentRow(
  row: DocumentRow,
  workspaceId: string,
  collectionName?: Collection,
  documentId?: string,
): void {
  if (row.schemaVersion !== 1) throw new StorageError('UNSUPPORTED_VERSION');
  recordKey(row.id);
  collection(row.collection);
  integer(row.revision, 1);
  if (
    row.workspaceId !== workspaceId ||
    (collectionName !== undefined && row.collection !== collectionName) ||
    (documentId !== undefined && row.id !== documentId) ||
    typeof row.deleted !== 'boolean'
  )
    throw new StorageError('INVALID_DATA');
  if (row.deleted) {
    if (row.payload !== null || row.lastSequence !== null) throw new StorageError('INVALID_DATA');
  } else {
    if (!row.payload) throw new StorageError('INVALID_DATA');
    if (row.collection === 'games') integer(row.lastSequence);
    else if (row.lastSequence !== null) throw new StorageError('INVALID_DATA');
  }
}

class BrowserLocalStore implements LocalStore {
  #db: IDBPDatabase<StorageDatabase>;
  #options: OpenLocalStoreOptions;
  #closed = false;
  #operationEpoch = 0;
  #operations = new Set<AbortController>();
  #sessions = new WeakMap<WorkspaceSession, SessionState>();
  #sessionTokens = new Set<WorkspaceSession>();
  #imports = new WeakMap<StagedImport, ImportState>();
  #listeners = new Set<(change: StorageChange) => void>();
  #channel: BroadcastChannel | undefined;

  constructor(db: IDBPDatabase<StorageDatabase>, options: OpenLocalStoreOptions) {
    this.#db = db;
    this.#options = options;
    if (options.broadcast !== false && typeof BroadcastChannel !== 'undefined') {
      try {
        this.#channel = new BroadcastChannel(`${db.name}:changes:v1`);
        this.#channel.onmessage = (event) => this.#receive(event.data);
      } catch {
        /* CAS and lockEpoch remain authoritative without notifications. */
      }
    }
  }

  #assertOpen(): void {
    if (this.#closed) throw new StorageError('DATABASE_CLOSED');
  }

  #cancelOperations(): void {
    this.#operationEpoch++;
    for (const controller of this.#operations) controller.abort();
    this.#operations.clear();
  }

  #checkOperation(operation: BackupOperation): void {
    this.#assertOpen();
    checkAbort(operation.signal);
    if (operation.epoch !== this.#operationEpoch) throw new StorageError('OPERATION_ABORTED');
  }

  async #verifyOperation<M extends 'readonly' | 'readwrite'>(
    operation: BackupOperation,
    transaction?: Transaction<M>,
  ): Promise<void> {
    this.#checkOperation(operation);
    const epoch = transaction
      ? resetEpochRow(await transaction.objectStore('metadata').get('reset-epoch')).resetEpoch
      : await this.#transaction(
          'readonly',
          async (tx) => resetEpochRow(await tx.objectStore('metadata').get('reset-epoch')).resetEpoch,
        );
    this.#checkOperation(operation);
    if (epoch !== operation.resetEpoch) throw new StorageError('OPERATION_ABORTED');
  }

  async #withOperation<T>(
    signal: AbortSignal | undefined,
    action: (operation: BackupOperation) => Promise<T>,
  ): Promise<T> {
    this.#assertOpen();
    checkAbort(signal);
    const controller = new AbortController(),
      abort = () => controller.abort();
    const operation: BackupOperation = {
      epoch: this.#operationEpoch,
      resetEpoch: 0,
      controller,
      signal: controller.signal,
    };
    this.#operations.add(controller);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) controller.abort();
    try {
      operation.resetEpoch = await this.#transaction(
        'readonly',
        async (tx) => resetEpochRow(await tx.objectStore('metadata').get('reset-epoch')).resetEpoch,
      );
      this.#checkOperation(operation);
      return await action(operation);
    } finally {
      signal?.removeEventListener('abort', abort);
      this.#operations.delete(controller);
    }
  }

  #session(token: WorkspaceSession): SessionState {
    this.#assertOpen();
    const state = this.#sessions.get(token);
    if (!state) throw new StorageError('WORKSPACE_LOCKED');
    return state;
  }

  #newSession(workspace: WorkspaceRow, key?: CryptoKey): WorkspaceSession {
    const token = Object.freeze({
      workspaceId: workspace.id,
      encrypted: workspace.protection.mode === 'encrypted',
    }) as WorkspaceSession;
    this.#sessions.set(token, { workspaceId: workspace.id, epoch: workspace.lockEpoch, key });
    this.#sessionTokens.add(token);
    return token;
  }

  #invalidate(workspaceId: string, beforeEpoch?: number): void {
    for (const token of this.#sessionTokens) {
      const state = this.#sessions.get(token);
      if (
        token.workspaceId === workspaceId &&
        (beforeEpoch === undefined || (state && state.epoch < beforeEpoch))
      ) {
        this.#sessions.delete(token);
        this.#sessionTokens.delete(token);
      }
    }
  }

  #emit(change: StorageChange, broadcast = true): void {
    for (const listener of this.#listeners) {
      try {
        listener(change);
      } catch {
        /* UI errors cannot undo a completed write. */
      }
    }
    if (broadcast && change.type !== 'closed') {
      try {
        this.#channel?.postMessage(change);
      } catch {
        /* Best-effort invalidation. */
      }
    }
  }

  #receive(input: unknown): void {
    if (this.#closed) return;
    try {
      const message = object(input);
      if (message.type === 'data-reset') {
        this.#cancelOperations();
        this.#sessions = new WeakMap();
        this.#sessionTokens.clear();
        this.#imports = new WeakMap();
        this.#emit({ type: 'data-reset' }, false);
        return;
      }
      id(message.workspaceId);
      if (message.type === 'workspace-locked') {
        integer(message.lockEpoch);
        this.#invalidate(message.workspaceId, message.lockEpoch);
        this.#emit(
          { type: 'workspace-locked', workspaceId: message.workspaceId, lockEpoch: message.lockEpoch },
          false,
        );
      } else if (message.type === 'document-changed') {
        collection(message.collection);
        recordKey(message.id);
        integer(message.revision, 1);
        this.#emit(
          {
            type: 'document-changed',
            workspaceId: message.workspaceId,
            collection: message.collection,
            id: message.id,
            revision: message.revision,
          },
          false,
        );
      } else if (message.type === 'workspace-created') {
        this.#emit({ type: 'workspace-created', workspaceId: message.workspaceId }, false);
      } else if (message.type === 'workspace-deleted') {
        this.#invalidate(message.workspaceId);
        this.#emit({ type: 'workspace-deleted', workspaceId: message.workspaceId }, false);
      }
    } catch {
      /* Ignore malformed same-origin notification data. */
    }
  }

  async #transaction<M extends 'readonly' | 'readwrite', T>(
    mode: M,
    action: (transaction: Transaction<M>) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    this.#assertOpen();
    checkAbort(signal);
    let transaction: Transaction<M>;
    try {
      transaction = this.#db.transaction(
        STORE_NAMES,
        mode,
        mode === 'readwrite' ? { durability: 'strict' } : undefined,
      );
    } catch (error) {
      if (mode === 'readwrite' && error instanceof TypeError)
        transaction = this.#db.transaction(STORE_NAMES, mode);
      else throw storageFailure(error);
    }
    const completion = transaction.done;
    void completion.catch(() => undefined);
    const abort = () => {
      try {
        transaction.abort();
      } catch {
        /* Already complete/aborted. */
      }
    };
    signal?.addEventListener('abort', abort, { once: true });
    try {
      checkAbort(signal);
      // Callers await IndexedDB requests only inside this callback.
      const result = await action(transaction);
      await completion;
      return result;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        /* It may already be completed/aborted. */
      }
      await completion.catch(() => undefined);
      if (error instanceof ExistingReceipt) throw error;
      if (signal?.aborted) throw new StorageError('OPERATION_ABORTED');
      throw storageFailure(error);
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }

  async #checkSession<M extends 'readonly' | 'readwrite'>(
    transaction: Transaction<M>,
    token: WorkspaceSession,
  ): Promise<SessionState> {
    const state = this.#session(token);
    const stored = await transaction.objectStore('workspaces').get(state.workspaceId);
    this.#session(token);
    if (!stored) {
      this.#invalidate(state.workspaceId);
      throw new StorageError('WORKSPACE_NOT_FOUND');
    }
    const current = workspaceRow(stored);
    if (current.lockEpoch !== state.epoch) {
      this.#invalidate(state.workspaceId, current.lockEpoch);
      this.#emit(
        { type: 'workspace-locked', workspaceId: state.workspaceId, lockEpoch: current.lockEpoch },
        false,
      );
      throw new StorageError('WORKSPACE_LOCKED');
    }
    if ((current.protection.mode === 'encrypted') !== Boolean(state.key))
      throw new StorageError('INVALID_DATA');
    return state;
  }

  #documentValue<T>(collectionName: Collection, value: T, recordId: string): T {
    const copy = freezeJson(cloneJson(value));
    validateAppDocument(this.#options.validateDocument, collectionName, copy, recordId);
    return copy;
  }

  async #decodeDocument<T>(row: DocumentRow, state: SessionState): Promise<StoredDocument<T>> {
    checkDocumentRow(row, state.workspaceId);
    if (row.deleted || !row.payload) throw new StorageError('INVALID_DATA');
    const value = this.#documentValue(
      row.collection,
      await decodeValue(row.payload, state.key, documentAad(row)),
      row.id,
    );
    if (row.collection === 'games') {
      const header = snapshotHeader(value);
      if (
        header.id !== row.id ||
        header.revision !== row.revision ||
        header.lastSequence !== row.lastSequence
      )
        throw new StorageError('INVALID_DATA');
    }
    return Object.freeze({ id: row.id, revision: row.revision, value: value as T });
  }

  async #decodeEvent(row: EventRow, state: SessionState): Promise<JsonValue> {
    if (row.schemaVersion !== 1) throw new StorageError('UNSUPPORTED_VERSION');
    if (row.workspaceId !== state.workspaceId) throw new StorageError('INVALID_DATA');
    eventHeader(row);
    const value = await decodeValue(row.payload, state.key, eventAad(row));
    const header = eventHeader(value);
    for (const field of [
      'id',
      'gameId',
      'commandId',
      'sequence',
      'revision',
      'index',
      'batchSize',
    ] as const) {
      if (header[field] !== row[field]) throw new StorageError('INVALID_DATA');
    }
    validateAppEvent(this.#options.validateEvent, value);
    return freezeJson(value);
  }

  async #prepareWorkspace(
    workspaceLabel: string,
    protection: WorkspaceProtection,
  ): Promise<{ row: WorkspaceRow; key: CryptoKey | undefined }> {
    label(workspaceLabel);
    const request = object(protection);
    if (request.mode !== 'plain' && request.mode !== 'encrypted') throw new StorageError('INVALID_DATA');
    const workspaceId = randomId();
    let storedProtection: StoredProtection = { mode: 'plain' };
    let key: CryptoKey | undefined;
    if (request.mode === 'encrypted') {
      if (typeof request.passphrase !== 'string') throw new StorageError('INVALID_DATA');
      const prepared = await createWorkspaceKey(workspaceId, request.passphrase);
      storedProtection = prepared.protection;
      key = prepared.key;
    }
    return {
      row: {
        schemaVersion: 1,
        id: workspaceId,
        label: workspaceLabel,
        createdAt: new Date().toISOString(),
        lockEpoch: 0,
        protection: storedProtection,
      },
      key,
    };
  }

  async listWorkspaces(): Promise<WorkspaceInfo[]> {
    return this.#transaction('readonly', async (transaction) =>
      (await transaction.objectStore('workspaces').getAll()).map((row) => workspaceInfo(workspaceRow(row))),
    );
  }

  async createWorkspace(input: {
    label: string;
    protection: WorkspaceProtection;
  }): Promise<WorkspaceSession> {
    this.#assertOpen();
    const prepared = await this.#prepareWorkspace(input.label, input.protection);
    await this.#transaction('readwrite', async (transaction) => {
      await transaction.objectStore('workspaces').add(prepared.row);
    });
    const session = this.#newSession(prepared.row, prepared.key);
    this.#emit({ type: 'workspace-created', workspaceId: prepared.row.id });
    return session;
  }

  async unlockWorkspace(workspaceId: string, passphrase?: string): Promise<WorkspaceSession> {
    id(workspaceId);
    const row = await this.#transaction('readonly', (transaction) =>
      transaction.objectStore('workspaces').get(workspaceId),
    );
    if (!row) throw new StorageError('WORKSPACE_NOT_FOUND');
    workspaceRow(row);
    const key = await unlockWorkspaceKey(workspaceId, row.protection, passphrase);
    const current = await this.#transaction('readonly', (transaction) =>
      transaction.objectStore('workspaces').get(workspaceId),
    );
    if (!current) throw new StorageError('WORKSPACE_NOT_FOUND');
    workspaceRow(current);
    if (
      current.lockEpoch !== row.lockEpoch ||
      canonicalJson(current.protection) !== canonicalJson(row.protection)
    )
      throw new StorageError('WORKSPACE_LOCKED');
    return this.#newSession(current, key);
  }

  discardSession(session: WorkspaceSession): void {
    this.#sessions.delete(session);
    this.#sessionTokens.delete(session);
  }

  async lock(session: WorkspaceSession): Promise<void> {
    const state = this.#session(session);
    // Immediately stop this instance from using its keys, even if the durable
    // lock subsequently fails. A failure is visible; global success is not faked.
    this.#invalidate(state.workspaceId);
    const epoch = await this.#transaction('readwrite', async (transaction) => {
      const value = await transaction.objectStore('workspaces').get(state.workspaceId);
      if (!value) throw new StorageError('WORKSPACE_NOT_FOUND');
      const current = workspaceRow(value);
      const lockEpoch = current.lockEpoch + 1;
      integer(lockEpoch);
      await transaction.objectStore('workspaces').put({ ...current, lockEpoch });
      return lockEpoch;
    });
    this.#emit({ type: 'workspace-locked', workspaceId: state.workspaceId, lockEpoch: epoch });
  }

  async refreshSession(session: WorkspaceSession): Promise<void> {
    await this.#transaction('readonly', async (transaction) => {
      await this.#checkSession(transaction, session);
    });
  }

  async deleteWorkspace(session: WorkspaceSession): Promise<void> {
    const state = this.#session(session);
    await this.#transaction('readwrite', async (transaction) => {
      await this.#checkSession(transaction, session);
      for (const storeName of ['documents', 'events', 'commits'] as const) {
        let cursor = await transaction
          .objectStore(storeName)
          .index('by-workspace')
          .openCursor(state.workspaceId);
        while (cursor) {
          await cursor.delete();
          cursor = await cursor.continue();
        }
      }
      await transaction.objectStore('workspaces').delete(state.workspaceId);
    });
    this.#invalidate(state.workspaceId);
    this.#emit({ type: 'workspace-deleted', workspaceId: state.workspaceId });
  }

  async resetAllData(): Promise<void> {
    this.#assertOpen();
    this.#cancelOperations();
    this.#sessions = new WeakMap();
    this.#sessionTokens.clear();
    this.#imports = new WeakMap();
    await this.#transaction('readwrite', async (transaction) => {
      const previous = resetEpochRow(await transaction.objectStore('metadata').get('reset-epoch'));
      const resetEpoch = previous.resetEpoch + 1;
      integer(resetEpoch);
      await transaction.objectStore('metadata').put({ key: 'reset-epoch', schemaVersion: 1, resetEpoch });
      for (const storeName of USER_STORE_NAMES) await transaction.objectStore(storeName).clear();
    });
    this.#emit({ type: 'data-reset' });
  }

  async read<T = unknown>(
    session: WorkspaceSession,
    collectionName: Collection,
    documentId: string,
  ): Promise<StoredDocument<T> | null> {
    collection(collectionName);
    recordKey(documentId);
    const result = await this.#transaction('readonly', async (transaction) => {
      const state = await this.#checkSession(transaction, session);
      const row = await transaction
        .objectStore('documents')
        .get([state.workspaceId, collectionName, documentId]);
      if (row) checkDocumentRow(row, state.workspaceId, collectionName, documentId);
      return { state, row };
    });
    if (!result.row || result.row.deleted) return null;
    const document = await this.#decodeDocument<T>(result.row, result.state);
    await this.refreshSession(session);
    return document;
  }

  async list<T = unknown>(
    session: WorkspaceSession,
    collectionName: Collection,
  ): Promise<StoredDocument<T>[]> {
    collection(collectionName);
    const result = await this.#transaction('readonly', async (transaction) => {
      const state = await this.#checkSession(transaction, session);
      const rows = await transaction
        .objectStore('documents')
        .index('by-collection')
        .getAll([state.workspaceId, collectionName]);
      rows.forEach((row) => checkDocumentRow(row, state.workspaceId, collectionName));
      return { state, rows };
    });
    const documents: StoredDocument<T>[] = [];
    for (const row of result.rows)
      if (!row.deleted) documents.push(await this.#decodeDocument<T>(row, result.state));
    await this.refreshSession(session);
    return documents;
  }

  async put<T>(
    session: WorkspaceSession,
    collectionName: WritableCollection,
    documentId: string,
    input: T,
    options: { expectedRevision: number | null },
  ): Promise<StoredDocument<T>> {
    collection(collectionName);
    recordKey(documentId);
    expectedRevision(options.expectedRevision);
    if ((collectionName as Collection) === 'games') throw new StorageError('INVALID_DATA');
    const state = this.#session(session);
    const value = this.#documentValue(collectionName, input, documentId);
    const revision = nextRevision(options.expectedRevision);
    const row: DocumentRow = {
      schemaVersion: 1,
      workspaceId: state.workspaceId,
      collection: collectionName,
      id: documentId,
      revision,
      deleted: false,
      lastSequence: null,
      payload: null,
    };
    row.payload = await encodeValue(value, state.key, documentAad(row));
    await this.#transaction('readwrite', async (transaction) => {
      await this.#checkSession(transaction, session);
      const store = transaction.objectStore('documents');
      const previous = await store.get([state.workspaceId, collectionName, documentId]);
      if (previous) checkDocumentRow(previous, state.workspaceId, collectionName, documentId);
      compareRevision(previous, options.expectedRevision);
      await store.put(row);
    });
    this.#emit({
      type: 'document-changed',
      workspaceId: state.workspaceId,
      collection: collectionName,
      id: documentId,
      revision,
    });
    return Object.freeze({ id: documentId, revision, value });
  }

  async delete(
    session: WorkspaceSession,
    collectionName: Collection,
    documentId: string,
    options: { expectedRevision: number },
  ): Promise<void> {
    collection(collectionName);
    recordKey(documentId);
    integer(options.expectedRevision, 1);
    const state = this.#session(session);
    const revision = nextRevision(options.expectedRevision);
    await this.#transaction('readwrite', async (transaction) => {
      await this.#checkSession(transaction, session);
      const store = transaction.objectStore('documents');
      const previous = await store.get([state.workspaceId, collectionName, documentId]);
      if (previous) checkDocumentRow(previous, state.workspaceId, collectionName, documentId);
      compareRevision(previous, options.expectedRevision);
      await store.put({
        schemaVersion: 1,
        workspaceId: state.workspaceId,
        collection: collectionName,
        id: documentId,
        revision,
        deleted: true,
        lastSequence: null,
        payload: null,
      });
      if (collectionName === 'games') {
        for (const storeName of ['events', 'commits'] as const) {
          let cursor = await transaction
            .objectStore(storeName)
            .index('by-game')
            .openCursor([state.workspaceId, documentId]);
          while (cursor) {
            await cursor.delete();
            cursor = await cursor.continue();
          }
        }
      }
    });
    this.#emit({
      type: 'document-changed',
      workspaceId: state.workspaceId,
      collection: collectionName,
      id: documentId,
      revision,
    });
  }

  async #readReceipt(
    session: WorkspaceSession,
    gameId: string,
    commitId: string,
    fingerprint: string,
  ): Promise<CommitResult | null> {
    const result = await this.#transaction('readonly', async (transaction) => {
      const state = await this.#checkSession(transaction, session);
      return {
        state,
        row: await transaction.objectStore('commits').get([state.workspaceId, gameId, commitId]),
      };
    });
    if (!result.row) return null;
    const row = result.row;
    if (
      row.schemaVersion !== 1 ||
      row.workspaceId !== result.state.workspaceId ||
      row.gameId !== gameId ||
      row.commitId !== commitId
    )
      throw new StorageError('INVALID_DATA');
    const payload = object(await decodeValue(row.payload, result.state.key, commitAad(row)));
    integer(payload.revision, 1);
    integer(payload.lastSequence);
    if (payload.revision !== row.revision || typeof payload.fingerprint !== 'string')
      throw new StorageError('INVALID_DATA');
    await this.refreshSession(session);
    if (payload.fingerprint !== fingerprint) throw new StorageError('COMMIT_ID_REUSED');
    return { revision: payload.revision, lastSequence: payload.lastSequence, replayed: true };
  }

  async commitGame<S extends GameSnapshotHeader, E extends GameEventHeader>(
    session: WorkspaceSession,
    input: GameCommitInput<S, E>,
  ): Promise<CommitResult> {
    const request = cloneJson(input);
    id(request.gameId);
    id(request.commitId);
    expectedRevision(request.expectedRevision);
    const snapshot = this.#documentValue('games', request.snapshot, request.gameId);
    snapshotHeader(snapshot);
    if (!Array.isArray(request.events)) throw new StorageError('INVALID_DATA');
    for (const event of request.events) validateAppEvent(this.#options.validateEvent, event);
    const fingerprint = await sha256(canonicalJson(request));
    const receipt = await this.#readReceipt(session, request.gameId, request.commitId, fingerprint);
    if (receipt) return receipt;
    let current: { state: SessionState; previousSequence: number };
    try {
      current = await this.#transaction('readonly', async (transaction) => {
        const state = await this.#checkSession(transaction, session);
        const row = await transaction
          .objectStore('documents')
          .get([state.workspaceId, 'games', request.gameId]);
        if (row) checkDocumentRow(row, state.workspaceId, 'games', request.gameId);
        compareRevision(row, request.expectedRevision);
        return { state, previousSequence: row?.lastSequence ?? 0 };
      });
    } catch (error) {
      // A concurrent copy of this exact command may have committed between our
      // receipt lookup and snapshot read. Resolve that race as an idempotent retry.
      if (error instanceof StorageError && error.code === 'REVISION_CONFLICT') {
        const stored = await this.#readReceipt(session, request.gameId, request.commitId, fingerprint);
        if (stored) return stored;
      }
      throw error;
    }
    const revision = nextRevision(request.expectedRevision);
    assertBatch(
      snapshot,
      request.events,
      request.gameId,
      request.commitId,
      revision,
      current.previousSequence,
    );
    const document: DocumentRow = {
      schemaVersion: 1,
      workspaceId: current.state.workspaceId,
      collection: 'games',
      id: request.gameId,
      revision,
      deleted: false,
      lastSequence: snapshot.lastSequence,
      payload: null,
    };
    document.payload = await encodeValue(snapshot, current.state.key, documentAad(document));
    const events: EventRow[] = [];
    for (const event of request.events) {
      const header = eventHeader(event);
      const row: EventRow = {
        schemaVersion: 1,
        workspaceId: current.state.workspaceId,
        id: header.id,
        gameId: header.gameId,
        commandId: header.commandId,
        sequence: header.sequence,
        revision: header.revision,
        index: header.index,
        batchSize: header.batchSize,
        payload: { mode: 'plain', value: null },
      };
      row.payload = await encodeValue(event, current.state.key, eventAad(row));
      events.push(row);
    }
    const commit: CommitRow = {
      schemaVersion: 1,
      workspaceId: current.state.workspaceId,
      gameId: request.gameId,
      commitId: request.commitId,
      revision,
      payload: { mode: 'plain', value: null },
    };
    commit.payload = await encodeValue(
      { fingerprint, revision, lastSequence: snapshot.lastSequence },
      current.state.key,
      commitAad(commit),
    );
    try {
      await this.#transaction('readwrite', async (transaction) => {
        await this.#checkSession(transaction, session);
        if (
          await transaction
            .objectStore('commits')
            .get([current.state.workspaceId, request.gameId, request.commitId])
        )
          throw new ExistingReceipt();
        const previous = await transaction
          .objectStore('documents')
          .get([current.state.workspaceId, 'games', request.gameId]);
        if (previous) checkDocumentRow(previous, current.state.workspaceId, 'games', request.gameId);
        compareRevision(previous, request.expectedRevision);
        if ((previous?.lastSequence ?? 0) !== current.previousSequence)
          throw new StorageError('INVALID_DATA');
        await transaction.objectStore('documents').put(document);
        for (const event of events) await transaction.objectStore('events').add(event);
        await transaction.objectStore('commits').add(commit);
      });
    } catch (error) {
      if (error instanceof ExistingReceipt) {
        const stored = await this.#readReceipt(session, request.gameId, request.commitId, fingerprint);
        if (stored) return stored;
      }
      throw storageFailure(error);
    }
    this.#emit({
      type: 'document-changed',
      workspaceId: current.state.workspaceId,
      collection: 'games',
      id: request.gameId,
      revision,
    });
    return { revision, lastSequence: snapshot.lastSequence, replayed: false };
  }

  async readGameEvents<T = unknown>(
    session: WorkspaceSession,
    gameId: string,
    options: { afterSequence?: number; limit?: number } = {},
  ): Promise<T[]> {
    id(gameId);
    const afterSequence = options.afterSequence ?? 0;
    const limit = options.limit ?? LIMITS.events;
    integer(afterSequence);
    integer(limit, 1);
    if (limit > LIMITS.events || afterSequence === Number.MAX_SAFE_INTEGER)
      throw new StorageError('LIMIT_EXCEEDED', { limit: 'events' });
    const result = await this.#transaction('readonly', async (transaction) => {
      const state = await this.#checkSession(transaction, session);
      const rows = await transaction
        .objectStore('events')
        .getAll(
          IDBKeyRange.bound(
            [state.workspaceId, gameId, afterSequence + 1],
            [state.workspaceId, gameId, Number.MAX_SAFE_INTEGER],
          ),
          limit,
        );
      return { state, rows };
    });
    const values: T[] = [];
    for (const row of result.rows) values.push((await this.#decodeEvent(row, result.state)) as T);
    await this.refreshSession(session);
    return values;
  }

  subscribe(listener: (change: StorageChange) => void): () => void {
    this.#assertOpen();
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  async storageStatus(): Promise<{ usage?: number; quota?: number; persisted?: boolean }> {
    const storage = globalThis.navigator?.storage;
    if (!storage) return {};
    const [estimate, persisted] = await Promise.allSettled([storage.estimate?.(), storage.persisted?.()]);
    return {
      ...(estimate.status === 'fulfilled'
        ? { usage: estimate.value?.usage, quota: estimate.value?.quota }
        : {}),
      ...(persisted.status === 'fulfilled' ? { persisted: persisted.value } : {}),
    };
  }

  async requestPersistence(): Promise<boolean | undefined> {
    const storage = globalThis.navigator?.storage;
    if (!storage?.persist) return undefined;
    try {
      return await storage.persist();
    } catch {
      return undefined;
    }
  }

  async exportBackup(selection: BackupSelection, options: BackupExportOptions = {}): Promise<Blob> {
    return this.#withOperation(options.signal, async (operation) => {
      const sessions = selection.kind === 'workspaces' ? [...selection.sessions] : [selection.session];
      if (
        !sessions.length ||
        sessions.length > LIMITS.workspaces ||
        new Set(sessions.map((token) => this.#session(token).workspaceId)).size !== sessions.length
      )
        throw new StorageError('INVALID_DATA');
      if (selection.kind === 'collections') {
        if (!selection.collections.length) throw new StorageError('INVALID_DATA');
        selection.collections.forEach(collection);
      } else if (selection.kind === 'game') id(selection.gameId);
      else if (selection.kind !== 'workspaces') throw new StorageError('INVALID_DATA');
      const snapshots = await this.#transaction('readonly', async (transaction) => {
        await this.#verifyOperation(operation, transaction);
        const result: {
          row: WorkspaceRow;
          state: SessionState;
          documents: DocumentRow[];
          events: EventRow[];
        }[] = [];
        for (const session of sessions) {
          const state = await this.#checkSession(transaction, session);
          const row = workspaceRow(await transaction.objectStore('workspaces').get(state.workspaceId));
          const allDocuments = await transaction
            .objectStore('documents')
            .index('by-workspace')
            .getAll(state.workspaceId);
          allDocuments.forEach((document) => checkDocumentRow(document, state.workspaceId));
          const documents = allDocuments.filter(
            (document) =>
              !document.deleted &&
              (selection.kind === 'game'
                ? document.collection === 'games' && document.id === selection.gameId
                : selection.kind === 'collections'
                  ? selection.collections.includes(document.collection)
                  : true),
          );
          if (selection.kind === 'game' && documents.length !== 1) throw new StorageError('INVALID_DATA');
          const gameIds = new Set(
            documents.filter((document) => document.collection === 'games').map((document) => document.id),
          );
          const events: EventRow[] = [];
          for (const gameId of gameIds)
            events.push(
              ...(await transaction
                .objectStore('events')
                .index('by-game')
                .getAll([state.workspaceId, gameId])),
            );
          result.push({ row, state, documents, events });
        }
        return result;
      });
      const workspaces: BackupWorkspace[] = [];
      for (const snapshot of snapshots) {
        this.#checkOperation(operation);
        const documents: BackupDocument[] = [];
        for (const row of snapshot.documents) {
          const decoded = await this.#decodeDocument<JsonValue>(row, snapshot.state);
          documents.push({
            collection: row.collection,
            id: row.id,
            revision: row.revision,
            value: decoded.value,
          });
        }
        const events: JsonValue[] = [];
        for (const row of snapshot.events) events.push(await this.#decodeEvent(row, snapshot.state));
        workspaces.push({ sourceId: snapshot.row.id, label: snapshot.row.label, documents, events });
      }
      const bundle = validateBundle(
        { version: 1, workspaces },
        this.#options.validateDocument,
        this.#options.validateEvent,
      );
      await validateBundleHistories(bundle, this.#options.validateGameHistory, operation.signal);
      await this.#verifyOperation(operation);
      for (const session of sessions) await this.refreshSession(session);
      const blob = await serializeBackup(bundle, options.passphrase, operation.signal, options.compression);
      for (const session of sessions) await this.refreshSession(session);
      await this.#verifyOperation(operation);
      return blob;
    });
  }

  async stageImport(
    input: Blob | string,
    options: { passphrase?: string; signal?: AbortSignal } = {},
  ): Promise<StagedImport> {
    return this.#withOperation(options.signal, async (operation) => {
      const result = await parseBackup(
        input,
        options.passphrase,
        this.#options.validateDocument,
        this.#options.validateEvent,
        operation.signal,
      );
      await validateBundleHistories(result.bundle, this.#options.validateGameHistory, operation.signal);
      await this.#verifyOperation(operation);
      const token = Object.freeze({
        summary: importSummary(result.bundle, result.encrypted, result.version, result.compression),
      }) as StagedImport;
      this.#imports.set(token, { bundle: result.bundle, status: 'ready', resetEpoch: operation.resetEpoch });
      return token;
    });
  }

  releaseImport(stage: StagedImport): void {
    this.#imports.get(stage)?.controller?.abort();
    this.#imports.delete(stage);
  }

  async restoreImport(
    stage: StagedImport,
    options: { protection: WorkspaceProtection; labelSuffix?: string; signal?: AbortSignal },
  ): Promise<WorkspaceInfo[]> {
    this.#assertOpen();
    const staged = this.#imports.get(stage);
    if (!staged || staged.status !== 'ready') throw new StorageError('INVALID_IMPORT_TOKEN');
    staged.status = 'restoring';
    try {
      return await this.#withOperation(options.signal, async (operation) => {
        if (staged.resetEpoch !== operation.resetEpoch || this.#imports.get(stage) !== staged) {
          this.#imports.delete(stage);
          throw new StorageError('INVALID_IMPORT_TOKEN');
        }
        staged.controller = operation.controller;
        const bundle = validateBundle(
          staged.bundle,
          this.#options.validateDocument,
          this.#options.validateEvent,
        );
        await validateBundleHistories(bundle, this.#options.validateGameHistory, operation.signal);
        await this.#verifyOperation(operation);
        if (this.#imports.get(stage) !== staged) throw new StorageError('INVALID_IMPORT_TOKEN');
        const prepared: { workspace: WorkspaceRow; documents: DocumentRow[]; events: EventRow[] }[] = [];
        for (const source of bundle.workspaces) {
          const target = await awaitAbortable(
            () => this.#prepareWorkspace(source.label + (options.labelSuffix ?? ''), options.protection),
            operation.signal,
          );
          const documents: DocumentRow[] = [];
          for (const document of source.documents) {
            const row: DocumentRow = {
              schemaVersion: 1,
              workspaceId: target.row.id,
              collection: document.collection,
              id: document.id,
              revision: document.revision,
              deleted: false,
              lastSequence:
                document.collection === 'games' ? snapshotHeader(document.value).lastSequence : null,
              payload: null,
            };
            row.payload = await awaitAbortable(
              () => encodeValue(document.value, target.key, documentAad(row)),
              operation.signal,
            );
            documents.push(row);
          }
          const events: EventRow[] = [];
          for (const value of source.events) {
            const header = eventHeader(value);
            const row: EventRow = {
              schemaVersion: 1,
              workspaceId: target.row.id,
              id: header.id,
              gameId: header.gameId,
              commandId: header.commandId,
              sequence: header.sequence,
              revision: header.revision,
              index: header.index,
              batchSize: header.batchSize,
              payload: { mode: 'plain', value: null },
            };
            row.payload = await awaitAbortable(
              () => encodeValue(value, target.key, eventAad(row)),
              operation.signal,
            );
            events.push(row);
          }
          prepared.push({ workspace: target.row, documents, events });
        }
        if (this.#imports.get(stage) !== staged) throw new StorageError('INVALID_IMPORT_TOKEN');
        await this.#transaction(
          'readwrite',
          async (transaction) => {
            await this.#verifyOperation(operation, transaction);
            if (this.#imports.get(stage) !== staged) throw new StorageError('INVALID_IMPORT_TOKEN');
            for (const target of prepared) {
              await transaction.objectStore('workspaces').add(target.workspace);
              for (const document of target.documents)
                await transaction.objectStore('documents').add(document);
              for (const event of target.events) await transaction.objectStore('events').add(event);
            }
          },
          operation.signal,
        );
        this.#imports.delete(stage);
        for (const target of prepared)
          this.#emit({ type: 'workspace-created', workspaceId: target.workspace.id });
        return prepared.map((target) => workspaceInfo(target.workspace));
      });
    } catch (error) {
      if (this.#imports.get(stage) === staged) staged.status = 'ready';
      throw storageFailure(error);
    } finally {
      delete staged.controller;
    }
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#cancelOperations();
    this.#sessions = new WeakMap();
    this.#sessionTokens.clear();
    this.#imports = new WeakMap();
    this.#channel?.close();
    this.#db.close();
    this.#emit({ type: 'closed' }, false);
    this.#listeners.clear();
  }
}

export async function openLocalStore(options: OpenLocalStoreOptions = {}): Promise<LocalStore> {
  if (typeof indexedDB === 'undefined') throw new StorageError('STORAGE_UNAVAILABLE');
  const name = options.name ?? 'mafia-platform-local';
  if (typeof name !== 'string' || !name || name.length > 200) throw new StorageError('INVALID_DATA');
  let instance: BrowserLocalStore | undefined;
  let blocked = false;
  let rejectBlocked: (error: StorageError) => void = () => undefined;
  const blockedPromise = new Promise<never>((_resolve, reject) => {
    rejectBlocked = reject;
  });
  const opening = openDB<StorageDatabase>(name, STORAGE_DATABASE_VERSION, {
    upgrade(database, oldVersion) {
      if (oldVersion > 1) throw new StorageError('UNSUPPORTED_VERSION');
      if (oldVersion === 0) {
        database.createObjectStore('workspaces', { keyPath: 'id' });
        const documents = database.createObjectStore('documents', {
          keyPath: ['workspaceId', 'collection', 'id'],
        });
        documents.createIndex('by-workspace', 'workspaceId');
        documents.createIndex('by-collection', ['workspaceId', 'collection']);
        const events = database.createObjectStore('events', {
          keyPath: ['workspaceId', 'gameId', 'sequence'],
        });
        events.createIndex('by-workspace', 'workspaceId');
        events.createIndex('by-game', ['workspaceId', 'gameId']);
        events.createIndex('by-event-id', ['workspaceId', 'gameId', 'id'], { unique: true });
        const commits = database.createObjectStore('commits', {
          keyPath: ['workspaceId', 'gameId', 'commitId'],
        });
        commits.createIndex('by-workspace', 'workspaceId');
        commits.createIndex('by-game', ['workspaceId', 'gameId']);
      }
      // v1 -> v2 adds only a nonprivate reset generation. Existing rows, crypto
      // bytes, AAD, ids, revisions and indexes are left exactly as they were.
      const metadata = database.createObjectStore('metadata', { keyPath: 'key' });
      void metadata.add({ key: 'reset-epoch', schemaVersion: 1, resetEpoch: 0 }).catch(() => undefined);
    },
    blocked() {
      blocked = true;
      try {
        options.onBlocked?.();
      } catch {
        /* The caller's notice cannot mask the failure. */
      }
      rejectBlocked(new StorageError('STORAGE_BLOCKED'));
    },
    blocking() {
      instance?.close();
    },
    terminated() {
      instance?.close();
    },
  }).then((database) => {
    if (blocked) {
      database.close();
      throw new StorageError('STORAGE_BLOCKED');
    }
    instance = new BrowserLocalStore(database, options);
    return instance;
  });
  try {
    return await Promise.race([opening, blockedPromise]);
  } catch (error) {
    throw storageFailure(error);
  }
}

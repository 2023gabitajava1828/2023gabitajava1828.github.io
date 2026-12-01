import { StorageError } from './errors';
import {
  AGGREGATE_JSON_OPTIONS,
  assertJson,
  byteLength,
  canonicalJson,
  collection,
  exactKeys,
  freezeJson,
  id,
  integer,
  label,
  LIMITS,
  object,
  parseBoundedJson,
  recordKey,
  timestamp,
  type JsonValue,
} from './json';
import {
  derivePasswordKey,
  fromBase64,
  newPasswordKey,
  openBytes,
  openText,
  randomIv,
  sealText,
  sealBytes,
  sha256,
  toBase64,
  validateCipher,
  validateKdf,
} from './crypto';
import { eventHeader, snapshotHeader } from './schema';
import { awaitAbortable, checkAbort } from './operation';
import { compressGzip, decompressGzip, validateGzipMetadata } from './compression';
import type {
  BackupCompression,
  BackupEnvelopeVersion,
  Collection,
  GameEventHeader,
  ImportSummary,
  OpenLocalStoreOptions,
} from './types';

export interface BackupDocument {
  readonly collection: Collection;
  readonly id: string;
  readonly revision: number;
  readonly value: JsonValue;
}

export interface BackupWorkspace {
  readonly sourceId: string;
  readonly label: string;
  readonly documents: readonly BackupDocument[];
  readonly events: readonly JsonValue[];
}

export interface BackupBundle {
  readonly version: 1;
  readonly workspaces: readonly BackupWorkspace[];
}

type Validator = OpenLocalStoreOptions['validateDocument'];
type EventValidator = OpenLocalStoreOptions['validateEvent'];
type HistoryValidator = OpenLocalStoreOptions['validateGameHistory'];

export function validateAppDocument(
  validate: Validator,
  collectionName: Collection,
  value: unknown,
  recordId: string,
): void {
  if (!validate) return;
  try {
    validate(collectionName, freezeJson(value), recordId);
  } catch {
    throw new StorageError('INVALID_DATA');
  }
}

export function validateAppEvent(validate: EventValidator, value: unknown): void {
  if (!validate) return;
  try {
    validate(freezeJson(value));
  } catch {
    throw new StorageError('INVALID_DATA');
  }
}

/** Structural checks only. Trusted app validation is a separate injected check. */
export function validateBundle(
  value: unknown,
  validate?: Validator,
  validateEvent?: EventValidator,
): BackupBundle {
  assertJson(value, AGGREGATE_JSON_OPTIONS);
  const bundle = object(value);
  exactKeys(bundle, ['version', 'workspaces']);
  if (bundle.version !== 1) throw new StorageError('UNSUPPORTED_VERSION');
  if (!Array.isArray(bundle.workspaces) || !bundle.workspaces.length) throw new StorageError('INVALID_DATA');
  if (bundle.workspaces.length > LIMITS.workspaces)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'workspaces' });
  const workspaceIds = new Set<string>();
  let documentCount = 0;
  let eventCount = 0;
  for (const workspaceValue of bundle.workspaces) {
    const workspace = object(workspaceValue);
    exactKeys(workspace, ['sourceId', 'label', 'documents', 'events']);
    id(workspace.sourceId);
    label(workspace.label);
    if (workspaceIds.has(workspace.sourceId)) throw new StorageError('INVALID_DATA');
    workspaceIds.add(workspace.sourceId);
    if (!Array.isArray(workspace.documents) || !Array.isArray(workspace.events))
      throw new StorageError('INVALID_DATA');
    documentCount += workspace.documents.length;
    eventCount += workspace.events.length;
    if (documentCount > LIMITS.documents || eventCount > LIMITS.events)
      throw new StorageError('LIMIT_EXCEEDED', {
        limit: documentCount > LIMITS.documents ? 'documents' : 'events',
      });
    const keys = new Set<string>();
    const games = new Map<
      string,
      { revision: number; lastSequence: number; snapshot: unknown; events: GameEventHeader[] }
    >();
    for (const documentValue of workspace.documents) {
      const document = object(documentValue);
      exactKeys(document, ['collection', 'id', 'revision', 'value']);
      collection(document.collection);
      recordKey(document.id);
      integer(document.revision, 1);
      const key = canonicalJson([document.collection, document.id]);
      if (keys.has(key)) throw new StorageError('INVALID_DATA');
      keys.add(key);
      assertJson(document.value); // Per-document safety is independent of the file total.
      if (document.collection === 'games') {
        const header = snapshotHeader(document.value);
        if (header.id !== document.id || header.revision !== document.revision)
          throw new StorageError('INVALID_DATA');
        games.set(document.id, {
          revision: header.revision,
          lastSequence: header.lastSequence,
          snapshot: document.value,
          events: [],
        });
      }
      validateAppDocument(validate, document.collection, document.value, document.id);
    }
    for (const eventValue of workspace.events) {
      assertJson(eventValue); // Every event keeps the original 500k-node budget.
      const event = eventHeader(eventValue);
      validateAppEvent(validateEvent, eventValue);
      const game = games.get(event.gameId);
      if (!game) throw new StorageError('INVALID_DATA');
      game.events.push(event);
    }
    for (const game of games.values()) {
      if (!game.events.length || game.lastSequence !== game.events.length)
        throw new StorageError('INVALID_DATA');
      const eventIds = new Set<string>();
      const commandIds = new Set<string>();
      let previousRevision = 0;
      let offset = 0;
      while (offset < game.events.length) {
        const first = game.events[offset];
        if (
          first.index !== 0 ||
          first.revision !== previousRevision + 1 ||
          first.revision > game.revision ||
          commandIds.has(first.commandId) ||
          offset + first.batchSize > game.events.length
        )
          throw new StorageError('INVALID_DATA');
        commandIds.add(first.commandId);
        for (let i = 0; i < first.batchSize; i++) {
          const event = game.events[offset + i];
          if (
            event.sequence !== offset + i + 1 ||
            event.index !== i ||
            event.batchSize !== first.batchSize ||
            event.commandId !== first.commandId ||
            event.revision !== first.revision ||
            eventIds.has(event.id)
          )
            throw new StorageError('INVALID_DATA');
          eventIds.add(event.id);
        }
        offset += first.batchSize;
        previousRevision = first.revision;
      }
      if (previousRevision !== game.revision) throw new StorageError('INVALID_DATA');
    }
  }
  return freezeJson(value as unknown as BackupBundle);
}

/** Called only after validateBundle. Histories are checked sequentially outside
 * transactions; a rejected Promise must prevent token creation/restore/export. */
export async function validateBundleHistories(
  bundle: BackupBundle,
  validate: HistoryValidator,
  signal?: AbortSignal,
): Promise<void> {
  checkAbort(signal);
  if (!validate) return;
  const context = Object.freeze(signal ? { signal } : {});
  for (const workspace of bundle.workspaces) {
    const histories = new Map<string, JsonValue[]>();
    for (const event of workspace.events) {
      const gameId = eventHeader(event).gameId;
      const events = histories.get(gameId) ?? [];
      events.push(event);
      histories.set(gameId, events);
    }
    for (const document of workspace.documents) {
      if (document.collection !== 'games') continue;
      checkAbort(signal);
      try {
        await awaitAbortable(
          () => validate(document.value, freezeJson(histories.get(document.id) ?? []), context),
          signal,
        );
      } catch (error) {
        if (
          signal?.aborted ||
          (error instanceof StorageError && error.code === 'OPERATION_ABORTED') ||
          (error instanceof Error && error.name === 'AbortError')
        )
          throw new StorageError('OPERATION_ABORTED');
        throw new StorageError('INVALID_DATA');
      }
      checkAbort(signal);
    }
  }
}

export function importSummary(
  bundle: BackupBundle,
  encrypted: boolean,
  version: BackupEnvelopeVersion = 1,
  compression?: BackupCompression,
): ImportSummary {
  return Object.freeze({
    version,
    encrypted,
    ...(compression ? { compression } : {}),
    workspaceCount: bundle.workspaces.length,
    documentCount: bundle.workspaces.reduce((sum, item) => sum + item.documents.length, 0),
    gameCount: bundle.workspaces.reduce(
      (sum, item) => sum + item.documents.filter((document) => document.collection === 'games').length,
      0,
    ),
    eventCount: bundle.workspaces.reduce((sum, item) => sum + item.events.length, 0),
    labels: Object.freeze(bundle.workspaces.map((workspace) => workspace.label)),
    rulesRequireAppValidation: true,
  });
}

export async function serializeBackup(
  bundle: BackupBundle,
  passphrase?: string,
  signal?: AbortSignal,
  compression?: BackupCompression,
): Promise<Blob> {
  checkAbort(signal);
  if (compression !== undefined && compression !== 'gzip') throw new StorageError('INVALID_DATA');
  validateBundle(bundle);
  try {
    if (compression === 'gzip') return await serializeCompressedBackup(bundle, passphrase, signal);
    const base = { format: 'mafia-platform-backup', version: 1, createdAt: new Date().toISOString() };
    let envelope: unknown;
    if (passphrase !== undefined) {
      const payloadText = canonicalJson(bundle, AGGREGATE_JSON_OPTIONS);
      // AES-GCM adds a 16-byte tag; even before the small header, base64 can no
      // longer fit. Refuse explicitly rather than emit an unimportable download.
      if (4 * Math.ceil((byteLength(payloadText) + 16) / 3) > LIMITS.fileBytes)
        throw new StorageError('BACKUP_TOO_LARGE');
      const { key, kdf } = await awaitAbortable(() => newPasswordKey(passphrase), signal);
      const iv = randomIv();
      const header = {
        ...base,
        mode: 'encrypted',
        kdf,
        cipher: { name: 'AES-GCM', iv: toBase64(iv), tagLength: 128 },
      };
      const sealed = await awaitAbortable(() => sealText(payloadText, key, header, iv), signal);
      envelope = { ...header, ciphertext: sealed.ciphertext };
    } else {
      const header = { ...base, mode: 'plain', payload: bundle };
      envelope = {
        ...header,
        checksum: {
          name: 'SHA-256',
          value: await awaitAbortable(() => sha256(canonicalJson(header, AGGREGATE_JSON_OPTIONS)), signal),
        },
      };
    }
    // Encrypted text may exceed the normal per-payload-string limit; the entire
    // envelope remains bounded by the hard file size limit before allocating Blob.
    const text = canonicalJson(envelope, { ...AGGREGATE_JSON_OPTIONS, maxStringBytes: LIMITS.fileBytes });
    checkAbort(signal);
    return new Blob([text], { type: 'application/json' });
  } catch (error) {
    if (
      error instanceof StorageError &&
      error.code === 'LIMIT_EXCEEDED' &&
      ['fileBytes', 'stringBytes', 'compressedBytes'].includes(error.details.limit ?? '')
    )
      throw new StorageError('BACKUP_TOO_LARGE');
    throw error;
  }
}

const ENVELOPE_JSON_OPTIONS = { ...AGGREGATE_JSON_OPTIONS, maxStringBytes: LIMITS.fileBytes };

async function serializeCompressedBackup(
  bundle: BackupBundle,
  passphrase: string | undefined,
  signal?: AbortSignal,
): Promise<Blob> {
  const payload = new TextEncoder().encode(canonicalJson(bundle, AGGREGATE_JSON_OPTIONS));
  let compressed: Awaited<ReturnType<typeof compressGzip>>;
  try {
    compressed = await compressGzip(payload, signal);
  } finally {
    payload.fill(0);
  }
  try {
    const base = {
      format: 'mafia-platform-backup',
      version: 2,
      createdAt: new Date().toISOString(),
      compression: compressed.metadata,
    };
    let envelope: unknown;
    if (passphrase !== undefined) {
      if (4 * Math.ceil((compressed.bytes.byteLength + 16) / 3) > LIMITS.fileBytes)
        throw new StorageError('BACKUP_TOO_LARGE');
      const { key, kdf } = await awaitAbortable(() => newPasswordKey(passphrase), signal);
      const iv = randomIv();
      const header = {
        ...base,
        mode: 'encrypted',
        kdf,
        cipher: { name: 'AES-GCM', iv: toBase64(iv), tagLength: 128 },
      };
      const sealed = await awaitAbortable(() => sealBytes(compressed.bytes, key, header, iv), signal);
      envelope = { ...header, ciphertext: sealed.ciphertext };
    } else {
      const header = { ...base, mode: 'plain', payload: toBase64(compressed.bytes) };
      envelope = {
        ...header,
        checksum: {
          name: 'SHA-256',
          value: await awaitAbortable(() => sha256(canonicalJson(header, ENVELOPE_JSON_OPTIONS)), signal),
        },
      };
    }
    const text = canonicalJson(envelope, ENVELOPE_JSON_OPTIONS);
    checkAbort(signal);
    return new Blob([text], { type: 'application/json' });
  } finally {
    compressed.bytes.fill(0);
  }
}

async function parseCompressedBackup(
  envelope: Record<string, unknown>,
  passphrase: string | undefined,
  validate: Validator,
  validateEvent: EventValidator,
  signal?: AbortSignal,
): Promise<{ bundle: BackupBundle; encrypted: boolean; version: 2; compression: 'gzip' }> {
  const compression = validateGzipMetadata(envelope.compression);
  let compressed: Uint8Array<ArrayBuffer>;
  if (envelope.mode === 'plain') {
    exactKeys(envelope, ['format', 'version', 'createdAt', 'mode', 'compression', 'payload', 'checksum']);
    const checksum = object(envelope.checksum);
    exactKeys(checksum, ['name', 'value']);
    if (checksum.name !== 'SHA-256') throw new StorageError('INVALID_DATA');
    fromBase64(checksum.value, { length: 32, maxBytes: 32 });
    const header = {
      format: envelope.format,
      version: envelope.version,
      createdAt: envelope.createdAt,
      mode: envelope.mode,
      compression,
      payload: envelope.payload,
    };
    if (
      (await awaitAbortable(() => sha256(canonicalJson(header, ENVELOPE_JSON_OPTIONS)), signal)) !==
      checksum.value
    )
      throw new StorageError('CORRUPT_BACKUP');
    compressed = fromBase64(envelope.payload, {
      length: compression.compressedBytes,
      maxBytes: LIMITS.fileBytes,
    });
  } else if (envelope.mode === 'encrypted') {
    exactKeys(envelope, [
      'format',
      'version',
      'createdAt',
      'mode',
      'compression',
      'kdf',
      'cipher',
      'ciphertext',
    ]);
    const kdf = validateKdf(envelope.kdf);
    const cipher = object(envelope.cipher);
    exactKeys(cipher, ['name', 'iv', 'tagLength']);
    if (cipher.name !== 'AES-GCM' || cipher.tagLength !== 128) throw new StorageError('INVALID_DATA');
    const box = validateCipher(
      { iv: cipher.iv, ciphertext: envelope.ciphertext },
      compression.compressedBytes + 16,
    );
    if (passphrase === undefined) throw new StorageError('INVALID_PASSPHRASE_OR_CORRUPT');
    const key = await awaitAbortable(
      () => derivePasswordKey(passphrase, kdf, ['encrypt', 'decrypt']),
      signal,
    );
    const header = {
      format: envelope.format,
      version: envelope.version,
      createdAt: envelope.createdAt,
      mode: envelope.mode,
      compression,
      kdf,
      cipher,
    };
    compressed = await awaitAbortable(() => openBytes(box, key, header), signal);
  } else throw new StorageError('INVALID_DATA');
  let unpacked: Uint8Array<ArrayBuffer> | undefined;
  try {
    unpacked = await decompressGzip(compressed, compression, signal);
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(unpacked);
    } catch {
      throw new StorageError('CORRUPT_BACKUP');
    }
    const payload = parseBoundedJson(text, AGGREGATE_JSON_OPTIONS);
    checkAbort(signal);
    return {
      bundle: validateBundle(payload, validate, validateEvent),
      encrypted: envelope.mode === 'encrypted',
      version: 2,
      compression: 'gzip',
    };
  } finally {
    compressed.fill(0);
    unpacked?.fill(0);
  }
}

export async function parseBackup(
  input: Blob | string,
  passphrase: string | undefined,
  validate?: Validator,
  validateEvent?: EventValidator,
  signal?: AbortSignal,
): Promise<{
  bundle: BackupBundle;
  encrypted: boolean;
  version: BackupEnvelopeVersion;
  compression?: BackupCompression;
}> {
  checkAbort(signal);
  let text: string;
  if (typeof input === 'string') text = input;
  else if (input instanceof Blob) {
    if (input.size > LIMITS.fileBytes) throw new StorageError('LIMIT_EXCEEDED', { limit: 'fileBytes' });
    text = await awaitAbortable(() => input.text(), signal);
  } else throw new StorageError('INVALID_DATA');
  checkAbort(signal);
  const envelope = object(
    parseBoundedJson(text, { ...AGGREGATE_JSON_OPTIONS, maxStringBytes: LIMITS.fileBytes }),
  );
  if (envelope.format !== 'mafia-platform-backup') throw new StorageError('INVALID_DATA');
  if (envelope.version !== 1 && envelope.version !== 2) throw new StorageError('UNSUPPORTED_VERSION');
  timestamp(envelope.createdAt);
  if (envelope.version === 2)
    return parseCompressedBackup(envelope, passphrase, validate, validateEvent, signal);
  let payload: unknown;
  if (envelope.mode === 'plain') {
    exactKeys(envelope, ['format', 'version', 'createdAt', 'mode', 'payload', 'checksum']);
    const checksum = object(envelope.checksum);
    exactKeys(checksum, ['name', 'value']);
    if (checksum.name !== 'SHA-256') throw new StorageError('INVALID_DATA');
    fromBase64(checksum.value, { length: 32, maxBytes: 32 });
    const header = {
      format: envelope.format,
      version: envelope.version,
      createdAt: envelope.createdAt,
      mode: envelope.mode,
      payload: envelope.payload,
    };
    if (
      (await awaitAbortable(() => sha256(canonicalJson(header, AGGREGATE_JSON_OPTIONS)), signal)) !==
      checksum.value
    )
      throw new StorageError('CORRUPT_BACKUP');
    payload = envelope.payload;
  } else if (envelope.mode === 'encrypted') {
    exactKeys(envelope, ['format', 'version', 'createdAt', 'mode', 'kdf', 'cipher', 'ciphertext']);
    const kdf = validateKdf(envelope.kdf);
    const cipher = object(envelope.cipher);
    exactKeys(cipher, ['name', 'iv', 'tagLength']);
    if (cipher.name !== 'AES-GCM' || cipher.tagLength !== 128) throw new StorageError('INVALID_DATA');
    const box = validateCipher({ iv: cipher.iv, ciphertext: envelope.ciphertext });
    if (passphrase === undefined) throw new StorageError('INVALID_PASSPHRASE_OR_CORRUPT');
    const key = await awaitAbortable(
      () => derivePasswordKey(passphrase, kdf, ['encrypt', 'decrypt']),
      signal,
    );
    const header = {
      format: envelope.format,
      version: envelope.version,
      createdAt: envelope.createdAt,
      mode: envelope.mode,
      kdf,
      cipher,
    };
    payload = parseBoundedJson(
      await awaitAbortable(() => openText(box, key, header), signal),
      AGGREGATE_JSON_OPTIONS,
    );
  } else throw new StorageError('INVALID_DATA');
  checkAbort(signal);
  return {
    bundle: validateBundle(payload, validate, validateEvent),
    encrypted: envelope.mode === 'encrypted',
    version: 1,
  };
}

import type { DBSchema } from 'idb';
import { StorageError } from './errors';
import { exactKeys, id, integer, label, object, timestamp } from './json';
import { validateProtection, type StoredProtection, type StoredValue } from './crypto';
import type { Collection, GameEventHeader, GameSnapshotHeader, WorkspaceInfo } from './types';

export interface WorkspaceRow {
  schemaVersion: 1;
  id: string;
  label: string;
  createdAt: string;
  lockEpoch: number;
  protection: StoredProtection;
}

export interface DocumentRow {
  schemaVersion: 1;
  workspaceId: string;
  collection: Collection;
  id: string;
  revision: number;
  deleted: boolean;
  lastSequence: number | null;
  payload: StoredValue | null;
}

export interface EventRow extends GameEventHeader {
  schemaVersion: 1;
  workspaceId: string;
  payload: StoredValue;
}

export interface CommitRow {
  schemaVersion: 1;
  workspaceId: string;
  gameId: string;
  commitId: string;
  revision: number;
  payload: StoredValue;
}

export interface ResetEpochRow {
  key: 'reset-epoch';
  schemaVersion: 1;
  resetEpoch: number;
}

export interface StorageDatabase extends DBSchema {
  metadata: { key: 'reset-epoch'; value: ResetEpochRow };
  workspaces: { key: string; value: WorkspaceRow };
  documents: {
    key: [string, Collection, string];
    value: DocumentRow;
    indexes: { 'by-workspace': string; 'by-collection': [string, Collection] };
  };
  events: {
    key: [string, string, number];
    value: EventRow;
    indexes: { 'by-workspace': string; 'by-game': [string, string]; 'by-event-id': [string, string, string] };
  };
  commits: {
    key: [string, string, string];
    value: CommitRow;
    indexes: { 'by-workspace': string; 'by-game': [string, string] };
  };
}

export function resetEpochRow(value: unknown): ResetEpochRow {
  const row = object(value);
  exactKeys(row, ['key', 'schemaVersion', 'resetEpoch']);
  if (row.key !== 'reset-epoch' || row.schemaVersion !== 1) throw new StorageError('INVALID_DATA');
  integer(row.resetEpoch);
  return row as unknown as ResetEpochRow;
}

export function workspaceRow(value: unknown): WorkspaceRow {
  const row = object(value);
  exactKeys(row, ['schemaVersion', 'id', 'label', 'createdAt', 'lockEpoch', 'protection']);
  if (row.schemaVersion !== 1) throw new StorageError('UNSUPPORTED_VERSION');
  id(row.id);
  label(row.label);
  timestamp(row.createdAt);
  integer(row.lockEpoch);
  validateProtection(row.protection);
  return row as unknown as WorkspaceRow;
}

export function workspaceInfo(row: WorkspaceRow): WorkspaceInfo {
  return Object.freeze({
    id: row.id,
    label: row.label,
    createdAt: row.createdAt,
    protection: row.protection.mode,
    lockEpoch: row.lockEpoch,
  });
}

export function snapshotHeader(value: unknown): GameSnapshotHeader {
  const data = object(value);
  id(data.id);
  integer(data.revision, 1);
  integer(data.lastSequence);
  return data as unknown as GameSnapshotHeader;
}

export function eventHeader(value: unknown): GameEventHeader {
  const data = object(value);
  id(data.id);
  id(data.gameId);
  id(data.commandId);
  integer(data.sequence, 1);
  integer(data.revision, 1);
  integer(data.index);
  integer(data.batchSize, 1);
  if (data.index >= data.batchSize) throw new StorageError('INVALID_DATA');
  return data as unknown as GameEventHeader;
}

export function documentAad(
  row: Pick<DocumentRow, 'workspaceId' | 'collection' | 'id' | 'revision' | 'lastSequence'>,
): unknown {
  return {
    format: 'mafia-platform-local',
    version: 1,
    kind: 'document',
    workspaceId: row.workspaceId,
    collection: row.collection,
    id: row.id,
    revision: row.revision,
    lastSequence: row.lastSequence,
  };
}

export function eventAad(
  row: Pick<
    EventRow,
    'workspaceId' | 'id' | 'gameId' | 'commandId' | 'sequence' | 'revision' | 'index' | 'batchSize'
  >,
): unknown {
  return {
    format: 'mafia-platform-local',
    version: 1,
    kind: 'event',
    workspaceId: row.workspaceId,
    id: row.id,
    gameId: row.gameId,
    commandId: row.commandId,
    sequence: row.sequence,
    revision: row.revision,
    index: row.index,
    batchSize: row.batchSize,
  };
}

export function commitAad(row: Pick<CommitRow, 'workspaceId' | 'gameId' | 'commitId' | 'revision'>): unknown {
  return {
    format: 'mafia-platform-local',
    version: 1,
    kind: 'commit',
    workspaceId: row.workspaceId,
    gameId: row.gameId,
    commitId: row.commitId,
    revision: row.revision,
  };
}

export function assertBatch(
  snapshot: GameSnapshotHeader,
  events: readonly unknown[],
  gameId: string,
  commitId: string,
  revision: number,
  previousSequence: number,
): void {
  if (!events.length) throw new StorageError('INVALID_DATA');
  if (
    snapshot.id !== gameId ||
    snapshot.revision !== revision ||
    snapshot.lastSequence !== previousSequence + events.length
  )
    throw new StorageError('INVALID_DATA');
  const identifiers = new Set<string>();
  for (let i = 0; i < events.length; i++) {
    const event = eventHeader(events[i]);
    if (
      event.gameId !== gameId ||
      event.commandId !== commitId ||
      event.revision !== revision ||
      event.index !== i ||
      event.batchSize !== events.length ||
      event.sequence !== previousSequence + i + 1 ||
      identifiers.has(event.id)
    ) {
      throw new StorageError('INVALID_DATA');
    }
    identifiers.add(event.id);
  }
}

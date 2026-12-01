import 'fake-indexeddb/auto';
import { afterEach, vi } from 'vitest';
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import {
  openLocalStore,
  type GameCommitInput,
  type LocalStore,
  type OpenLocalStoreOptions,
} from '../../src/storage';
import type { StorageDatabase } from '../../src/storage/schema';

const stores: LocalStore[] = [];
const rawConnections: IDBPDatabase<StorageDatabase>[] = [];
const names = new Set<string>();

export async function makeStore(
  options: OpenLocalStoreOptions = {},
): Promise<{ store: LocalStore; name: string }> {
  const name = options.name ?? `mafia-storage-test-${crypto.randomUUID()}`;
  const store = await openLocalStore({ broadcast: false, ...options, name });
  stores.push(store);
  names.add(name);
  return { store, name };
}

export async function rawDatabase(name: string): Promise<IDBPDatabase<StorageDatabase>> {
  const db = await openDB<StorageDatabase>(name);
  rawConnections.push(db);
  return db;
}

/** Synthetic fixture only; these values are not a real Mafia ruleset. */
export function gameCommit(
  options: {
    gameId?: string;
    revision?: number;
    previousSequence?: number;
    count?: number;
    commandId?: string;
    secret?: string;
  } = {},
): GameCommitInput {
  const gameId = options.gameId ?? 'fixture-game';
  const revision = options.revision ?? 1;
  const previousSequence = options.previousSequence ?? revision - 1;
  const count = options.count ?? 1;
  const commandId = options.commandId ?? `fixture-command-${revision}`;
  const events = Array.from({ length: count }, (_unused, index) => ({
    id: `${commandId}:${index}`,
    gameId,
    commandId,
    sequence: previousSequence + index + 1,
    revision,
    index,
    batchSize: count,
    payload: { fixture: true, secret: options.secret ?? 'synthetic-private-value' },
  }));
  return {
    gameId,
    expectedRevision: revision === 1 ? null : revision - 1,
    commitId: commandId,
    snapshot: {
      id: gameId,
      revision,
      lastSequence: previousSequence + count,
      fixture: true,
      secret: options.secret ?? 'synthetic-private-value',
    },
    events,
  } as GameCommitInput;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const store of stores.splice(0)) store.close();
  for (const db of rawConnections.splice(0)) db.close();
  for (const name of names) await deleteDB(name);
  names.clear();
});

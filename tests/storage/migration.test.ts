import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { describe, expect, it, vi } from 'vitest';
import { openLocalStore } from '../../src/storage';
import { validateDocument, validateStoredEvent, validateStoredHistory } from '../../src/app/validation';
import { createGame, executeCommand, replayGame } from '../../src/domain';
import { createInput, envelope } from '../domain/fixtures';
import type { GameEvent, GameState } from '../../src/domain/types';
import type { StorageDatabase } from '../../src/storage/schema';
import { makeStore, rawDatabase } from './helpers';

const userStores = ['workspaces', 'documents', 'events', 'commits'] as const;
async function legacyV1(name: string): Promise<IDBPDatabase<StorageDatabase>> {
  // The released-internal v1 layout is written explicitly, not via v2 upgrade.
  return openDB<StorageDatabase>(name, 1, {
    upgrade(db) {
      db.createObjectStore('workspaces', { keyPath: 'id' });
      const documents = db.createObjectStore('documents', { keyPath: ['workspaceId', 'collection', 'id'] });
      documents.createIndex('by-workspace', 'workspaceId');
      documents.createIndex('by-collection', ['workspaceId', 'collection']);
      const events = db.createObjectStore('events', { keyPath: ['workspaceId', 'gameId', 'sequence'] });
      events.createIndex('by-workspace', 'workspaceId');
      events.createIndex('by-game', ['workspaceId', 'gameId']);
      events.createIndex('by-event-id', ['workspaceId', 'gameId', 'id'], { unique: true });
      const commits = db.createObjectStore('commits', { keyPath: ['workspaceId', 'gameId', 'commitId'] });
      commits.createIndex('by-workspace', 'workspaceId');
      commits.createIndex('by-game', ['workspaceId', 'gameId']);
    },
  });
}

describe('database v1 to v2 reset-epoch migration', () => {
  it('preserves every old record/cipher byte and still unlocks/replays plain and encrypted games', async () => {
    const source = await makeStore();
    const plain = await source.store.createWorkspace({
      label: 'Plain fixture',
      protection: { mode: 'plain' },
    });
    const encrypted = await source.store.createWorkspace({
      label: 'Protected fixture',
      protection: { mode: 'encrypted', passphrase: 'synthetic original phrase' },
    });
    const created = createGame(createInput());
    if (created.status !== 'accepted') throw new Error('fixture refused');
    const renamed = executeCommand(
      created.nextState,
      envelope(created.nextState, { type: 'rename-game', name: 'Migrated fixture' }),
    );
    if (renamed.status !== 'accepted') throw new Error('fixture refused');
    for (const session of [plain, encrypted]) {
      await source.store.commitGame(session, {
        gameId: created.nextState.id,
        expectedRevision: null,
        snapshot: created.nextState,
        events: created.events,
        commitId: created.events[0].commandId,
      });
      await source.store.commitGame(session, {
        gameId: renamed.nextState.id,
        expectedRevision: 1,
        snapshot: renamed.nextState,
        events: renamed.events,
        commitId: renamed.events[0].commandId,
      });
      await source.store.put(
        session,
        'settings',
        'fixture-setting',
        { privateNote: 'synthetic migration fixture' },
        { expectedRevision: null },
      );
    }
    const rawSource = await rawDatabase(source.name);
    const original = Object.fromEntries(
      await Promise.all(userStores.map(async (key) => [key, await rawSource.getAll(key)] as const)),
    );
    const name = `legacy-mafia-${crypto.randomUUID()}`,
      legacy = await legacyV1(name);
    const tx = legacy.transaction(userStores, 'readwrite');
    for (const key of userStores) for (const row of original[key]) await tx.objectStore(key).add(row);
    await tx.done;
    expect(legacy.version).toBe(1);
    expect(legacy.objectStoreNames.contains('metadata')).toBe(false);
    let versionChange = false;
    legacy.onversionchange = () => {
      versionChange = true;
      legacy.close();
    };
    const migrated = await makeStore({
      name,
      validateDocument,
      validateEvent: validateStoredEvent,
      validateGameHistory: validateStoredHistory,
    });
    expect(versionChange).toBe(true);
    const rawTarget = await rawDatabase(name);
    expect(rawTarget.version).toBe(2);
    expect(await rawTarget.get('metadata', 'reset-epoch')).toEqual({
      key: 'reset-epoch',
      schemaVersion: 1,
      resetEpoch: 0,
    });
    for (const key of userStores)
      expect(JSON.stringify(await rawTarget.getAll(key))).toBe(JSON.stringify(original[key]));
    for (const workspace of [plain, encrypted]) {
      const session = await migrated.store.unlockWorkspace(
        workspace.workspaceId,
        workspace.encrypted ? 'synthetic original phrase' : undefined,
      );
      const snapshot = (await migrated.store.read<GameState>(session, 'games', created.nextState.id))!.value;
      const events = await migrated.store.readGameEvents<GameEvent>(session, created.nextState.id);
      expect(replayGame(null, events)).toEqual({ valid: true, state: snapshot });
      expect(snapshot).toEqual(renamed.nextState);
      expect((await migrated.store.read(session, 'settings', 'fixture-setting'))?.value).toEqual({
        privateNote: 'synthetic migration fixture',
      });
    }
  });

  it('reports an old tab blocking migration and preserves its rows for a later retry', async () => {
    const name = `blocked-legacy-${crypto.randomUUID()}`,
      legacy = await legacyV1(name);
    // A plain v1 row is enough to prove that the blocked migration never resets.
    await legacy.put('workspaces', {
      schemaVersion: 1,
      id: 'legacy-workspace',
      label: 'Keep this label',
      createdAt: '2026-11-23T10:00:00.000Z',
      lockEpoch: 0,
      protection: { mode: 'plain' },
    });
    const onBlocked = vi.fn(() => legacy.close());
    try {
      await expect(openLocalStore({ name, broadcast: false, onBlocked })).rejects.toMatchObject({
        code: 'STORAGE_BLOCKED',
      });
      expect(onBlocked).toHaveBeenCalledTimes(1);
      const retried = await openLocalStore({ name, broadcast: false });
      expect(await retried.listWorkspaces()).toMatchObject([
        { id: 'legacy-workspace', label: 'Keep this label' },
      ]);
      retried.close();
    } finally {
      legacy.close();
      await deleteDB(name);
    }
  });

  it('increments only nonprivate metadata and rolls the epoch back when reset fails', async () => {
    const target = await makeStore(),
      raw = await rawDatabase(target.name);
    const session = await target.store.createWorkspace({
      label: 'Preserve on failed reset',
      protection: { mode: 'plain' },
    });
    await target.store.put(session, 'settings', 'data', { preserve: true }, { expectedRevision: null });
    const original = IDBObjectStore.prototype.clear;
    const fail = vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementation(function (
      this: IDBObjectStore,
    ) {
      if (this.name === 'events') throw new Error('synthetic reset failure');
      return original.call(this);
    });
    await expect(target.store.resetAllData()).rejects.toMatchObject({ code: 'TRANSACTION_FAILED' });
    expect((await raw.get('metadata', 'reset-epoch'))?.resetEpoch).toBe(0);
    expect(await raw.count('workspaces')).toBe(1);
    fail.mockRestore();
    await target.store.resetAllData();
    expect(await raw.getAll('metadata')).toEqual([{ key: 'reset-epoch', schemaVersion: 1, resetEpoch: 1 }]);
    for (const key of userStores) expect(await raw.count(key)).toBe(0);
  });
});

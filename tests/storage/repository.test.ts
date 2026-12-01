import { describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import { openLocalStore, StorageError, type GameCommitInput, type WorkspaceSession } from '../../src/storage';
import { gameCommit, makeStore, rawDatabase } from './helpers';

describe('local documents and recovery', () => {
  it('persists documents after reopening and isolates workspaces', async () => {
    const { store, name } = await makeStore();
    const first = await store.createWorkspace({ label: 'فضای نمونه اول', protection: { mode: 'plain' } });
    const second = await store.createWorkspace({ label: 'فضای نمونه دوم', protection: { mode: 'plain' } });
    const input = { names: ['بازیکن آزمایشی'], nested: { count: 1 } };
    await store.put(first, 'groups', 'group-a', input, { expectedRevision: null });
    input.nested.count = 99;
    expect(await store.read(second, 'groups', 'group-a')).toBeNull();
    store.close();
    const reopened = (await makeStore({ name })).store;
    const session = await reopened.unlockWorkspace(first.workspaceId);
    expect(await reopened.read(session, 'groups', 'group-a')).toEqual({
      id: 'group-a',
      revision: 1,
      value: { names: ['بازیکن آزمایشی'], nested: { count: 1 } },
    });
    await reopened.put(session, 'groups', 'group-a', { names: [] }, { expectedRevision: 1 });
    expect((await reopened.list(session, 'groups'))[0].revision).toBe(2);
  });

  it('does not reuse a deleted identity or overwrite a stale revision', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.put(session, 'presets', 'preset-a', { count: 7 }, { expectedRevision: null });
    await expect(
      store.put(session, 'presets', 'preset-a', { count: 8 }, { expectedRevision: null }),
    ).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
      details: { expectedRevision: null, actualRevision: 1 },
    });
    await store.delete(session, 'presets', 'preset-a', { expectedRevision: 1 });
    expect(await store.read(session, 'presets', 'preset-a')).toBeNull();
    expect(await store.list(session, 'presets')).toEqual([]);
    await expect(
      store.put(session, 'presets', 'preset-a', { count: 9 }, { expectedRevision: null }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT', details: { actualRevision: 2 } });
  });

  it('rejects unsafe JSON without invoking getters or storing partial values', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const getter = vi.fn(() => 'must not be called');
    const accessor = Object.defineProperty({}, 'private', { enumerable: true, get: getter });
    const cycle: { self?: unknown } = {};
    cycle.self = cycle;
    for (const value of [
      accessor,
      cycle,
      new Date(),
      { value: undefined },
      { value: Number.NaN },
      JSON.parse('{"__proto__":{"polluted":true}}'),
    ]) {
      await expect(
        store.put(session, 'settings', 'bad', value, { expectedRevision: null }),
      ).rejects.toBeInstanceOf(StorageError);
    }
    expect(getter).not.toHaveBeenCalled();
    expect(await store.list(session, 'settings')).toEqual([]);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('runs trusted app validation at writes and reads without echoing sensitive errors', async () => {
    const validator = vi.fn((_collection: string, value: unknown) => {
      if ((value as { rejected?: boolean }).rejected) throw new Error('private content must not escape');
    });
    const { store, name } = await makeStore({ validateDocument: validator });
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await expect(
      store.put(session, 'scenarios', 'bad', { rejected: true }, { expectedRevision: null }),
    ).rejects.toMatchObject({ code: 'INVALID_DATA', message: 'INVALID_DATA' });
    await store.put(session, 'scenarios', 'good', { rejected: false }, { expectedRevision: null });
    const raw = await rawDatabase(name);
    const row = (await raw.get('documents', [session.workspaceId, 'scenarios', 'good']))!;
    row.payload = { mode: 'plain', value: { rejected: true } };
    await raw.put('documents', row);
    await expect(store.read(session, 'scenarios', 'good')).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(validator).toHaveBeenCalledTimes(3);
  });

  it('refuses an unknown future database version without deleting its data', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({
      label: 'نسخه آینده آزمایشی',
      protection: { mode: 'plain' },
    });
    await store.put(session, 'settings', 'preserve', { value: 1 }, { expectedRevision: null });
    const future = await openDB(name, 3);
    try {
      await expect(openLocalStore({ name, broadcast: false })).rejects.toMatchObject({
        code: 'UNSUPPORTED_VERSION',
      });
      expect(await future.count('workspaces')).toBe(1);
      expect(await future.count('documents')).toBe(1);
      await expect(store.listWorkspaces()).rejects.toMatchObject({ code: 'DATABASE_CLOSED' });
    } finally {
      future.close();
    }
  });
});

describe('atomic game commands and optimistic concurrency', () => {
  it('allows exactly one of two different stale writers to commit', async () => {
    const first = await makeStore();
    const second = await makeStore({ name: first.name });
    const a = await first.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const b = await second.store.unlockWorkspace(a.workspaceId);
    await first.store.commitGame(a, gameCommit());
    const attempts = await Promise.allSettled([
      first.store.commitGame(a, gameCommit({ revision: 2, commandId: 'left', secret: 'left-value' })),
      second.store.commitGame(b, gameCommit({ revision: 2, commandId: 'right', secret: 'right-value' })),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find((attempt) => attempt.status === 'rejected')).toMatchObject({
      reason: { code: 'REVISION_CONFLICT', details: { expectedRevision: 1, actualRevision: 2 } },
    });
    const state = await first.store.read<{ secret: string }>(a, 'games', 'fixture-game');
    const events = await first.store.readGameEvents<{ payload: { secret: string } }>(a, 'fixture-game');
    expect(state?.revision).toBe(2);
    expect(events).toHaveLength(2);
    expect(events[1].payload.secret).toBe(state?.value.secret);
  });

  it('rolls back the snapshot, all events and receipt when a later write fails', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.commitGame(session, gameCommit());
    const original = IDBObjectStore.prototype.add;
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      const row = value as { commandId?: string; index?: number };
      if (this.name === 'events' && row.commandId === 'failing-command' && row.index === 1)
        throw new DOMException('synthetic quota failure', 'QuotaExceededError');
      return original.call(this, value, key);
    });
    await expect(
      store.commitGame(session, gameCommit({ revision: 2, count: 2, commandId: 'failing-command' })),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    expect((await store.read(session, 'games', 'fixture-game'))?.revision).toBe(1);
    expect(await store.readGameEvents(session, 'fixture-game')).toHaveLength(1);
    const raw = await rawDatabase(name);
    expect(await raw.count('commits')).toBe(1);
    expect(
      await raw.get('commits', [session.workspaceId, 'fixture-game', 'failing-command']),
    ).toBeUndefined();
  });

  it('rolls back an asynchronous IndexedDB uniqueness failure and emits no saved notification', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const first = gameCommit();
    await store.commitGame(session, first);
    const next = gameCommit({ revision: 2 });
    const changes: unknown[] = [];
    store.subscribe((change) => changes.push(change));
    const duplicateId = { ...next, events: [{ ...next.events[0], id: first.events[0].id }] };
    await expect(store.commitGame(session, duplicateId)).rejects.toMatchObject({
      code: 'TRANSACTION_FAILED',
    });
    expect(changes).toEqual([]);
    expect((await store.read(session, 'games', 'fixture-game'))?.revision).toBe(1);
    const raw = await rawDatabase(name);
    expect(await raw.count('events')).toBe(1);
    expect(await raw.count('commits')).toBe(1);
  });

  it('makes same-command concurrent retries and reopened retries idempotent', async () => {
    const first = await makeStore();
    const second = await makeStore({ name: first.name });
    const a = await first.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const b = await second.store.unlockWorkspace(a.workspaceId);
    const command = gameCommit();
    const results = await Promise.all([
      first.store.commitGame(a, command),
      second.store.commitGame(b, command),
    ]);
    expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
    first.store.close();
    second.store.close();
    const reopened = (await makeStore({ name: first.name })).store;
    const session = await reopened.unlockWorkspace(a.workspaceId);
    expect(await reopened.commitGame(session, command)).toEqual({
      revision: 1,
      lastSequence: 1,
      replayed: true,
    });
    await expect(reopened.commitGame(session, gameCommit({ secret: 'changed' }))).rejects.toMatchObject({
      code: 'COMMIT_ID_REUSED',
    });
    expect(await reopened.readGameEvents(session, 'fixture-game')).toHaveLength(1);
  });

  it('rejects incomplete batches and snapshot/header mismatch before saving', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const base = gameCommit();
    const bad: GameCommitInput[] = [
      { ...base, snapshot: { ...base.snapshot, revision: 2 } },
      { ...base, snapshot: { ...base.snapshot, lastSequence: 99 } },
      { ...base, events: [{ ...base.events[0], sequence: 2 }] },
      { ...base, events: [{ ...base.events[0], batchSize: 2 }] },
      { ...base, events: [{ ...base.events[0], gameId: 'another-game' }] },
      { ...base, snapshot: { ...base.snapshot, lastSequence: 0 }, events: [] },
    ];
    for (const command of bad)
      await expect(store.commitGame(session, command)).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(await store.list(session, 'games')).toEqual([]);
    expect(await store.readGameEvents(session, 'fixture-game')).toEqual([]);
  });

  it('deletes only the selected game and its event/receipt records', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.commitGame(session, gameCommit());
    await store.commitGame(session, gameCommit({ gameId: 'other-game' }));
    await store.delete(session, 'games', 'fixture-game', { expectedRevision: 1 });
    expect(await store.read(session, 'games', 'fixture-game')).toBeNull();
    expect(await store.readGameEvents(session, 'fixture-game')).toEqual([]);
    expect(await store.readGameEvents(session, 'other-game')).toHaveLength(1);
    const raw = await rawDatabase(name);
    expect(await raw.count('commits')).toBe(1);
  });
});

describe('workspace locks and notifications', () => {
  it('broadcasts a lock to another instance without private payloads', async () => {
    const first = await makeStore({ broadcast: true });
    const second = await makeStore({ name: first.name, broadcast: true });
    const a = await first.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const b = await second.store.unlockWorkspace(a.workspaceId);
    await first.store.put(
      a,
      'settings',
      'private',
      { secret: 'do-not-broadcast' },
      { expectedRevision: null },
    );
    const messages: unknown[] = [];
    const locked = new Promise<void>((resolve) =>
      second.store.subscribe((change) => {
        messages.push(change);
        if (change.type === 'workspace-locked') resolve();
      }),
    );
    await first.store.lock(a);
    await locked;
    await expect(second.store.read(b, 'settings', 'private')).rejects.toMatchObject({
      code: 'WORKSPACE_LOCKED',
    });
    expect(JSON.stringify(messages)).not.toContain('do-not-broadcast');
    expect((await first.store.listWorkspaces())[0].lockEpoch).toBe(1);
    const fresh = await second.store.unlockWorkspace(a.workspaceId);
    expect((await second.store.read(fresh, 'settings', 'private'))?.value).toEqual({
      secret: 'do-not-broadcast',
    });
  });

  it.each(['read', 'write', 'resume'] as const)(
    'detects a frozen tab lock without notifications during %s',
    async (action) => {
      const first = await makeStore({ broadcast: false });
      const second = await makeStore({ name: first.name, broadcast: false });
      const a = await first.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
      const stale = await second.store.unlockWorkspace(a.workspaceId);
      await first.store.lock(a);
      const operation =
        action === 'read'
          ? second.store.read(stale, 'groups', 'none')
          : action === 'write'
            ? second.store.put(stale, 'groups', 'none', {}, { expectedRevision: null })
            : second.store.refreshSession(stale);
      await expect(operation).rejects.toMatchObject({ code: 'WORKSPACE_LOCKED' });
      const fresh = await second.store.unlockWorkspace(a.workspaceId);
      expect(await second.store.list(fresh, 'groups')).toEqual([]);
    },
  );

  it('does not lock a newly unlocked session because of an older delayed notification', async () => {
    const { store, name } = await makeStore({ broadcast: true });
    const old = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.lock(old);
    const fresh = await store.unlockWorkspace(old.workspaceId);
    const delivered = new Promise<void>((resolve) =>
      store.subscribe((change) => {
        if (change.type === 'workspace-locked') resolve();
      }),
    );
    const channel = new BroadcastChannel(`${name}:changes:v1`);
    channel.postMessage({ type: 'workspace-locked', workspaceId: old.workspaceId, lockEpoch: 1 });
    await delivered;
    channel.close();
    await expect(store.refreshSession(fresh)).resolves.toBeUndefined();
  });

  it('rejects forged and cross-instance session tokens', async () => {
    const first = await makeStore();
    const second = await makeStore({ name: first.name });
    const session = await first.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await expect(
      first.store.read({ ...session } as WorkspaceSession, 'settings', 'none'),
    ).rejects.toMatchObject({ code: 'WORKSPACE_LOCKED' });
    await expect(second.store.read(session, 'settings', 'none')).rejects.toMatchObject({
      code: 'WORKSPACE_LOCKED',
    });
  });
});

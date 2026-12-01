import { describe, expect, it, vi } from 'vitest';
import { gameCommit, makeStore, rawDatabase } from './helpers';

describe('explicit scoped deletion', () => {
  it('resets only this database and invalidates all cooperating tab sessions', async () => {
    const first = await makeStore({ broadcast: true });
    const second = await makeStore({ name: first.name, broadcast: true });
    const unrelated = await makeStore();
    const a = await first.store.createWorkspace({ label: 'قابل پاک‌سازی', protection: { mode: 'plain' } });
    const b = await second.store.unlockWorkspace(a.workspaceId);
    await first.store.commitGame(a, gameCommit());
    const other = await unrelated.store.createWorkspace({ label: 'نامرتبط', protection: { mode: 'plain' } });
    await unrelated.store.put(other, 'settings', 'keep', { unchanged: true }, { expectedRevision: null });
    const stage = await first.store.stageImport(
      await first.store.exportBackup({ kind: 'workspaces', sessions: [a] }),
    );
    const resetReceived = new Promise<void>((resolve) =>
      second.store.subscribe((change) => {
        if (change.type === 'data-reset') resolve();
      }),
    );
    await first.store.resetAllData();
    await resetReceived;
    expect(await first.store.listWorkspaces()).toEqual([]);
    const raw = await rawDatabase(first.name);
    for (const name of ['workspaces', 'documents', 'events', 'commits'] as const)
      expect(await raw.count(name)).toBe(0);
    await expect(first.store.read(a, 'games', 'fixture-game')).rejects.toMatchObject({
      code: 'WORKSPACE_LOCKED',
    });
    await expect(second.store.refreshSession(b)).rejects.toMatchObject({ code: 'WORKSPACE_LOCKED' });
    await expect(first.store.restoreImport(stage, { protection: { mode: 'plain' } })).rejects.toMatchObject({
      code: 'INVALID_IMPORT_TOKEN',
    });
    expect((await unrelated.store.read(other, 'settings', 'keep'))?.value).toEqual({ unchanged: true });
    expect(await unrelated.store.listWorkspaces()).toHaveLength(1);
  });

  it('prevents a frozen tab from writing back into a reset database', async () => {
    const first = await makeStore({ broadcast: false });
    const frozen = await makeStore({ name: first.name, broadcast: false });
    const session = await first.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const stale = await frozen.store.unlockWorkspace(session.workspaceId);
    await first.store.resetAllData();
    await expect(
      frozen.store.put(stale, 'groups', 'resurrect', {}, { expectedRevision: null }),
    ).rejects.toMatchObject({ code: 'WORKSPACE_NOT_FOUND' });
    expect(await frozen.store.listWorkspaces()).toEqual([]);
  });

  it('rolls back every clear if a reset transaction aborts', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.commitGame(session, gameCommit());
    const original = IDBObjectStore.prototype.clear;
    vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementation(function (this: IDBObjectStore) {
      if (this.name === 'events') throw new DOMException('synthetic interrupted reset', 'AbortError');
      return original.call(this);
    });
    await expect(store.resetAllData()).rejects.toMatchObject({ code: 'TRANSACTION_FAILED' });
    const raw = await rawDatabase(name);
    for (const name of ['workspaces', 'documents', 'events', 'commits'] as const)
      expect(await raw.count(name)).toBe(1);
    const unlocked = await store.unlockWorkspace(session.workspaceId);
    expect((await store.read(unlocked, 'games', 'fixture-game'))?.revision).toBe(1);
  });

  it('deletes one workspace atomically and preserves other namespaces', async () => {
    const { store, name } = await makeStore();
    const first = await store.createWorkspace({ label: 'حذف', protection: { mode: 'plain' } });
    const second = await store.createWorkspace({ label: 'حفظ', protection: { mode: 'plain' } });
    await store.commitGame(first, gameCommit());
    await store.commitGame(second, gameCommit());
    await store.deleteWorkspace(first);
    expect(await store.listWorkspaces()).toHaveLength(1);
    expect((await store.read(second, 'games', 'fixture-game'))?.revision).toBe(1);
    await expect(store.unlockWorkspace(first.workspaceId)).rejects.toMatchObject({
      code: 'WORKSPACE_NOT_FOUND',
    });
    const raw = await rawDatabase(name);
    expect(await raw.count('documents')).toBe(1);
    expect(await raw.count('events')).toBe(1);
    expect(await raw.count('commits')).toBe(1);
  });
});

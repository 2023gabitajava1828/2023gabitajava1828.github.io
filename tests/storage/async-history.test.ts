import { describe, expect, it, vi } from 'vitest';
import { gameCommit, makeStore, rawDatabase } from './helpers';

function deferred<T = void>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function backupFile() {
  const source = await makeStore();
  const session = await source.store.createWorkspace({ label: 'منبع آزمون', protection: { mode: 'plain' } });
  await source.store.commitGame(session, gameCommit());
  return source.store.exportBackup({ kind: 'workspaces', sessions: [session] });
}

describe('asynchronous trusted history validation', () => {
  it('does not issue a stage token before awaited validation completes', async () => {
    const file = await backupFile(),
      entered = deferred(),
      validation = deferred();
    const { store } = await makeStore({
      validateGameHistory: async (_snapshot, _events, context) => {
        expect(context.signal).toBeInstanceOf(AbortSignal);
        entered.resolve();
        await validation.promise;
      },
    });
    let completed = false;
    const stagePromise = store.stageImport(file).then((stage) => {
      completed = true;
      return stage;
    });
    await entered.promise;
    expect(completed).toBe(false);
    expect(await store.listWorkspaces()).toEqual([]);
    validation.resolve();
    const stage = await stagePromise;
    expect(stage.summary.gameCount).toBe(1);
    expect(await store.listWorkspaces()).toEqual([]);
  });

  it('rejects an asynchronously invalid stage/export/restore without accepting or writing data', async () => {
    const file = await backupFile();
    let rejectValidation = false;
    const { store } = await makeStore({
      validateGameHistory: async () => {
        await Promise.resolve();
        if (rejectValidation) throw new Error('SECRET_VALIDATION_DETAILS');
      },
    });
    const existing = await store.createWorkspace({ label: 'حفظ شود', protection: { mode: 'plain' } });
    await store.commitGame(existing, gameCommit());
    const stage = await store.stageImport(file);
    rejectValidation = true;
    const results = await Promise.allSettled([
      store.stageImport(file),
      store.exportBackup({ kind: 'game', session: existing, gameId: 'fixture-game' }),
      store.restoreImport(stage, { protection: { mode: 'plain' } }),
    ]);
    for (const result of results)
      expect(result).toMatchObject({
        status: 'rejected',
        reason: { code: 'INVALID_DATA', message: 'INVALID_DATA' },
      });
    expect(await store.listWorkspaces()).toHaveLength(1);
    expect((await store.read(existing, 'games', 'fixture-game'))?.revision).toBe(1);
    rejectValidation = false;
    expect(await store.restoreImport(stage, { protection: { mode: 'plain' } })).toHaveLength(1);
  });

  it('treats Promise.reject(undefined) as a rejection, never a successful validator', async () => {
    const { store } = await makeStore({ validateGameHistory: () => Promise.reject(undefined) });
    await expect(store.stageImport(await backupFile())).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(await store.listWorkspaces()).toEqual([]);
  });

  it('cancels a pending validator and observes its later rejection without minting a token', async () => {
    const file = await backupFile(),
      entered = deferred(),
      validation = deferred();
    let receivedSignal: AbortSignal | undefined;
    const { store } = await makeStore({
      validateGameHistory: async (_s, _e, { signal }) => {
        receivedSignal = signal;
        entered.resolve();
        await validation.promise;
      },
    });
    const abort = new AbortController();
    const result = store.stageImport(file, { signal: abort.signal });
    const rejected = expect(result).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    await entered.promise;
    abort.abort();
    await rejected;
    expect(receivedSignal?.aborted).toBe(true);
    validation.reject(new Error('late private failure'));
    await Promise.resolve();
    expect(await store.listWorkspaces()).toEqual([]);
  });

  it.each(['reset', 'close'] as const)(
    'prevents a pending stage from surviving %s in its instance',
    async (operation) => {
      const file = await backupFile(),
        entered = deferred(),
        validation = deferred();
      const { store } = await makeStore({
        validateGameHistory: async () => {
          entered.resolve();
          await validation.promise;
        },
      });
      const pending = store.stageImport(file),
        rejected = expect(pending).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
      await entered.promise;
      if (operation === 'reset') await store.resetAllData();
      else store.close();
      await rejected;
      validation.resolve();
      await Promise.resolve();
      if (operation === 'reset') expect(await store.listWorkspaces()).toEqual([]);
    },
  );

  it('detects a missed cross-tab reset after stage validation even without BroadcastChannel', async () => {
    const file = await backupFile(),
      entered = deferred(),
      validation = deferred();
    const target = await makeStore({
      broadcast: false,
      validateGameHistory: async () => {
        entered.resolve();
        await validation.promise;
      },
    });
    const resetter = await makeStore({ name: target.name, broadcast: false });
    const pending = target.store.stageImport(file);
    await entered.promise;
    await resetter.store.resetAllData();
    validation.resolve();
    await expect(pending).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    expect(await target.store.listWorkspaces()).toEqual([]);
  });

  it('invalidates already staged authority after a missed cross-tab reset', async () => {
    const file = await backupFile(),
      target = await makeStore({ broadcast: false });
    const resetter = await makeStore({ name: target.name, broadcast: false });
    const stage = await target.store.stageImport(file);
    await resetter.store.resetAllData();
    await expect(target.store.restoreImport(stage, { protection: { mode: 'plain' } })).rejects.toMatchObject({
      code: 'INVALID_IMPORT_TOKEN',
    });
    expect(await target.store.listWorkspaces()).toEqual([]);
  });

  it('does not hold a write transaction while a restore history validator awaits', async () => {
    const file = await backupFile(),
      entered = deferred(),
      validation = deferred();
    let pause = false;
    const target = await makeStore({
      broadcast: false,
      validateGameHistory: async () => {
        if (pause) {
          entered.resolve();
          await validation.promise;
        }
      },
    });
    const resetter = await makeStore({ name: target.name, broadcast: false });
    const stage = await target.store.stageImport(file);
    pause = true;
    const restoring = target.store.restoreImport(stage, { protection: { mode: 'plain' } });
    await entered.promise;
    // This write completes while validation is still pending. If a readwrite
    // transaction were held across the callback, reset would be blocked.
    await resetter.store.resetAllData();
    validation.resolve();
    await expect(restoring).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    expect(await target.store.listWorkspaces()).toEqual([]);
  });

  it('checks the persisted reset epoch in the final write transaction after crypto preparation', async () => {
    const file = await backupFile(),
      target = await makeStore({ broadcast: false });
    const resetter = await makeStore({ name: target.name, broadcast: false });
    const stage = await target.store.stageImport(file),
      entered = deferred(),
      proceed = deferred();
    const original = crypto.subtle.deriveKey.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, 'deriveKey').mockImplementation(async (...args) => {
      entered.resolve();
      await proceed.promise;
      return original(...args);
    });
    const restoring = target.store.restoreImport(stage, {
      protection: { mode: 'encrypted', passphrase: 'synthetic restore phrase' },
    });
    await entered.promise;
    await resetter.store.resetAllData();
    proceed.resolve();
    await expect(restoring).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    expect(await target.store.listWorkspaces()).toEqual([]);
    const raw = await rawDatabase(target.name);
    expect((await raw.get('metadata', 'reset-epoch'))?.resetEpoch).toBe(1);
  });

  it('can cancel a restore transaction atomically after writes have started', async () => {
    const target = await makeStore();
    const existing = await target.store.createWorkspace({ label: 'موجود', protection: { mode: 'plain' } });
    await target.store.put(existing, 'settings', 'keep', { unchanged: true }, { expectedRevision: null });
    const stage = await target.store.stageImport(await backupFile()),
      abort = new AbortController();
    const original = IDBObjectStore.prototype.add;
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      const request = original.call(this, value, key);
      if (this.name === 'workspaces') abort.abort();
      return request;
    });
    await expect(
      target.store.restoreImport(stage, { protection: { mode: 'plain' }, signal: abort.signal }),
    ).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    expect(await target.store.listWorkspaces()).toHaveLength(1);
    expect((await target.store.read(existing, 'settings', 'keep'))?.value).toEqual({ unchanged: true });
  });

  it('releaseImport cancels in-progress restore authority', async () => {
    let pause = false;
    const entered = deferred(),
      validation = deferred();
    const { store } = await makeStore({
      validateGameHistory: async () => {
        if (pause) {
          entered.resolve();
          await validation.promise;
        }
      },
    });
    const stage = await store.stageImport(await backupFile());
    pause = true;
    const restoring = store.restoreImport(stage, { protection: { mode: 'plain' } });
    const rejected = expect(restoring).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    await entered.promise;
    store.releaseImport(stage);
    await rejected;
    validation.resolve();
    await expect(store.restoreImport(stage, { protection: { mode: 'plain' } })).rejects.toMatchObject({
      code: 'INVALID_IMPORT_TOKEN',
    });
    expect(await store.listWorkspaces()).toEqual([]);
  });
});

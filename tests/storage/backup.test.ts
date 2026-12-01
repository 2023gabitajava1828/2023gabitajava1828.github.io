import { describe, expect, it, vi } from 'vitest';
import { StorageError, type StagedImport } from '../../src/storage';
import { canonicalJson, LIMITS } from '../../src/storage/json';
import { sha256 } from '../../src/storage/crypto';
import { gameCommit, makeStore, rawDatabase } from './helpers';

async function rechecksum(envelope: Record<string, unknown>): Promise<string> {
  const { checksum: _checksum, ...header } = envelope;
  return JSON.stringify({
    ...header,
    checksum: { name: 'SHA-256', value: await sha256(canonicalJson(header)) },
  });
}

describe('backup staging and isolated restoration', () => {
  it('round-trips several workspaces into new namespaces while preserving existing data', async () => {
    const { store } = await makeStore();
    const first = await store.createWorkspace({ label: 'نمونه اول', protection: { mode: 'plain' } });
    const second = await store.createWorkspace({ label: 'نمونه دوم', protection: { mode: 'plain' } });
    await store.commitGame(first, gameCommit());
    await store.commitGame(first, gameCommit({ revision: 2, count: 2 }));
    await store.put(first, 'groups', 'group-a', { players: ['نمونه'] }, { expectedRevision: null });
    await store.put(second, 'presets', 'preset-a', { count: 13 }, { expectedRevision: null });
    const file = await store.exportBackup({ kind: 'workspaces', sessions: [first, second] });
    const stage = await store.stageImport(file);
    expect(stage.summary).toMatchObject({
      workspaceCount: 2,
      documentCount: 3,
      gameCount: 1,
      eventCount: 3,
      encrypted: false,
      rulesRequireAppValidation: true,
    });
    expect(Object.isFrozen(stage.summary)).toBe(true);
    expect(await store.listWorkspaces()).toHaveLength(2); // staging performed no writes
    const restored = await store.restoreImport(stage, {
      protection: { mode: 'plain' },
      labelSuffix: ' — بازیابی',
    });
    expect(await store.listWorkspaces()).toHaveLength(4);
    expect(
      restored.every((workspace) => ![first.workspaceId, second.workspaceId].includes(workspace.id)),
    ).toBe(true);
    const recovered = await store.unlockWorkspace(restored[0].id);
    expect(await store.read(recovered, 'games', 'fixture-game')).toEqual(
      await store.read(first, 'games', 'fixture-game'),
    );
    expect(await store.readGameEvents(recovered, 'fixture-game')).toEqual(
      await store.readGameEvents(first, 'fixture-game'),
    );
    expect((await store.read(second, 'presets', 'preset-a'))?.value).toEqual({ count: 13 });
    await expect(store.restoreImport(stage, { protection: { mode: 'plain' } })).rejects.toMatchObject({
      code: 'INVALID_IMPORT_TOKEN',
    });
  });

  it('exports only one game or selected collections, without unrelated private values', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.commitGame(session, gameCommit({ secret: 'included-secret' }));
    await store.commitGame(session, gameCommit({ gameId: 'excluded-game', secret: 'excluded-secret' }));
    await store.put(session, 'presets', 'a', { count: 10 }, { expectedRevision: null });
    const gameFile = await store.exportBackup({ kind: 'game', session, gameId: 'fixture-game' });
    expect(await gameFile.text()).toContain('included-secret');
    expect(await gameFile.text()).not.toContain('excluded-secret');
    expect((await store.stageImport(gameFile)).summary).toMatchObject({
      gameCount: 1,
      eventCount: 1,
      documentCount: 1,
    });
    const presetFile = await store.exportBackup({ kind: 'collections', session, collections: ['presets'] });
    expect((await store.stageImport(presetFile)).summary).toMatchObject({
      gameCount: 0,
      eventCount: 0,
      documentCount: 1,
    });
    expect(await presetFile.text()).not.toContain('included-secret');
  });

  it('authenticates encrypted envelopes and restores with an independent workspace phrase', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'encrypted', passphrase: 'original workspace phrase' },
    });
    await store.commitGame(session, gameCommit({ secret: 'encrypted-backup-private' }));
    const file = await store.exportBackup(
      { kind: 'workspaces', sessions: [session] },
      { passphrase: 'portable backup phrase' },
    );
    const text = await file.text();
    expect(text).not.toContain('encrypted-backup-private');
    expect(text).not.toContain('original workspace phrase');
    await expect(store.stageImport(file, { passphrase: 'incorrect backup phrase' })).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    const tampered = JSON.parse(text);
    tampered.createdAt = '2026-01-01T00:00:00.000Z';
    await expect(
      store.stageImport(JSON.stringify(tampered), { passphrase: 'portable backup phrase' }),
    ).rejects.toMatchObject({ code: 'INVALID_PASSPHRASE_OR_CORRUPT' });
    expect(await store.listWorkspaces()).toHaveLength(1);
    const stage = await store.stageImport(file, { passphrase: 'portable backup phrase' });
    expect(stage.summary.encrypted).toBe(true);
    const restored = await store.restoreImport(stage, {
      protection: { mode: 'encrypted', passphrase: 'new workspace phrase' },
    });
    expect(restored[0].protection).toBe('encrypted');
    await expect(store.unlockWorkspace(restored[0].id, 'portable backup phrase')).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    const recovered = await store.unlockWorkspace(restored[0].id, 'new workspace phrase');
    expect((await store.read(recovered, 'games', 'fixture-game'))?.value).toEqual(
      gameCommit({ secret: 'encrypted-backup-private' }).snapshot,
    );
  });

  it('rejects corrupt, malicious, incompatible and resource-heavy files without writes', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.put(session, 'settings', 'existing', { preserve: true }, { expectedRevision: null });
    const file = await store.exportBackup({ kind: 'workspaces', sessions: [session] });
    const envelope = JSON.parse(await file.text());
    const unknownVersion = { ...envelope, version: 999 };
    const corrupt = structuredClone(envelope);
    corrupt.payload.workspaces[0].label = 'changed';
    const deeplyNested = '['.repeat(LIMITS.depth + 1) + '0' + ']'.repeat(LIMITS.depth + 1);
    for (const input of [
      '{"format":',
      JSON.stringify(unknownVersion),
      JSON.stringify(corrupt),
      '{"__proto__":{"polluted":true}}',
      deeplyNested,
    ]) {
      await expect(store.stageImport(input)).rejects.toBeInstanceOf(StorageError);
    }
    class OversizedBlob extends Blob {
      override get size(): number {
        return LIMITS.fileBytes + 1;
      }
      override async text(): Promise<string> {
        throw new Error('oversized file must not be read');
      }
    }
    await expect(store.stageImport(new OversizedBlob())).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
    expect(await store.listWorkspaces()).toHaveLength(1);
    expect((await store.read(session, 'settings', 'existing'))?.value).toEqual({ preserve: true });
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('checks duplicate identities and missing event sequences even when a checksum was recomputed', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.commitGame(session, gameCommit());
    const file = await store.exportBackup({ kind: 'workspaces', sessions: [session] });
    const original = JSON.parse(await file.text());
    const duplicates = structuredClone(original);
    duplicates.payload.workspaces[0].documents.push(duplicates.payload.workspaces[0].documents[0]);
    await expect(store.stageImport(await rechecksum(duplicates))).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    const missing = structuredClone(original);
    missing.payload.workspaces[0].events = [];
    await expect(store.stageImport(await rechecksum(missing))).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    const wrongBatch = structuredClone(original);
    wrongBatch.payload.workspaces[0].events[0].batchSize = 2;
    await expect(store.stageImport(await rechecksum(wrongBatch))).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    expect(await store.listWorkspaces()).toHaveLength(1);
  });

  it('rejects excessive KDF work before attempting key derivation', async () => {
    const { store } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const file = await store.exportBackup(
      { kind: 'workspaces', sessions: [session] },
      { passphrase: 'synthetic backup phrase' },
    );
    const envelope = JSON.parse(await file.text());
    envelope.kdf.iterations = LIMITS.maxIterations + 1;
    const derive = vi.spyOn(crypto.subtle, 'deriveKey');
    await expect(
      store.stageImport(JSON.stringify(envelope), { passphrase: 'synthetic backup phrase' }),
    ).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
    expect(derive).not.toHaveBeenCalled();
  });

  it('requires owned opaque tokens and prevents concurrent or repeated restore', async () => {
    const first = await makeStore();
    const second = await makeStore();
    const session = await first.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const file = await first.store.exportBackup({ kind: 'workspaces', sessions: [session] });
    const stage = await first.store.stageImport(file);
    await expect(
      first.store.restoreImport({ ...stage } as StagedImport, { protection: { mode: 'plain' } }),
    ).rejects.toMatchObject({ code: 'INVALID_IMPORT_TOKEN' });
    await expect(second.store.restoreImport(stage, { protection: { mode: 'plain' } })).rejects.toMatchObject({
      code: 'INVALID_IMPORT_TOKEN',
    });
    const results = await Promise.allSettled([
      first.store.restoreImport(stage, { protection: { mode: 'plain' } }),
      first.store.restoreImport(stage, { protection: { mode: 'plain' } }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'INVALID_IMPORT_TOKEN' },
    });
    const released = await first.store.stageImport(file);
    first.store.releaseImport(released);
    await expect(
      first.store.restoreImport(released, { protection: { mode: 'plain' } }),
    ).rejects.toMatchObject({ code: 'INVALID_IMPORT_TOKEN' });
  });

  it('rolls back every new namespace on restore failure and keeps the stage retryable', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.put(session, 'groups', 'one', { value: 1 }, { expectedRevision: null });
    await store.put(session, 'groups', 'two', { value: 2 }, { expectedRevision: null });
    const stage = await store.stageImport(
      await store.exportBackup({ kind: 'workspaces', sessions: [session] }),
    );
    const original = IDBObjectStore.prototype.add;
    const spy = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (this.name === 'documents' && (value as { id?: string }).id === 'two')
        throw new DOMException('synthetic full storage', 'QuotaExceededError');
      return original.call(this, value, key);
    });
    await expect(store.restoreImport(stage, { protection: { mode: 'plain' } })).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
    });
    expect(await store.listWorkspaces()).toHaveLength(1);
    const raw = await rawDatabase(name);
    expect(await raw.count('documents')).toBe(2);
    expect(await store.list(session, 'groups')).toHaveLength(2);
    spy.mockRestore();
    await expect(store.restoreImport(stage, { protection: { mode: 'plain' } })).resolves.toHaveLength(1);
    expect(await store.listWorkspaces()).toHaveLength(2);
  });

  it('applies trusted domain/app validation before any import write', async () => {
    const source = await makeStore();
    const sourceSession = await source.store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'plain' },
    });
    await source.store.put(
      sourceSession,
      'scenarios',
      'untrusted',
      { tested: true, rejectedByApp: true },
      { expectedRevision: null },
    );
    const file = await source.store.exportBackup({ kind: 'workspaces', sessions: [sourceSession] });
    const target = await makeStore({
      validateDocument: (_collection, value) => {
        if ((value as { rejectedByApp?: boolean }).rejectedByApp) throw new Error('do not leak this input');
      },
    });
    await expect(target.store.stageImport(file)).rejects.toMatchObject({
      code: 'INVALID_DATA',
      message: 'INVALID_DATA',
    });
    expect(await target.store.listWorkspaces()).toEqual([]);
  });

  it('applies trusted event-version validation during stage and commit', async () => {
    const source = await makeStore();
    const sourceSession = await source.store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'plain' },
    });
    await source.store.commitGame(sourceSession, gameCommit());
    const envelope = JSON.parse(
      await (await source.store.exportBackup({ kind: 'workspaces', sessions: [sourceSession] })).text(),
    );
    envelope.payload.workspaces[0].events[0].engineContract = 'unknown-version';
    const target = await makeStore({
      validateEvent: (value) => {
        if ((value as { engineContract?: string }).engineContract === 'unknown-version')
          throw new Error('unsupported event');
      },
    });
    await expect(target.store.stageImport(await rechecksum(envelope))).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    expect(await target.store.listWorkspaces()).toEqual([]);
    const targetSession = await target.store.createWorkspace({
      label: 'مقصد',
      protection: { mode: 'plain' },
    });
    const command = gameCommit();
    await expect(
      target.store.commitGame(targetSession, {
        ...command,
        events: [{ ...command.events[0], engineContract: 'unknown-version' }],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(await target.store.list(targetSession, 'games')).toEqual([]);
  });
});

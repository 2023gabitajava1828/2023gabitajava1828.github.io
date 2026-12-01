import { describe, expect, it, vi } from 'vitest';
import { validateDocument } from '../../src/app/validation';
import { canonicalJson } from '../../src/storage/json';
import { sha256 } from '../../src/storage/crypto';
import { makeStore } from '../storage/helpers';
import { syntheticScenario } from '../domain/fixtures';

function group(id: string, name = 'نمونه') {
  return { id, name, players: [{ id: 'player-one', name: 'بازیکن' }] };
}

describe('record identity at storage boundaries', () => {
  it('preserves a 209-character scenario key and prefixed drafts through backup and restore', async () => {
    const { store } = await makeStore({ validateDocument });
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const scenario = { ...syntheticScenario(), id: 's'.repeat(128), version: 'v'.repeat(80) };
    const key = `${scenario.id}@${scenario.version}`,
      draftKey = `draft.builder.${key}`,
      longestKey = 'x'.repeat(256);
    expect(key).toHaveLength(209);
    await store.put(session, 'scenarios', key, scenario, { expectedRevision: null });
    await store.put(session, 'settings', draftKey, { incomplete: true }, { expectedRevision: null });
    await store.put(session, 'settings', longestKey, { maximumKey: true }, { expectedRevision: null });
    const file = await store.exportBackup({ kind: 'workspaces', sessions: [session] });
    const stage = await store.stageImport(file);
    const restored = await store.restoreImport(stage, { protection: { mode: 'plain' } });
    const recovered = await store.unlockWorkspace(restored[0].id);
    expect(await store.read(recovered, 'scenarios', key)).toEqual({ id: key, revision: 1, value: scenario });
    expect((await store.read(recovered, 'settings', draftKey))?.value).toEqual({ incomplete: true });
    expect((await store.read(recovered, 'settings', longestKey))?.value).toEqual({ maximumKey: true });
    await store.delete(recovered, 'settings', longestKey, { expectedRevision: 1 });
    expect(await store.read(recovered, 'settings', longestKey)).toBeNull();
  });

  it('rejects 257-character document keys consistently without broadening domain ids', async () => {
    const { store } = await makeStore({ validateDocument });
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const key = 'x'.repeat(256),
      tooLong = `${key}x`;
    await store.put(session, 'settings', key, { preserved: true }, { expectedRevision: null });
    await expect(
      store.put(session, 'settings', tooLong, {}, { expectedRevision: null }),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
    await expect(store.read(session, 'settings', tooLong)).rejects.toMatchObject({ code: 'INVALID_DATA' });
    await expect(store.delete(session, 'settings', tooLong, { expectedRevision: 1 })).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    const longGroupId = 'g'.repeat(129);
    await expect(
      store.put(session, 'groups', longGroupId, group(longGroupId), { expectedRevision: null }),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
    const envelope = JSON.parse(
      await (await store.exportBackup({ kind: 'workspaces', sessions: [session] })).text(),
    );
    envelope.payload.workspaces[0].documents[0].id = tooLong;
    const { checksum: _checksum, ...header } = envelope;
    const malformed = JSON.stringify({
      ...header,
      checksum: { name: 'SHA-256', value: await sha256(canonicalJson(header)) },
    });
    await expect(store.stageImport(malformed)).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(await store.listWorkspaces()).toHaveLength(1);
    expect((await store.read(session, 'settings', key))?.value).toEqual({ preserved: true });
  });

  it('rejects a misdirected edit before changing the other record', async () => {
    const { store } = await makeStore({ validateDocument });
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.put(session, 'groups', 'other', group('other', 'Keep this record'), {
      expectedRevision: null,
    });
    await expect(
      store.put(session, 'groups', 'other', group('first'), { expectedRevision: 1 }),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect((await store.read(session, 'groups', 'other'))?.value).toEqual(group('other', 'Keep this record'));
  });

  it('rejects a portable file whose payload identity redirects a later edit', async () => {
    // A checksum is not authenticity: construct the same valid envelope that a
    // malicious author could create, using an intentionally structural-only store.
    const source = await makeStore();
    const sourceSession = await source.store.createWorkspace({
      label: 'منبع',
      protection: { mode: 'plain' },
    });
    await source.store.put(sourceSession, 'groups', 'first', group('other', 'Misdirected record'), {
      expectedRevision: null,
    });
    await source.store.put(sourceSession, 'groups', 'other', group('other', 'Second record'), {
      expectedRevision: null,
    });
    const file = await source.store.exportBackup({ kind: 'workspaces', sessions: [sourceSession] });
    const target = await makeStore({ validateDocument });
    const existing = await target.store.createWorkspace({ label: 'مقصد', protection: { mode: 'plain' } });
    await target.store.put(existing, 'groups', 'other', group('other', 'Preserve destination'), {
      expectedRevision: null,
    });
    await expect(target.store.stageImport(file)).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(await target.store.listWorkspaces()).toHaveLength(1);
    expect((await target.store.read(existing, 'groups', 'other'))?.value).toEqual(
      group('other', 'Preserve destination'),
    );
  });

  it('validates the persisted key on read and export, including preexisting data', async () => {
    const source = await makeStore();
    const session = await source.store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await source.store.put(session, 'groups', 'wrong-key', group('payload-id'), { expectedRevision: null });
    const target = await makeStore({ name: source.name, validateDocument });
    const targetSession = await target.store.unlockWorkspace(session.workspaceId);
    await expect(target.store.read(targetSession, 'groups', 'wrong-key')).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    await expect(
      target.store.exportBackup({ kind: 'workspaces', sessions: [targetSession] }),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
  });

  it('supplies the actual key again when restoring an already staged import', async () => {
    const validator = vi.fn(validateDocument);
    const { store } = await makeStore({ validateDocument: validator });
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    await store.put(session, 'groups', 'group-one', group('group-one'), { expectedRevision: null });
    const file = await store.exportBackup({ kind: 'workspaces', sessions: [session] });
    const stage = await store.stageImport(file);
    validator.mockClear();
    const restored = await store.restoreImport(stage, { protection: { mode: 'plain' } });
    expect(validator).toHaveBeenCalledWith('groups', group('group-one'), 'group-one');
    const recovered = await store.unlockWorkspace(restored[0].id);
    expect((await store.read(recovered, 'groups', 'group-one'))?.value).toEqual(group('group-one'));
  });
});

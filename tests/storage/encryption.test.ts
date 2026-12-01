import { describe, expect, it, vi } from 'vitest';
import { fromBase64, toBase64 } from '../../src/storage/crypto';
import { canonicalJson } from '../../src/storage/json';
import { gameCommit, makeStore, rawDatabase } from './helpers';

const passphrase = 'synthetic workspace passphrase';

describe('encrypted workspaces', () => {
  it('stores a wrapped random data key and no clear game/receipt data or passphrase', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({
      label: 'نمونه محافظت‌شده',
      protection: { mode: 'encrypted', passphrase },
    });
    await store.commitGame(session, gameCommit({ secret: 'fixture-secret-must-stay-encrypted' }));
    const raw = await rawDatabase(name);
    const workspace = (await raw.get('workspaces', session.workspaceId))!;
    const document = (await raw.get('documents', [session.workspaceId, 'games', 'fixture-game']))!;
    const allRows = [workspace, document, ...(await raw.getAll('events')), ...(await raw.getAll('commits'))];
    expect(JSON.stringify(allRows)).not.toContain('fixture-secret-must-stay-encrypted');
    expect(JSON.stringify(allRows)).not.toContain(passphrase);
    expect(document.payload?.mode).toBe('encrypted');
    expect(workspace.protection.mode).toBe('encrypted');
    if (workspace.protection.mode !== 'encrypted') throw new Error('expected encrypted fixture');
    expect(workspace.protection.kdf).toMatchObject({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000 });
    expect(fromBase64(workspace.protection.wrappedKey.ciphertext)).toHaveLength(48);
    expect(Object.keys(session).sort()).toEqual(['encrypted', 'workspaceId']);
    // Independent WebCrypto unwrap checks the published format, not an internal
    // helper that could merely reproduce its own encryption mistake.
    const material = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    const kek = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: fromBase64(workspace.protection.kdf.salt),
        iterations: 600_000,
      },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['unwrapKey'],
    );
    const key = await crypto.subtle.unwrapKey(
      'raw',
      fromBase64(workspace.protection.wrappedKey.ciphertext),
      kek,
      {
        name: 'AES-GCM',
        iv: fromBase64(workspace.protection.wrappedKey.iv),
        tagLength: 128,
        additionalData: new TextEncoder().encode(
          canonicalJson({
            format: 'mafia-platform-local',
            version: 1,
            purpose: 'wrapped-dek',
            workspaceId: session.workspaceId,
            keyVersion: 1,
          }),
        ),
      },
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    expect(key.extractable).toBe(false);
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toBeDefined();
  });

  it('uses fresh nonces, preserves values across lock/reopen, and rejects a wrong phrase', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'encrypted', passphrase },
    });
    const raw = await rawDatabase(name);
    await store.put(session, 'groups', 'a', { value: 'fixture-1' }, { expectedRevision: null });
    const first = (await raw.get('documents', [session.workspaceId, 'groups', 'a']))!;
    await store.put(session, 'groups', 'a', { value: 'fixture-2' }, { expectedRevision: 1 });
    const second = (await raw.get('documents', [session.workspaceId, 'groups', 'a']))!;
    expect(first.payload?.mode).toBe('encrypted');
    expect(second.payload?.mode).toBe('encrypted');
    if (first.payload?.mode !== 'encrypted' || second.payload?.mode !== 'encrypted')
      throw new Error('expected encrypted fixtures');
    expect(first.payload.iv).not.toBe(second.payload.iv);
    expect(fromBase64(first.payload.iv)).toHaveLength(12);
    await store.lock(session);
    await expect(store.read(session, 'groups', 'a')).rejects.toMatchObject({ code: 'WORKSPACE_LOCKED' });
    await expect(store.unlockWorkspace(session.workspaceId, 'incorrect passphrase')).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    store.close();
    const reopened = (await makeStore({ name })).store;
    const unlocked = await reopened.unlockWorkspace(session.workspaceId, passphrase);
    expect((await reopened.read(unlocked, 'groups', 'a'))?.value).toEqual({ value: 'fixture-2' });
  });

  it('rejects ciphertext bit changes and record identity swaps', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'encrypted', passphrase },
    });
    await store.put(session, 'groups', 'a', { private: 'A' }, { expectedRevision: null });
    await store.put(session, 'groups', 'b', { private: 'B' }, { expectedRevision: null });
    const raw = await rawDatabase(name);
    const a = (await raw.get('documents', [session.workspaceId, 'groups', 'a']))!;
    const b = (await raw.get('documents', [session.workspaceId, 'groups', 'b']))!;
    await raw.put('documents', { ...a, payload: b.payload });
    await expect(store.read(session, 'groups', 'a')).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    if (a.payload?.mode !== 'encrypted') throw new Error('expected encrypted fixture');
    const bytes = fromBase64(a.payload.ciphertext);
    bytes[0] ^= 1;
    await raw.put('documents', { ...a, payload: { ...a.payload, ciphertext: toBase64(bytes) } });
    await expect(store.read(session, 'groups', 'a')).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    expect((await store.read(session, 'groups', 'b'))?.value).toEqual({ private: 'B' });
  });

  it('does not accept a plaintext downgrade of a protected record', async () => {
    const { store, name } = await makeStore();
    const session = await store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'encrypted', passphrase },
    });
    await store.put(session, 'settings', 'a', { fixture: true }, { expectedRevision: null });
    const raw = await rawDatabase(name);
    const row = (await raw.get('documents', [session.workspaceId, 'settings', 'a']))!;
    await raw.put('documents', { ...row, payload: { mode: 'plain', value: { fixture: true } } });
    await expect(store.read(session, 'settings', 'a')).rejects.toMatchObject({ code: 'INVALID_DATA' });
  });

  it('does not silently normalize or trim passphrases', async () => {
    const { store } = await makeStore();
    const phrase = '  synthetic phrase café  ';
    const session = await store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'encrypted', passphrase: phrase },
    });
    await store.lock(session);
    await expect(store.unlockWorkspace(session.workspaceId, phrase.trim())).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    await expect(store.unlockWorkspace(session.workspaceId, phrase.normalize('NFD'))).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    await expect(store.unlockWorkspace(session.workspaceId, phrase)).resolves.toMatchObject({
      encrypted: true,
    });
  });

  it('discards one token without locking other sessions or changing persisted data', async () => {
    const first = await makeStore(),
      second = await makeStore({ name: first.name });
    const discarded = await first.store.createWorkspace({
      label: 'نمونه',
      protection: { mode: 'encrypted', passphrase },
    });
    await first.store.put(
      discarded,
      'settings',
      'preserved',
      { private: 'synthetic' },
      { expectedRevision: null },
    );
    const sameInstance = await first.store.unlockWorkspace(discarded.workspaceId, passphrase);
    const otherInstance = await second.store.unlockWorkspace(discarded.workspaceId, passphrase);
    const raw = await rawDatabase(first.name),
      before = await raw.getAll('workspaces');
    const notice = vi.fn();
    first.store.subscribe(notice);
    second.store.subscribe(notice);
    first.store.discardSession(discarded);
    first.store.discardSession(discarded);
    await expect(first.store.read(discarded, 'settings', 'preserved')).rejects.toMatchObject({
      code: 'WORKSPACE_LOCKED',
    });
    await expect(first.store.refreshSession(discarded)).rejects.toMatchObject({ code: 'WORKSPACE_LOCKED' });
    expect((await first.store.read(sameInstance, 'settings', 'preserved'))?.value).toEqual({
      private: 'synthetic',
    });
    expect((await second.store.read(otherInstance, 'settings', 'preserved'))?.value).toEqual({
      private: 'synthetic',
    });
    expect(await raw.getAll('workspaces')).toEqual(before);
    expect(notice).not.toHaveBeenCalled();
    // A discard is also harmless after a close and never changes global lock state.
    first.store.close();
    expect(() => first.store.discardSession(discarded)).not.toThrow();
    await expect(second.store.refreshSession(otherInstance)).resolves.toBeUndefined();
  });
});

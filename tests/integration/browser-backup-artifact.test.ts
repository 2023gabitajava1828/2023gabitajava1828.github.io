import { describe, expect, it } from 'vitest';
import capturedBackup from '../fixtures/browser-encrypted-backup-v1.json?raw';
import provenance from '../fixtures/browser-encrypted-backup-v1.provenance.json';
import { validateDocument, validateStoredEvent, validateStoredHistory } from '../../src/app/validation';
import { createGame, replayGame, validateGameState, type GameEvent, type GameState } from '../../src/domain';
import type { OpenLocalStoreOptions } from '../../src/storage';
import { createInput } from '../domain/fixtures';
import { makeStore, rawDatabase } from '../storage/helpers';

// These expectations come from the browser QA task, not from the decrypted file.
const GAME_ID = 'game-9e15e746-8644-401f-9947-1d35806f15f0';
const GAME_NAME = 'آزمون تعارض — تغییر تب دوم';
const NOTE = 'QA-NOTE-OFFLINE: متن تازه پیش از تغییر تب و پشتیبان — 2026-11-23';
const BACKUP_PASSPHRASE = 'QA-only-2026-offline-backup';
const WORKSPACE_PASSPHRASE = 'QA-only-restored-workspace-2026';
const SHA256 = 'ab8419d49f1dd27fe304bae466aba9a7d89bbe1303681a3f76b69880fbb00283';
const callbacks: OpenLocalStoreOptions = {
  validateDocument,
  validateEvent: validateStoredEvent,
  validateGameHistory: validateStoredHistory,
};

/** A real Chromium-produced file crosses into Node Web Crypto/fake IndexedDB.
 * This is artifact compatibility evidence, not a Restore UI/device acceptance. */
describe('cross-runtime artifact validation: captured Chromium encrypted backup v1', () => {
  it('pins the original exported bytes, encryption envelope and provenance', async () => {
    const bytes = new TextEncoder().encode(capturedBackup);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    expect(bytes.byteLength).toBe(150767);
    expect(sha256).toBe(SHA256);
    expect(provenance.byteLength).toBe(bytes.byteLength);
    expect(provenance.sha256).toBe(SHA256);
    expect(provenance.validationScope.name).toBe('cross-runtime artifact validation');
    expect(JSON.parse(capturedBackup)).toMatchObject({
      format: 'mafia-platform-backup',
      version: 1,
      mode: 'encrypted',
      createdAt: provenance.fileHeaderCreatedAt,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000 },
      cipher: { name: 'AES-GCM', tagLength: 128 },
    });
  });

  it('rejects a wrong phrase without writes, then restores and replays in a fresh encrypted workspace', async () => {
    const { store, name } = await makeStore(callbacks);
    const previous = await store.createWorkspace({
      label: 'Synthetic destination to preserve',
      protection: { mode: 'plain' },
    });
    // Deliberately use the imported game ID in a different existing workspace.
    const input = {
      ...createInput(),
      id: GAME_ID,
      commandId: 'existing-destination-command',
      name: 'Existing synthetic game must survive',
    };
    const created = createGame(input);
    if (created.status !== 'accepted') throw new Error('The independent destination fixture was refused');
    await store.commitGame(previous, {
      gameId: GAME_ID,
      expectedRevision: null,
      commitId: input.commandId,
      snapshot: created.nextState,
      events: created.events,
    });
    await store.put(
      previous,
      'settings',
      'destination-sentinel',
      { retain: 'Independent pre-import data' },
      { expectedRevision: null },
    );
    const raw = await rawDatabase(name);
    const stores = ['workspaces', 'documents', 'events', 'commits', 'metadata'] as const;
    const before = await Promise.all(stores.map((key) => raw.getAll(key)));

    await expect(
      store.stageImport(new Blob([capturedBackup], { type: 'application/json' }), {
        passphrase: 'QA-only-deliberately-wrong-passphrase-2026',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PASSPHRASE_OR_CORRUPT' });
    expect(await Promise.all(stores.map((key) => raw.getAll(key)))).toEqual(before);
    expect((await store.read<GameState>(previous, 'games', GAME_ID))?.value).toEqual(created.nextState);

    const stage = await store.stageImport(new Blob([capturedBackup], { type: 'application/json' }), {
      passphrase: BACKUP_PASSPHRASE,
    });
    expect(stage.summary).toMatchObject({
      version: 1,
      encrypted: true,
      workspaceCount: 1,
      gameCount: 1,
      rulesRequireAppValidation: true,
    });
    // Staging runs real application validators and full replay, without writes.
    expect(await Promise.all(stores.map((key) => raw.getAll(key)))).toEqual(before);
    const restored = await store.restoreImport(stage, {
      protection: { mode: 'encrypted', passphrase: WORKSPACE_PASSPHRASE },
    });
    expect(restored).toHaveLength(1);
    expect(restored[0].protection).toBe('encrypted');
    expect(restored[0].id).not.toBe(previous.workspaceId);
    expect(await store.listWorkspaces()).toHaveLength(2);
    expect((await store.read<GameState>(previous, 'games', GAME_ID))?.value).toEqual(created.nextState);
    expect(await store.readGameEvents<GameEvent>(previous, GAME_ID)).toEqual(created.events);
    expect((await store.read(previous, 'settings', 'destination-sentinel'))?.value).toEqual({
      retain: 'Independent pre-import data',
    });
    const importedRows = (await raw.getAll('documents')).filter((row) => row.workspaceId === restored[0].id);
    expect(importedRows.length).toBeGreaterThan(0);
    expect(importedRows.every((row) => row.payload?.mode === 'encrypted')).toBe(true);
    expect(JSON.stringify(importedRows)).not.toContain(NOTE);

    store.close();
    const reopened = (await makeStore({ ...callbacks, name })).store;
    const session = await reopened.unlockWorkspace(restored[0].id, WORKSPACE_PASSPHRASE);
    expect(session.encrypted).toBe(true);
    const document = await reopened.read<GameState>(session, 'games', GAME_ID);
    expect(document).not.toBeNull();
    const snapshot = document!.value;
    expect(validateGameState(snapshot).valid).toBe(true);
    expect(snapshot.id).toBe(GAME_ID);
    expect(snapshot.name).toBe(GAME_NAME);
    expect(snapshot.players).toHaveLength(10);
    expect(snapshot.lifecycle).toBe('paused');
    expect(snapshot.phase?.number).toBe(2);
    expect(snapshot.scenario.phases.find((phase) => phase.id === snapshot.phase?.phaseId)?.kind).toBe(
      'night',
    );
    expect(snapshot.notes.find((note) => note.id === 'moderator-notebook')?.text).toBe(NOTE);
    const events = await reopened.readGameEvents<GameEvent>(session, GAME_ID);
    expect(events.length).toBe(snapshot.lastSequence);
    expect(events.length).toBeGreaterThan(1);
    const replay = replayGame(null, events);
    expect(replay).toEqual({ valid: true, state: snapshot });
    expect(() => validateStoredHistory(snapshot, events)).not.toThrow();
  });
});

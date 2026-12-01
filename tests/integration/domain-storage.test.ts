import { describe, expect, it } from 'vitest';
import {
  createGame,
  executeCommand,
  projectPrivateRole,
  projectPublicGame,
  replayGame,
  validateEvent,
  validateGameState,
  validateScenario,
} from '../../src/domain';
import type { GameCommand, GameEvent, GameState } from '../../src/domain';
import type { OpenLocalStoreOptions, LocalStore, WorkspaceSession } from '../../src/storage';
import { canonicalJson } from '../../src/storage/json';
import { sha256 } from '../../src/storage/crypto';
import { createInput, envelope, syntheticScenario } from '../domain/fixtures';
import { makeStore } from '../storage/helpers';

/** The app injects these checks; storage has no runtime import from the domain. */
function domainCallbacks(): OpenLocalStoreOptions {
  return {
    validateDocument(collection, value) {
      if (collection === 'games' && !validateGameState(value).valid) throw new Error('invalid game');
      if (collection === 'scenarios' && !validateScenario(value).valid) throw new Error('invalid scenario');
    },
    validateEvent(value) {
      if (!validateEvent(value).valid) throw new Error('invalid event');
    },
    validateGameHistory(snapshot, events) {
      const replay = replayGame(null, events as readonly GameEvent[]);
      if (!replay.valid || canonicalJson(replay.state) !== canonicalJson(snapshot))
        throw new Error('history does not match snapshot');
    },
  };
}

async function createStoredGame(store: LocalStore, session: WorkspaceSession): Promise<GameState> {
  const input = createInput();
  const created = createGame(input);
  if (created.status !== 'accepted') throw new Error('synthetic creation refused');
  await store.commitGame(session, {
    gameId: created.nextState.id,
    expectedRevision: null,
    commitId: input.commandId,
    snapshot: created.nextState,
    events: created.events,
  });
  return created.nextState;
}

async function apply(
  store: LocalStore,
  session: WorkspaceSession,
  state: GameState,
  command: GameCommand,
): Promise<GameState> {
  const request = envelope(state, command);
  const result = executeCommand(state, request);
  if (result.status !== 'accepted') throw new Error(`synthetic command refused: ${command.type}`);
  await store.commitGame(session, {
    gameId: state.id,
    expectedRevision: result.baseRevision,
    commitId: request.commandId,
    snapshot: result.nextState,
    events: result.events,
  });
  return result.nextState;
}

async function completeSyntheticNight(store: LocalStore, session: WorkspaceSession): Promise<GameState> {
  let state = await createStoredGame(store, session);
  state = await apply(store, session, state, {
    type: 'set-allocation',
    method: 'manual',
    allocation: state.players.map((player, index) => ({
      playerId: player.id,
      roleId: index === 0 ? 'observer' : index === 3 ? 'opponent' : 'ordinary',
    })),
  });
  state = await apply(store, session, state, { type: 'record-role-disclosure', playerId: 'p1' });
  expect(projectPrivateRole(state, 'p1')?.role?.name.en).toBe('SECRET_OBSERVER_ROLE');
  state = await apply(store, session, state, { type: 'start-game' });
  state = await apply(store, session, state, {
    type: 'set-note',
    note: { id: 'private-note', text: 'SECRET_MODERATOR_FIXTURE' },
  });
  const publicBefore = projectPublicGame(state);
  state = await apply(store, session, state, {
    type: 'record-manual-ruling',
    rulingId: 'synthetic-ruling',
    issueCodes: ['EXPLICIT_HOST_DECISION'],
    reason: 'SECRET_SYNTHETIC_RULING',
    effects: [{ kind: 'set-status', playerId: 'p2', status: 'eliminated' }],
    resolvesPhase: true,
  });
  expect(projectPublicGame(state)).toEqual(publicBefore);
  state = await apply(store, session, state, {
    type: 'announce-phase-result',
    text: 'Fixture player 2 is eliminated.',
  });
  expect(projectPublicGame(state).players.find((player) => player.id === 'p2')?.status).toBe('eliminated');
  expect(JSON.stringify(projectPublicGame(state))).not.toContain('SECRET_');
  state = await apply(store, session, state, { type: 'advance-phase', nextPhaseId: 'day' });
  return state;
}

async function rechecksum(envelope: Record<string, unknown>): Promise<string> {
  const { checksum: _ignored, ...header } = envelope;
  return JSON.stringify({
    ...header,
    checksum: { name: 'SHA-256', value: await sha256(canonicalJson(header)) },
  });
}

describe('domain + repository + backup boundaries', () => {
  it('persists a complete synthetic night, restores encrypted data and replays exactly', async () => {
    const { store, name } = await makeStore(domainCallbacks());
    const session = await store.createWorkspace({
      label: 'نشست آزمون ترکیبی',
      protection: { mode: 'plain' },
    });
    await store.put(session, 'scenarios', 'fixture@1.0.0', syntheticScenario(), { expectedRevision: null });
    const expected = await completeSyntheticNight(store, session);
    const events = await store.readGameEvents<GameEvent>(session, expected.id);
    expect(replayGame(null, events)).toEqual({ valid: true, state: expected });
    const saved = await store.read<GameState>(session, 'games', expected.id);
    expect(saved?.value).toEqual(expected);
    expect(saved?.revision).toBe(expected.revision);
    const file = await store.exportBackup(
      { kind: 'workspaces', sessions: [session] },
      { passphrase: 'synthetic portable phrase' },
    );
    const stage = await store.stageImport(file, { passphrase: 'synthetic portable phrase' });
    const restored = await store.restoreImport(stage, {
      protection: { mode: 'encrypted', passphrase: 'synthetic protected workspace' },
    });
    const importedId = restored[0].id;
    expect(importedId).not.toBe(session.workspaceId);
    store.close();
    const reopened = (await makeStore({ ...domainCallbacks(), name })).store;
    const unlocked = await reopened.unlockWorkspace(importedId, 'synthetic protected workspace');
    const recovered = await reopened.read<GameState>(unlocked, 'games', expected.id);
    const recoveredEvents = await reopened.readGameEvents<GameEvent>(unlocked, expected.id);
    expect(recovered?.value).toEqual(expected);
    expect(replayGame(null, recoveredEvents)).toEqual({ valid: true, state: expected });
    expect(projectPrivateRole(recovered!.value, 'p1')).toEqual(projectPrivateRole(expected, 'p1'));
    expect(projectPublicGame(recovered!.value)).toEqual(projectPublicGame(expected));
  });

  it('rejects a structurally valid snapshot that does not match the complete log', async () => {
    const { store } = await makeStore(domainCallbacks());
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    const state = await createStoredGame(store, session);
    const file = await store.exportBackup({ kind: 'game', session, gameId: state.id });
    const envelope = JSON.parse(await file.text());
    const game = envelope.payload.workspaces[0].documents[0];
    game.value.name = 'Syntactically valid forged final name';
    expect(validateGameState(game.value).valid).toBe(true);
    expect(envelope.payload.workspaces[0].events.every((event: unknown) => validateEvent(event).valid)).toBe(
      true,
    );
    await expect(store.stageImport(await rechecksum(envelope))).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    expect(await store.listWorkspaces()).toHaveLength(1);
    expect((await store.read<GameState>(session, 'games', state.id))?.value).toEqual(state);
  });

  it('rejects a structurally valid forged event result even with a recomputed checksum', async () => {
    const { store } = await makeStore(domainCallbacks());
    const session = await store.createWorkspace({ label: 'نمونه', protection: { mode: 'plain' } });
    let state = await createStoredGame(store, session);
    state = await apply(store, session, state, { type: 'rename-game', name: 'Recorded real name' });
    const file = await store.exportBackup({ kind: 'game', session, gameId: state.id });
    const envelope = JSON.parse(await file.text());
    const event = envelope.payload.workspaces[0].events[1];
    event.payload.position.name = 'Forged recorded outcome';
    expect(validateEvent(event).valid).toBe(true);
    await expect(store.stageImport(await rechecksum(envelope))).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    expect(await store.listWorkspaces()).toHaveLength(1);
    expect((await store.read<GameState>(session, 'games', state.id))?.value).toEqual(state);
  });
});

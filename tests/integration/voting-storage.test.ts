import { describe, expect, it } from 'vitest';
import { createGame, executeCommand, replayGame } from '../../src/domain';
import type { GameCommand, GameEvent, GameState } from '../../src/domain';
import { readAllGameEvents, validateHistory } from '../../src/app/history';
import { validateDocument, validateStoredEvent } from '../../src/app/validation';
import type { LocalStore, WorkspaceSession } from '../../src/storage';
import { createInput, envelope } from '../domain/fixtures';
import { votingGame } from '../domain/voting-fixtures';
import { makeStore } from '../storage/helpers';

const callbacks = {
  validateDocument,
  validateEvent: validateStoredEvent,
  validateGameHistory: validateHistory,
};
async function apply(
  store: LocalStore,
  session: WorkspaceSession,
  state: GameState,
  command: GameCommand,
): Promise<GameState> {
  const request = envelope(state, command);
  const result = executeCommand(state, request);
  if (result.status !== 'accepted') throw new Error(`Synthetic voting command refused: ${command.type}`);
  await store.commitGame(session, {
    gameId: state.id,
    expectedRevision: result.baseRevision,
    commitId: request.commandId,
    snapshot: result.nextState,
    events: result.events,
  });
  return result.nextState;
}

describe('voting through application validation and repository CAS', () => {
  it('commits exactly one concurrent close, then restores and replays its encrypted backup', async () => {
    const first = await makeStore(callbacks);
    const second = await makeStore({ ...callbacks, name: first.name });
    const a = await first.store.createWorkspace({
      label: 'Synthetic ballot storage',
      protection: { mode: 'plain' },
    });
    const b = await second.store.unlockWorkspace(a.workspaceId);
    const input = { ...createInput(), scenario: votingGame().scenario };
    const created = createGame(input);
    if (created.status !== 'accepted') throw new Error('Synthetic voting creation refused');
    await first.store.commitGame(a, {
      gameId: input.id,
      expectedRevision: null,
      commitId: input.commandId,
      snapshot: created.nextState,
      events: created.events,
    });
    let state = await apply(first.store, a, created.nextState, {
      type: 'set-allocation',
      method: 'manual',
      allocation: created.nextState.players.map((player) => ({ playerId: player.id, roleId: 'ordinary' })),
    });
    state = await apply(first.store, a, state, { type: 'start-game' });
    state = await apply(first.store, a, state, {
      type: 'open-vote',
      stageId: 'decision',
      candidateIds: ['p3', 'p4'],
    });
    for (const id of ['p1', 'p2', 'p3', 'p4'])
      state = await apply(first.store, a, state, { type: 'record-vote', voterId: id, targetId: 'p4' });
    const leftRequest = envelope(state, { type: 'close-vote' }, '-left');
    const rightRequest = envelope(state, { type: 'close-vote' }, '-right');
    const left = executeCommand(state, leftRequest),
      right = executeCommand(state, rightRequest);
    if (left.status !== 'accepted' || right.status !== 'accepted')
      throw new Error('Synthetic close planning refused');
    const attempts = await Promise.allSettled([
      first.store.commitGame(a, {
        gameId: state.id,
        expectedRevision: state.revision,
        commitId: leftRequest.commandId,
        snapshot: left.nextState,
        events: left.events,
      }),
      second.store.commitGame(b, {
        gameId: state.id,
        expectedRevision: state.revision,
        commitId: rightRequest.commandId,
        snapshot: right.nextState,
        events: right.events,
      }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find((attempt) => attempt.status === 'rejected')).toMatchObject({
      reason: { code: 'REVISION_CONFLICT' },
    });
    const saved = (await first.store.read<GameState>(a, 'games', state.id))!;
    expect(saved.revision).toBe(state.revision + 1);
    expect(saved.value.voting!.result!.selectedPlayerIds).toEqual(['p4']);
    const events = await readAllGameEvents(first.store, a, state.id);
    expect(events.filter((event) => event.type === 'vote.closed')).toHaveLength(1);
    expect(replayGame(null, events)).toEqual({ valid: true, state: saved.value });
    const backup = await first.store.exportBackup(
      { kind: 'game', session: a, gameId: state.id },
      { passphrase: 'synthetic portable voting phrase' },
    );
    const staged = await first.store.stageImport(backup, { passphrase: 'synthetic portable voting phrase' });
    const restored = await first.store.restoreImport(staged, { protection: { mode: 'plain' } });
    const imported = await first.store.unlockWorkspace(restored[0]!.id);
    expect(imported.workspaceId).not.toBe(a.workspaceId);
    const recovered = (await first.store.read<GameState>(imported, 'games', state.id))!;
    const journal = await first.store.readGameEvents<GameEvent>(imported, state.id);
    expect(recovered.value).toEqual(saved.value);
    expect(replayGame(null, journal)).toEqual({ valid: true, state: saved.value });
  });
});

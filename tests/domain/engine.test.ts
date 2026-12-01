import { describe, expect, it } from 'vitest';
import {
  createGame,
  executeCommand,
  projectPrivateRole,
  projectPublicGame,
  replayGame,
  resolvePhasePreview,
  validateGameState,
  validateSetup,
} from '../../src/domain';
import { assigned, clone, createInput, envelope, makeGame, run, started } from './fixtures';
import type { GameEvent } from '../../src/domain';

describe('deterministic domain transactions', () => {
  it('creates a valid frozen snapshot and can replay the creation result', () => {
    const input = createInput();
    const result = createGame(input);
    expect(result.status).toBe('accepted');
    if (result.status !== 'accepted') return;
    expect(result.baseRevision).toBe(0);
    expect(result.nextRevision).toBe(1);
    expect(validateGameState(result.nextState)).toEqual({ valid: true, issues: [] });
    expect(replayGame(null, result.events)).toEqual({ valid: true, state: result.nextState });
    (input.scenario.roles as unknown as { id: string }[])[0]!.id = 'outside-mutation';
    expect(result.nextState.scenario.roles[0]!.id).toBe('observer');
  });

  it('refuses stale revisions and preserves both state and envelope', () => {
    const state = assigned();
    const command = { ...envelope(state, { type: 'rename-game', name: 'New' }), expectedRevision: 1 };
    const before = clone({ state, command });
    expect(executeCommand(state, command)).toMatchObject({
      status: 'rejected',
      issues: [{ code: 'STALE_REVISION' }],
    });
    expect({ state, command }).toEqual(before);
    const valid = envelope(state, { type: 'rename-game', name: 'New' });
    expect(executeCommand(state, valid)).toEqual(executeCommand(state, valid));
  });

  it.each([4, 7, 10, 13, 15, 20, 30, 50, 100])(
    'supports a custom %i-player allocation without hardcoded team ratios',
    (count) => {
      const state = started(count);
      expect(state.players).toHaveLength(count);
      expect(state.players.filter((player) => player.teamId === 'opposition')).toHaveLength(1);
      expect(validateGameState(state).valid).toBe(true);
    },
  );

  it('enforces a standard preset while custom can choose a different count', () => {
    const state = assigned(7);
    const input = {
      mode: 'standard',
      presetId: 'four',
      players: state.players.map(({ id, name }) => ({ id, name })),
      seats: state.seats,
      allocation: state.players.map((player) => ({ playerId: player.id, roleId: player.roleId! })),
    };
    expect(validateSetup(state.scenario, input).valid).toBe(false);
    expect(validateSetup(state.scenario, { ...input, mode: 'custom', presetId: null }).valid).toBe(true);
  });

  it('requires explicit resolution and announcement before a phase transition', () => {
    let state = started();
    expect(
      executeCommand(state, envelope(state, { type: 'advance-phase', nextPhaseId: 'day' })),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'PHASE_NOT_RESOLVED' }] });
    const before = clone(state);
    expect(resolvePhasePreview(state).status).toBe('needs-ruling');
    expect(executeCommand(state, envelope(state, { type: 'resolve-phase' })).status).toBe('needs-ruling');
    expect(state).toEqual(before);
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'ruling-1',
      issueCodes: ['EXPLICIT_HOST_DECISION'],
      reason: 'Synthetic moderator resolved no effects.',
      effects: [],
      resolvesPhase: true,
    }).state;
    expect(
      executeCommand(state, envelope(state, { type: 'advance-phase', nextPhaseId: 'day' })),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'ANNOUNCEMENT_REQUIRED' }] });
    state = run(state, { type: 'announce-phase-result', text: 'No public changes.' }).state;
    state = run(state, { type: 'advance-phase', nextPhaseId: 'day' }).state;
    expect(state.phase).toMatchObject({ id: 'phase:2', phaseId: 'day', resolved: false });
  });

  it('handles a private manual status/team/role change and publishes only on explicit disclosure', () => {
    let state = started();
    state = run(state, {
      type: 'set-note',
      note: { id: 'private-note', text: 'SECRET_MODERATOR_NOTE' },
    }).state;
    const beforePublic = projectPublicGame(state);
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'ruling-1',
      issueCodes: ['MANUAL'],
      reason: 'SECRET_RULING_REASON',
      effects: [
        { kind: 'set-status', playerId: 'p2', status: 'eliminated' },
        { kind: 'set-team', playerId: 'p3', teamId: 'independent' },
        { kind: 'set-role', playerId: 'p3', roleId: 'observer' },
      ],
      resolvesPhase: true,
    }).state;
    expect(projectPublicGame(state)).toEqual(beforePublic);
    expect(
      state.resources.some((resource) => resource.playerId === 'p3' && resource.abilityId === 'inspect'),
    ).toBe(true);
    expect(state.players.find((player) => player.id === 'p3')).toMatchObject({
      initialRoleId: 'ordinary',
      roleId: 'observer',
      teamId: 'independent',
    });
    const next = run(state, { type: 'announce-phase-result', text: 'Fixture player 2 is out.' });
    state = next.state;
    expect(projectPublicGame(state).players.find((player) => player.id === 'p2')!.status).toBe('eliminated');
    expect(JSON.stringify(projectPublicGame(state))).not.toContain('SECRET_');
    expect(next.event.disclosure).toEqual({ audience: 'moderator' });
  });

  it('projects exactly one private card and cannot expose other cards', () => {
    const state = assigned();
    const card = projectPrivateRole(state, 'p1');
    expect(card?.role?.name.en).toBe('SECRET_OBSERVER_ROLE');
    expect(JSON.stringify(card)).not.toContain('SECRET_OPPONENT_ROLE');
    expect(projectPrivateRole(state, 'unknown')).toBeNull();
    expect(JSON.stringify(projectPublicGame(state))).not.toContain('SECRET_');
  });

  it('undoes/redo edits with increasing revisions and prevents rollback across disclosure', () => {
    let state = assigned();
    const assignedState = clone(state);
    state = run(state, { type: 'rename-game', name: 'Changed' }).state;
    state = run(state, { type: 'undo-command' }).state;
    expect(state.name).toBe(assignedState.name);
    expect(state.revision).toBe(assignedState.revision + 2);
    state = run(state, { type: 'redo-command' }).state;
    expect(state.name).toBe('Changed');
    state = run(state, { type: 'record-role-disclosure', playerId: 'p1' }).state;
    expect(state.undoStack).toEqual([]);
    expect(executeCommand(state, envelope(state, { type: 'undo-command' }))).toMatchObject({
      status: 'rejected',
      issues: [{ code: 'NOTHING_TO_UNDO' }],
    });
    expect(
      executeCommand(
        state,
        envelope(state, {
          type: 'set-allocation',
          method: 'manual',
          allocation: state.players.map((player) => ({ playerId: player.id, roleId: 'ordinary' })),
        }),
      ),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'SETUP_LOCKED' }] });
    state = run(state, { type: 'rename-game', name: 'After reveal' }).state;
    state = run(state, { type: 'undo-command' }).state;
    expect(state.disclosures).toHaveLength(1);
    expect(state.name).toBe('Changed');
  });

  it('starts and pauses a timer from supplied timestamps without a wall clock', () => {
    let state = started();
    state = run(
      state,
      { type: 'start-timer', durationMs: 60_000, visibility: 'public' },
      '2026-11-23T10:01:00.000Z',
    ).state;
    expect(state.timer.deadline).toBe('2026-11-23T10:02:00.000Z');
    state = run(state, { type: 'pause-game' }, '2026-11-23T10:01:23.000Z').state;
    expect(state.timer).toMatchObject({ running: false, remainingMs: 37_000, deadline: null });
    state = run(state, { type: 'resume-game' }, '2026-11-23T10:10:00.000Z').state;
    expect(state.timer.running).toBe(false);
    state = run(state, { type: 'resume-timer' }, '2026-11-23T10:10:01.000Z').state;
    expect(state.timer.deadline).toBe('2026-11-23T10:10:38.000Z');
    expect(
      executeCommand(state, envelope(state, { type: 'pause-timer' }, '', '2026-11-23T10:00:00.000Z')),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'CLOCK_BEFORE_STATE' }] });
  });

  it('replays accepted results and rejects gaps, reordering, changed payloads and partial batches', () => {
    const base = assigned();
    let state = base;
    const events: GameEvent[] = [];
    for (const command of [
      { type: 'start-game' },
      { type: 'rename-game', name: 'Replay name' },
      { type: 'pause-game' },
      { type: 'resume-game' },
    ] as const) {
      const result = run(state, command);
      state = result.state;
      events.push(result.event);
    }
    expect(replayGame(base, events)).toEqual({ valid: true, state });
    expect(replayGame(base, events.slice(1)).valid).toBe(false);
    expect(replayGame(base, [events[1]!, events[0]!]).valid).toBe(false);
    const changed = clone(events);
    (changed[1]!.payload.position as unknown as { name: string }).name = 'Tampered result';
    expect(replayGame(base, changed)).toMatchObject({
      valid: false,
      issues: [{ code: 'REPLAY_RESULT_MISMATCH' }],
    });
    expect(replayGame(base, [{ ...events[0]!, batchSize: 2 }]).valid).toBe(false);
  });

  it('records a reasoned final outcome and freezes the disclosure barrier', () => {
    let state = started();
    state = run(state, {
      type: 'finish-game',
      outcome: {
        kind: 'winners',
        winnerTeamIds: ['town', 'independent'],
        winnerPlayerIds: [],
        basis: 'manual',
        reason: 'SECRET_AUDIT_REASON',
        ruleRefs: ['SECRET_RULE_REFERENCE'],
      },
    }).state;
    expect(state.lifecycle).toBe('finished');
    expect(projectPublicGame(state).outcome?.winnerTeamIds).toEqual(['town', 'independent']);
    expect(JSON.stringify(projectPublicGame(state))).not.toContain('SECRET_');
    expect(state.undoStack).toHaveLength(0);
    expect(validateGameState(state).valid).toBe(true);
  });
});

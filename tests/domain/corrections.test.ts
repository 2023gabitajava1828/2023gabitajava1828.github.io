import { describe, expect, it } from 'vitest';
import { executeCommand, projectPublicGame, replayGame, validateGameState } from '../../src/domain';
import { clone, envelope, run, started } from './fixtures';
import { decide, dslGame } from './sequential-fixtures';

describe('reasoned phase corrections after disclosure', () => {
  it('preserves the old public result until a separate correction announcement', () => {
    let state = started();
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'original',
      issueCodes: ['MANUAL'],
      reason: 'Original synthetic decision.',
      effects: [{ kind: 'set-status', playerId: 'p2', status: 'eliminated' }],
      resolvesPhase: true,
    }).state;
    state = run(state, { type: 'announce-phase-result', text: 'Player 2 eliminated.' }).state;
    const publicBefore = projectPublicGame(state);
    const originalDisclosure = clone(state.disclosures[0]);
    const corrected = run(state, {
      type: 'record-correction',
      rulingId: 'corrected',
      issueCodes: ['HOST_CORRECTION'],
      reason: 'PRIVATE_CORRECTION_REASON',
      effects: [{ kind: 'set-status', playerId: 'p2', status: 'alive' }],
    });
    state = corrected.state;
    expect(state.phase).toMatchObject({ resolved: true, announced: false, correctionPending: true });
    expect(state.players.find((player) => player.id === 'p2')!.status).toBe('alive');
    expect(projectPublicGame(state)).toEqual(publicBefore);
    expect(state.disclosures[0]).toEqual(originalDisclosure);
    expect(state.rulings.at(-1)).toMatchObject({ kind: 'correction', reason: 'PRIVATE_CORRECTION_REASON' });
    expect(corrected.event.disclosure).toEqual({ audience: 'moderator' });
    expect(
      executeCommand(state, envelope(state, { type: 'advance-phase', nextPhaseId: 'day' })),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'ANNOUNCEMENT_REQUIRED' }] });
    state = run(state, { type: 'announce-phase-result', text: 'Correction: player 2 remains alive.' }).state;
    expect(state.phase).toMatchObject({ announced: true, correctionPending: false });
    expect(state.disclosures).toHaveLength(2);
    expect(state.disclosures[0]).toEqual(originalDisclosure);
    expect(projectPublicGame(state).players.find((player) => player.id === 'p2')!.status).toBe('alive');
    expect(JSON.stringify(projectPublicGame(state))).not.toContain('PRIVATE_CORRECTION_REASON');
    expect(executeCommand(state, envelope(state, { type: 'undo-command' }))).toMatchObject({
      status: 'rejected',
      issues: [{ code: 'NOTHING_TO_UNDO' }],
    });
  });

  it('allows undo/redo of an undisclosed correction while preserving the initial disclosure barrier', () => {
    let state = started();
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'original',
      issueCodes: [],
      reason: 'Original synthetic no-change result.',
      effects: [],
      resolvesPhase: true,
    }).state;
    state = run(state, { type: 'announce-phase-result', text: 'No public changes.' }).state;
    const base = state;
    const correction = run(state, {
      type: 'record-correction',
      rulingId: 'correction',
      issueCodes: [],
      reason: 'Synthetic extra elimination.',
      effects: [{ kind: 'set-status', playerId: 'p2', status: 'eliminated' }],
    });
    const undone = run(correction.state, { type: 'undo-command' });
    expect(undone.state.players).toEqual(base.players);
    expect(undone.state.phase).toEqual(base.phase);
    expect(undone.state.disclosures).toEqual(base.disclosures);
    expect(undone.state.undoStack).toEqual([]);
    const redone = run(undone.state, { type: 'redo-command' });
    expect(redone.state.phase?.correctionPending).toBe(true);
    expect(redone.state.rulings.at(-1)?.kind).toBe('correction');
    expect(replayGame(base, [correction.event, undone.event, redone.event])).toEqual({
      valid: true,
      state: redone.state,
    });
  });

  it('requires the new command, resolved gameplay, a reason and a valid correction ruling', () => {
    let state = started();
    expect(
      executeCommand(
        state,
        envelope(state, {
          type: 'record-correction',
          rulingId: 'too-soon',
          reason: 'Early',
          issueCodes: [],
          effects: [],
        }),
      ),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'PHASE_NOT_RESOLVED' }] });
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'initial',
      reason: 'Resolved',
      issueCodes: [],
      effects: [],
      resolvesPhase: true,
    }).state;
    state = run(state, { type: 'announce-phase-result', text: 'Done.' }).state;
    expect(
      executeCommand(
        state,
        envelope(state, {
          type: 'record-manual-ruling',
          rulingId: 'normal',
          reason: 'Wrong command',
          issueCodes: [],
          effects: [],
          resolvesPhase: true,
        }),
      ),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'PHASE_ALREADY_DISCLOSED' }] });
    expect(
      executeCommand(
        state,
        envelope(state, {
          type: 'record-correction',
          rulingId: 'missing',
          reason: '   ',
          issueCodes: [],
          effects: [],
        }),
      ),
    ).toMatchObject({ status: 'rejected', issues: [{ code: 'REASON_REQUIRED' }] });
    const corrupt: any = clone(state);
    corrupt.phase.announced = false;
    corrupt.phase.correctionPending = true;
    expect(validateGameState(corrupt).valid).toBe(false);
  });

  it('preserves a delivered automatic observation and its resolution trace during correction', () => {
    let state = dslGame([
      { id: 'inspect', effects: [{ kind: 'observe', observation: 'team', target: 'selected' }] },
    ]);
    state = decide(state, 'p1', 'inspect', ['p2']);
    state = run(state, { type: 'resolve-phase' }).state;
    const observation = clone(state.observations[0]!);
    const resolution = clone(state.phaseResolution);
    state = run(state, { type: 'record-observation-disclosure', observationId: observation.id }).state;
    state = run(state, { type: 'announce-phase-result', text: 'No public changes.' }).state;
    state = run(state, { type: 'pause-game' }).state;
    state = run(state, {
      type: 'record-correction',
      rulingId: 'team-correction',
      issueCodes: [],
      reason: 'Explicit current-team correction, without rewriting learned information.',
      effects: [{ kind: 'set-team', playerId: 'p2', teamId: 'opposition' }],
    }).state;
    expect(state.observations[0]).toEqual(observation);
    expect(state.phaseResolution).toEqual(resolution);
    expect(state.disclosures).toHaveLength(2);
    expect(validateGameState(state).valid).toBe(true);
  });
});

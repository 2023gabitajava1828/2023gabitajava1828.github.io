import { describe, expect, it } from 'vitest';
import {
  executeCommand,
  projectPublicGame,
  replayGame,
  validateEvent,
  validateGameState,
} from '../../src/domain';
import type { GameCommand, GameOutcome, GameState } from '../../src/domain';
import { clone, envelope, makeGame, run, started } from './fixtures';

const original: GameOutcome = {
  kind: 'winners',
  winnerTeamIds: ['town'],
  winnerPlayerIds: [],
  basis: 'manual',
  reason: 'PRIVATE_ORIGINAL_REASON',
  ruleRefs: ['PRIVATE_ORIGINAL_RULE'],
};
const replacement: GameOutcome = {
  kind: 'winners',
  winnerTeamIds: ['opposition', 'independent'],
  winnerPlayerIds: ['p2'],
  basis: 'manual',
  reason: 'PRIVATE_REPLACEMENT_REASON',
  ruleRefs: ['PRIVATE_REPLACEMENT_RULE'],
};
const correction = (outcome = replacement, reason = 'PRIVATE_CORRECTION_REASON'): GameCommand => ({
  type: 'correct-outcome',
  outcome,
  reason,
});
const finished = () => run(started(), { type: 'finish-game', outcome: original });

describe('append-only final outcome corrections', () => {
  it('preserves the old result, publishes safe replacement fields and seals undo', () => {
    const initial = finished();
    const before = clone(initial);
    const command = correction();
    const corrected = run(initial.state, command);
    expect(initial).toEqual(before);
    expect(command).toEqual(correction());
    expect(corrected.state).toMatchObject({
      lifecycle: 'finished',
      outcome: replacement,
      undoStack: [],
      redoStack: [],
    });
    expect(corrected.state.players).toEqual(before.state.players);
    expect(corrected.state.phase).toEqual(before.state.phase);
    expect(corrected.state.timer).toEqual(before.state.timer);
    expect(corrected.state.disclosures.slice(0, -1)).toEqual(before.state.disclosures);
    expect(corrected.state.disclosures.at(-1)).toMatchObject({
      kind: 'announcement',
      factId: 'outcome',
      audience: { audience: 'public' },
    });
    expect(corrected.event).toMatchObject({
      type: 'game.outcome-corrected',
      disclosure: { audience: 'moderator' },
      payload: {
        previousOutcome: original,
        command: { type: 'correct-outcome', reason: 'PRIVATE_CORRECTION_REASON' },
      },
    });
    expect(initial.event.payload.position).toMatchObject({ outcome: original });
    expect(projectPublicGame(corrected.state).outcome).toEqual({
      kind: 'winners',
      winnerTeamIds: ['opposition', 'independent'],
      winnerPlayerIds: ['p2'],
      winnerTeamNames: [
        { fa: 'تیم ب', en: 'Team B' },
        { fa: 'تیم ج', en: 'Team C' },
      ],
    });
    const publicText = JSON.stringify(projectPublicGame(corrected.state));
    expect(publicText).not.toContain('PRIVATE_');
    expect(publicText).not.toContain('SECRET_');
    expect(validateGameState(corrected.state)).toEqual({ valid: true, issues: [] });
    for (const type of ['undo-command', 'redo-command'] as const)
      expect(executeCommand(corrected.state, envelope(corrected.state, { type }))).toMatchObject({
        status: 'rejected',
        issues: [{ code: type === 'undo-command' ? 'NOTHING_TO_UNDO' : 'NOTHING_TO_REDO' }],
      });
  });

  it('replays repeated winner, draw, cancellation and no-winner corrections without rewriting history', () => {
    const base = finished().state;
    const draw = run(
      base,
      correction({ ...replacement, kind: 'draw', winnerTeamIds: [], winnerPlayerIds: [] }),
    );
    const cancelled = run(
      draw.state,
      correction({ ...replacement, kind: 'cancelled', winnerTeamIds: [], winnerPlayerIds: [] }),
    );
    const none = run(
      cancelled.state,
      correction({ ...replacement, kind: 'no-winner', winnerTeamIds: [], winnerPlayerIds: [] }),
    );
    const winners = run(none.state, correction());
    const events = [draw.event, cancelled.event, none.event, winners.event];
    expect(events.map((event) => event.payload.previousOutcome)).toEqual([
      original,
      draw.state.outcome,
      cancelled.state.outcome,
      none.state.outcome,
    ]);
    expect(replayGame(base, events)).toEqual({ valid: true, state: winners.state });
    expect(base.outcome).toEqual(original);
    expect(winners.state.disclosures).toHaveLength(base.disclosures.length + 4);
  });

  it('rejects missing or forged prior results and mismatched event/command types', () => {
    const base = finished().state;
    const changed = run(base, correction());
    const forged = clone(changed.event) as any;
    forged.payload.previousOutcome = replacement;
    expect(validateEvent(forged).valid).toBe(true);
    expect(replayGame(base, [forged])).toMatchObject({
      valid: false,
      issues: [{ code: 'REPLAY_RESULT_MISMATCH' }],
    });
    const missing = clone(changed.event) as any;
    delete missing.payload.previousOutcome;
    expect(validateEvent(missing).valid).toBe(false);
    const wrongType = { ...changed.event, type: 'game.finished' };
    expect(validateEvent(wrongType)).toMatchObject({
      valid: false,
      issues: [{ code: 'EVENT_OUTCOME_CORRECTION' }],
    });
    const publicEvent = { ...changed.event, disclosure: { audience: 'public' } };
    expect(validateEvent(publicEvent)).toMatchObject({
      valid: false,
      issues: [{ code: 'EVENT_REQUIRES_PRIVATE_STORAGE' }],
    });
  });

  it.each([
    ['setup', () => makeGame(), 'GAME_NOT_FINISHED'],
    ['active', () => started(), 'GAME_NOT_FINISHED'],
    ['paused', () => run(started(), { type: 'pause-game' }).state, 'GAME_NOT_FINISHED'],
    ['archived', () => run(finished().state, { type: 'archive-game' }).state, 'GAME_ARCHIVED'],
  ] as const)('refuses %s without changing the session', (_name, stateFactory, code) => {
    const state = stateFactory();
    const before = clone(state);
    expect(executeCommand(state, envelope(state, correction()))).toMatchObject({
      status: 'rejected',
      issues: [{ code }],
    });
    expect(state).toEqual(before);
  });

  it.each([
    ['missing correction reason', correction(replacement, '   '), 'REASON_REQUIRED'],
    ['missing result reason', correction({ ...replacement, reason: '   ' }), 'REASON_REQUIRED'],
    ['unknown team', correction({ ...replacement, winnerTeamIds: ['absent'] }), 'UNKNOWN_REFERENCE'],
    ['unknown player', correction({ ...replacement, winnerPlayerIds: ['absent'] }), 'UNKNOWN_REFERENCE'],
    ['duplicate winner', correction({ ...replacement, winnerPlayerIds: ['p2', 'p2'] }), 'DUPLICATE_ID'],
    ['rule claim', correction({ ...replacement, basis: 'rule' }), 'CORRECTION_REQUIRES_MANUAL_OUTCOME'],
    ['unchanged result', correction(original), 'OUTCOME_UNCHANGED'],
  ] as const)('refuses %s atomically', (_name, command, code) => {
    const state = finished().state;
    const before = clone(state);
    const result = executeCommand(state, envelope(state, command));
    expect(result).toMatchObject({ status: 'rejected', issues: [{ code }] });
    expect(result).not.toHaveProperty('events');
    expect(state).toEqual(before);
  });

  it('keeps revision checks and requires unarchive before correcting an archived result', () => {
    const state = finished().state;
    const stale = { ...envelope(state, correction()), expectedRevision: state.revision - 1 };
    expect(executeCommand(state, stale)).toMatchObject({
      status: 'rejected',
      issues: [{ code: 'STALE_REVISION' }],
    });
    const archived = run(state, { type: 'archive-game' });
    const unarchived = run(archived.state, { type: 'unarchive-game' });
    const corrected = run(unarchived.state, correction());
    expect(corrected.state.lifecycle).toBe('finished');
    expect(replayGame(state, [archived.event, unarchived.event, corrected.event])).toEqual({
      valid: true,
      state: corrected.state,
    });
    for (const command of [{ type: 'start-game' }, { type: 'finish-game', outcome: original }] as const)
      expect(executeCommand(corrected.state, envelope(corrected.state, command)).status).toBe('rejected');
  });
});

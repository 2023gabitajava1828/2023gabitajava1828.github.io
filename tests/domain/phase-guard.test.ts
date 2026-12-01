import { describe, expect, it } from 'vitest';
import { evaluatePredicate, evaluateWin, executeCommand, validateScenario } from '../../src/domain';
import { envelope, makeGame, run, started } from './fixtures';
import type { GameOutcome, GameState } from '../../src/domain';

function guarded(state: GameState): GameState {
  return {
    ...state,
    scenario: {
      ...state.scenario,
      requiredCapabilities: [...state.scenario.requiredCapabilities, 'phase-resolved.v1'],
      winRules: [
        {
          id: 'synthetic-guarded-win',
          checkpoint: 'manual',
          priority: 1,
          allowShared: false,
          winnerTeamIds: ['town'],
          ruleRefs: [],
          when: {
            op: 'all',
            args: [
              { op: 'phase-resolved', value: true },
              { op: 'count-players', teamId: 'town', status: 'alive', compare: 'gt', value: 0 },
            ],
          },
        },
      ],
    },
  };
}

describe('explicit phase-resolved predicate', () => {
  it.each([true, false])('treats absent phase as false even when requested value is %s', (value) => {
    expect(evaluatePredicate(makeGame(), { op: 'phase-resolved', value })).toEqual({
      valid: true,
      value: false,
    });
  });

  it('distinguishes the two values in an existing unresolved and resolved phase', () => {
    let state = started();
    expect(evaluatePredicate(state, { op: 'phase-resolved', value: false })).toEqual({
      valid: true,
      value: true,
    });
    expect(evaluatePredicate(state, { op: 'phase-resolved', value: true })).toEqual({
      valid: true,
      value: false,
    });
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'resolve',
      issueCodes: [],
      reason: 'Explicit synthetic phase completion.',
      effects: [],
      resolvesPhase: true,
    }).state;
    expect(evaluatePredicate(state, { op: 'phase-resolved', value: false })).toEqual({
      valid: true,
      value: false,
    });
    expect(evaluatePredicate(state, { op: 'phase-resolved', value: true })).toEqual({
      valid: true,
      value: true,
    });
  });

  it('prevents an authored rule-based victory before completion but accepts it afterward', () => {
    let state = guarded(started());
    expect(validateScenario(state.scenario).valid).toBe(true);
    expect(evaluateWin(state)).toEqual({ status: 'ongoing' });
    const outcome: GameOutcome = {
      kind: 'winners',
      winnerTeamIds: ['town'],
      winnerPlayerIds: [],
      basis: 'rule',
      reason: 'rules:synthetic-guarded-win',
      ruleRefs: [],
    };
    expect(executeCommand(state, envelope(state, { type: 'finish-game', outcome }))).toMatchObject({
      status: 'rejected',
      issues: [{ code: 'UNSUPPORTED_RULE_OUTCOME' }],
    });
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'resolve',
      issueCodes: [],
      reason: 'Complete the synthetic phase.',
      effects: [],
      resolvesPhase: true,
    }).state;
    expect(evaluateWin(state)).toEqual({ status: 'resolved', outcome });
    state = run(state, { type: 'finish-game', outcome }).state;
    expect(state.lifecycle).toBe('finished');
    expect(state.outcome).toEqual(outcome);
  });

  it('preserves reasoned manual override without pretending that the predicate was satisfied', () => {
    const state = guarded(started());
    expect(evaluateWin(state)).toEqual({ status: 'ongoing' });
    const result = run(state, {
      type: 'finish-game',
      outcome: {
        kind: 'draw',
        winnerTeamIds: [],
        winnerPlayerIds: [],
        basis: 'manual',
        reason: 'The synthetic host explicitly ends this unresolved practice phase.',
        ruleRefs: [],
      },
    });
    expect(result.state.phase?.resolved).toBe(false);
    expect(result.state.outcome?.basis).toBe('manual');
    expect(result.state.lifecycle).toBe('finished');
  });
});

import { describe, expect, it } from 'vitest';
import {
  evaluatePredicate,
  evaluateWin,
  executeCommand,
  validateScenario,
  validateTarget,
} from '../../src/domain';
import { clone, envelope, run, started } from './fixtures';
import type { ActionIntent, GameState, WinRule } from '../../src/domain';

function intent(state: GameState, target = 'p2'): ActionIntent {
  return {
    id: 'intent-1',
    phaseInstanceId: state.phase!.id,
    actorPlayerId: 'p1',
    abilityId: 'inspect',
    declaredTargets: [target],
    submittedAt: new Date(Date.parse(state.updatedAt) + 1_000).toISOString(),
    ruleRefs: [],
  };
}

describe('bounded rules and explicit manual fallback', () => {
  it('validates target identity, self restriction, rights, phase and available uses', () => {
    const state = started();
    expect(validateTarget(state, intent(state)).valid).toBe(true);
    expect(
      validateTarget(state, intent(state, 'p1')).issues.some(
        (entry) => entry.code === 'SELF_TARGET_FORBIDDEN',
      ),
    ).toBe(true);
    expect(validateTarget(state, intent(state, 'unknown')).valid).toBe(false);
    expect(validateTarget(state, { ...intent(state), declaredTargets: ['p2', 'p3'] }).valid).toBe(false);
    expect(validateTarget(state, { ...intent(state), phaseInstanceId: 'phase:999' }).valid).toBe(false);
    const blocked = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'ruling-1',
      issueCodes: ['MANUAL'],
      reason: 'Explicit fixture action denial.',
      effects: [
        {
          kind: 'set-rights',
          playerId: 'p1',
          rights: { mayAct: false, maySpeak: true, mayVote: true, mayBeTargeted: true },
        },
      ],
      resolvesPhase: false,
    }).state;
    expect(
      validateTarget(blocked, intent(blocked)).issues.some((entry) => entry.code === 'ACTOR_CANNOT_ACT'),
    ).toBe(true);
  });

  it('consumes a one-use submission once and refunds only its pending withdrawal', () => {
    let state = started();
    const action = intent(state);
    state = run(state, { type: 'record-intent', intent: action }, action.submittedAt).state;
    expect(state.resources[0]!.uses).toBe(1);
    expect(state.resources[0]!.targetHistory).toHaveLength(1);
    expect(
      executeCommand(
        state,
        envelope(state, { type: 'record-intent', intent: { ...intent(state), id: 'intent-2' } }),
      ).status,
    ).toBe('rejected');
    state = run(state, { type: 'remove-intent', intentId: action.id }).state;
    expect(state.resources[0]!.uses).toBe(0);
    expect(state.resources[0]!.targetHistory).toEqual([]);
    expect(state.intents).toEqual([]);
  });

  it('revalidates the target status at resolution without silently replacing it', () => {
    let state = started();
    const action = intent(state);
    state = run(state, { type: 'record-intent', intent: action }, action.submittedAt).state;
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'eliminate',
      issueCodes: ['MANUAL'],
      reason: 'Fixture target removed before resolution.',
      effects: [{ kind: 'set-status', playerId: 'p2', status: 'eliminated' }],
      resolvesPhase: false,
    }).state;
    expect(
      validateTarget(state, action, 'resolution').issues.some((entry) => entry.code === 'TARGET_STATUS'),
    ).toBe(true);
    const result = executeCommand(state, envelope(state, { type: 'resolve-phase' }));
    expect(result.status).toBe('needs-ruling');
    if (result.status !== 'needs-ruling') return;
    expect(result.preview?.effects[0]).toMatchObject({
      declaredTargets: ['p2'],
      effectiveTargets: [],
      status: 'needs-ruling',
    });
  });

  it('does not claim automatic support merely because a role is structurally representable', () => {
    const state = started();
    expect(validateScenario(state.scenario).executable).toBe(false);
    expect(evaluateWin(state)).toMatchObject({
      status: 'needs-ruling',
      issues: [{ code: 'WIN_RULES_INCOMPLETE' }],
    });
  });

  it('evaluates synthetic team counts and detects contradictory equal-priority victory rules', () => {
    const state = started();
    expect(
      evaluatePredicate(state, {
        op: 'compare-team-counts',
        leftTeamId: 'town',
        rightTeamId: 'opposition',
        status: 'alive',
        compare: 'gt',
      }),
    ).toEqual({ valid: true, value: true });
    const rule: WinRule = {
      id: 'fixture-win-a',
      when: { op: 'count-players', teamId: 'opposition', status: 'alive', compare: 'eq', value: 1 },
      checkpoint: 'manual',
      winnerTeamIds: ['town'],
      priority: 10,
      allowShared: false,
      ruleRefs: [],
    };
    const withRules = { ...state, scenario: { ...clone(state.scenario), winRules: [rule] } };
    expect(evaluateWin(withRules)).toMatchObject({
      status: 'resolved',
      outcome: { winnerTeamIds: ['town'], basis: 'rule' },
    });
    const conflict = {
      ...withRules,
      scenario: {
        ...withRules.scenario,
        winRules: [rule, { ...rule, id: 'fixture-win-b', winnerTeamIds: ['opposition'] }],
      },
    };
    expect(evaluateWin(conflict)).toMatchObject({
      status: 'needs-ruling',
      issues: [{ code: 'CONFLICTING_WIN_RULES' }],
    });
    const shared = {
      ...conflict,
      scenario: {
        ...conflict.scenario,
        winRules: conflict.scenario.winRules.map((entry) => ({ ...entry, allowShared: true })),
      },
    };
    expect(evaluateWin(shared)).toMatchObject({
      status: 'resolved',
      outcome: { winnerTeamIds: ['opposition', 'town'] },
    });
  });

  it('rejects a fabricated rule-based result and requires an explicit manual reason', () => {
    const state = started();
    const result = executeCommand(
      state,
      envelope(state, {
        type: 'finish-game',
        outcome: {
          kind: 'winners',
          winnerTeamIds: ['town'],
          winnerPlayerIds: [],
          basis: 'rule',
          reason: 'Fabricated',
          ruleRefs: [],
        },
      }),
    );
    expect(result).toMatchObject({ status: 'rejected', issues: [{ code: 'UNSUPPORTED_RULE_OUTCOME' }] });
    const manual = executeCommand(
      state,
      envelope(state, {
        type: 'record-manual-ruling',
        rulingId: 'empty',
        issueCodes: [],
        reason: '   ',
        effects: [],
        resolvesPhase: true,
      }),
    );
    expect(manual).toMatchObject({ status: 'rejected', issues: [{ code: 'REASON_REQUIRED' }] });
  });
});

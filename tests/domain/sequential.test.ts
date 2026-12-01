import { describe, expect, it } from 'vitest';
import {
  executeCommand,
  projectPrivateObservation,
  projectPublicGame,
  replayGame,
  resolvePhasePreview,
  validateGameState,
  validateScenario,
} from '../../src/domain';
import { clone, envelope, run } from './fixtures';
import { decide, dslGame } from './sequential-fixtures';
import type { GameState, ScenarioDefinition } from '../../src/domain';

const convert = {
  id: 'convert',
  effects: [{ kind: 'change-team', target: 'selected', teamId: 'opposition' }],
} as const;
const inspect = {
  id: 'inspect',
  effects: [{ kind: 'observe', observation: 'team', target: 'selected' }],
} as const;
const eliminate = { id: 'eliminate', effects: [{ kind: 'eliminate', target: 'selected' }] } as const;

function resolve(state: GameState): GameState {
  return run(state, { type: 'resolve-phase' }).state;
}

describe('synthetic sequential DSL expectations', () => {
  it('executes conversion before observation and freezes the observed team even after later correction', () => {
    let state = dslGame([convert, inspect]);
    expect(validateScenario(state.scenario)).toMatchObject({ valid: true, executable: true });
    state = decide(state, 'p1', 'convert', ['p4']);
    state = decide(state, 'p2', 'inspect', ['p4']);
    const before = clone(state);
    const preview = resolvePhasePreview(state);
    expect(preview.status).toBe('ready');
    expect(state).toEqual(before);
    state = resolve(state);
    expect(state.players.find((player) => player.id === 'p4')).toMatchObject({
      teamId: 'opposition',
      initialTeamId: 'town',
    });
    expect(state.observations[0]).toMatchObject({
      playerId: 'p2',
      subjectPlayerId: 'p4',
      fact: { kind: 'team', teamId: 'opposition', label: { fa: 'تیم ب', en: 'Team B' } },
    });
    expect(state.phaseResolution?.effects.map((effect) => effect.explanationKey)).toEqual([
      'engine.team_changed',
      'engine.observe_team',
    ]);
    const observation = clone(state.observations[0]);
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'change-back',
      issueCodes: ['MANUAL'],
      reason: 'Synthetic later affiliation change.',
      effects: [{ kind: 'set-team', playerId: 'p4', teamId: 'town' }],
      resolvesPhase: false,
    }).state;
    expect(state.observations[0]).toEqual(observation);
    expect(validateGameState(state).valid).toBe(true);
  });

  it('observes the earlier team when the explicitly configured order is reversed', () => {
    let state = dslGame([convert, inspect], {
      configure: (scenario) => ({
        ...scenario,
        phases: scenario.phases.map((phase) =>
          phase.id === 'night' ? { ...phase, effectOrder: ['inspect', 'convert'] } : phase,
        ),
      }),
    });
    state = decide(state, 'p1', 'convert', ['p4']);
    state = decide(state, 'p2', 'inspect', ['p4']);
    state = resolve(state);
    expect(state.observations[0]?.fact).toMatchObject({ kind: 'team', teamId: 'town' });
    expect(state.players.find((player) => player.id === 'p4')!.teamId).toBe('opposition');
  });

  it('blocks an actor killed earlier in sequential order without charging a success use', () => {
    let state = dslGame([eliminate, inspect]);
    state = decide(state, 'p1', 'eliminate', ['p2']);
    state = decide(state, 'p2', 'inspect', ['p4']);
    state = resolve(state);
    expect(state.players.find((player) => player.id === 'p2')!.status).toBe('eliminated');
    expect(state.observations).toEqual([]);
    expect(state.resources.find((resource) => resource.playerId === 'p2')!.uses).toBe(0);
    expect(state.phaseResolution?.effects[1]).toMatchObject({
      status: 'blocked',
      explanationKey: 'engine.actor_cannot_act',
    });
  });

  it('permits the actor after an earlier explicit revive and leaves role/rights/resources intact', () => {
    let state = dslGame([
      eliminate,
      {
        id: 'revive',
        effects: [{ kind: 'revive', target: 'selected' }],
        targets: { statuses: ['eliminated'], recheck: 'resolution' },
      },
      inspect,
    ]);
    state = decide(state, 'p1', 'eliminate', ['p3']);
    // Target is alive at submission; this DSL explicitly checks life only at resolution.
    state = decide(state, 'p2', 'revive', ['p3']);
    state = decide(state, 'p3', 'inspect', ['p5']);
    const original = clone(state.players.find((player) => player.id === 'p3')!);
    state = resolve(state);
    expect(state.players.find((player) => player.id === 'p3')).toEqual(original);
    expect(state.observations).toHaveLength(1);
    expect(state.phaseResolution?.effects.map((effect) => effect.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ]);
  });

  it('requires an explicit pass and never consumes or records target history for that pass', () => {
    let state = dslGame([{ ...inspect, consumeOn: 'submission', maxUses: 1 }]);
    expect(resolvePhasePreview(state)).toMatchObject({
      status: 'needs-ruling',
      issues: [{ code: 'MISSING_ACTION_DECISION' }],
    });
    state = decide(state, 'p1', 'inspect', [], 'pass');
    expect(state.resources[0]).toMatchObject({ uses: 0, targetHistory: [] });
    state = resolve(state);
    expect(state.resources[0]).toMatchObject({ uses: 0, targetHistory: [] });
    expect(state.observations).toEqual([]);
    expect(state.phaseResolution?.effects[0]).toMatchObject({
      status: 'no-op',
      explanationKey: 'engine.explicit_pass',
    });
  });

  it('does not charge an accepted submission a second time during resolution', () => {
    let state = dslGame([{ ...inspect, consumeOn: 'submission', maxUses: 1 }]);
    state = decide(state, 'p1', 'inspect', ['p2']);
    expect(state.resources[0]!.uses).toBe(1);
    state = resolve(state);
    expect(state.resources[0]!.uses).toBe(1);
    expect(state.observations).toHaveLength(1);
  });

  it.each(['attempt', 'success'] as const)('handles all-no-op %s consumption explicitly', (consumeOn) => {
    let state = dslGame([
      { id: 'no-change', consumeOn, effects: [{ kind: 'change-team', teamId: 'town', target: 'selected' }] },
    ]);
    state = decide(state, 'p1', 'no-change', ['p2']);
    state = resolve(state);
    expect(state.resources[0]!.uses).toBe(consumeOn === 'attempt' ? 1 : 0);
    expect(state.phaseResolution?.effects[0]).toMatchObject({
      status: 'no-op',
      effectiveTargets: [],
      beforeValue: 'town',
      afterValue: 'town',
    });
  });

  it.each(['attempt', 'success'] as const)(
    'skips the whole invalid multi-target intent with %s policy',
    (consumeOn) => {
      let state = dslGame([
        eliminate,
        {
          id: 'convert-many',
          consumeOn,
          effects: [{ kind: 'change-team', teamId: 'opposition', target: 'selected' }],
          targets: { min: 2, max: 2 },
        },
      ]);
      state = decide(state, 'p1', 'eliminate', ['p3']);
      state = decide(state, 'p2', 'convert-many', ['p3', 'p4']);
      state = resolve(state);
      expect(state.players.find((player) => player.id === 'p4')!.teamId).toBe('town');
      expect(state.resources.find((resource) => resource.playerId === 'p2')!.uses).toBe(
        consumeOn === 'attempt' ? 1 : 0,
      );
      expect(state.phaseResolution?.effects[1]).toMatchObject({ status: 'invalid', effectiveTargets: [] });
    },
  );

  it('honors submission-only eligibility while retaining explicit primitive no-op preconditions', () => {
    let state = dslGame([
      eliminate,
      {
        id: 'eliminate-again',
        consumeOn: 'success',
        targets: { recheck: 'submission' },
        effects: [{ kind: 'eliminate', target: 'selected' }],
      },
    ]);
    state = decide(state, 'p1', 'eliminate', ['p3']);
    state = decide(state, 'p2', 'eliminate-again', ['p3']);
    state = resolve(state);
    expect(state.phaseResolution?.effects[1]).toMatchObject({
      status: 'no-op',
      explanationKey: 'engine.eliminate_noop',
    });
    expect(state.resources.find((resource) => resource.playerId === 'p2')!.uses).toBe(0);
  });

  it('requires a ruling when duplicated role actors share one ability without an actor order', () => {
    let state = dslGame([inspect], {
      count: 4,
      allocation: ['role-inspect', 'role-inspect', 'idle', 'idle'],
    });
    state = decide(state, 'p1', 'inspect', ['p3']);
    state = decide(state, 'p2', 'inspect', ['p4']);
    const before = clone(state);
    const result = executeCommand(state, envelope(state, { type: 'resolve-phase' }));
    expect(result).toMatchObject({ status: 'needs-ruling', issues: [{ code: 'AMBIGUOUS_ACTOR_ORDER' }] });
    expect(state).toEqual(before);
  });

  it('can resolve one acting duplicate and one explicit pass because the pass has no ordering effect', () => {
    let state = dslGame([inspect], {
      count: 4,
      allocation: ['role-inspect', 'role-inspect', 'idle', 'idle'],
    });
    state = decide(state, 'p1', 'inspect', ['p3']);
    state = decide(state, 'p2', 'inspect', [], 'pass');
    state = resolve(state);
    expect(state.observations).toHaveLength(1);
    expect(state.resources.find((resource) => resource.playerId === 'p2')!.uses).toBe(0);
  });

  it.each([
    [
      'simultaneous',
      (scenario: ScenarioDefinition) => ({
        ...scenario,
        phases: scenario.phases.map((phase) => ({ ...phase, resolution: 'simultaneous' as const })),
      }),
    ],
    [
      'manual phase',
      (scenario: ScenarioDefinition) => ({
        ...scenario,
        phases: scenario.phases.map((phase) => ({ ...phase, resolution: 'manual' as const })),
      }),
    ],
    [
      'unknown capability',
      (scenario: ScenarioDefinition) => ({
        ...scenario,
        requiredCapabilities: [...scenario.requiredCapabilities, 'unsupported.v99'],
      }),
    ],
    [
      'unresolved rule',
      (scenario: ScenarioDefinition) => ({
        ...scenario,
        provenance: { ...scenario.provenance, unresolved: ['A creator decision is missing.'] },
      }),
    ],
    [
      'missing order',
      (scenario: ScenarioDefinition) => ({
        ...scenario,
        phases: scenario.phases.map((phase) => ({ ...phase, effectOrder: [] })),
      }),
    ],
    [
      'manual effect',
      (scenario: ScenarioDefinition) => ({
        ...scenario,
        roles: scenario.roles.map((role) =>
          role.abilities.length
            ? {
                ...role,
                abilities: role.abilities.map((ability) => ({
                  ...ability,
                  effects: [
                    ...ability.effects,
                    { kind: 'manual' as const, instruction: { fa: 'ناشناخته', en: 'Unknown rule' } },
                  ],
                })),
              }
            : role,
        ),
      }),
    ],
    [
      'manual consumption',
      (scenario: ScenarioDefinition) => ({
        ...scenario,
        roles: scenario.roles.map((role) => ({
          ...role,
          abilities: role.abilities.map((ability) => ({ ...ability, consumeOn: 'manual' as const })),
        })),
      }),
    ],
  ] as const)('fails closed for %s with no partial effect or resource mutation', (_label, configure) => {
    let state = dslGame([eliminate], { configure });
    state = decide(state, 'p1', 'eliminate', ['p2']);
    const before = clone(state);
    const result = executeCommand(state, envelope(state, { type: 'resolve-phase' }));
    expect(result.status).toBe('needs-ruling');
    expect(result).not.toHaveProperty('nextState');
    expect(state).toEqual(before);
    expect(state.players.find((player) => player.id === 'p2')!.status).toBe('alive');
    expect(state.resources[0]!.uses).toBe(0);
  });

  it('keeps observations private until separately disclosed and prevents rewinding their creation afterward', () => {
    let state = dslGame([inspect]);
    state = decide(state, 'p1', 'inspect', ['p2']);
    const beforePublic = projectPublicGame(state);
    state = resolve(state);
    expect(projectPublicGame(state)).toEqual(beforePublic);
    expect(state.disclosures).toEqual([]);
    const observation = state.observations[0]!;
    expect(projectPrivateObservation(state, observation.id, 'p1')).toMatchObject({
      fact: { kind: 'team', teamId: 'town' },
    });
    expect(projectPrivateObservation(state, observation.id, 'p2')).toBeNull();
    const disclosed = run(state, { type: 'record-observation-disclosure', observationId: observation.id });
    state = disclosed.state;
    expect(disclosed.event.disclosure).toEqual({ audience: 'moderator' });
    expect(state.disclosures[0]).toMatchObject({
      kind: 'observation',
      audience: { audience: 'player', playerId: 'p1' },
      factId: observation.id,
    });
    expect(state.undoStack).toEqual([]);
    expect(JSON.stringify(projectPublicGame(state))).not.toContain('observation:');
  });

  it('replays the new primitive result exactly and detects altered observation facts', () => {
    let state = dslGame([inspect]);
    state = decide(state, 'p1', 'inspect', ['p2']);
    const base = state;
    const result = run(state, { type: 'resolve-phase' });
    expect(replayGame(base, [result.event])).toEqual({ valid: true, state: result.state });
    const corrupted: any = clone(result.state);
    corrupted.observations[0].fact.label.en = 'Forged label';
    expect(validateGameState(corrupted).valid).toBe(false);
    const corruptEvent: any = clone(result.event);
    corruptEvent.payload.position.observations[0].fact.teamId = 'opposition';
    expect(replayGame(base, [corruptEvent]).valid).toBe(false);
  });

  it('discards the entire detached plan when its generated-effect budget is exceeded', () => {
    let state = dslGame(
      [
        {
          id: 'bounded',
          effects: Array.from({ length: 26 }, () => ({
            kind: 'eliminate' as const,
            target: 'selected' as const,
          })),
          consumeOn: 'attempt',
          targets: { min: 80, max: 80 },
        },
      ],
      { count: 81 },
    );
    state = decide(
      state,
      'p1',
      'bounded',
      state.players.slice(1).map((player) => player.id),
    );
    const before = clone(state);
    const result = executeCommand(state, envelope(state, { type: 'resolve-phase' }));
    expect(result).toMatchObject({ status: 'needs-ruling', issues: [{ code: 'RESOLUTION_EFFECT_LIMIT' }] });
    expect(result).not.toHaveProperty('nextState');
    expect(state).toEqual(before);
    expect(state.players.every((player) => player.status === 'alive')).toBe(true);
    expect(state.resources[0]!.uses).toBe(0);
  });

  it('rejects corrupted persisted effect semantics without throwing for a missing current phase', () => {
    let state = dslGame([eliminate]);
    state = decide(state, 'p1', 'eliminate', ['p2']);
    state = resolve(state);
    const invalidValue: any = clone(state);
    invalidValue.phaseResolution.effects[0].afterValue = 'alive';
    expect(validateGameState(invalidValue).valid).toBe(false);
    const missingPhase: any = clone(state);
    missingPhase.phase = null;
    expect(validateGameState(missingPhase).valid).toBe(false);
  });

  it('removes the optional phase result on undo and phase advance instead of merging it from the old state', () => {
    let state = dslGame([inspect]);
    state = decide(state, 'p1', 'inspect', ['p2']);
    state = resolve(state);
    expect(state.phaseResolution).toBeDefined();
    state = run(state, { type: 'undo-command' }).state;
    expect(state).not.toHaveProperty('phaseResolution');
    expect(state.observations).toEqual([]);
    expect(state.phase?.resolved).toBe(false);
    state = run(state, { type: 'redo-command' }).state;
    state = run(state, { type: 'announce-phase-result', text: 'No public changes.' }).state;
    state = run(state, { type: 'advance-phase', nextPhaseId: 'day' }).state;
    expect(state).not.toHaveProperty('phaseResolution');
    expect(state.phase).toMatchObject({ phaseId: 'day', resolved: false });
    expect(state.observations).toHaveLength(1);
    expect(validateGameState(state).valid).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import {
  executeCommand,
  projectPublicGame,
  replayGame,
  resolvePhasePreview,
  validateGameState,
  validateScenario,
} from '../../src/domain';
import type { EffectDefinition, GameState } from '../../src/domain';
import { clone, envelope, run } from './fixtures';
import { decide, dslGame, type AbilitySpec } from './sequential-fixtures';

type Protection = Extract<EffectDefinition, { kind: 'protect' }>;
const protection = (
  limit: Protection['limit'] = 'one-effect',
  against: Protection['against'] = ['eliminate'],
): Protection => ({
  kind: 'protect',
  target: 'selected',
  against,
  limit,
  duration: 'phase',
  stacking: 'queue',
});
const block = (abilityIds: readonly string[] | null = null): EffectDefinition => ({
  kind: 'block',
  target: 'selected',
  abilityIds,
  duration: 'phase',
});
const kill = (id: string): AbilitySpec => ({ id, effects: [{ kind: 'eliminate', target: 'selected' }] });
const inspect: AbilitySpec = {
  id: 'inspect',
  effects: [{ kind: 'observe', observation: 'team', target: 'selected' }],
};
function guarded(specs: readonly AbilitySpec[], options: Parameters<typeof dslGame>[1] = {}): GameState {
  return dslGame(specs, {
    ...options,
    configure: (scenario) => {
      const explicit = {
        ...scenario,
        requiredCapabilities: [...scenario.requiredCapabilities, 'phase-protection.v1', 'phase-block.v1'],
      };
      return options.configure ? options.configure(explicit) : explicit;
    },
  });
}
const resolve = (state: GameState) => run(state, { type: 'resolve-phase' });
const uses = (state: GameState, actor: string, ability: string) =>
  state.resources.find((resource) => resource.playerId === actor && resource.abilityId === ability)!.uses;
function nextNight(state: GameState): GameState {
  state = run(state, { type: 'announce-phase-result', text: 'Recorded synthetic phase result.' }).state;
  state = run(state, { type: 'advance-phase', nextPhaseId: 'day' }).state;
  state = resolve(state).state;
  return run(state, { type: 'advance-phase', nextPhaseId: 'night' }).state;
}

describe('explicit sequential protection', () => {
  it.each(['one-effect', 'all-effects'] as const)(
    'applies %s protection to successive applicable effects',
    (limit) => {
      let state = guarded([{ id: 'shield', effects: [protection(limit)] }, kill('first'), kill('second')]);
      state = decide(state, 'p1', 'shield', ['p5']);
      state = decide(state, 'p2', 'first', ['p5']);
      state = decide(state, 'p3', 'second', ['p5']);
      const resolved = resolve(state).state;
      const effects = resolved.phaseResolution!.effects;
      expect(resolved.players.find((player) => player.id === 'p5')!.status).toBe(
        limit === 'one-effect' ? 'eliminated' : 'alive',
      );
      expect(effects.map((effect) => effect.status)).toEqual([
        'applied',
        'blocked',
        limit === 'one-effect' ? 'applied' : 'blocked',
      ]);
      expect(effects[1]).toMatchObject({
        effectKind: 'eliminate',
        beforeValue: 'alive',
        afterValue: 'alive',
        effectiveTargets: [],
        preventedByEffectId: effects[0]!.id,
      });
      expect(uses(resolved, 'p2', 'first')).toBe(0);
      expect(uses(resolved, 'p3', 'second')).toBe(limit === 'one-effect' ? 1 : 0);
    },
  );

  it('spends queued one-effect shields in creation order and does not cancel a whole action', () => {
    let state = guarded([
      { id: 'shieldA', effects: [protection()] },
      { id: 'shieldB', effects: [protection()] },
      {
        id: 'triple',
        effects: Array.from({ length: 3 }, () => ({ kind: 'eliminate', target: 'selected' }) as const),
      },
    ]);
    state = decide(state, 'p1', 'shieldA', ['p5']);
    state = decide(state, 'p2', 'shieldB', ['p5']);
    state = decide(state, 'p3', 'triple', ['p5']);
    state = resolve(state).state;
    const effects = state.phaseResolution!.effects;
    expect(effects.map((effect) => effect.status)).toEqual([
      'applied',
      'applied',
      'blocked',
      'blocked',
      'applied',
    ]);
    expect(effects[2]!.preventedByEffectId).toBe(effects[0]!.id);
    expect(effects[3]!.preventedByEffectId).toBe(effects[1]!.id);
    expect(uses(state, 'p3', 'triple')).toBe(1);
    expect(state.players.find((player) => player.id === 'p5')!.status).toBe('eliminated');
  });

  it('limits a shield to its declared recipient within a multiple-target action', () => {
    let state = guarded([
      { id: 'shield', effects: [protection('all-effects')] },
      { ...kill('attack'), targets: { min: 2, max: 2 } },
    ]);
    state = decide(state, 'p1', 'shield', ['p3']);
    state = decide(state, 'p2', 'attack', ['p3', 'p4']);
    state = resolve(state).state;
    expect(state.players.slice(2).map((player) => player.status)).toEqual(['alive', 'eliminated']);
    expect(state.phaseResolution!.effects.slice(1).map((effect) => [effect.targetId, effect.status])).toEqual(
      [
        ['p3', 'blocked'],
        ['p4', 'applied'],
      ],
    );
  });

  it('does not spend a shield on a no-op before a later applicable elimination', () => {
    let state = guarded([
      kill('early'),
      { id: 'shield', effects: [protection()], targets: { statuses: ['alive', 'eliminated'] } },
      { ...kill('noop'), targets: { recheck: 'submission' } },
      {
        id: 'revive',
        effects: [{ kind: 'revive', target: 'selected' }],
        targets: { statuses: ['eliminated'], recheck: 'resolution' },
      },
      kill('late'),
    ]);
    for (const [index, id] of ['early', 'shield', 'noop', 'revive', 'late'].entries())
      state = decide(state, `p${index + 1}`, id, ['p7']);
    state = resolve(state).state;
    expect(state.phaseResolution!.effects.map((effect) => effect.status)).toEqual([
      'applied',
      'applied',
      'no-op',
      'applied',
      'blocked',
    ]);
    expect(state.phaseResolution!.effects[4]!.preventedByEffectId).toBe(
      state.phaseResolution!.effects[1]!.id,
    );
    expect(state.players.find((player) => player.id === 'p7')!.status).toBe('alive');
  });

  it('filters protected primitive kinds, including observation and conversion', () => {
    let state = guarded([
      { id: 'shield', effects: [protection('all-effects', ['change-team', 'observe'])] },
      { id: 'convert', effects: [{ kind: 'change-team', target: 'selected', teamId: 'opposition' }] },
      inspect,
      kill('attack'),
    ]);
    for (const [index, id] of ['shield', 'convert', 'inspect', 'attack'].entries())
      state = decide(state, `p${index + 1}`, id, ['p6']);
    state = resolve(state).state;
    expect(state.phaseResolution!.effects.map((effect) => effect.status)).toEqual([
      'applied',
      'blocked',
      'blocked',
      'applied',
    ]);
    expect(state.observations).toEqual([]);
    expect(state.players.find((player) => player.id === 'p6')).toMatchObject({
      teamId: 'town',
      status: 'eliminated',
    });
  });

  it('can explicitly protect an eliminated player against revival', () => {
    let state = guarded([
      kill('early'),
      {
        id: 'shield',
        effects: [protection('one-effect', ['revive'])],
        targets: { statuses: ['alive', 'eliminated'] },
      },
      {
        id: 'revive',
        effects: [{ kind: 'revive', target: 'selected' }],
        targets: { statuses: ['eliminated'], recheck: 'resolution' },
      },
    ]);
    state = decide(state, 'p1', 'early', ['p5']);
    state = decide(state, 'p2', 'shield', ['p5']);
    state = decide(state, 'p3', 'revive', ['p5']);
    state = resolve(state).state;
    expect(state.players.find((player) => player.id === 'p5')!.status).toBe('eliminated');
    expect(state.phaseResolution!.effects[2]).toMatchObject({
      effectKind: 'revive',
      status: 'blocked',
      beforeValue: 'eliminated',
      afterValue: 'eliminated',
    });
    expect(uses(state, 'p3', 'revive')).toBe(0);
  });

  it.each(['submission', 'attempt', 'success'] as const)(
    'charges a fully protected attack according to %s policy',
    (consumeOn) => {
      let state = guarded([
        { id: 'shield', effects: [protection()] },
        { ...kill('attack'), consumeOn, maxUses: 1 },
      ]);
      state = decide(state, 'p1', 'shield', ['p4']);
      state = decide(state, 'p2', 'attack', ['p4']);
      state = resolve(state).state;
      expect(uses(state, 'p1', 'shield')).toBe(1);
      expect(uses(state, 'p2', 'attack')).toBe(consumeOn === 'success' ? 0 : 1);
    },
  );

  it.each([false, true])('uses creator eligibility at execution, death before guard: %s', (deathFirst) => {
    let state = guarded([{ id: 'shield', effects: [protection()] }, kill('creatorDeath'), kill('attack')], {
      configure: (scenario) => ({
        ...scenario,
        phases: scenario.phases.map((phase) =>
          phase.id === 'night' && deathFirst
            ? { ...phase, effectOrder: ['creatorDeath', 'shield', 'attack'] }
            : phase,
        ),
      }),
    });
    state = decide(state, 'p1', 'shield', ['p5']);
    state = decide(state, 'p2', 'creatorDeath', ['p1']);
    state = decide(state, 'p3', 'attack', ['p5']);
    state = resolve(state).state;
    expect(state.players.find((player) => player.id === 'p1')!.status).toBe('eliminated');
    expect(state.players.find((player) => player.id === 'p5')!.status).toBe(
      deathFirst ? 'eliminated' : 'alive',
    );
    expect(uses(state, 'p1', 'shield')).toBe(deathFirst ? 0 : 1);
  });

  it.each(['submission', 'both'] as const)(
    'honors %s target eligibility for a guard after team change',
    (recheck) => {
      let state = guarded([
        { id: 'convert', effects: [{ kind: 'change-team', target: 'selected', teamId: 'opposition' }] },
        { id: 'shield', effects: [protection()], targets: { teams: ['town'], recheck } },
        kill('attack'),
      ]);
      state = decide(state, 'p1', 'convert', ['p5']);
      state = decide(state, 'p2', 'shield', ['p5']);
      state = decide(state, 'p3', 'attack', ['p5']);
      state = resolve(state).state;
      expect(state.players.find((player) => player.id === 'p5')!.status).toBe(
        recheck === 'submission' ? 'alive' : 'eliminated',
      );
      expect(state.phaseResolution!.effects[1]!.status).toBe(
        recheck === 'submission' ? 'applied' : 'invalid',
      );
    },
  );

  it('expires protection when a new phase begins, including repeated targets', () => {
    let state = guarded([{ id: 'shield', effects: [protection('all-effects')] }, kill('attack')]);
    state = decide(state, 'p1', 'shield', ['p4']);
    state = decide(state, 'p2', 'attack', ['p4']);
    state = nextNight(resolve(state).state);
    expect(state.phaseResolution).toBeUndefined();
    state = decide(state, 'p1', 'shield', [], 'pass');
    state = decide(state, 'p2', 'attack', ['p4']);
    state = resolve(state).state;
    expect(state.players.find((player) => player.id === 'p4')!.status).toBe('eliminated');
  });
});

describe('explicit sequential ability blocks', () => {
  it.each(['submission', 'attempt', 'success'] as const)(
    'blocks whole intents before a %s charge',
    (consumeOn) => {
      let state = guarded([
        { id: 'block', effects: [block()] },
        { ...inspect, consumeOn, maxUses: 1 },
      ]);
      state = decide(state, 'p1', 'block', ['p2']);
      state = decide(state, 'p2', 'inspect', ['p4']);
      state = resolve(state).state;
      const effects = state.phaseResolution!.effects;
      expect(effects[1]).toMatchObject({
        effectKind: 'intent',
        status: 'blocked',
        preventedByEffectId: effects[0]!.id,
        explanationKey: 'engine.intent_blocked',
      });
      expect(state.observations).toEqual([]);
      expect(uses(state, 'p2', 'inspect')).toBe(consumeOn === 'submission' ? 1 : 0);
    },
  );

  it.each([false, true])('follows explicit sequential order for mutual blocks, reversed: %s', (reversed) => {
    let state = guarded(
      [
        { id: 'first', effects: [block()] },
        { id: 'second', effects: [block()] },
      ],
      {
        configure: (scenario) => ({
          ...scenario,
          phases: scenario.phases.map((phase) =>
            phase.id === 'night' && reversed ? { ...phase, effectOrder: ['second', 'first'] } : phase,
          ),
        }),
      },
    );
    state = decide(state, 'p1', 'first', ['p2']);
    state = decide(state, 'p2', 'second', ['p1']);
    state = resolve(state).state;
    expect(state.phaseResolution!.effects.map((effect) => effect.status)).toEqual(['applied', 'blocked']);
    expect(uses(state, 'p1', 'first')).toBe(reversed ? 0 : 1);
    expect(uses(state, 'p2', 'second')).toBe(reversed ? 1 : 0);
  });

  it('limits a block to its declared ability IDs for a player with two abilities', () => {
    let state = guarded([{ id: 'block', effects: [block(['inspect'])] }, inspect, kill('spare')], {
      count: 4,
      allocation: ['role-block', 'role-inspect', 'idle', 'idle'],
      configure: (scenario) => ({
        ...scenario,
        roles: scenario.roles.map((role) =>
          role.id === 'role-inspect'
            ? {
                ...role,
                abilities: [
                  ...role.abilities,
                  {
                    ...scenario.roles.find((entry) => entry.id === 'role-spare')!.abilities[0]!,
                    id: 'shoot',
                  },
                ],
              }
            : role,
        ),
        phases: scenario.phases.map((phase) =>
          phase.id === 'night'
            ? {
                ...phase,
                effectOrder: [...phase.effectOrder, 'shoot'],
                collectionOrder: [...phase.collectionOrder, 'shoot'],
              }
            : phase,
        ),
      }),
    });
    state = decide(state, 'p1', 'block', ['p2']);
    state = decide(state, 'p2', 'inspect', ['p4']);
    state = decide(state, 'p2', 'shoot', ['p4']);
    state = resolve(state).state;
    expect(state.observations).toEqual([]);
    expect(state.players.find((player) => player.id === 'p4')!.status).toBe('eliminated');
    expect(uses(state, 'p2', 'inspect')).toBe(0);
    expect(uses(state, 'p2', 'shoot')).toBe(1);
  });

  it('treats redundant coverage as a no-op and keeps the first prevention source', () => {
    let state = guarded([
      { id: 'all', effects: [block()] },
      { id: 'again', effects: [block(['inspect'])] },
      inspect,
    ]);
    state = decide(state, 'p1', 'all', ['p3']);
    state = decide(state, 'p2', 'again', ['p3']);
    state = decide(state, 'p3', 'inspect', ['p5']);
    state = resolve(state).state;
    const effects = state.phaseResolution!.effects;
    expect(effects.map((effect) => effect.status)).toEqual(['applied', 'no-op', 'blocked']);
    expect(effects[2]!.preventedByEffectId).toBe(effects[0]!.id);
    expect(uses(state, 'p2', 'again')).toBe(0);
  });

  it('keeps an installed block after its creator dies', () => {
    let state = guarded([{ id: 'block', effects: [block()] }, kill('killBlocker'), inspect]);
    state = decide(state, 'p1', 'block', ['p3']);
    state = decide(state, 'p2', 'killBlocker', ['p1']);
    state = decide(state, 'p3', 'inspect', ['p5']);
    state = resolve(state).state;
    expect(state.players.find((player) => player.id === 'p1')!.status).toBe('eliminated');
    expect(state.observations).toEqual([]);
    expect(state.phaseResolution!.effects[2]!.status).toBe('blocked');
  });

  it('does not install a block when its creator is killed first', () => {
    let state = guarded([{ id: 'block', effects: [block()] }, kill('killBlocker'), inspect], {
      configure: (scenario) => ({
        ...scenario,
        phases: scenario.phases.map((phase) =>
          phase.id === 'night' ? { ...phase, effectOrder: ['killBlocker', 'block', 'inspect'] } : phase,
        ),
      }),
    });
    state = decide(state, 'p1', 'block', ['p3']);
    state = decide(state, 'p2', 'killBlocker', ['p1']);
    state = decide(state, 'p3', 'inspect', ['p5']);
    state = resolve(state).state;
    expect(state.phaseResolution!.effects[1]).toMatchObject({
      effectKind: 'intent',
      status: 'blocked',
      explanationKey: 'engine.actor_cannot_act',
    });
    expect(state.observations).toHaveLength(1);
    expect(uses(state, 'p1', 'block')).toBe(0);
  });

  it('finishes an intent that installs a block on its own actor', () => {
    let state = guarded([
      {
        id: 'selfBlock',
        effects: [
          { kind: 'block', target: 'actor', abilityIds: null, duration: 'phase' },
          { kind: 'eliminate', target: 'selected' },
        ],
      },
    ]);
    state = decide(state, 'p1', 'selfBlock', ['p3']);
    state = resolve(state).state;
    expect(state.phaseResolution!.effects.map((effect) => effect.status)).toEqual(['applied', 'applied']);
    expect(state.players.find((player) => player.id === 'p3')!.status).toBe('eliminated');
    expect(validateGameState(state).valid).toBe(true);
  });

  it('expires block coverage before the next night', () => {
    let state = guarded([{ id: 'block', effects: [block()] }, inspect]);
    state = decide(state, 'p1', 'block', ['p2']);
    state = decide(state, 'p2', 'inspect', ['p4']);
    state = nextNight(resolve(state).state);
    state = decide(state, 'p1', 'block', [], 'pass');
    state = decide(state, 'p2', 'inspect', ['p4']);
    state = resolve(state).state;
    expect(state.observations).toHaveLength(1);
  });
});

describe('guard contracts, replay and privacy', () => {
  function prepared(): GameState {
    let state = guarded([{ id: 'shield', effects: [protection()] }, kill('first'), kill('second')]);
    state = decide(state, 'p1', 'shield', ['p5']);
    state = decide(state, 'p2', 'first', ['p5']);
    return decide(state, 'p3', 'second', ['p5']);
  }

  it('keeps preview immutable, replays the complete private trace and publishes no guard data', () => {
    const base = prepared();
    const before = clone(base);
    const publicBefore = projectPublicGame(base);
    expect(resolvePhasePreview(base).status).toBe('ready');
    expect(resolvePhasePreview(base)).toEqual(resolvePhasePreview(base));
    expect(base).toEqual(before);
    const resolved = resolve(base);
    expect(projectPublicGame(resolved.state)).toEqual(publicBefore);
    expect(replayGame(base, [resolved.event])).toEqual({ valid: true, state: resolved.state });
    expect(JSON.stringify(projectPublicGame(resolved.state))).not.toMatch(
      /preventedBy|phaseResolution|protection|SECRET_/,
    );
    const altered: any = clone(resolved.event);
    altered.payload.position.phaseResolution.effects[1].preventedByEffectId = 'unrelated';
    expect(replayGame(base, [altered])).toMatchObject({
      valid: false,
      issues: [{ code: 'REPLAY_RESULT_MISMATCH' }],
    });
  });

  it.each(['missing', 'foreign', 'reuse', 'bypass'] as const)(
    'rejects a %s prevention proof in an imported snapshot',
    (kind) => {
      const clean: any = clone(resolve(prepared()).state);
      clean.undoStack = [];
      clean.redoStack = [];
      expect(validateGameState(clean).valid).toBe(true);
      const effects = clean.phaseResolution.effects;
      if (kind === 'missing') delete effects[1].preventedByEffectId;
      if (kind === 'foreign') effects[1].preventedByEffectId = effects[2].id;
      if (kind === 'reuse') {
        effects[2] = {
          ...effects[2],
          status: 'blocked',
          afterValue: 'alive',
          effectiveTargets: [],
          preventedByEffectId: effects[0].id,
          explanationKey: 'engine.effect_protected',
        };
      }
      if (kind === 'bypass') {
        effects[1] = { ...effects[1], status: 'applied', afterValue: 'eliminated', effectiveTargets: ['p5'] };
        delete effects[1].preventedByEffectId;
      }
      const validation = validateGameState(clean);
      expect(validation.valid).toBe(false);
      expect(
        validation.issues.some(
          (issue) =>
            issue.code === (kind === 'bypass' ? 'RESOLUTION_GUARD_BYPASS' : 'RESOLUTION_GUARD_PROOF'),
        ),
      ).toBe(true);
    },
  );

  it('rejects an acting intent relabelled as an explicit pass after a block', () => {
    let state = guarded([{ id: 'block', effects: [block()] }, kill('attack')]);
    state = decide(state, 'p1', 'block', ['p2']);
    state = decide(state, 'p2', 'attack', ['p4']);
    const forged: any = clone(resolve(state).state);
    forged.undoStack = [];
    forged.redoStack = [];
    expect(validateGameState(forged).valid).toBe(true);
    expect(forged.intents[1].decision).toBeUndefined();
    forged.phaseResolution.effects[1].status = 'no-op';
    forged.phaseResolution.effects[1].explanationKey = 'engine.explicit_pass';
    delete forged.phaseResolution.effects[1].preventedByEffectId;
    const validation = validateGameState(forged);
    expect(validation.valid).toBe(false);
    expect(validation.issues.some((issue) => issue.code === 'RESOLUTION_PASS_DECISION')).toBe(true);
  });

  it.each(['ability', 'primitive'] as const)(
    'rejects moving a later shield before an earlier %s effect',
    (order) => {
      let state =
        order === 'ability'
          ? guarded([
              kill('attack'),
              { id: 'shield', effects: [protection()], targets: { recheck: 'submission' } },
            ])
          : guarded(
              [
                {
                  id: 'attackThenShield',
                  effects: [{ kind: 'eliminate', target: 'selected' }, protection()],
                  targets: { recheck: 'submission' },
                },
              ],
              { count: 4 },
            );
      state = decide(state, 'p1', order === 'ability' ? 'attack' : 'attackThenShield', ['p4']);
      if (order === 'ability') state = decide(state, 'p2', 'shield', ['p4']);
      const forged: any = clone(resolve(state).state);
      forged.undoStack = [];
      forged.redoStack = [];
      expect(validateGameState(forged).valid).toBe(true);
      const [attack, shield] = forged.phaseResolution.effects;
      attack.status = 'blocked';
      attack.effectiveTargets = [];
      attack.afterValue = 'alive';
      attack.explanationKey = 'engine.effect_protected';
      attack.preventedByEffectId = shield.id;
      forged.phaseResolution.effects = [shield, attack];
      forged.players.find((player: any) => player.id === 'p4').status = 'alive';
      const validation = validateGameState(forged);
      expect(validation.valid).toBe(false);
      expect(validation.issues.some((issue) => issue.code === 'RESOLUTION_EFFECT_ORDER')).toBe(true);
    },
  );

  it('rejects omitting the blocked acting intent from a complete trace', () => {
    let state = guarded([{ id: 'block', effects: [block()] }, inspect]);
    state = decide(state, 'p1', 'block', ['p2']);
    state = decide(state, 'p2', 'inspect', ['p4']);
    const forged: any = clone(resolve(state).state);
    forged.undoStack = [];
    forged.redoStack = [];
    forged.phaseResolution.effects.pop();
    expect(validateGameState(forged).issues.some((issue) => issue.code === 'RESOLUTION_EFFECT_ORDER')).toBe(
      true,
    );
  });

  it('permits a creator revived before its guard executes in the declared order', () => {
    let state = guarded([
      kill('early'),
      {
        id: 'reviveCreator',
        effects: [{ kind: 'revive', target: 'selected' }],
        targets: { statuses: ['eliminated'], recheck: 'resolution' },
      },
      { id: 'shield', effects: [protection()] },
      kill('late'),
    ]);
    state = decide(state, 'p1', 'early', ['p3']);
    state = decide(state, 'p2', 'reviveCreator', ['p3']);
    state = decide(state, 'p3', 'shield', ['p6']);
    state = decide(state, 'p4', 'late', ['p6']);
    const resolved = resolve(state);
    expect(resolved.state.phaseResolution!.effects.map((effect) => effect.status)).toEqual([
      'applied',
      'applied',
      'applied',
      'blocked',
    ]);
    expect(resolved.state.players.find((player) => player.id === 'p6')!.status).toBe('alive');
    expect(replayGame(state, [resolved.event])).toEqual({ valid: true, state: resolved.state });
  });

  it.each(['protect', 'block'] as const)('requires an explicit capability declaration for %s', (kind) => {
    let state = dslGame([
      { id: 'guard', effects: [kind === 'protect' ? protection() : block()] },
      kill('attack'),
    ]);
    expect(validateScenario(state.scenario)).toMatchObject({ valid: true, executable: false });
    expect(
      validateScenario(state.scenario).issues.some((issue) => issue.code === 'MECHANIC_CAPABILITY_REQUIRED'),
    ).toBe(true);
    state = decide(state, 'p1', 'guard', [kind === 'protect' ? 'p4' : 'p2']);
    state = decide(state, 'p2', 'attack', ['p4']);
    const before = clone(state);
    expect(executeCommand(state, envelope(state, { type: 'resolve-phase' }))).toMatchObject({
      status: 'needs-ruling',
    });
    expect(state).toEqual(before);
  });

  it.each(['missing', 'foreign'] as const)(
    'rejects a %s block proof without relying on undo checkpoints',
    (kind) => {
      let state = guarded([{ id: 'block', effects: [block()] }, inspect]);
      state = decide(state, 'p1', 'block', ['p2']);
      state = decide(state, 'p2', 'inspect', ['p4']);
      const clean: any = clone(resolve(state).state);
      clean.undoStack = [];
      clean.redoStack = [];
      expect(validateGameState(clean).valid).toBe(true);
      if (kind === 'missing') delete clean.phaseResolution.effects[1].preventedByEffectId;
      else clean.phaseResolution.effects[1].preventedByEffectId = clean.phaseResolution.effects[1].id;
      expect(validateGameState(clean).issues.some((issue) => issue.code === 'RESOLUTION_GUARD_PROOF')).toBe(
        true,
      );
    },
  );

  it('abandons all installed guards and success charges when the effect budget is exhausted', () => {
    let state = guarded(
      [
        {
          id: 'shield',
          effects: Array.from({ length: 100 }, () => protection()),
          targets: { min: 21, max: 21 },
        },
        kill('attack'),
      ],
      { count: 24 },
    );
    state = decide(
      state,
      'p1',
      'shield',
      Array.from({ length: 21 }, (_, index) => `p${index + 3}`),
    );
    state = decide(state, 'p2', 'attack', ['p24']);
    const before = clone(state);
    const result = executeCommand(state, envelope(state, { type: 'resolve-phase' }));
    expect(result).toMatchObject({ status: 'needs-ruling', issues: [{ code: 'RESOLUTION_EFFECT_LIMIT' }] });
    expect(result).not.toHaveProperty('nextState');
    expect(state).toEqual(before);
    expect(uses(state, 'p1', 'shield')).toBe(0);
  });

  it.each([
    'unknown ability',
    'empty scope',
    'missing scope',
    'unsupported protected kind',
    'missing duration',
    'missing stacking',
  ] as const)('rejects %s rather than inventing semantics', (kind) => {
    const scenario: any = clone(
      guarded([
        { id: 'shield', effects: [protection()] },
        { id: 'block', effects: [block()] },
      ]).scenario,
    );
    const shield = scenario.roles[0].abilities[0].effects[0];
    const blocker = scenario.roles[1].abilities[0].effects[0];
    if (kind === 'unknown ability') blocker.abilityIds = ['missing'];
    if (kind === 'empty scope') blocker.abilityIds = [];
    if (kind === 'missing scope') delete blocker.abilityIds;
    if (kind === 'unsupported protected kind') shield.against = ['block'];
    if (kind === 'missing duration') delete shield.duration;
    if (kind === 'missing stacking') delete shield.stacking;
    expect(validateScenario(scenario).valid).toBe(false);
  });

  it('refuses simultaneous guards without committing any calculated effect or consumption', () => {
    let state = guarded([{ id: 'shield', effects: [protection()] }, kill('attack')], {
      configure: (scenario) => ({
        ...scenario,
        phases: scenario.phases.map((phase) => ({ ...phase, resolution: 'simultaneous' })),
      }),
    });
    state = decide(state, 'p1', 'shield', ['p4']);
    state = decide(state, 'p2', 'attack', ['p4']);
    const before = clone(state);
    expect(executeCommand(state, envelope(state, { type: 'resolve-phase' }))).toMatchObject({
      status: 'needs-ruling',
    });
    expect(state).toEqual(before);
  });
});

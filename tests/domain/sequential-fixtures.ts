import { createGame } from '../../src/domain';
import type {
  AbilityDefinition,
  EffectDefinition,
  GameState,
  RoleDefinition,
  ScenarioDefinition,
} from '../../src/domain';
import { createInput, run, syntheticScenario } from './fixtures';

export interface AbilitySpec {
  id: string;
  effects: readonly EffectDefinition[];
  consumeOn?: AbilityDefinition['consumeOn'];
  maxUses?: number | null;
  targets?: Partial<AbilityDefinition['targets']>;
}

/** Each role/mechanic is synthetic DSL test data, not an official Mafia/Werewolf rule. */
export function dslGame(
  specs: readonly AbilitySpec[],
  options: {
    count?: number;
    allocation?: readonly string[];
    configure?: (scenario: ScenarioDefinition) => ScenarioDefinition;
  } = {},
): GameState {
  const base = syntheticScenario();
  const roles: RoleDefinition[] = specs.map((spec) => ({
    id: `role-${spec.id}`,
    name: { fa: `نقش ساختگی ${spec.id}`, en: `SECRET_DSL_${spec.id}` },
    description: { fa: 'فقط قرارداد آزمون', en: 'Synthetic interpreter fixture only' },
    teamId: 'town',
    iconId: 'fixture',
    minCopies: 0,
    maxCopies: null,
    requiresRoleIds: [],
    excludesRoleIds: [],
    ruleRefs: [],
    abilities: [
      {
        id: spec.id,
        name: { fa: spec.id, en: spec.id },
        description: { fa: 'اکشن ساختگی', en: 'Synthetic action' },
        phaseIds: ['night'],
        targets: {
          min: 1,
          max: 1,
          unique: true,
          self: 'forbidden',
          statuses: ['alive'],
          teams: null,
          repeat: 'allowed',
          recheck: 'both',
          ruleRefs: [],
          ...spec.targets,
        },
        maxUses: spec.maxUses === undefined ? null : spec.maxUses,
        consumeOn: spec.consumeOn ?? 'success',
        effects: spec.effects,
        ruleRefs: [],
      },
    ],
  }));
  roles.push({
    ...base.roles[1]!,
    id: 'idle',
    name: { fa: 'نقش بدون اکشن', en: 'SECRET_IDLE' },
    abilities: [],
  });
  let scenario: ScenarioDefinition = {
    ...base,
    id: 'synthetic-dsl',
    familyId: 'synthetic-dsl',
    name: { fa: 'قواعد آزمون ترتیبی', en: 'Synthetic sequential DSL' },
    requiredCapabilities: ['manual-ruling.v1', 'target-validation.v1', 'sequential-resolution.v1'],
    execution: 'assisted',
    roles,
    presets: [],
    phases: base.phases.map((phase) => ({
      ...phase,
      resolution: 'sequential',
      wakeOrder: phase.id === 'night' ? specs.map((spec) => `role-${spec.id}`) : [],
      collectionOrder: phase.id === 'night' ? specs.map((spec) => spec.id) : [],
      effectOrder: phase.id === 'night' ? specs.map((spec) => spec.id) : [],
    })),
  };
  if (options.configure) scenario = options.configure(scenario);
  const created = createGame({ ...createInput(options.count ?? specs.length + 2), scenario });
  if (created.status !== 'accepted') throw new Error(JSON.stringify(created));
  let state = created.nextState;
  state = run(state, {
    type: 'set-allocation',
    method: 'manual',
    allocation: state.players.map((player, index) => ({
      playerId: player.id,
      roleId: options.allocation?.[index] ?? (index < specs.length ? `role-${specs[index]!.id}` : 'idle'),
    })),
  }).state;
  return run(state, { type: 'start-game' }).state;
}

export function decide(
  state: GameState,
  actorPlayerId: string,
  abilityId: string,
  targets: readonly string[],
  decision?: 'act' | 'pass',
): GameState {
  const at = new Date(Date.parse(state.updatedAt) + 1_000).toISOString();
  return run(
    state,
    {
      type: 'record-intent',
      intent: {
        id: `intent:${state.phase!.number}:${actorPlayerId}:${abilityId}`,
        phaseInstanceId: state.phase!.id,
        actorPlayerId,
        abilityId,
        declaredTargets: targets,
        submittedAt: at,
        ruleRefs: [],
        ...(decision ? { decision } : {}),
      },
    },
    at,
  ).state;
}

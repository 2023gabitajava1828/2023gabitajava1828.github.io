import { createGame, executeCommand } from '../../src/domain';
import type {
  CommandEnvelope,
  CreateGameInput,
  GameCommand,
  GameEvent,
  GameState,
  ScenarioDefinition,
} from '../../src/domain';

/** Deliberately synthetic mechanics. These fixtures are not rules of any published scenario. */
export function syntheticScenario(): ScenarioDefinition {
  const target = {
    min: 1,
    max: 1,
    unique: true,
    self: 'forbidden',
    statuses: ['alive'],
    teams: null,
    repeat: 'not-consecutive',
    recheck: 'both',
    ruleRefs: [],
  } as const;
  return {
    schemaVersion: 1,
    engineContract: '1.0.0',
    id: 'fixture',
    familyId: 'fixture',
    version: '1.0.0',
    name: { fa: 'سناریوی آزمون ساختگی', en: 'Synthetic test rules' },
    description: { fa: 'فقط داده آزمون', en: 'Not a published scenario' },
    requiredCapabilities: ['manual-ruling.v1', 'target-validation.v1'],
    execution: 'manual',
    teams: [
      { id: 'town', name: { fa: 'تیم الف', en: 'Team A' }, symbol: 'circle' },
      { id: 'opposition', name: { fa: 'تیم ب', en: 'Team B' }, symbol: 'triangle' },
      { id: 'independent', name: { fa: 'تیم ج', en: 'Team C' }, symbol: 'square' },
    ],
    roles: [
      {
        id: 'observer',
        name: { fa: 'نقش آزمایشی', en: 'SECRET_OBSERVER_ROLE' },
        description: { fa: 'نقش آزمایشی', en: 'SECRET_OBSERVER_DESCRIPTION' },
        teamId: 'town',
        iconId: 'observer',
        minCopies: 0,
        maxCopies: null,
        requiresRoleIds: [],
        excludesRoleIds: [],
        ruleRefs: [],
        abilities: [
          {
            id: 'inspect',
            name: { fa: 'اکشن', en: 'SECRET_INSPECT' },
            description: { fa: 'بررسی دستی', en: 'Manual fixture observation' },
            phaseIds: ['night'],
            targets: target,
            maxUses: 1,
            consumeOn: 'submission',
            effects: [
              { kind: 'manual', instruction: { fa: 'تصمیم گرداننده', en: 'Moderator decision required' } },
            ],
            ruleRefs: [],
          },
        ],
      },
      {
        id: 'ordinary',
        name: { fa: 'نقش عادی', en: 'SECRET_ORDINARY_ROLE' },
        description: { fa: 'آزمایش', en: 'SECRET_ORDINARY_DESCRIPTION' },
        teamId: 'town',
        iconId: 'ordinary',
        minCopies: 0,
        maxCopies: null,
        requiresRoleIds: [],
        excludesRoleIds: [],
        abilities: [],
        ruleRefs: [],
      },
      {
        id: 'opponent',
        name: { fa: 'نقش مقابل', en: 'SECRET_OPPONENT_ROLE' },
        description: { fa: 'آزمایش', en: 'SECRET_OPPONENT_DESCRIPTION' },
        teamId: 'opposition',
        iconId: 'opponent',
        minCopies: 0,
        maxCopies: null,
        requiresRoleIds: [],
        excludesRoleIds: [],
        abilities: [],
        ruleRefs: [],
      },
    ],
    phases: [
      {
        id: 'night',
        name: { fa: 'شب', en: 'Night' },
        kind: 'night',
        wakeOrder: ['observer'],
        collectionOrder: ['inspect'],
        resolution: 'manual',
        effectOrder: ['inspect'],
        transitions: [{ to: 'day', when: { op: 'literal', value: true }, ruleRefs: [] }],
        requiresAnnouncement: true,
      },
      {
        id: 'day',
        name: { fa: 'روز', en: 'Day' },
        kind: 'day',
        wakeOrder: [],
        collectionOrder: [],
        resolution: 'manual',
        effectOrder: [],
        transitions: [{ to: 'night', when: { op: 'literal', value: true }, ruleRefs: [] }],
        requiresAnnouncement: false,
      },
    ],
    initialPhaseId: 'night',
    presets: [
      {
        id: 'four',
        name: { fa: 'چهار نفر', en: 'Four' },
        playerCount: 4,
        roles: [
          { roleId: 'observer', count: 1 },
          { roleId: 'ordinary', count: 2 },
          { roleId: 'opponent', count: 1 },
        ],
      },
    ],
    winRules: [],
    provenance: { kind: 'user', sources: [], unresolved: [], declaredRulesStatus: 'custom' },
  };
}

export function createInput(count = 4): CreateGameInput {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Fixture player ${index + 1}`,
  }));
  return {
    id: 'game-fixture',
    commandId: 'create-fixture',
    at: '2026-11-23T10:00:00.000Z',
    name: 'Synthetic session',
    scenario: syntheticScenario(),
    mode: 'custom',
    presetId: null,
    players,
    seats: players.map((player, index) => ({ number: index + 1, playerId: player.id })),
  };
}

export function makeGame(count = 4): GameState {
  const created = createGame(createInput(count));
  if (created.status !== 'accepted') throw new Error(JSON.stringify(created));
  return created.nextState;
}

export function envelope(state: GameState, command: GameCommand, suffix = '', at?: string): CommandEnvelope {
  return {
    gameId: state.id,
    commandId: `command-${state.revision + 1}${suffix}`,
    expectedRevision: state.revision,
    at: at ?? new Date(Date.parse(state.updatedAt) + 1_000).toISOString(),
    actor: { kind: 'moderator' },
    command,
  };
}

export function run(
  state: GameState,
  command: GameCommand,
  at?: string,
): { state: GameState; event: GameEvent } {
  const result = executeCommand(state, envelope(state, command, '', at));
  if (result.status !== 'accepted') throw new Error(JSON.stringify(result));
  return { state: result.nextState, event: result.events[0]! };
}

export function assigned(count = 4): GameState {
  const state = makeGame(count);
  return run(state, {
    type: 'set-allocation',
    method: 'manual',
    allocation: state.players.map((player, index) => ({
      playerId: player.id,
      roleId: index === 0 ? 'observer' : index === count - 1 ? 'opponent' : 'ordinary',
    })),
  }).state;
}

export function started(count = 4): GameState {
  return run(assigned(count), { type: 'start-game' }).state;
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

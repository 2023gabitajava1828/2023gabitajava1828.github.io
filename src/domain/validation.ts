import {
  checkCommand,
  checkCreate,
  checkEvent,
  checkGame,
  checkScenario,
  checkSetup,
} from './generated/validators.js';
import { cloneJson, issue, LIMITS, sameJson, validateJsonSafety, validTimestamp } from './safety';
import { historyCost, HISTORY_BUDGET_V1 } from './history';
import { votingPositionIssues } from './voting';
import type {
  AbilityDefinition,
  CommandEnvelope,
  CreateGameInput,
  EffectDefinition,
  EngineIssue,
  GameEvent,
  GameOutcome,
  GamePosition,
  GameState,
  Predicate,
  PhaseResolution,
  ScenarioDefinition,
  ScenarioValidationResult,
  SetupInput,
  ValidationResult,
} from './types';

/** Actual interpreter primitives, never a source/officialness badge. */
export const SUPPORTED_CAPABILITIES = Object.freeze([
  'setup.v1',
  'allocation.v1',
  'phase-graph.v1',
  'manual-ruling.v1',
  'target-validation.v1',
  'predicate.v1',
  'win-evaluation.v1',
  'vote-record.v1',
  'sequential-resolution.v1',
  'eliminate.v1',
  'revive.v1',
  'change-team.v1',
  'observe.v1',
  'explicit-pass.v1',
  'phase-resolved.v1',
  'phase-protection.v1',
  'phase-block.v1',
  'phase-voting.v1',
]);

type FixedCheck = typeof checkScenario;
const ok = (): ValidationResult => ({ valid: true, issues: [] });
const done = (issues: EngineIssue[]): ValidationResult => ({
  valid: !issues.some((entry) => entry.severity === 'error'),
  issues,
});

export function fixedValidation(
  input: unknown,
  check: FixedCheck,
  stringLimit = LIMITS.jsonStringUnits,
): ValidationResult {
  const safety = validateJsonSafety(input, stringLimit);
  if (!safety.valid) return safety;
  if (check(input)) return ok();
  const error = check.errors?.[0];
  const path =
    error?.instancePath
      .split('/')
      .slice(1)
      .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~')) ?? [];
  return {
    valid: false,
    issues: [{ ...issue('SCHEMA_INVALID', path), params: { keyword: error?.keyword ?? 'unknown' } }],
  };
}

function duplicates(values: readonly (string | number)[]): boolean {
  return new Set(values).size !== values.length;
}
function checkUnique(
  values: readonly (string | number)[],
  path: readonly (string | number)[],
  issues: EngineIssue[],
): void {
  if (duplicates(values)) issues.push(issue('DUPLICATE_ID', path));
}
function reference(
  value: string,
  ids: ReadonlySet<string>,
  path: readonly (string | number)[],
  issues: EngineIssue[],
): void {
  if (!ids.has(value)) issues.push(issue('UNKNOWN_REFERENCE', path));
}

function validatePredicate(
  predicate: Predicate,
  teams: ReadonlySet<string>,
  players: ReadonlySet<string> | null,
  path: readonly (string | number)[],
  issues: EngineIssue[],
): void {
  let nodes = 0;
  const walk = (node: Predicate, depth: number): void => {
    nodes += 1;
    if (depth > LIMITS.predicateDepth || nodes > LIMITS.predicateNodes) {
      if (nodes <= LIMITS.predicateNodes + 1) issues.push(issue('PREDICATE_LIMIT', path));
      return;
    }
    switch (node.op) {
      case 'literal':
      case 'phase-resolved':
        break;
      case 'all':
      case 'any':
        node.args.forEach((child) => walk(child, depth + 1));
        break;
      case 'not':
        walk(node.arg, depth + 1);
        break;
      case 'count-players':
        if (node.teamId !== null) reference(node.teamId, teams, path, issues);
        break;
      case 'compare-team-counts':
        reference(node.leftTeamId, teams, path, issues);
        reference(node.rightTeamId, teams, path, issues);
        break;
      case 'player-team':
        reference(node.teamId, teams, path, issues);
        if (players) reference(node.playerId, players, path, issues);
        break;
      case 'player-status':
        if (players) reference(node.playerId, players, path, issues);
        break;
    }
  };
  walk(predicate, 0);
}

function validateComposition(
  scenario: ScenarioDefinition,
  counts: ReadonlyMap<string, number>,
  path: readonly (string | number)[],
  issues: EngineIssue[],
): void {
  for (const role of scenario.roles) {
    const count = counts.get(role.id) ?? 0;
    if (count < role.minCopies || (role.maxCopies !== null && count > role.maxCopies))
      issues.push(issue('ROLE_COPY_LIMIT', [...path, role.id]));
    if (count > 0) {
      if (role.requiresRoleIds.some((id) => (counts.get(id) ?? 0) === 0))
        issues.push(issue('ROLE_DEPENDENCY', [...path, role.id]));
      if (role.excludesRoleIds.some((id) => (counts.get(id) ?? 0) > 0))
        issues.push(issue('ROLE_CONFLICT', [...path, role.id]));
    }
  }
}

export function validateScenario(input: unknown): ScenarioValidationResult {
  const shape = fixedValidation(input, checkScenario, LIMITS.scenarioStringUnits);
  if (!shape.valid)
    return { ...shape, executable: false, supportedCapabilities: [], unsupportedCapabilities: [] };
  const scenario = input as ScenarioDefinition;
  const issues: EngineIssue[] = [];
  const teams = new Set(scenario.teams.map((team) => team.id));
  const roles = new Set(scenario.roles.map((role) => role.id));
  const phases = new Set(scenario.phases.map((phase) => phase.id));
  const abilities = scenario.roles.flatMap((role) => role.abilities);
  const abilityIds = new Set(abilities.map((ability) => ability.id));
  checkUnique([...scenario.teams.map((team) => team.id)], ['teams'], issues);
  checkUnique(
    scenario.roles.map((role) => role.id),
    ['roles'],
    issues,
  );
  checkUnique(
    scenario.phases.map((phase) => phase.id),
    ['phases'],
    issues,
  );
  checkUnique(
    abilities.map((ability) => ability.id),
    ['abilities'],
    issues,
  );
  checkUnique(
    scenario.presets.map((preset) => preset.id),
    ['presets'],
    issues,
  );
  checkUnique(
    scenario.winRules.map((rule) => rule.id),
    ['winRules'],
    issues,
  );
  checkUnique(
    scenario.provenance.sources.map((source) => source.id),
    ['provenance', 'sources'],
    issues,
  );
  reference(scenario.initialPhaseId, phases, ['initialPhaseId'], issues);
  for (const [index, role] of scenario.roles.entries()) {
    const path = ['roles', index];
    reference(role.teamId, teams, [...path, 'teamId'], issues);
    if (role.maxCopies !== null && role.minCopies > role.maxCopies)
      issues.push(issue('ROLE_COPY_RANGE', path));
    checkUnique(role.requiresRoleIds, [...path, 'requiresRoleIds'], issues);
    checkUnique(role.excludesRoleIds, [...path, 'excludesRoleIds'], issues);
    for (const id of [...role.requiresRoleIds, ...role.excludesRoleIds]) reference(id, roles, path, issues);
    if (
      role.excludesRoleIds.includes(role.id) ||
      role.requiresRoleIds.some((id) => role.excludesRoleIds.includes(id))
    )
      issues.push(issue('CONTRADICTORY_ROLE_REQUIREMENTS', path));
    for (const [abilityIndex, ability] of role.abilities.entries()) {
      const abilityPath = [...path, 'abilities', abilityIndex];
      for (const id of ability.phaseIds) reference(id, phases, [...abilityPath, 'phaseIds'], issues);
      checkUnique(ability.phaseIds, [...abilityPath, 'phaseIds'], issues);
      checkUnique(ability.targets.statuses, [...abilityPath, 'targets', 'statuses'], issues);
      if (ability.targets.teams) {
        checkUnique(ability.targets.teams, [...abilityPath, 'targets', 'teams'], issues);
        for (const id of ability.targets.teams) reference(id, teams, abilityPath, issues);
      }
      if (
        ability.targets.min > ability.targets.max ||
        (ability.targets.self === 'only' && ability.targets.max > 1)
      )
        issues.push(issue('TARGET_RANGE', abilityPath));
      for (const effect of ability.effects) {
        if (effect.kind === 'change-team') reference(effect.teamId, teams, abilityPath, issues);
        if (effect.kind === 'block' && effect.abilityIds)
          for (const id of effect.abilityIds) reference(id, abilityIds, abilityPath, issues);
      }
    }
  }
  for (const [index, phase] of scenario.phases.entries()) {
    const path = ['phases', index];
    for (const roleId of phase.wakeOrder) reference(roleId, roles, [...path, 'wakeOrder'], issues);
    for (const abilityId of [...phase.collectionOrder, ...phase.effectOrder])
      reference(abilityId, abilityIds, path, issues);
    for (const abilityId of [...phase.collectionOrder, ...phase.effectOrder]) {
      const ability = abilities.find((entry) => entry.id === abilityId);
      if (ability && !ability.phaseIds.includes(phase.id))
        issues.push(issue('ABILITY_ORDER_PHASE_MISMATCH', path, 'warning'));
    }
    checkUnique(phase.wakeOrder, [...path, 'wakeOrder'], issues);
    checkUnique(phase.collectionOrder, [...path, 'collectionOrder'], issues);
    checkUnique(phase.effectOrder, [...path, 'effectOrder'], issues);
    for (const transition of phase.transitions) {
      reference(transition.to, phases, path, issues);
      validatePredicate(transition.when, teams, null, path, issues);
    }
    if (phase.voting) {
      checkUnique(
        phase.voting.stages.map((stage) => stage.id),
        [...path, 'voting', 'stages'],
        issues,
      );
      for (const [stageIndex, stage] of phase.voting.stages.entries()) {
        const stagePath = [...path, 'voting', 'stages', stageIndex];
        if (
          (stageIndex === 0 && stage.candidateSource !== 'explicit') ||
          (stageIndex < phase.voting.stages.length - 1 && stage.resultEffect !== 'none')
        )
          issues.push(issue('VOTE_STAGE_POLICY', stagePath));
        for (const selector of [stage.voters, stage.candidates]) {
          for (const id of selector.teamIds ?? []) reference(id, teams, stagePath, issues);
          for (const id of selector.roleIds ?? []) reference(id, roles, stagePath, issues);
        }
      }
      if (!scenario.requiredCapabilities.includes('phase-voting.v1'))
        issues.push({
          ...issue('MECHANIC_CAPABILITY_REQUIRED', [...path, 'voting'], 'warning'),
          params: { capability: 'phase-voting.v1' },
        });
    }
  }
  for (const [index, preset] of scenario.presets.entries()) {
    const path = ['presets', index];
    checkUnique(
      preset.roles.map((role) => role.roleId),
      path,
      issues,
    );
    for (const entry of preset.roles) reference(entry.roleId, roles, path, issues);
    if (preset.roles.reduce((total, entry) => total + entry.count, 0) !== preset.playerCount)
      issues.push(issue('PRESET_SIZE_MISMATCH', path));
    validateComposition(
      scenario,
      new Map(preset.roles.map((entry) => [entry.roleId, entry.count])),
      path,
      issues,
    );
  }
  for (const [index, rule] of scenario.winRules.entries()) {
    const path = ['winRules', index];
    for (const id of rule.winnerTeamIds) reference(id, teams, path, issues);
    checkUnique(rule.winnerTeamIds, [...path, 'winnerTeamIds'], issues);
    validatePredicate(rule.when, teams, null, path, issues);
  }
  for (const [index, source] of scenario.provenance.sources.entries()) {
    if (source.accessedAt !== null && !validTimestamp(source.accessedAt))
      issues.push(issue('INVALID_TIMESTAMP', ['provenance', 'sources', index, 'accessedAt']));
  }
  const supported = scenario.requiredCapabilities.filter((capability) =>
    SUPPORTED_CAPABILITIES.includes(capability),
  );
  const unsupported = scenario.requiredCapabilities.filter(
    (capability) => !SUPPORTED_CAPABILITIES.includes(capability),
  );
  if (unsupported.length) issues.push(issue('UNSUPPORTED_CAPABILITY', ['requiredCapabilities'], 'warning'));
  if (scenario.provenance.unresolved.length)
    issues.push(issue('UNRESOLVED_RULES', ['provenance', 'unresolved'], 'warning'));
  const completeSequentialOrder = scenario.phases.every((phase) => {
    const expected = abilities
      .filter((ability) => ability.phaseIds.includes(phase.id))
      .map((ability) => ability.id)
      .sort();
    if (phase.voting)
      return (
        phase.resolution === 'manual' &&
        expected.length === 0 &&
        scenario.requiredCapabilities.includes('phase-voting.v1')
      );
    return phase.resolution === 'sequential' && sameJson(expected, [...phase.effectOrder].sort());
  });
  const supportedEffects = abilities.every(
    (ability) =>
      ability.consumeOn !== 'manual' && ability.effects.every((effect) => effect.kind !== 'manual'),
  );
  const missingGuardCapabilities = (
    [
      ['protect', 'phase-protection.v1'],
      ['block', 'phase-block.v1'],
    ] as const
  ).filter(
    ([kind, capability]) =>
      abilities.some((ability) => ability.effects.some((effect) => effect.kind === kind)) &&
      !scenario.requiredCapabilities.includes(capability),
  );
  for (const [, capability] of missingGuardCapabilities)
    issues.push({
      ...issue('MECHANIC_CAPABILITY_REQUIRED', ['requiredCapabilities'], 'warning'),
      params: { capability },
    });
  const executable =
    scenario.execution !== 'manual' &&
    unsupported.length === 0 &&
    scenario.provenance.unresolved.length === 0 &&
    completeSequentialOrder &&
    supportedEffects &&
    missingGuardCapabilities.length === 0;
  if (
    scenario.execution !== 'manual' &&
    !executable &&
    unsupported.length === 0 &&
    scenario.provenance.unresolved.length === 0
  )
    issues.push(issue('INCOMPLETE_AUTOMATION_CONTRACT', undefined, 'warning'));
  const result = done(issues);
  return {
    ...result,
    ...(result.valid ? { scenario: cloneJson(scenario) } : {}),
    // Interpreter capability only. No source validation or named-scenario test badge is granted here.
    executable: result.valid && executable,
    supportedCapabilities: supported,
    unsupportedCapabilities: [...new Set(unsupported)],
  };
}

export function validateSetup(scenario: ScenarioDefinition, input: unknown): ValidationResult {
  const shape = fixedValidation(input, checkSetup);
  if (!shape.valid) return shape;
  const setup = input as SetupInput;
  const issues: EngineIssue[] = [];
  const players = new Set(setup.players.map((player) => player.id));
  const roles = new Set(scenario.roles.map((role) => role.id));
  checkUnique(
    setup.players.map((player) => player.id),
    ['players'],
    issues,
  );
  checkUnique(
    setup.seats.map((seat) => seat.number),
    ['seats'],
    issues,
  );
  checkUnique(
    setup.seats.map((seat) => seat.playerId),
    ['seats'],
    issues,
  );
  for (const [index, player] of setup.players.entries())
    if (!player.name.trim()) issues.push(issue('EMPTY_NAME', ['players', index, 'name']));
  if (setup.seats.length !== setup.players.length) issues.push(issue('SEAT_COUNT', ['seats']));
  for (const seat of setup.seats) reference(seat.playerId, players, ['seats'], issues);
  const preset = scenario.presets.find((entry) => entry.id === setup.presetId);
  if (setup.presetId !== null && !preset) issues.push(issue('UNKNOWN_PRESET', ['presetId']));
  if (setup.mode === 'standard' && !preset) issues.push(issue('STANDARD_REQUIRES_PRESET', ['presetId']));
  if (setup.mode === 'standard' && preset && setup.players.length !== preset.playerCount)
    issues.push(issue('PRESET_SIZE_MISMATCH', ['players']));
  if (setup.allocation.length > 0) {
    checkUnique(
      setup.allocation.map((entry) => entry.playerId),
      ['allocation'],
      issues,
    );
    if (setup.allocation.length !== setup.players.length)
      issues.push(issue('ALLOCATION_SIZE', ['allocation']));
    const counts = new Map<string, number>();
    for (const entry of setup.allocation) {
      reference(entry.playerId, players, ['allocation'], issues);
      reference(entry.roleId, roles, ['allocation'], issues);
      counts.set(entry.roleId, (counts.get(entry.roleId) ?? 0) + 1);
    }
    validateComposition(scenario, counts, ['allocation'], issues);
    if (
      setup.mode === 'standard' &&
      preset &&
      !sameJson(
        [...counts].sort(),
        preset.roles
          .filter((entry) => entry.count > 0)
          .map((entry) => [entry.roleId, entry.count])
          .sort(),
      )
    )
      issues.push(issue('PRESET_COMPOSITION_MISMATCH', ['allocation']));
  }
  return done(issues);
}

export function validateOutcome(
  outcome: GameOutcome,
  playerIds: ReadonlySet<string>,
  teamIds: ReadonlySet<string>,
): ValidationResult {
  const issues: EngineIssue[] = [];
  for (const id of outcome.winnerTeamIds) reference(id, teamIds, ['outcome', 'winnerTeamIds'], issues);
  for (const id of outcome.winnerPlayerIds) reference(id, playerIds, ['outcome', 'winnerPlayerIds'], issues);
  checkUnique(outcome.winnerTeamIds, ['outcome', 'winnerTeamIds'], issues);
  checkUnique(outcome.winnerPlayerIds, ['outcome', 'winnerPlayerIds'], issues);
  if (!outcome.reason.trim()) issues.push(issue('REASON_REQUIRED', ['outcome', 'reason']));
  if (outcome.kind === 'winners' && outcome.winnerTeamIds.length + outcome.winnerPlayerIds.length === 0)
    issues.push(issue('WINNER_REQUIRED', ['outcome']));
  if (outcome.kind !== 'winners' && outcome.winnerTeamIds.length + outcome.winnerPlayerIds.length > 0)
    issues.push(issue('NONWINNER_OUTCOME', ['outcome']));
  return done(issues);
}

function guardTraceIssues(
  result: PhaseResolution,
  position: GamePosition,
  scenario: ScenarioDefinition,
): EngineIssue[] {
  const issues: EngineIssue[] = [];
  const abilities = new Map(
    scenario.roles.flatMap((role) => role.abilities).map((ability) => [ability.id, ability]),
  );
  const intents = new Map(position.intents.map((intent) => [intent.id, intent]));
  const intentsByAbility = new Map<string, GamePosition['intents'][number][]>();
  for (const intent of position.intents) {
    const group = intentsByAbility.get(intent.abilityId) ?? [];
    group.push(intent);
    intentsByAbility.set(intent.abilityId, group);
  }
  const blocks = new Map<string, Map<string, string>>();
  type Shield = { id: string; definition: Extract<EffectDefinition, { kind: 'protect' }>; spent: boolean };
  const protections = new Map<string, Shield[]>();
  const startedIntents = new Set<string>();
  const fail = (code: string) => issues.push(issue(code, ['phaseResolution', 'effects']));
  const actualOrder: string[] = [];
  const recordsByIntent = new Map<string, PhaseResolution['effects'][number][]>();
  for (const effect of result.effects) {
    if (actualOrder.at(-1) !== effect.intentId) actualOrder.push(effect.intentId);
    const records = recordsByIntent.get(effect.intentId) ?? [];
    records.push(effect);
    recordsByIntent.set(effect.intentId, records);
  }
  const phase = scenario.phases.find((entry) => entry.id === position.phase?.phaseId);
  const expectedOrder: string[] = [];
  for (const abilityId of phase?.effectOrder ?? []) {
    const group = intentsByAbility.get(abilityId) ?? [];
    const passes = group
      .filter((intent) => intent.decision === 'pass')
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const actions = group.filter((intent) => intent.decision !== 'pass');
    if (actions.length > 1) fail('RESOLUTION_EFFECT_ORDER');
    expectedOrder.push(...passes.map((intent) => intent.id), ...actions.map((intent) => intent.id));
  }
  if (expectedOrder.length !== position.intents.length || !sameJson(actualOrder, expectedOrder))
    fail('RESOLUTION_EFFECT_ORDER');
  let expectedEffectCount = 0;
  for (const intent of position.intents) {
    const records = recordsByIntent.get(intent.id) ?? [];
    const ability = abilities.get(intent.abilityId);
    if (intent.decision === 'pass') {
      if (
        records.length !== 1 ||
        records[0]!.effectKind !== 'intent' ||
        records[0]!.status !== 'no-op' ||
        records[0]!.explanationKey !== 'engine.explicit_pass'
      )
        fail('RESOLUTION_PASS_DECISION');
    } else if (records[0]?.effectKind === 'intent') {
      if (records.length !== 1 || records[0]!.explanationKey === 'engine.explicit_pass')
        fail('RESOLUTION_PASS_DECISION');
      if (
        records[0]!.status === 'no-op' &&
        (records[0]!.explanationKey !== 'engine.no_effect_targets' ||
          ability?.effects.some(
            (definition) =>
              definition.kind !== 'manual' &&
              (definition.target === 'actor' || intent.declaredTargets.length > 0),
          ))
      )
        fail('RESOLUTION_INTENT_SHAPE');
    } else {
      const expected: [number, string][] = [];
      for (const [effectIndex, definition] of ability?.effects.entries() ?? []) {
        if (definition.kind === 'manual') continue;
        for (const targetId of definition.target === 'actor'
          ? [intent.actorPlayerId]
          : intent.declaredTargets) {
          expectedEffectCount += 1;
          if (expectedEffectCount > LIMITS.resolvedEffects) {
            fail('RESOLUTION_EFFECT_ORDER');
            return issues;
          }
          expected.push([effectIndex, targetId]);
        }
      }
      if (
        !sameJson(
          records.map((effect) => [effect.effectIndex, effect.targetId]),
          expected,
        )
      )
        fail('RESOLUTION_EFFECT_ORDER');
    }
  }
  let steps = 0;
  for (const effect of result.effects) {
    steps += 1;
    const intent = intents.get(effect.intentId);
    const ability = intent ? abilities.get(intent.abilityId) : undefined;
    const definition = effect.effectIndex === null ? undefined : ability?.effects[effect.effectIndex];
    const blocker = intent ? blocks.get(intent.actorPlayerId)?.get(intent.abilityId) : undefined;
    if (effect.preventedByEffectId !== undefined && effect.status !== 'blocked')
      fail('RESOLUTION_GUARD_PROOF');
    if (effect.effectKind === 'intent') {
      if (
        blocker &&
        intent?.decision !== 'pass' &&
        effect.explanationKey !== 'engine.actor_cannot_act' &&
        effect.explanationKey !== 'engine.intent_blocked'
      )
        fail('RESOLUTION_GUARD_BYPASS');
      if (effect.preventedByEffectId !== undefined || effect.explanationKey === 'engine.intent_blocked') {
        if (
          effect.status !== 'blocked' ||
          !blocker ||
          effect.preventedByEffectId !== blocker ||
          effect.explanationKey !== 'engine.intent_blocked'
        )
          fail('RESOLUTION_GUARD_PROOF');
      }
      continue;
    }
    if (blocker && !startedIntents.has(effect.intentId)) fail('RESOLUTION_GUARD_BYPASS');
    startedIntents.add(effect.intentId);
    if (!definition || definition.kind !== effect.effectKind || effect.targetId === null) continue;
    if (definition.kind === 'protect') {
      if (!scenario.requiredCapabilities.includes('phase-protection.v1')) fail('RESOLUTION_CAPABILITY');
      if (effect.status === 'applied') {
        const queue = protections.get(effect.targetId) ?? [];
        queue.push({ id: effect.id, definition, spent: false });
        protections.set(effect.targetId, queue);
      }
      continue;
    }
    if (definition.kind === 'block') {
      if (!scenario.requiredCapabilities.includes('phase-block.v1')) fail('RESOLUTION_CAPABILITY');
      const coverage = blocks.get(effect.targetId) ?? new Map<string, string>();
      const scope = definition.abilityIds ?? [...abilities.keys()];
      steps += scope.length;
      if (steps > LIMITS.evaluationSteps) {
        fail('RESOLUTION_GUARD_BUDGET');
        return issues;
      }
      const uncovered = scope.filter((id) => !coverage.has(id));
      if ((effect.status === 'applied') !== uncovered.length > 0) fail('RESOLUTION_GUARD_SCOPE');
      if (effect.status === 'applied') {
        for (const id of uncovered) coverage.set(id, effect.id);
        blocks.set(effect.targetId, coverage);
      }
      continue;
    }
    let shield: Shield | undefined;
    for (const candidate of protections.get(effect.targetId) ?? []) {
      steps += 1;
      if (steps > LIMITS.evaluationSteps) {
        fail('RESOLUTION_GUARD_BUDGET');
        return issues;
      }
      if (!candidate.spent && candidate.definition.against.includes(definition.kind)) {
        shield = candidate;
        break;
      }
    }
    if (effect.status === 'blocked') {
      if (
        !shield ||
        effect.preventedByEffectId !== shield.id ||
        effect.explanationKey !== 'engine.effect_protected'
      )
        fail('RESOLUTION_GUARD_PROOF');
      if (shield?.definition.limit === 'one-effect') shield.spent = true;
    } else if (effect.preventedByEffectId !== undefined) fail('RESOLUTION_GUARD_PROOF');
    else if (effect.status === 'applied' && shield) fail('RESOLUTION_GUARD_BYPASS');
  }
  return issues;
}

function positionIssues(
  position: GamePosition,
  state: Pick<GameState, 'scenario' | 'mode' | 'presetId'>,
): EngineIssue[] {
  const issues: EngineIssue[] = [];
  const scenario = state.scenario;
  issues.push(...votingPositionIssues(position, scenario));
  const players = new Set(position.players.map((player) => player.id));
  const roles = new Map(scenario.roles.map((role) => [role.id, role]));
  const teams = new Set(scenario.teams.map((team) => team.id));
  const abilities = new Map(
    scenario.roles.flatMap((role) => role.abilities).map((ability) => [ability.id, ability]),
  );
  if (!position.name.trim()) issues.push(issue('EMPTY_NAME', ['name']));
  const effectiveLifecycle = position.lifecycle === 'archived' ? position.archivedFrom : position.lifecycle;
  if ((position.lifecycle === 'archived') !== (position.archivedFrom !== null))
    issues.push(issue('ARCHIVE_STATE', ['archivedFrom']));
  if (effectiveLifecycle === 'setup' ? position.phase !== null : position.phase === null)
    issues.push(issue('PHASE_LIFECYCLE', ['phase']));
  if (effectiveLifecycle === 'finished' ? position.outcome === null : position.outcome !== null)
    issues.push(issue('OUTCOME_LIFECYCLE', ['outcome']));
  if (
    position.timer.remainingMs > position.timer.durationMs ||
    position.timer.running !== (position.timer.deadline !== null)
  )
    issues.push(issue('TIMER_STATE', ['timer']));
  if (
    position.timer.running &&
    (effectiveLifecycle !== 'active' || position.lifecycle === 'archived' || position.timer.remainingMs === 0)
  )
    issues.push(issue('TIMER_LIFECYCLE', ['timer']));
  if (position.timer.deadline && !validTimestamp(position.timer.deadline))
    issues.push(issue('INVALID_TIMESTAMP', ['timer', 'deadline']));
  const allocation = position.players
    .filter((player) => player.initialRoleId !== null)
    .map((player) => ({ playerId: player.id, roleId: player.initialRoleId! }));
  const setup = validateSetup(scenario, {
    mode: state.mode,
    presetId: state.presetId,
    players: position.players.map(({ id, name }) => ({ id, name })),
    seats: position.seats,
    allocation,
  });
  issues.push(...setup.issues);
  if (
    position.allocationMethod === 'unassigned'
      ? allocation.length !== 0
      : allocation.length !== position.players.length
  )
    issues.push(issue('ALLOCATION_STATE', ['allocationMethod']));
  if (effectiveLifecycle !== 'setup' && position.allocationMethod === 'unassigned')
    issues.push(issue('UNASSIGNED_ACTIVE_GAME', ['allocationMethod']));
  for (const [index, player] of position.players.entries()) {
    const path = ['players', index];
    const fields = [player.initialRoleId, player.roleId, player.initialTeamId, player.teamId];
    if (fields.some((value) => value === null) && !fields.every((value) => value === null))
      issues.push(issue('PARTIAL_PLAYER_ASSIGNMENT', path));
    if (player.initialRoleId !== null) {
      reference(player.initialRoleId, new Set(roles.keys()), path, issues);
      reference(player.roleId!, new Set(roles.keys()), path, issues);
      reference(player.initialTeamId!, teams, path, issues);
      reference(player.teamId!, teams, path, issues);
      if (roles.get(player.initialRoleId)?.teamId !== player.initialTeamId)
        issues.push(issue('INITIAL_TEAM_MISMATCH', path));
    }
    if (
      effectiveLifecycle === 'setup' &&
      (player.roleId !== player.initialRoleId ||
        player.teamId !== player.initialTeamId ||
        player.status !== 'alive')
    )
      issues.push(issue('SETUP_PLAYER_STATE', path));
  }
  if (position.phase) {
    if (!scenario.phases.some((phase) => phase.id === position.phase!.phaseId))
      issues.push(issue('UNKNOWN_PHASE', ['phase']));
    if (position.phase.id !== `phase:${position.phase.number}`)
      issues.push(issue('PHASE_ID', ['phase', 'id']));
    if (!validTimestamp(position.phase.startedAt))
      issues.push(issue('INVALID_TIMESTAMP', ['phase', 'startedAt']));
    if (position.phase.announced && !position.phase.resolved)
      issues.push(issue('UNRESOLVED_ANNOUNCEMENT', ['phase']));
    if (position.phase.correctionPending && (!position.phase.resolved || position.phase.announced))
      issues.push(issue('CORRECTION_PHASE_STATE', ['phase']));
  }
  const phaseHistoryValid = (id: string): boolean =>
    /^phase:[1-9][0-9]*$/.test(id) && Number(id.slice(6)) <= (position.phase?.number ?? 0);
  checkUnique(
    position.resources.map((resource) => `${resource.playerId}/${resource.abilityId}`),
    ['resources'],
    issues,
  );
  for (const [index, resource] of position.resources.entries()) {
    const path = ['resources', index];
    reference(resource.playerId, players, path, issues);
    const ability = abilities.get(resource.abilityId);
    if (!ability) issues.push(issue('UNKNOWN_ABILITY', path));
    if (ability?.maxUses !== null && ability?.maxUses !== undefined && resource.uses > ability.maxUses)
      issues.push(issue('RESOURCE_LIMIT', path));
    checkUnique(
      resource.targetHistory.map((entry) => entry.phaseInstanceId),
      [...path, 'targetHistory'],
      issues,
    );
    let priorPhase = 0;
    for (const history of resource.targetHistory) {
      if (!phaseHistoryValid(history.phaseInstanceId)) issues.push(issue('UNKNOWN_PHASE_INSTANCE', path));
      const phaseNumber = Number(history.phaseInstanceId.slice(6));
      if (phaseNumber <= priorPhase) issues.push(issue('RESOURCE_HISTORY_ORDER', path));
      priorPhase = phaseNumber;
      for (const id of history.playerIds) reference(id, players, path, issues);
    }
  }
  for (const player of position.players)
    for (const ability of roles.get(player.roleId ?? '')?.abilities ?? []) {
      if (
        !position.resources.some(
          (resource) => resource.playerId === player.id && resource.abilityId === ability.id,
        )
      )
        issues.push(issue('MISSING_RESOURCE', ['resources', player.id, ability.id]));
    }
  checkUnique(
    position.intents.map((intent) => intent.id),
    ['intents'],
    issues,
  );
  checkUnique(
    position.intents.map((intent) => `${intent.actorPlayerId}/${intent.abilityId}`),
    ['intents'],
    issues,
  );
  for (const [index, intent] of position.intents.entries()) {
    const path = ['intents', index];
    reference(intent.actorPlayerId, players, path, issues);
    if (intent.phaseInstanceId !== position.phase?.id) issues.push(issue('INTENT_PHASE', path));
    if (!validTimestamp(intent.submittedAt)) issues.push(issue('INVALID_TIMESTAMP', path));
    const ability = abilities.get(intent.abilityId);
    if (!ability) issues.push(issue('UNKNOWN_ABILITY', path));
    for (const id of intent.declaredTargets) reference(id, players, path, issues);
    if (intent.decision === 'pass') {
      if (intent.declaredTargets.length) issues.push(issue('PASS_HAS_TARGETS', path));
    } else if (
      ability &&
      (intent.declaredTargets.length < ability.targets.min ||
        intent.declaredTargets.length > ability.targets.max ||
        (ability.targets.unique && duplicates(intent.declaredTargets)))
    )
      issues.push(issue('INTENT_TARGET_SHAPE', path));
  }
  checkUnique(
    position.observations.map((observation) => observation.id),
    ['observations'],
    issues,
  );
  for (const observation of position.observations) {
    reference(observation.playerId, players, ['observations'], issues);
    if (observation.subjectPlayerId)
      reference(observation.subjectPlayerId, players, ['observations'], issues);
    if (observation.fact) {
      if (
        !observation.at ||
        !validTimestamp(observation.at) ||
        !observation.phaseInstanceId ||
        !phaseHistoryValid(observation.phaseInstanceId) ||
        !observation.intentId
      )
        issues.push(issue('OBSERVATION_ATTRIBUTION', ['observations', observation.id]));
      if (observation.subjectPlayerId === null)
        issues.push(issue('OBSERVATION_SUBJECT', ['observations', observation.id]));
      if (observation.fact.kind === 'role') {
        const role = roles.get(observation.fact.roleId);
        if (!role || !sameJson(role.name, observation.fact.label))
          issues.push(issue('OBSERVATION_ROLE_FACT', ['observations', observation.id]));
      }
      if (observation.fact.kind === 'team') {
        const fact = observation.fact;
        const actualTeam = scenario.teams.find((entry) => entry.id === fact.teamId);
        if (!actualTeam || !sameJson(actualTeam.name, fact.label))
          issues.push(issue('OBSERVATION_TEAM_FACT', ['observations', observation.id]));
      }
    }
  }
  checkUnique(
    position.votes.map((vote) => vote.voterId),
    ['votes'],
    issues,
  );
  for (const vote of position.votes) {
    reference(vote.voterId, players, ['votes'], issues);
    if (vote.targetId !== null) reference(vote.targetId, players, ['votes'], issues);
    if (vote.phaseInstanceId !== position.phase?.id) issues.push(issue('VOTE_PHASE', ['votes']));
  }
  checkUnique(
    position.rulings.map((ruling) => ruling.id),
    ['rulings'],
    issues,
  );
  for (const [index, ruling] of position.rulings.entries()) {
    const path = ['rulings', index];
    if (!ruling.reason.trim()) issues.push(issue('REASON_REQUIRED', path));
    if (!validTimestamp(ruling.at)) issues.push(issue('INVALID_TIMESTAMP', path));
    if (ruling.phaseInstanceId !== null && !phaseHistoryValid(ruling.phaseInstanceId))
      issues.push(issue('UNKNOWN_PHASE_INSTANCE', path));
    for (const effect of ruling.effects) {
      reference(effect.playerId, players, path, issues);
      if (effect.kind === 'set-role') reference(effect.roleId, new Set(roles.keys()), path, issues);
      if (effect.kind === 'set-team') reference(effect.teamId, teams, path, issues);
      if (effect.kind === 'set-uses') {
        const ability = abilities.get(effect.abilityId);
        if (!ability) issues.push(issue('UNKNOWN_ABILITY', path));
        if (ability?.maxUses !== null && ability?.maxUses !== undefined && effect.uses > ability.maxUses)
          issues.push(issue('RESOURCE_LIMIT', path));
      }
    }
  }
  if (
    position.phase?.correctionPending &&
    !position.rulings.some(
      (ruling) => ruling.kind === 'correction' && ruling.phaseInstanceId === position.phase!.id,
    )
  )
    issues.push(issue('CORRECTION_RULING_REQUIRED', ['phase']));
  if (position.phaseResolution) {
    const result = position.phaseResolution;
    issues.push(...guardTraceIssues(result, position, scenario));
    if (
      !position.phase?.resolved ||
      result.phaseInstanceId !== position.phase.id ||
      !validTimestamp(result.at)
    )
      issues.push(issue('RESOLUTION_PHASE', ['phaseResolution']));
    if (
      scenario.phases.find((phase) => phase.id === position.phase?.phaseId)?.resolution !== 'sequential' ||
      scenario.execution === 'manual' ||
      scenario.provenance.unresolved.length > 0 ||
      scenario.requiredCapabilities.some((capability) => !SUPPORTED_CAPABILITIES.includes(capability))
    )
      issues.push(issue('RESOLUTION_CAPABILITY', ['phaseResolution']));
    for (const [kind, capability] of [
      ['protect', 'phase-protection.v1'],
      ['block', 'phase-block.v1'],
    ] as const)
      if (
        !scenario.requiredCapabilities.includes(capability) &&
        [...abilities.values()].some(
          (ability) =>
            ability.phaseIds.includes(position.phase?.phaseId ?? '') &&
            ability.effects.some((effect) => effect.kind === kind),
        )
      )
        issues.push(issue('RESOLUTION_CAPABILITY', ['phaseResolution']));
    checkUnique(
      result.effects.map((effect) => effect.id),
      ['phaseResolution', 'effects'],
      issues,
    );
    checkUnique(result.observationIds, ['phaseResolution', 'observationIds'], issues);
    for (const id of result.observationIds) {
      const observation = position.observations.find((entry) => entry.id === id);
      if (
        !observation ||
        observation.phaseInstanceId !== result.phaseInstanceId ||
        observation.at !== result.at
      )
        issues.push(issue('RESOLUTION_OBSERVATION', ['phaseResolution']));
    }
    for (const effect of result.effects) {
      const intent = position.intents.find((entry) => entry.id === effect.intentId);
      const ability = intent ? abilities.get(intent.abilityId) : null;
      if (!intent || effect.disclosure.audience !== 'moderator' || effect.status === 'needs-ruling')
        issues.push(issue('RESOLUTION_EFFECT', ['phaseResolution', 'effects']));
      if (intent && !sameJson(effect.declaredTargets, intent.declaredTargets))
        issues.push(issue('RESOLUTION_DECLARED_TARGETS', ['phaseResolution', 'effects']));
      if (ability && !sameJson(effect.ruleRefs, ability.ruleRefs))
        issues.push(issue('RESOLUTION_RULE_REFERENCES', ['phaseResolution', 'effects']));
      for (const id of [...effect.declaredTargets, ...effect.effectiveTargets])
        reference(id, players, ['phaseResolution', 'effects'], issues);
      if (effect.targetId !== null)
        reference(effect.targetId, players, ['phaseResolution', 'effects'], issues);
      if (effect.effectKind === 'intent') {
        if (
          effect.effectIndex !== null ||
          effect.targetId !== null ||
          effect.effectiveTargets.length ||
          effect.observationId !== null ||
          effect.beforeValue !== null ||
          effect.afterValue !== null ||
          effect.status === 'applied'
        )
          issues.push(issue('RESOLUTION_INTENT_SHAPE', ['phaseResolution', 'effects']));
      } else {
        const definition = effect.effectIndex !== null ? ability?.effects[effect.effectIndex] : null;
        if (!definition || definition.kind !== effect.effectKind || effect.targetId === null)
          issues.push(issue('RESOLUTION_EFFECT_REFERENCE', ['phaseResolution', 'effects']));
        if (definition && definition.kind !== 'manual' && intent) {
          const targetMatches =
            definition.target === 'actor'
              ? effect.targetId === intent.actorPlayerId
              : intent.declaredTargets.includes(effect.targetId ?? '');
          if (!targetMatches) issues.push(issue('RESOLUTION_EFFECT_TARGET', ['phaseResolution', 'effects']));
        }
        if (effect.status !== 'applied' && effect.status !== 'no-op' && effect.status !== 'blocked')
          issues.push(issue('RESOLUTION_EFFECT_STATUS', ['phaseResolution', 'effects']));
        if (effect.status === 'applied' && !sameJson(effect.effectiveTargets, [effect.targetId]))
          issues.push(issue('RESOLUTION_EFFECT_TARGET', ['phaseResolution', 'effects']));
        if (effect.status !== 'applied' && effect.effectiveTargets.length)
          issues.push(issue('RESOLUTION_EFFECT_TARGET', ['phaseResolution', 'effects']));
        if (effect.effectKind === 'eliminate' || effect.effectKind === 'revive') {
          const from = effect.effectKind === 'eliminate' ? 'alive' : 'eliminated';
          const to = effect.effectKind === 'eliminate' ? 'eliminated' : 'alive';
          const applied = effect.beforeValue === from && effect.status !== 'blocked';
          if (
            !['alive', 'eliminated', 'inactive'].includes(effect.beforeValue ?? '') ||
            effect.afterValue !== (applied ? to : effect.beforeValue) ||
            (effect.status === 'applied') !== applied ||
            (effect.status === 'blocked' && effect.beforeValue !== from) ||
            effect.observationId !== null
          )
            issues.push(issue('RESOLUTION_STATUS_TRANSITION', ['phaseResolution', 'effects']));
        }
        if (effect.effectKind === 'change-team' && definition?.kind === 'change-team') {
          const blocked = effect.status === 'blocked';
          if (
            !teams.has(effect.beforeValue ?? '') ||
            effect.afterValue !== (blocked ? effect.beforeValue : definition.teamId) ||
            (effect.status === 'applied') !== (!blocked && effect.beforeValue !== definition.teamId) ||
            (blocked && effect.beforeValue === definition.teamId) ||
            effect.observationId !== null
          )
            issues.push(issue('RESOLUTION_TEAM_TRANSITION', ['phaseResolution', 'effects']));
        }
        if (effect.effectKind === 'observe') {
          const observation = position.observations.find((entry) => entry.id === effect.observationId);
          const fact = observation?.fact;
          const value =
            fact?.kind === 'role'
              ? fact.roleId
              : fact?.kind === 'team'
                ? fact.teamId
                : fact?.kind === 'status'
                  ? fact.status
                  : null;
          if (effect.status === 'blocked') {
            if (effect.beforeValue !== null || effect.afterValue !== null || effect.observationId !== null)
              issues.push(issue('RESOLUTION_OBSERVATION_FACT', ['phaseResolution', 'effects']));
          } else if (
            effect.status !== 'applied' ||
            effect.beforeValue !== null ||
            !observation ||
            observation.intentId !== effect.intentId ||
            observation.playerId !== intent?.actorPlayerId ||
            observation.subjectPlayerId !== effect.targetId ||
            effect.afterValue !== value ||
            definition?.kind !== 'observe' ||
            definition.observation !== fact?.kind
          )
            issues.push(issue('RESOLUTION_OBSERVATION_FACT', ['phaseResolution', 'effects']));
        }
        if (effect.effectKind === 'protect' || effect.effectKind === 'block') {
          if (
            effect.beforeValue !== null ||
            effect.afterValue !== null ||
            effect.observationId !== null ||
            (effect.effectKind === 'protect'
              ? effect.status !== 'applied'
              : !['applied', 'no-op'].includes(effect.status))
          )
            issues.push(issue('RESOLUTION_GUARD_SHAPE', ['phaseResolution', 'effects']));
        }
      }
      if (
        effect.observationId !== null &&
        (!result.observationIds.includes(effect.observationId) || effect.effectKind !== 'observe')
      )
        issues.push(issue('RESOLUTION_OBSERVATION', ['phaseResolution', 'effects']));
    }
    if (
      !sameJson(
        result.effects
          .filter((effect) => effect.observationId !== null)
          .map((effect) => effect.observationId),
        result.observationIds,
      )
    )
      issues.push(issue('RESOLUTION_OBSERVATION_ORDER', ['phaseResolution']));
  }
  checkUnique(
    position.notes.map((note) => note.id),
    ['notes'],
    issues,
  );
  checkUnique(
    position.overrides.map((override) => override.id),
    ['overrides'],
    issues,
  );
  for (const override of position.overrides)
    if (!override.reason.trim()) issues.push(issue('REASON_REQUIRED', ['overrides']));
  checkUnique(
    position.publicState.playerStatuses.map((entry) => entry.playerId),
    ['publicState', 'playerStatuses'],
    issues,
  );
  if (position.publicState.playerStatuses.length !== position.players.length)
    issues.push(issue('PUBLIC_PLAYER_COUNT', ['publicState']));
  for (const entry of position.publicState.playerStatuses)
    reference(entry.playerId, players, ['publicState'], issues);
  if (position.outcome) issues.push(...validateOutcome(position.outcome, players, teams).issues);
  if (position.publicState.outcome) {
    issues.push(...validateOutcome(position.publicState.outcome, players, teams).issues);
    if (!sameJson(position.publicState.outcome, position.outcome))
      issues.push(issue('PUBLIC_OUTCOME_MISMATCH', ['publicState']));
  }
  for (const phase of scenario.phases)
    for (const transition of phase.transitions)
      validatePredicate(transition.when, teams, players, ['scenario', 'phases', phase.id], issues);
  for (const rule of scenario.winRules)
    validatePredicate(rule.when, teams, players, ['scenario', 'winRules', rule.id], issues);
  return issues;
}

/** Full snapshot validator used by trusted storage callbacks on read, commit and staged restore. */
export function validateGameState(input: unknown): ValidationResult {
  const shape = fixedValidation(input, checkGame);
  if (!shape.valid) return shape;
  const state = input as GameState;
  const scenario = validateScenario(state.scenario);
  if (!scenario.valid) return scenario;
  const issues = positionIssues(state, state);
  if (
    !validTimestamp(state.createdAt) ||
    !validTimestamp(state.updatedAt) ||
    state.createdAt > state.updatedAt
  )
    issues.push(issue('INVALID_TIMESTAMP', ['updatedAt']));
  if (state.lastSequence < state.revision) issues.push(issue('REVISION_SEQUENCE', ['lastSequence']));
  if (state.phase && (state.phase.startedAt < state.createdAt || state.phase.startedAt > state.updatedAt))
    issues.push(issue('PHASE_TIMESTAMP', ['phase', 'startedAt']));
  if (
    state.phaseResolution &&
    (!state.phase ||
      state.phaseResolution.at < state.phase.startedAt ||
      state.phaseResolution.at > state.updatedAt)
  )
    issues.push(issue('RESOLUTION_TIMESTAMP', ['phaseResolution', 'at']));
  for (const observation of state.observations)
    if (observation.at && (observation.at < state.createdAt || observation.at > state.updatedAt))
      issues.push(issue('OBSERVATION_TIMESTAMP', ['observations', observation.id]));
  if (
    state.voting &&
    (state.voting.openedAt > state.updatedAt ||
      (state.voting.closedAt !== null && state.voting.closedAt > state.updatedAt))
  )
    issues.push(issue('VOTE_TIMESTAMP', ['voting']));
  const players = new Set(state.players.map((player) => player.id));
  const observations = new Set(state.observations.map((observation) => observation.id));
  checkUnique(
    state.disclosures.map((disclosure) => disclosure.id),
    ['disclosures'],
    issues,
  );
  let previousSequence = 0;
  let previousAt = state.createdAt;
  for (const [index, disclosure] of state.disclosures.entries()) {
    const path = ['disclosures', index];
    if (disclosure.sequence < previousSequence || disclosure.sequence > state.lastSequence)
      issues.push(issue('DISCLOSURE_SEQUENCE', path));
    if (!validTimestamp(disclosure.at) || disclosure.at < previousAt || disclosure.at > state.updatedAt)
      issues.push(issue('DISCLOSURE_TIMESTAMP', path));
    if (disclosure.audience.audience === 'player')
      reference(disclosure.audience.playerId, players, path, issues);
    if (disclosure.kind === 'role') {
      reference(disclosure.factId, players, path, issues);
      if (!state.players.find((player) => player.id === disclosure.factId)?.initialRoleId)
        issues.push(issue('ROLE_NOT_ASSIGNED', path));
      if (disclosure.audience.audience !== 'player' || disclosure.audience.playerId !== disclosure.factId)
        issues.push(issue('ROLE_DISCLOSURE_AUDIENCE', path));
    }
    if (disclosure.kind === 'observation') {
      reference(disclosure.factId, observations, path, issues);
      const observation = state.observations.find((entry) => entry.id === disclosure.factId);
      if (disclosure.audience.audience === 'player' && disclosure.audience.playerId !== observation?.playerId)
        issues.push(issue('OBSERVATION_DISCLOSURE_AUDIENCE', path));
    }
    if (disclosure.kind === 'announcement') {
      if (disclosure.audience.audience !== 'public') issues.push(issue('ANNOUNCEMENT_AUDIENCE', path));
      const knownPhase =
        /^phase:[1-9][0-9]*$/.test(disclosure.factId) &&
        Number(disclosure.factId.slice(6)) <= (state.phase?.number ?? 0);
      if (!(disclosure.factId === 'outcome' && state.publicState.outcome) && !knownPhase)
        issues.push(issue('UNKNOWN_DISCLOSED_FACT', path));
      if (disclosure.factId === state.phase?.id && !state.phase.announced && !state.phase.correctionPending)
        issues.push(issue('ANNOUNCEMENT_STATE', path));
    }
    if (disclosure.kind === 'vote') {
      const fact = /^vote:([1-9][0-9]*):([1-9][0-9]*):([1-9][0-9]*)$/.exec(disclosure.factId);
      if (disclosure.audience.audience !== 'public') issues.push(issue('ANNOUNCEMENT_AUDIENCE', path));
      if (
        !fact ||
        Number(fact[1]) > (state.phase?.number ?? 0) ||
        Number(fact[2]) > 10 ||
        Number(fact[3]) > 20
      )
        issues.push(issue('UNKNOWN_DISCLOSED_FACT', path));
    }
    previousSequence = disclosure.sequence;
    previousAt = disclosure.at;
  }
  if (state.phase?.correctionPending) {
    const latestAnnouncement = state.disclosures
      .filter((entry) => entry.kind === 'announcement' && entry.factId === state.phase!.id)
      .at(-1);
    const latestCorrection = state.rulings
      .filter((entry) => entry.kind === 'correction' && entry.phaseInstanceId === state.phase!.id)
      .at(-1);
    if (latestAnnouncement && (!latestCorrection || latestCorrection.at < latestAnnouncement.at))
      issues.push(issue('STALE_PENDING_CORRECTION', ['phase']));
  }
  const checkpointIds = [...state.undoStack, ...state.redoStack].map((checkpoint) => checkpoint.commandId);
  checkUnique(checkpointIds, ['history'], issues);
  if (state.historyPolicy === 'budgeted-v1') {
    const cost = historyCost(state.undoStack, state.redoStack);
    if (
      cost.nodes > HISTORY_BUDGET_V1.nodes ||
      cost.stringUnits > HISTORY_BUDGET_V1.stringUnits ||
      state.undoStack.length + state.redoStack.length > LIMITS.historyCheckpoints
    )
      issues.push(issue('HISTORY_BUDGET', ['history']));
  }
  for (const [stackName, stack] of [
    ['undoStack', state.undoStack],
    ['redoStack', state.redoStack],
  ] as const) {
    for (const [index, checkpoint] of stack.entries()) {
      const path = [stackName, index];
      if (checkpoint.revision > state.revision || checkpoint.disclosureSequence !== previousSequence)
        issues.push(issue('HISTORY_BARRIER', path));
      for (const snapshot of [checkpoint.before, checkpoint.after]) {
        for (const error of positionIssues(snapshot, state))
          issues.push({ ...error, path: [...path, ...(error.path ?? [])] });
        if (previousSequence > 0) {
          if (!sameJson(snapshot.publicState, state.publicState))
            issues.push(issue('HISTORY_PUBLIC_DISCLOSURE', path));
          const initialAssignments = (position: GamePosition) =>
            position.players.map((player) => ({
              id: player.id,
              initialRoleId: player.initialRoleId,
              initialTeamId: player.initialTeamId,
            }));
          if (
            !sameJson(initialAssignments(snapshot), initialAssignments(state)) ||
            !sameJson(snapshot.seats, state.seats)
          )
            issues.push(issue('HISTORY_PRIVATE_DISCLOSURE', path));
        }
      }
    }
  }
  const position = extractPosition(state);
  if (state.undoStack.length && !sameJson(state.undoStack.at(-1)!.after, position))
    issues.push(issue('UNDO_POSITION_MISMATCH', ['undoStack']));
  if (state.redoStack.length && !sameJson(state.redoStack.at(-1)!.before, position))
    issues.push(issue('REDO_POSITION_MISMATCH', ['redoStack']));
  for (let i = 1; i < state.undoStack.length; i += 1)
    if (!sameJson(state.undoStack[i - 1]!.after, state.undoStack[i]!.before))
      issues.push(issue('UNDO_CHAIN', ['undoStack', i]));
  for (let i = 1; i < state.redoStack.length; i += 1)
    if (!sameJson(state.redoStack[i - 1]!.before, state.redoStack[i]!.after))
      issues.push(issue('REDO_CHAIN', ['redoStack', i]));
  return done(issues);
}

export function extractPosition(state: GameState): GamePosition {
  const {
    schemaVersion: _schema,
    engineContract: _contract,
    id: _id,
    revision: _revision,
    lastSequence: _sequence,
    createdAt: _created,
    updatedAt: _updated,
    scenario: _scenario,
    mode: _mode,
    presetId: _preset,
    disclosures: _disclosures,
    undoStack: _undo,
    redoStack: _redo,
    historyPolicy: _historyPolicy,
    ...position
  } = state;
  return cloneJson(position);
}

export function validateCommandEnvelope(input: unknown): ValidationResult {
  const shape = fixedValidation(input, checkCommand);
  if (!shape.valid) return shape;
  const command = input as CommandEnvelope;
  return validTimestamp(command.at) ? ok() : { valid: false, issues: [issue('INVALID_TIMESTAMP', ['at'])] };
}

export function validateCreateInput(input: unknown): ValidationResult {
  const shape = fixedValidation(input, checkCreate);
  if (!shape.valid) return shape;
  return validTimestamp((input as CreateGameInput).at)
    ? ok()
    : { valid: false, issues: [issue('INVALID_TIMESTAMP', ['at'])] };
}

export function validateEvent(input: unknown): ValidationResult {
  const shape = fixedValidation(input, checkEvent);
  if (!shape.valid) return shape;
  const event = input as GameEvent;
  if (!validTimestamp(event.at)) return { valid: false, issues: [issue('INVALID_TIMESTAMP', ['at'])] };
  if (event.disclosure.audience !== 'moderator')
    return { valid: false, issues: [issue('EVENT_REQUIRES_PRIVATE_STORAGE', ['disclosure'])] };
  const command = event.payload.command as unknown as CommandEnvelope['command'] | undefined;
  if ((event.type === 'game.outcome-corrected') !== (command?.type === 'correct-outcome'))
    return { valid: false, issues: [issue('EVENT_OUTCOME_CORRECTION', ['type'])] };
  return ok();
}

export function findAbility(scenario: ScenarioDefinition, abilityId: string): AbilityDefinition | undefined {
  return scenario.roles.flatMap((role) => role.abilities).find((ability) => ability.id === abilityId);
}

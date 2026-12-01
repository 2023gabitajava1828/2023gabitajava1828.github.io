import { cloneJson, issue, LIMITS, sameJson } from './safety';
import { validateTarget } from './targets';
import { extractPosition, findAbility, SUPPORTED_CAPABILITIES, validateGameState } from './validation';
import type {
  ActionIntent,
  EngineIssue,
  GamePosition,
  GameState,
  Observation,
  ObservationFact,
  ResolvedEffect,
  ResolutionPreview,
} from './types';

export interface ResolutionPlan {
  readonly preview: ResolutionPreview;
  readonly position?: GamePosition;
}

function intentEffect(
  state: GameState,
  intent: ActionIntent,
  index: number,
  status: ResolvedEffect['status'],
  explanationKey: string,
): ResolvedEffect {
  return {
    id: `effect:${state.lastSequence + 1}:${index}`,
    intentId: intent.id,
    declaredTargets: [...intent.declaredTargets],
    effectiveTargets: [],
    status,
    explanationKey,
    ruleRefs: [...(findAbility(state.scenario, intent.abilityId)?.ruleRefs ?? [])],
    disclosure: { audience: 'moderator' },
    effectKind: 'intent',
    effectIndex: null,
    targetId: null,
    beforeValue: null,
    afterValue: null,
    observationId: null,
  };
}

function needsRuling(state: GameState, issues: readonly EngineIssue[]): ResolutionPlan {
  return {
    preview: {
      baseRevision: state.revision,
      phaseInstanceId: state.phase?.id ?? '',
      status: 'needs-ruling',
      effects: state.intents.map((intent, index) =>
        intentEffect(state, intent, index, 'needs-ruling', 'engine.manual_resolution_required'),
      ),
      issues: issues.map((entry) => ({ ...entry, severity: 'needs-ruling' })),
    },
  };
}

/** Pure sequential DSL planner. No partially computed position is returned on refusal. */
export function planSequentialResolution(state: GameState, at: string): ResolutionPlan {
  const valid = validateGameState(state);
  if (!valid.valid || !state.phase || state.lifecycle !== 'active' || state.phase.resolved) {
    return {
      preview: {
        baseRevision: state.revision,
        phaseInstanceId: state.phase?.id ?? '',
        status: 'rejected',
        effects: [],
        issues: valid.valid ? [issue('PHASE_NOT_RESOLVABLE')] : valid.issues,
      },
    };
  }
  const phase = state.scenario.phases.find((entry) => entry.id === state.phase!.phaseId)!;
  const phaseAbilities = state.scenario.roles
    .flatMap((role) => role.abilities)
    .filter((ability) => ability.phaseIds.includes(phase.id));
  const abilityMap = new Map(phaseAbilities.map((ability) => [ability.id, ability]));
  const errors: EngineIssue[] = [];
  if (state.scenario.execution === 'manual' || phase.resolution === 'manual')
    errors.push(issue('MANUAL_RESOLUTION_REQUIRED'));
  if (phase.resolution === 'simultaneous') errors.push(issue('SIMULTANEOUS_RESOLUTION_UNSUPPORTED'));
  if (state.scenario.requiredCapabilities.some((capability) => !SUPPORTED_CAPABILITIES.includes(capability)))
    errors.push(issue('UNSUPPORTED_CAPABILITY'));
  if (state.scenario.provenance.unresolved.length) errors.push(issue('UNRESOLVED_RULES'));
  if (!sameJson([...phase.effectOrder].sort(), phaseAbilities.map((ability) => ability.id).sort()))
    errors.push(issue('INCOMPLETE_EFFECT_ORDER'));
  if (phaseAbilities.some((ability) => ability.effects.some((effect) => effect.kind === 'manual')))
    errors.push(issue('MANUAL_EFFECT_UNSUPPORTED'));
  if (phaseAbilities.some((ability) => ability.consumeOn === 'manual'))
    errors.push(issue('MANUAL_CONSUMPTION_REQUIRED'));
  const grouped = new Map<string, ActionIntent[]>();
  for (const intent of state.intents) {
    if (!abilityMap.has(intent.abilityId)) errors.push(issue('ABILITY_PHASE'));
    grouped.set(intent.abilityId, [...(grouped.get(intent.abilityId) ?? []), intent]);
  }
  for (const group of grouped.values())
    if (group.filter((intent) => intent.decision !== 'pass').length > 1)
      errors.push(issue('AMBIGUOUS_ACTOR_ORDER'));
  const roleMap = new Map(state.scenario.roles.map((role) => [role.id, role]));
  const resources = new Map(
    state.resources.map((resource) => [`${resource.playerId}/${resource.abilityId}`, cloneJson(resource)]),
  );
  const intentByActor = new Map(
    state.intents.map((intent) => [`${intent.actorPlayerId}/${intent.abilityId}`, intent]),
  );
  for (const player of state.players) {
    if (player.status !== 'alive' || !player.rights.mayAct) continue;
    for (const ability of roleMap.get(player.roleId ?? '')?.abilities ?? []) {
      if (!ability.phaseIds.includes(phase.id)) continue;
      const key = `${player.id}/${ability.id}`;
      const resource = resources.get(key)!;
      const intent = intentByActor.get(key);
      const ownPendingCharge =
        intent && intent.decision !== 'pass' && ability.consumeOn === 'submission' ? 1 : 0;
      const available =
        ability.maxUses === null || Math.max(0, resource.uses - ownPendingCharge) < ability.maxUses;
      if (available && !intent)
        errors.push({
          ...issue('MISSING_ACTION_DECISION'),
          params: { playerId: player.id, abilityId: ability.id },
        });
    }
  }
  if (errors.length) return needsRuling(state, errors);

  const position = extractPosition(state);
  const players = new Map(state.players.map((player) => [player.id, cloneJson(player)]));
  const observations: Observation[] = cloneJson([...state.observations]);
  const observationIds: string[] = [];
  const effects: ResolvedEffect[] = [];
  const warnings: EngineIssue[] = [];
  let budget = LIMITS.evaluationSteps;
  const charge = (amount = 1): void => {
    budget -= amount;
    if (budget < 0) throw new Error('RESOLUTION_BUDGET');
  };
  const append = (effect: ResolvedEffect): void => {
    if (effects.length >= LIMITS.resolvedEffects) throw new Error('RESOLUTION_EFFECT_LIMIT');
    effects.push(effect);
  };
  const increment = (key: string): void => {
    const resource = resources.get(key)!;
    resources.set(key, { ...resource, uses: resource.uses + 1 });
  };
  try {
    for (const abilityId of phase.effectOrder) {
      const ability = abilityMap.get(abilityId)!;
      const group = grouped.get(abilityId) ?? [];
      // Pass order has no effect on state. Only one acting intent is permitted for an ability.
      for (const pass of group
        .filter((intent) => intent.decision === 'pass')
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
        charge();
        append(intentEffect(state, pass, effects.length, 'no-op', 'engine.explicit_pass'));
      }
      const intent = group.find((entry) => entry.decision !== 'pass');
      if (!intent) continue;
      charge();
      const actor = players.get(intent.actorPlayerId)!;
      if (
        actor.status !== 'alive' ||
        !actor.rights.mayAct ||
        !roleMap.get(actor.roleId ?? '')?.abilities.some((entry) => entry.id === abilityId)
      ) {
        append(intentEffect(state, intent, effects.length, 'blocked', 'engine.actor_cannot_act'));
        warnings.push(issue('ACTOR_CANNOT_ACT', undefined, 'warning'));
        continue;
      }
      const key = `${actor.id}/${abilityId}`;
      const resource = resources.get(key)!;
      if (
        ability.consumeOn !== 'submission' &&
        ability.maxUses !== null &&
        resource.uses >= ability.maxUses
      ) {
        append(intentEffect(state, intent, effects.length, 'blocked', 'engine.ability_exhausted'));
        warnings.push(issue('ABILITY_EXHAUSTED', undefined, 'warning'));
        continue;
      }
      if (ability.consumeOn === 'attempt') increment(key);
      charge(
        players.size * Math.max(1, intent.declaredTargets.length) +
          resources.size +
          state.scenario.roles.length,
      );
      const beforeIntent: GameState = {
        ...state,
        ...position,
        players: [...players.values()],
        resources: [...resources.values()],
      };
      const targetCheck = validateTarget(beforeIntent, intent, 'resolution');
      if (!targetCheck.valid) {
        append(
          intentEffect(
            state,
            intent,
            effects.length,
            'invalid',
            `engine.${targetCheck.issues[0]!.code.toLowerCase()}`,
          ),
        );
        warnings.push(...targetCheck.issues.map((entry) => ({ ...entry, severity: 'warning' as const })));
        continue;
      }
      let succeeded = false;
      const startingEffectCount = effects.length;
      for (const [effectIndex, definition] of ability.effects.entries()) {
        if (definition.kind === 'manual') throw new Error('MANUAL_EFFECT_UNSUPPORTED');
        const selected = definition.target === 'actor' ? [actor.id] : [...intent.declaredTargets];
        for (const targetId of selected) {
          charge();
          const target = players.get(targetId)!;
          const record: ResolvedEffect = {
            id: `effect:${state.lastSequence + 1}:${effects.length}`,
            intentId: intent.id,
            declaredTargets: [...intent.declaredTargets],
            effectiveTargets: [],
            status: 'no-op',
            explanationKey: 'engine.no_state_change',
            ruleRefs: [...ability.ruleRefs],
            disclosure: { audience: 'moderator' },
            effectKind: definition.kind,
            effectIndex,
            targetId,
            beforeValue: null,
            afterValue: null,
            observationId: null,
          };
          if (definition.kind === 'eliminate') {
            const applies = target.status === 'alive';
            if (applies) players.set(targetId, { ...target, status: 'eliminated' });
            append({
              ...record,
              status: applies ? 'applied' : 'no-op',
              effectiveTargets: applies ? [targetId] : [],
              beforeValue: target.status,
              afterValue: applies ? 'eliminated' : target.status,
              explanationKey: applies ? 'engine.player_eliminated' : 'engine.eliminate_noop',
            });
            succeeded ||= applies;
          } else if (definition.kind === 'revive') {
            const applies = target.status === 'eliminated';
            if (applies) players.set(targetId, { ...target, status: 'alive' });
            append({
              ...record,
              status: applies ? 'applied' : 'no-op',
              effectiveTargets: applies ? [targetId] : [],
              beforeValue: target.status,
              afterValue: applies ? 'alive' : target.status,
              explanationKey: applies ? 'engine.player_revived' : 'engine.revive_noop',
            });
            succeeded ||= applies;
          } else if (definition.kind === 'change-team') {
            const applies = target.teamId !== definition.teamId;
            if (applies) players.set(targetId, { ...target, teamId: definition.teamId });
            append({
              ...record,
              status: applies ? 'applied' : 'no-op',
              effectiveTargets: applies ? [targetId] : [],
              beforeValue: target.teamId,
              afterValue: definition.teamId,
              explanationKey: applies ? 'engine.team_changed' : 'engine.change_team_noop',
            });
            succeeded ||= applies;
          } else if (definition.kind === 'observe') {
            let fact: ObservationFact;
            let text: string;
            let value: string;
            if (definition.observation === 'role') {
              const role = roleMap.get(target.roleId!)!;
              fact = { kind: 'role', roleId: role.id, label: cloneJson(role.name) };
              text = role.name.fa;
              value = role.id;
            } else if (definition.observation === 'team') {
              const team = state.scenario.teams.find((entry) => entry.id === target.teamId)!;
              fact = { kind: 'team', teamId: team.id, label: cloneJson(team.name) };
              text = team.name.fa;
              value = team.id;
            } else {
              fact = { kind: 'status', status: target.status };
              text = target.status;
              value = target.status;
            }
            const observationId = `observation:${state.lastSequence + 1}:${effects.length}`;
            if (observations.some((observation) => observation.id === observationId))
              throw new Error('OBSERVATION_ID_COLLISION');
            observations.push({
              id: observationId,
              playerId: actor.id,
              subjectPlayerId: targetId,
              text,
              ruleRefs: [...ability.ruleRefs],
              fact,
              phaseInstanceId: state.phase.id,
              intentId: intent.id,
              at,
            });
            observationIds.push(observationId);
            append({
              ...record,
              status: 'applied',
              effectiveTargets: [targetId],
              afterValue: value,
              observationId,
              explanationKey: `engine.observe_${definition.observation}`,
            });
            succeeded = true;
          } else throw new Error('UNSUPPORTED_EFFECT');
        }
      }
      if (effects.length === startingEffectCount)
        append(intentEffect(state, intent, effects.length, 'no-op', 'engine.no_effect_targets'));
      if (ability.consumeOn === 'success' && succeeded) increment(key);
    }
  } catch (error) {
    return needsRuling(state, [issue(error instanceof Error ? error.message : 'RESOLUTION_FAILED')]);
  }
  const nextPosition: GamePosition = {
    ...position,
    players: [...players.values()],
    resources: [...resources.values()],
    observations,
    phase: { ...state.phase, resolved: true },
    phaseResolution: { phaseInstanceId: state.phase.id, mode: 'sequential', at, effects, observationIds },
  };
  return {
    preview: {
      baseRevision: state.revision,
      phaseInstanceId: state.phase.id,
      status: 'ready',
      effects: cloneJson(effects),
      issues: warnings,
    },
    position: nextPosition,
  };
}

export function resolvePhasePreview(state: GameState): ResolutionPreview {
  return planSequentialResolution(state, state.updatedAt).preview;
}

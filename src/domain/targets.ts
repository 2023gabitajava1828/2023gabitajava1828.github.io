import { issue } from './safety';
import type { ActionIntent, EngineIssue, GameState, ValidationResult } from './types';

export function validateTarget(
  state: GameState,
  intent: ActionIntent,
  moment: 'submission' | 'resolution' = 'submission',
): ValidationResult {
  const issues: EngineIssue[] = [];
  const actor = state.players.find((player) => player.id === intent.actorPlayerId);
  const role = state.scenario.roles.find((entry) => entry.id === actor?.roleId);
  const ability = role?.abilities.find((entry) => entry.id === intent.abilityId);
  if (!actor || !ability) return { valid: false, issues: [issue('ACTOR_ABILITY')] };
  if (
    !state.phase ||
    intent.phaseInstanceId !== state.phase.id ||
    !ability.phaseIds.includes(state.phase.phaseId)
  )
    issues.push(issue('ABILITY_PHASE'));
  if (!actor.rights.mayAct || actor.status !== 'alive') issues.push(issue('ACTOR_CANNOT_ACT'));
  if (intent.decision === 'pass') {
    if (intent.declaredTargets.length !== 0) issues.push(issue('PASS_HAS_TARGETS'));
    return { valid: issues.length === 0, issues };
  }
  const targets = ability.targets;
  if (intent.declaredTargets.length < targets.min || intent.declaredTargets.length > targets.max)
    issues.push(issue('TARGET_COUNT'));
  if (targets.unique && new Set(intent.declaredTargets).size !== intent.declaredTargets.length)
    issues.push(issue('DUPLICATE_TARGET'));
  const resource = state.resources.find(
    (entry) => entry.playerId === actor.id && entry.abilityId === ability.id,
  );
  if (!resource) issues.push(issue('MISSING_RESOURCE'));
  const alreadySubmitted = state.intents.some((entry) => entry.id === intent.id);
  if (
    moment === 'submission' &&
    resource &&
    ability.maxUses !== null &&
    resource.uses >= ability.maxUses &&
    !alreadySubmitted
  )
    issues.push(issue('ABILITY_EXHAUSTED'));
  const recheck = targets.recheck === 'both' || targets.recheck === moment;
  for (const id of intent.declaredTargets) {
    const player = state.players.find((entry) => entry.id === id);
    if (!player) {
      issues.push(issue('UNKNOWN_TARGET'));
      continue;
    }
    if (targets.self === 'forbidden' && id === actor.id) issues.push(issue('SELF_TARGET_FORBIDDEN'));
    if (targets.self === 'only' && id !== actor.id) issues.push(issue('SELF_TARGET_REQUIRED'));
    if (recheck) {
      if (!player.rights.mayBeTargeted || !targets.statuses.includes(player.status))
        issues.push(issue('TARGET_STATUS'));
      if (targets.teams !== null && (player.teamId === null || !targets.teams.includes(player.teamId)))
        issues.push(issue('TARGET_TEAM'));
    }
  }
  if (moment === 'submission' && resource && targets.repeat !== 'allowed') {
    const earlier = resource.targetHistory.filter(
      (entry) => entry.phaseInstanceId !== intent.phaseInstanceId,
    );
    const forbidden = targets.repeat === 'never' ? earlier : earlier.slice(-1);
    if (forbidden.some((entry) => entry.playerIds.some((id) => intent.declaredTargets.includes(id))))
      issues.push(issue('REPEATED_TARGET'));
  }
  return { valid: issues.length === 0, issues };
}

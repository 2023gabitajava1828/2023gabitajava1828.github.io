import { issue, LIMITS } from './safety';
import { validateGameState, validateScenario } from './validation';
import type { EngineIssue, GameState, Predicate, WinCheckpoint, WinEvaluation } from './types';

export type PredicateEvaluation =
  | { readonly valid: true; readonly value: boolean }
  | { readonly valid: false; readonly issues: readonly EngineIssue[] };

/** Fixed, bounded interpreter. Values cannot request property access, code or external resources. */
function evaluateWithBudget(
  state: GameState,
  predicate: Predicate,
  budget: { remaining: number },
): PredicateEvaluation {
  const charge = (): void => {
    budget.remaining -= 1;
    if (budget.remaining < 0) throw new Error('PREDICATE_BUDGET');
  };
  const count = (teamId: string | null, status: string | null): number => {
    let result = 0;
    for (const player of state.players) {
      charge();
      if ((teamId === null || player.teamId === teamId) && (status === null || player.status === status))
        result += 1;
    }
    return result;
  };
  const compare = (left: number, right: number, comparison: 'eq' | 'lt' | 'lte' | 'gt' | 'gte'): boolean => {
    switch (comparison) {
      case 'eq':
        return left === right;
      case 'lt':
        return left < right;
      case 'lte':
        return left <= right;
      case 'gt':
        return left > right;
      case 'gte':
        return left >= right;
    }
  };
  const evaluate = (node: Predicate, depth: number): boolean => {
    charge();
    if (depth > LIMITS.predicateDepth) throw new Error('PREDICATE_BUDGET');
    switch (node.op) {
      case 'literal':
        return node.value;
      case 'phase-resolved':
        return state.phase !== null && state.phase.resolved === node.value;
      case 'all':
        return node.args.every((child) => evaluate(child, depth + 1));
      case 'any':
        return node.args.some((child) => evaluate(child, depth + 1));
      case 'not':
        return !evaluate(node.arg, depth + 1);
      case 'count-players':
        return compare(count(node.teamId, node.status), node.value, node.compare);
      case 'compare-team-counts':
        return compare(
          count(node.leftTeamId, node.status),
          count(node.rightTeamId, node.status),
          node.compare,
        );
      case 'player-status': {
        const player = state.players.find((entry) => entry.id === node.playerId);
        if (!player) throw new Error('UNKNOWN_PREDICATE_PLAYER');
        return player.status === node.status;
      }
      case 'player-team': {
        const player = state.players.find((entry) => entry.id === node.playerId);
        if (!player) throw new Error('UNKNOWN_PREDICATE_PLAYER');
        return player.teamId === node.teamId;
      }
      default:
        throw new Error('UNKNOWN_PREDICATE');
    }
  };
  try {
    return { valid: true, value: evaluate(predicate, 0) };
  } catch (error) {
    return {
      valid: false,
      issues: [issue(error instanceof Error ? error.message : 'PREDICATE_ERROR', undefined, 'needs-ruling')],
    };
  }
}

export function evaluatePredicate(state: GameState, predicate: Predicate): PredicateEvaluation {
  return evaluateWithBudget(state, predicate, { remaining: LIMITS.evaluationSteps });
}

/** Internal phase-guard helper; the scratch budget is never a caller-owned input. */
export function evaluatePredicates(
  state: GameState,
  predicates: readonly Predicate[],
):
  | { readonly valid: true; readonly values: readonly boolean[] }
  | { readonly valid: false; readonly issues: readonly EngineIssue[] } {
  const budget = { remaining: LIMITS.evaluationSteps };
  const values: boolean[] = [];
  for (const predicate of predicates) {
    const result = evaluateWithBudget(state, predicate, budget);
    if (!result.valid) return result;
    values.push(result.value);
  }
  return { valid: true, values };
}

export { validateTarget } from './targets';
export { resolvePhasePreview } from './resolver';

/** Evaluates only the explicit bounded predicates, without inventing missing tie or victory rules. */
export function evaluateWin(state: GameState, checkpoint: WinCheckpoint = 'manual'): WinEvaluation {
  const valid = validateGameState(state);
  if (!valid.valid) return { status: 'needs-ruling', issues: valid.issues };
  const scenarioValidation = validateScenario(state.scenario);
  if (
    state.scenario.provenance.unresolved.length ||
    scenarioValidation.unsupportedCapabilities.length ||
    state.scenario.winRules.length === 0
  ) {
    return { status: 'needs-ruling', issues: [issue('WIN_RULES_INCOMPLETE', undefined, 'needs-ruling')] };
  }
  const candidates = [];
  const budget = { remaining: LIMITS.evaluationSteps };
  for (const rule of state.scenario.winRules.filter((entry) => entry.checkpoint === checkpoint)) {
    const evaluated = evaluateWithBudget(state, rule.when, budget);
    if (!evaluated.valid) return { status: 'needs-ruling', issues: evaluated.issues };
    if (evaluated.value) candidates.push(rule);
  }
  if (!candidates.length) return { status: 'ongoing' };
  const highest = Math.max(...candidates.map((rule) => rule.priority));
  const winners = candidates.filter((rule) => rule.priority === highest);
  if (winners.length > 1 && winners.some((rule) => !rule.allowShared))
    return { status: 'needs-ruling', issues: [issue('CONFLICTING_WIN_RULES', undefined, 'needs-ruling')] };
  const teamIds = [...new Set(winners.flatMap((rule) => rule.winnerTeamIds))].sort();
  return {
    status: 'resolved',
    outcome: {
      kind: 'winners',
      winnerTeamIds: teamIds,
      winnerPlayerIds: [],
      basis: 'rule',
      reason: `rules:${winners
        .map((rule) => rule.id)
        .sort()
        .join(',')}`,
      ruleRefs: [...new Set(winners.flatMap((rule) => rule.ruleRefs))].sort(),
    },
  };
}

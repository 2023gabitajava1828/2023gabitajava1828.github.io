import { createGame } from '../../src/domain';
import type { GameState, ScenarioDefinition, VotingStageV1 } from '../../src/domain';
import { createInput, run, syntheticScenario } from './fixtures';

export function votingStage(change: Partial<VotingStageV1> = {}): VotingStageV1 {
  const eligible = { statuses: ['alive'] as const, teamIds: null, roleIds: null, requireRight: true };
  return {
    id: 'decision',
    publicLabel: { fa: 'رای نهایی', en: 'Decision vote' },
    voters: eligible,
    candidates: eligible,
    eligibilityMoment: 'opening',
    selfVote: true,
    abstention: true,
    completeness: 'all-eligible',
    minimumBallots: 1,
    denominator: 'eligible-voters',
    threshold: { minimumVotes: 1, numerator: 1, denominator: 2, comparison: 'gt' },
    selection: 'highest-qualified',
    tie: 'no-selection',
    maxRounds: 1,
    exhaustedTie: 'no-selection',
    candidateSource: 'explicit',
    resultEffect: 'none',
    visibility: 'public',
    ...change,
  };
}

/** Explicit synthetic policy. No real publisher or named scenario is represented. */
export function votingGame(
  count = 4,
  stages = [votingStage()],
  configure?: (scenario: ScenarioDefinition) => ScenarioDefinition,
): GameState {
  const base = syntheticScenario();
  let scenario: ScenarioDefinition = {
    ...base,
    id: 'synthetic-voting',
    familyId: 'synthetic-voting',
    presets: [],
    execution: 'assisted',
    requiredCapabilities: ['phase-voting.v1'],
    roles: base.roles.map((role) => ({ ...role, abilities: [] })),
    initialPhaseId: 'day',
    phases: base.phases.map((phase) => ({
      ...phase,
      wakeOrder: [],
      collectionOrder: [],
      effectOrder: [],
      resolution: 'manual',
      ...(phase.id === 'day' ? { voting: { version: 1, stages } } : {}),
    })),
  };
  if (configure) scenario = configure(scenario);
  const created = createGame({ ...createInput(count), scenario });
  if (created.status !== 'accepted') throw new Error(JSON.stringify(created));
  let state = run(created.nextState, {
    type: 'set-allocation',
    method: 'manual',
    allocation: created.nextState.players.map((player, index) => ({
      playerId: player.id,
      roleId: index === count - 1 ? 'opponent' : 'ordinary',
    })),
  }).state;
  return run(state, { type: 'start-game' }).state;
}

export function castBallots(state: GameState, targets: readonly (string | null)[]): GameState {
  for (const [index, targetId] of targets.entries())
    state = run(state, { type: 'record-vote', voterId: `p${index + 1}`, targetId }).state;
  return state;
}

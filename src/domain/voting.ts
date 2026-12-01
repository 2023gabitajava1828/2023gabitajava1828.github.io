import { cloneJson, issue, sameJson, validTimestamp } from './safety';
import type {
  EngineIssue,
  GameCommand,
  GameEventType,
  GamePosition,
  GameState,
  PublicVotingView,
  ScenarioDefinition,
  VoteRecord,
  VotingEligibility,
  VotingResult,
  VotingStageV1,
  VotingState,
} from './types';

export type VotingCommand = Extract<
  GameCommand,
  { type: 'open-vote' | 'record-vote' | 'remove-vote' | 'close-vote' }
>;
export type VotingPlan =
  | { status: 'accepted'; position: GamePosition; eventType: GameEventType; publicFactId?: string }
  | { status: 'rejected' | 'needs-ruling'; issues: readonly EngineIssue[] };
const refused = (code: string): VotingPlan => ({ status: 'rejected', issues: [issue(code)] });

function eligiblePlayerIds(
  state: Pick<GamePosition, 'players'>,
  selector: VotingEligibility,
  right: 'mayVote' | 'mayBeTargeted',
): string[] {
  const teams = selector.teamIds === null ? null : new Set(selector.teamIds);
  const roles = selector.roleIds === null ? null : new Set(selector.roleIds);
  return state.players
    .filter(
      (player) =>
        selector.statuses.includes(player.status) &&
        (!selector.requireRight || player.rights[right]) &&
        (teams === null || (player.teamId !== null && teams.has(player.teamId))) &&
        (roles === null || (player.roleId !== null && roles.has(player.roleId))),
    )
    .map((player) => player.id);
}
export function votingEligibleVoterIds(state: Pick<GamePosition, 'players'>, stage: VotingStageV1): string[] {
  return eligiblePlayerIds(state, stage.voters, 'mayVote');
}
export function votingEligibleCandidateIds(
  state: Pick<GamePosition, 'players'>,
  stage: VotingStageV1,
): string[] {
  return eligiblePlayerIds(state, stage.candidates, 'mayBeTargeted');
}

export function calculateVotingResult(
  stage: VotingStageV1,
  round: number,
  candidateIds: readonly string[],
  eligibleVoterIds: readonly string[],
  votes: readonly VoteRecord[],
  nextStageId: string | null,
): VotingResult {
  const totals = new Map(candidateIds.map((id) => [id, 0]));
  let abstentions = 0;
  for (const vote of votes)
    if (vote.targetId === null) abstentions += 1;
    else totals.set(vote.targetId, (totals.get(vote.targetId) ?? 0) + 1);
  const counts = candidateIds.map((playerId) => ({ playerId, votes: totals.get(playerId)! }));
  const denominator =
    stage.denominator === 'eligible-voters'
      ? eligibleVoterIds.length
      : stage.denominator === 'cast-ballots'
        ? votes.length
        : votes.length - abstentions;
  const threshold = stage.threshold;
  const qualified =
    denominator === 0
      ? []
      : counts.filter((entry) => {
          const left = entry.votes * threshold.denominator;
          const right = denominator * threshold.numerator;
          return (
            entry.votes >= threshold.minimumVotes &&
            (threshold.comparison === 'gt' ? left > right : left >= right)
          );
        });
  const highest = Math.max(0, ...qualified.map((entry) => entry.votes));
  const leaders = qualified.filter((entry) => entry.votes === highest).map((entry) => entry.playerId);
  const tiedPlayerIds = stage.selection === 'highest-qualified' && leaders.length > 1 ? leaders : [];
  let selectedPlayerIds =
    stage.selection === 'all-qualified' ? qualified.map((entry) => entry.playerId) : leaders;
  let disposition: VotingResult['disposition'] = selectedPlayerIds.length ? 'selected' : 'no-selection';
  if (tiedPlayerIds.length) {
    const decision = stage.tie === 'revote' && round >= stage.maxRounds ? stage.exhaustedTie : stage.tie;
    if (decision === 'revote') {
      selectedPlayerIds = [];
      disposition = 'revote';
    } else if (decision === 'no-selection') {
      selectedPlayerIds = [];
      disposition = 'no-selection';
    }
  }
  return {
    counts,
    abstentions,
    ballots: votes.length,
    denominator,
    selectedPlayerIds,
    tiedPlayerIds,
    disposition,
    nextStageId: disposition === 'revote' ? stage.id : selectedPlayerIds.length ? nextStageId : null,
  };
}

export function publicVotingView(voting: VotingState, stage: VotingStageV1): PublicVotingView {
  return cloneJson({
    ballotId: voting.id,
    stageId: voting.stageId,
    publicLabel: stage.publicLabel,
    round: voting.round,
    candidateIds: voting.candidateIds,
    status: voting.closedAt === null ? 'open' : 'closed',
    tally: voting.result
      ? {
          counts: voting.result.counts.map((count) => ({ playerId: count.playerId, votes: count.votes })),
          abstentions: voting.result.abstentions,
          ballots: voting.result.ballots,
          denominator: voting.result.denominator,
          selectedPlayerIds: [...voting.result.selectedPlayerIds],
          tiedPlayerIds: [...voting.result.tiedPlayerIds],
          disposition: voting.result.disposition,
          nextStageId: voting.result.nextStageId,
        }
      : null,
  });
}

function ballotProblem(
  vote: VoteRecord,
  stage: VotingStageV1,
  voters: ReadonlySet<string>,
  candidates: ReadonlySet<string>,
): string | null {
  if (!voters.has(vote.voterId)) return 'VOTE_VOTER_INELIGIBLE';
  if (vote.targetId === null) return stage.abstention ? null : 'ABSTENTION_FORBIDDEN';
  if (!candidates.has(vote.targetId)) return 'VOTE_TARGET_NOT_CANDIDATE';
  return !stage.selfVote && vote.targetId === vote.voterId ? 'SELF_VOTE_FORBIDDEN' : null;
}

export function planVotingCommand(
  state: GameState,
  position: GamePosition,
  command: VotingCommand,
  at: string,
): VotingPlan {
  if (state.lifecycle !== 'active' || !state.phase) return refused('PHASE_NOT_COLLECTING');
  const phase = state.scenario.phases.find((entry) => entry.id === state.phase!.phaseId)!;
  const policy = phase.voting;
  if (!policy) return refused('VOTING_POLICY_REQUIRED');
  if (!state.scenario.requiredCapabilities.includes('phase-voting.v1'))
    return {
      status: 'needs-ruling',
      issues: [
        {
          ...issue('MECHANIC_CAPABILITY_REQUIRED', undefined, 'needs-ruling'),
          params: { capability: 'phase-voting.v1' },
        },
      ],
    };
  if (
    phase.resolution !== 'manual' ||
    state.scenario.roles.some((role) => role.abilities.some((ability) => ability.phaseIds.includes(phase.id)))
  )
    return {
      status: 'needs-ruling',
      issues: [issue('VOTING_ACTIONS_REQUIRE_SEPARATE_PHASES', undefined, 'needs-ruling')],
    };
  if (state.scenario.execution === 'manual' || state.scenario.provenance.unresolved.length)
    return {
      status: 'needs-ruling',
      issues: [issue('MANUAL_RESOLUTION_REQUIRED', undefined, 'needs-ruling')],
    };

  const accept = (
    voting: VotingState,
    eventType: GameEventType,
    changes: Partial<GamePosition> = {},
  ): VotingPlan => {
    const stage = policy.stages.find((entry) => entry.id === voting.stageId)!;
    const published =
      stage.visibility === 'public' && eventType !== 'vote.recorded' && eventType !== 'vote.removed';
    return {
      status: 'accepted',
      eventType,
      position: {
        ...position,
        ...changes,
        voting,
        ...(published
          ? { publicState: { ...position.publicState, voting: publicVotingView(voting, stage) } }
          : {}),
      },
      ...(published ? { publicFactId: voting.id } : {}),
    };
  };
  if (command.type === 'open-vote') {
    if (state.phase.resolved) return refused('VOTE_COMPLETE');
    const previous = state.voting;
    if (previous && previous.closedAt === null) return refused('VOTE_ALREADY_OPEN');
    const expectedStageId = previous ? previous.result?.nextStageId : policy.stages[0]!.id;
    if (!expectedStageId || command.stageId !== expectedStageId) return refused('VOTE_STAGE_ORDER');
    const stageIndex = policy.stages.findIndex((entry) => entry.id === command.stageId);
    const stage = policy.stages[stageIndex]!;
    const revote = previous?.result?.disposition === 'revote';
    const round = revote ? previous.round + 1 : 1;
    if (round > stage.maxRounds) return refused('VOTE_ROUND_LIMIT');
    const eligible = new Set(votingEligibleCandidateIds(state, stage));
    if (
      !command.candidateIds.length ||
      new Set(command.candidateIds).size !== command.candidateIds.length ||
      command.candidateIds.some((id) => !eligible.has(id))
    )
      return refused('VOTE_CANDIDATE_INELIGIBLE');
    const fromPrevious = revote
      ? previous.result!.tiedPlayerIds
      : stage.candidateSource === 'previous-selected'
        ? previous?.result?.selectedPlayerIds
        : undefined;
    if (
      fromPrevious &&
      !sameJson(
        command.candidateIds,
        fromPrevious.filter((id) => eligible.has(id)),
      )
    )
      return refused('VOTE_CANDIDATE_SOURCE');
    const voting: VotingState = {
      id: `vote:${state.phase.number}:${stageIndex + 1}:${round}`,
      phaseInstanceId: state.phase.id,
      stageId: stage.id,
      round,
      candidateIds: [...command.candidateIds],
      eligibleVoterIds: votingEligibleVoterIds(state, stage),
      openedAt: at,
      closedAt: null,
      result: null,
    };
    return accept(voting, 'vote.opened', { votes: [] });
  }
  const voting = state.voting;
  if (!voting) return refused('VOTE_NOT_OPEN');
  if (voting.closedAt !== null) return refused('VOTE_ALREADY_CLOSED');
  if (state.phase.resolved) return refused('PHASE_NOT_COLLECTING');
  const stageIndex = policy.stages.findIndex((entry) => entry.id === voting.stageId);
  const stage = policy.stages[stageIndex]!;
  const voters =
    stage.eligibilityMoment === 'opening' ? voting.eligibleVoterIds : votingEligibleVoterIds(state, stage);
  const eligibleCandidates = new Set(votingEligibleCandidateIds(state, stage));
  const candidates =
    stage.eligibilityMoment === 'opening'
      ? voting.candidateIds
      : voting.candidateIds.filter((id) => eligibleCandidates.has(id));
  const voterSet = new Set(voters),
    candidateSet = new Set(candidates);
  if (command.type === 'record-vote') {
    const vote: VoteRecord = {
      phaseInstanceId: state.phase.id,
      ballotId: voting.id,
      voterId: command.voterId,
      targetId: command.targetId,
    };
    const problem = ballotProblem(vote, stage, voterSet, candidateSet);
    if (problem) return refused(problem);
    return accept(voting, 'vote.recorded', {
      votes: [...state.votes.filter((entry) => entry.voterId !== vote.voterId), vote],
    });
  }
  if (command.type === 'remove-vote') {
    if (!state.votes.some((vote) => vote.voterId === command.voterId)) return refused('VOTE_NOT_RECORDED');
    return accept(voting, 'vote.removed', {
      votes: state.votes.filter((vote) => vote.voterId !== command.voterId),
    });
  }
  for (const vote of state.votes) {
    const problem = ballotProblem(vote, stage, voterSet, candidateSet);
    if (problem) return refused(problem);
  }
  const recordedVoters = new Set(state.votes.map((vote) => vote.voterId));
  if (stage.completeness === 'all-eligible' && voters.some((id) => !recordedVoters.has(id)))
    return refused('VOTE_INCOMPLETE');
  if (state.votes.length < stage.minimumBallots) return refused('VOTE_MINIMUM_BALLOTS');
  const result = calculateVotingResult(
    stage,
    voting.round,
    candidates,
    voters,
    state.votes,
    policy.stages[stageIndex + 1]?.id ?? null,
  );
  const closed: VotingState = {
    ...voting,
    candidateIds: candidates,
    eligibleVoterIds: voters,
    closedAt: at,
    result,
  };
  const complete = result.nextStageId === null;
  const selected = new Set(result.selectedPlayerIds);
  return accept(closed, 'vote.closed', {
    phase: { ...state.phase, resolved: complete },
    players:
      complete && stage.resultEffect === 'eliminate-selected'
        ? state.players.map((player) =>
            selected.has(player.id) && player.status === 'alive'
              ? { ...player, status: 'eliminated' }
              : player,
          )
        : state.players,
  });
}

export function votingPositionIssues(position: GamePosition, scenario: ScenarioDefinition): EngineIssue[] {
  const issues: EngineIssue[] = [];
  const fail = (code: string) => issues.push(issue(code, ['voting']));
  const phase = scenario.phases.find((entry) => entry.id === position.phase?.phaseId);
  const policy = phase?.voting;
  const voting = position.voting;
  const people = new Set(position.players.map((player) => player.id));
  if (!voting) {
    if (policy && position.phase?.resolved) fail('VOTE_CLOSURE_REQUIRED');
    if (
      (policy && position.votes.length) ||
      position.votes.some((vote) => vote.ballotId !== undefined) ||
      position.publicState.voting
    )
      fail('VOTE_STATE_REQUIRED');
    return issues;
  }
  const stageIndex = policy?.stages.findIndex((stage) => stage.id === voting.stageId) ?? -1;
  if (!policy || stageIndex < 0 || !position.phase) {
    fail('VOTE_STAGE_ORDER');
    return issues;
  }
  const stage = policy.stages[stageIndex]!;
  if (
    !scenario.requiredCapabilities.includes('phase-voting.v1') ||
    phase?.resolution !== 'manual' ||
    scenario.execution === 'manual' ||
    scenario.roles.some((role) => role.abilities.some((ability) => ability.phaseIds.includes(phase!.id)))
  )
    fail('RESOLUTION_CAPABILITY');
  if (
    voting.id !== `vote:${position.phase.number}:${stageIndex + 1}:${voting.round}` ||
    voting.phaseInstanceId !== position.phase.id ||
    voting.round > stage.maxRounds ||
    (voting.round > 1 && stage.tie !== 'revote')
  )
    fail('VOTE_IDENTITY');
  if (
    !validTimestamp(voting.openedAt) ||
    voting.openedAt < position.phase.startedAt ||
    (voting.closedAt !== null && (!validTimestamp(voting.closedAt) || voting.closedAt < voting.openedAt))
  )
    fail('VOTE_TIMESTAMP');
  for (const ids of [voting.candidateIds, voting.eligibleVoterIds])
    if (new Set(ids).size !== ids.length || ids.some((id) => !people.has(id))) fail('VOTE_IDENTITY');
  if (voting.closedAt === null && !voting.candidateIds.length) fail('VOTE_CANDIDATE_INELIGIBLE');
  const frozen = voting.closedAt !== null || stage.eligibilityMoment === 'opening';
  const allowedVoters = new Set(frozen ? voting.eligibleVoterIds : people);
  const allowedCandidates = new Set(voting.candidateIds);
  for (const vote of position.votes) {
    if (vote.ballotId !== voting.id) fail('VOTE_IDENTITY');
    const problem = ballotProblem(vote, stage, allowedVoters, allowedCandidates);
    if (problem) fail(problem);
  }
  if ((voting.closedAt === null) !== (voting.result === null)) fail('VOTE_RESULT_STATE');
  if (voting.result) {
    const expected = calculateVotingResult(
      stage,
      voting.round,
      voting.candidateIds,
      voting.eligibleVoterIds,
      position.votes,
      policy.stages[stageIndex + 1]?.id ?? null,
    );
    if (!sameJson(voting.result, expected)) fail('VOTE_RESULT_MISMATCH');
    const recordedVoters = new Set(position.votes.map((vote) => vote.voterId));
    if (
      stage.completeness === 'all-eligible' &&
      voting.eligibleVoterIds.some((id) => !recordedVoters.has(id))
    )
      fail('VOTE_INCOMPLETE');
    if (position.votes.length < stage.minimumBallots) fail('VOTE_MINIMUM_BALLOTS');
    if (position.phase.resolved !== (expected.nextStageId === null)) fail('VOTE_PHASE_STATE');
  } else if (position.phase.resolved) fail('VOTE_CLOSURE_REQUIRED');
  const stoppedOpen =
    voting.closedAt === null &&
    (position.lifecycle === 'finished' ||
      (position.lifecycle === 'archived' && position.archivedFrom === 'finished'));
  let expectedPublicIndex = stage.visibility === 'public' ? stageIndex : -1;
  if (stage.visibility === 'moderator')
    for (let index = 0; index < stageIndex; index += 1)
      if (policy.stages[index]!.visibility === 'public') expectedPublicIndex = index;
  if (stage.visibility === 'public') {
    if (
      stoppedOpen
        ? position.publicState.voting !== undefined
        : !sameJson(position.publicState.voting, publicVotingView(voting, stage))
    )
      fail('VOTE_PUBLIC_MISMATCH');
  } else if (expectedPublicIndex >= 0 !== (position.publicState.voting !== undefined))
    fail('VOTE_PUBLIC_MISMATCH');
  if (position.publicState.voting) {
    const known = /^vote:([1-9][0-9]*):([1-9][0-9]*):([1-9][0-9]*)$/.exec(
      position.publicState.voting.ballotId,
    );
    if (
      !known ||
      Number(known[1]) !== position.phase.number ||
      Number(known[2]) > policy.stages.length ||
      Number(known[3]) > policy.stages[Number(known[2]) - 1]!.maxRounds
    )
      fail('VOTE_PUBLIC_MISMATCH');
    else {
      const publishedStage = policy.stages[Number(known[2]) - 1]!;
      const published = position.publicState.voting;
      if (
        Number(known[2]) - 1 !== expectedPublicIndex ||
        publishedStage.visibility !== 'public' ||
        published.stageId !== publishedStage.id ||
        published.round !== Number(known[3]) ||
        !sameJson(published.publicLabel, publishedStage.publicLabel) ||
        published.candidateIds.some((id) => !people.has(id)) ||
        (published.status === 'open') !== (published.tally === null) ||
        (published.tally &&
          (!sameJson(
            published.tally.counts.map((count) => count.playerId),
            published.candidateIds,
          ) ||
            published.tally.counts.reduce((sum, count) => sum + count.votes, published.tally.abstentions) !==
              published.tally.ballots ||
            (published.tally.nextStageId !== null &&
              !policy.stages.some((entry) => entry.id === published.tally!.nextStageId)) ||
            [...published.tally.selectedPlayerIds, ...published.tally.tiedPlayerIds].some(
              (id) => !published.candidateIds.includes(id),
            )))
      )
        fail('VOTE_PUBLIC_MISMATCH');
      if (
        stage.visibility === 'moderator' &&
        (published.status !== 'closed' ||
          published.tally?.disposition !== 'selected' ||
          published.tally.nextStageId !== policy.stages[expectedPublicIndex + 1]?.id)
      )
        fail('VOTE_PUBLIC_MISMATCH');
    }
  }
  return issues;
}

import { describe, expect, it } from 'vitest';
import {
  executeCommand,
  projectPublicGame,
  replayGame,
  validateGameState,
  validateScenario,
} from '../../src/domain';
import type { GameCommand, GameState } from '../../src/domain';
import { clone, envelope, run, started, syntheticScenario } from './fixtures';
import { castBallots, votingGame, votingStage } from './voting-fixtures';

const open = (state: GameState, candidateIds = ['p3', 'p4'], stageId = 'decision') =>
  run(state, { type: 'open-vote', stageId, candidateIds });
const close = (state: GameState) => run(state, { type: 'close-vote' });
const rejected = (state: GameState, command: GameCommand, code: string) => {
  const before = clone(state);
  const result = executeCommand(state, envelope(state, command));
  expect(result.status).toBe('rejected');
  if (result.status === 'rejected') expect(result.issues.some((issue) => issue.code === code)).toBe(true);
  expect(result).not.toHaveProperty('events');
  expect(state).toEqual(before);
};

describe('explicit denominator and threshold semantics', () => {
  it.each([
    [9, 'gt', ['p9', 'p9', 'p9', 'p9', 'p9', 'p8', 'p8', 'p8', 'p8'], ['p9']],
    [10, 'gt', ['p10', 'p10', 'p10', 'p10', 'p10', 'p9', 'p9', 'p9', 'p9', null], []],
    [10, 'gte', ['p10', 'p10', 'p10', 'p10', 'p10', 'p9', 'p9', 'p9', 'p9', null], ['p10']],
  ] as const)('counts %i voters using %s half threshold', (count, comparison, targets, winners) => {
    const stage = votingStage({ threshold: { minimumVotes: 1, numerator: 1, denominator: 2, comparison } });
    let state = open(votingGame(count, [stage]), [`p${count - 1}`, `p${count}`]).state;
    state = castBallots(state, targets);
    state = close(state).state;
    expect(state.voting!.result!.denominator).toBe(count);
    expect(state.voting!.result!.selectedPlayerIds).toEqual(winners);
  });

  it.each(['eligible-voters', 'cast-ballots', 'non-abstaining'] as const)(
    'uses the declared %s denominator with partial ballots',
    (denominator) => {
      let state = open(
        votingGame(4, [votingStage({ completeness: 'recorded-only', minimumBallots: 2, denominator })]),
      ).state;
      state = castBallots(state, ['p4', 'p4']);
      state = close(state).state;
      expect(state.voting!.result!.denominator).toBe(denominator === 'eligible-voters' ? 4 : 2);
      expect(state.voting!.result!.selectedPlayerIds).toEqual(
        denominator === 'eligible-voters' ? [] : ['p4'],
      );
    },
  );

  it('counts abstentions as ballots while excluding them from a non-abstaining denominator', () => {
    let state = open(votingGame(4, [votingStage({ denominator: 'non-abstaining' })])).state;
    state = close(castBallots(state, ['p4', 'p4', 'p3', null])).state;
    expect(state.voting!.result).toMatchObject({
      ballots: 4,
      abstentions: 1,
      denominator: 3,
      selectedPlayerIds: ['p4'],
    });
  });

  it('never qualifies a zero denominator and permits an explicitly empty recorded-only round', () => {
    let state = open(votingGame(4, [votingStage({ denominator: 'non-abstaining' })])).state;
    state = close(castBallots(state, [null, null, null, null])).state;
    expect(state.voting!.result).toMatchObject({
      denominator: 0,
      selectedPlayerIds: [],
      disposition: 'no-selection',
    });
    const empty = close(
      open(
        votingGame(4, [
          votingStage({ completeness: 'recorded-only', minimumBallots: 0, denominator: 'cast-ballots' }),
        ]),
      ).state,
    ).state;
    expect(empty.voting!.result).toMatchObject({ ballots: 0, denominator: 0, selectedPlayerIds: [] });
  });
});

describe('ballot eligibility and atomic refusal', () => {
  it('refuses incomplete and empty required ballots without partial result changes', () => {
    let state = open(votingGame()).state;
    rejected(state, { type: 'close-vote' }, 'VOTE_INCOMPLETE');
    state = castBallots(state, ['p4', 'p4', 'p4']);
    rejected(state, { type: 'close-vote' }, 'VOTE_INCOMPLETE');
    const empty = open(
      votingGame(4, [votingStage({ completeness: 'recorded-only', minimumBallots: 1 })]),
    ).state;
    rejected(empty, { type: 'close-vote' }, 'VOTE_MINIMUM_BALLOTS');
  });

  it('refuses self-votes, forbidden abstention, noncandidates and ineligible voters', () => {
    const stage = votingStage({ selfVote: false, abstention: false });
    const state = open(votingGame(4, [stage]), ['p1', 'p4']).state;
    rejected(state, { type: 'record-vote', voterId: 'p1', targetId: 'p1' }, 'SELF_VOTE_FORBIDDEN');
    rejected(state, { type: 'record-vote', voterId: 'p1', targetId: null }, 'ABSTENTION_FORBIDDEN');
    rejected(state, { type: 'record-vote', voterId: 'p1', targetId: 'p2' }, 'VOTE_TARGET_NOT_CANDIDATE');
    rejected(state, { type: 'record-vote', voterId: 'missing', targetId: 'p4' }, 'VOTE_VOTER_INELIGIBLE');
  });

  it('edits and removes one voter ballot, then seals changes when closed', () => {
    let state = open(votingGame()).state;
    state = run(state, { type: 'record-vote', voterId: 'p1', targetId: 'p3' }).state;
    state = run(state, { type: 'record-vote', voterId: 'p1', targetId: 'p4' }).state;
    expect(state.votes).toHaveLength(1);
    state = run(state, { type: 'remove-vote', voterId: 'p1' }).state;
    expect(state.votes).toEqual([]);
    state = close(castBallots(state, ['p4', 'p4', 'p4', 'p3'])).state;
    rejected(state, { type: 'close-vote' }, 'VOTE_ALREADY_CLOSED');
    expect(
      executeCommand(state, envelope(state, { type: 'record-vote', voterId: 'p1', targetId: 'p3' })).status,
    ).toBe('rejected');
    rejected(state, { type: 'remove-vote', voterId: 'p1' }, 'VOTE_ALREADY_CLOSED');
    rejected(state, { type: 'undo-command' }, 'NOTHING_TO_UNDO');
  });

  it.each(['opening', 'closing'] as const)(
    'handles voter death at the declared %s eligibility moment',
    (eligibilityMoment) => {
      let state = open(votingGame(4, [votingStage({ eligibilityMoment })])).state;
      state = run(state, { type: 'record-vote', voterId: 'p1', targetId: 'p4' }).state;
      state = run(state, {
        type: 'record-manual-ruling',
        rulingId: 'source-death',
        issueCodes: [],
        reason: 'Synthetic mid-ballot status change',
        effects: [{ kind: 'set-status', playerId: 'p1', status: 'eliminated' }],
        resolvesPhase: false,
      }).state;
      if (eligibilityMoment === 'closing') {
        rejected(state, { type: 'close-vote' }, 'VOTE_VOTER_INELIGIBLE');
        state = run(state, { type: 'remove-vote', voterId: 'p1' }).state;
      }
      for (const id of ['p2', 'p3', 'p4'])
        state = run(state, { type: 'record-vote', voterId: id, targetId: 'p4' }).state;
      state = close(state).state;
      expect(state.voting!.result).toMatchObject({
        denominator: eligibilityMoment === 'opening' ? 4 : 3,
        selectedPlayerIds: ['p4'],
      });
    },
  );

  it('rechecks closing candidates and requires removal of a ballot for an eliminated candidate', () => {
    let state = open(votingGame(4, [votingStage({ eligibilityMoment: 'closing' })])).state;
    state = run(state, { type: 'record-vote', voterId: 'p1', targetId: 'p4' }).state;
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'target-death',
      issueCodes: [],
      reason: 'Synthetic candidate status change',
      effects: [{ kind: 'set-status', playerId: 'p4', status: 'eliminated' }],
      resolvesPhase: false,
    }).state;
    rejected(state, { type: 'close-vote' }, 'VOTE_TARGET_NOT_CANDIDATE');
    state = run(state, { type: 'remove-vote', voterId: 'p1' }).state;
    state = castBallots(state, ['p3', 'p3', 'p3']);
    state = close(state).state;
    expect(state.voting!.candidateIds).toEqual(['p3']);
    expect(state.voting!.result!.selectedPlayerIds).toEqual(['p3']);
  });

  it('uses explicit team and role selectors without exposing them publicly', () => {
    const base = votingStage();
    const stage = votingStage({
      voters: { ...base.voters, teamIds: ['town'], roleIds: ['ordinary'] },
      candidates: { ...base.candidates, teamIds: ['opposition'] },
    });
    let state = open(votingGame(4, [stage]), ['p4']).state;
    expect(state.voting!.eligibleVoterIds).toEqual(['p1', 'p2', 'p3']);
    rejected(state, { type: 'record-vote', voterId: 'p4', targetId: 'p4' }, 'VOTE_VOTER_INELIGIBLE');
    state = close(castBallots(state, ['p4', 'p4', 'p4'])).state;
    expect(JSON.stringify(projectPublicGame(state))).not.toMatch(
      /roleIds|teamIds|ordinary|opposition|eligibleVoterIds|SECRET_/,
    );
  });

  it('uses an explicit right override and life selector without inheriting the legacy voter rule', () => {
    const base = votingStage();
    let state = votingGame(4, [
      votingStage({ voters: { ...base.voters, statuses: ['eliminated'], requireRight: false } }),
    ]);
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'special-voter',
      issueCodes: [],
      reason: 'Synthetic explicit eligibility example',
      effects: [
        { kind: 'set-status', playerId: 'p1', status: 'eliminated' },
        {
          kind: 'set-rights',
          playerId: 'p1',
          rights: { mayAct: true, mayVote: false, maySpeak: true, mayBeTargeted: true },
        },
      ],
      resolvesPhase: false,
    }).state;
    state = open(state, ['p4']).state;
    expect(state.voting!.eligibleVoterIds).toEqual(['p1']);
    state = run(state, { type: 'record-vote', voterId: 'p1', targetId: 'p4' }).state;
    state = close(state).state;
    expect(state.voting!.result).toMatchObject({ ballots: 1, denominator: 1, selectedPlayerIds: ['p4'] });
  });

  it('keeps expected-revision protection on ballot edits', () => {
    const state = open(votingGame()).state;
    const request = envelope(state, { type: 'record-vote', voterId: 'p1', targetId: 'p4' });
    const accepted = executeCommand(state, request);
    expect(accepted.status).toBe('accepted');
    if (accepted.status === 'accepted')
      expect(executeCommand(accepted.nextState, { ...request, commandId: 'stale-ballot' })).toMatchObject({
        status: 'rejected',
        issues: [{ code: 'STALE_REVISION' }],
      });
  });
});

describe('bounded ties and stage transitions', () => {
  const revote = votingStage({
    threshold: { minimumVotes: 1, numerator: 0, denominator: 1, comparison: 'gt' },
    tie: 'revote',
    maxRounds: 2,
  });
  it('records a pending tie and requires the exact tied candidates for a second round', () => {
    let state = open(votingGame(4, [revote])).state;
    const first = close(castBallots(state, ['p3', 'p3', 'p4', 'p4']));
    expect(first.state.voting!.result).toMatchObject({
      disposition: 'revote',
      tiedPlayerIds: ['p3', 'p4'],
      selectedPlayerIds: [],
      nextStageId: 'decision',
    });
    expect(first.state.phase!.resolved).toBe(false);
    rejected(
      first.state,
      { type: 'open-vote', stageId: 'decision', candidateIds: ['p3'] },
      'VOTE_CANDIDATE_SOURCE',
    );
    const second = open(first.state);
    expect(second.state.voting!.round).toBe(2);
    expect(second.state.votes).toEqual([]);
    expect(first.event.payload.position).toMatchObject({
      voting: { round: 1, result: { disposition: 'revote' } },
    });
    state = close(castBallots(second.state, ['p3', 'p3', 'p3', 'p4'])).state;
    expect(state.voting!.result!.selectedPlayerIds).toEqual(['p3']);
    expect(state.phase!.resolved).toBe(true);
    rejected(state, { type: 'open-vote', stageId: 'decision', candidateIds: ['p3', 'p4'] }, 'VOTE_COMPLETE');
  });

  it.each(['no-selection', 'select-all'] as const)(
    'uses the explicit %s behavior at the round limit',
    (exhaustedTie) => {
      let state = open(votingGame(4, [{ ...revote, exhaustedTie }])).state;
      state = close(castBallots(state, ['p3', 'p3', 'p4', 'p4'])).state;
      state = open(state).state;
      state = close(castBallots(state, ['p3', 'p3', 'p4', 'p4'])).state;
      expect(state.voting!.result!.selectedPlayerIds).toEqual(
        exhaustedTie === 'select-all' ? ['p3', 'p4'] : [],
      );
      expect(state.phase!.resolved).toBe(true);
    },
  );

  it('pins next-stage candidates and applies only the explicit final elimination effect', () => {
    const nomination = votingStage({
      id: 'nomination',
      selection: 'all-qualified',
      threshold: { minimumVotes: 1, numerator: 0, denominator: 1, comparison: 'gt' },
    });
    const final = votingStage({
      id: 'final',
      candidateSource: 'previous-selected',
      resultEffect: 'eliminate-selected',
    });
    let state = votingGame(4, [nomination, final]);
    rejected(state, { type: 'open-vote', stageId: 'final', candidateIds: ['p3', 'p4'] }, 'VOTE_STAGE_ORDER');
    state = open(state, ['p3', 'p4'], 'nomination').state;
    state = close(castBallots(state, ['p3', 'p3', 'p4', 'p4'])).state;
    expect(state.phase!.resolved).toBe(false);
    rejected(
      state,
      { type: 'open-vote', stageId: 'nomination', candidateIds: ['p3', 'p4'] },
      'VOTE_STAGE_ORDER',
    );
    rejected(state, { type: 'open-vote', stageId: 'final', candidateIds: ['p4'] }, 'VOTE_CANDIDATE_SOURCE');
    state = open(state, ['p3', 'p4'], 'final').state;
    state = close(castBallots(state, ['p3', 'p3', 'p3', 'p4'])).state;
    expect(state.players.find((player) => player.id === 'p3')!.status).toBe('eliminated');
    expect(projectPublicGame(state).players.find((player) => player.id === 'p3')!.status).toBe('alive');
    state = run(state, {
      type: 'announce-phase-result',
      text: 'The selected synthetic candidate is eliminated.',
    }).state;
    expect(projectPublicGame(state).players.find((player) => player.id === 'p3')!.status).toBe('eliminated');
    state = run(state, { type: 'advance-phase', nextPhaseId: 'night' }).state;
    expect(state).not.toHaveProperty('voting');
    expect(state.publicState).not.toHaveProperty('voting');
    expect(projectPublicGame(state)).not.toHaveProperty('voting');
  });
});

describe('voting history, import and privacy', () => {
  it('preserves the legacy manual tally and its omitted policy fields', () => {
    let state = started();
    state = run(state, {
      type: 'record-manual-ruling',
      rulingId: 'night-result',
      reason: 'Synthetic manual night',
      issueCodes: [],
      effects: [],
      resolvesPhase: true,
    }).state;
    state = run(state, { type: 'announce-phase-result', text: 'No status changes.' }).state;
    state = run(state, { type: 'advance-phase', nextPhaseId: 'day' }).state;
    state = run(state, { type: 'record-vote', voterId: 'p1', targetId: 'p2' }).state;
    expect(state.votes).toEqual([{ phaseInstanceId: state.phase!.id, voterId: 'p1', targetId: 'p2' }]);
    expect(state).not.toHaveProperty('voting');
    expect(projectPublicGame(state)).not.toHaveProperty('voting');
    expect(state.players.every((player) => player.status === 'alive')).toBe(true);
    rejected(state, { type: 'close-vote' }, 'VOTING_POLICY_REQUIRED');
  });
  it('keeps ballots private, preserves public tally until closure and replays accepted commands', () => {
    const base = votingGame();
    const opened = open(base);
    const first = run(opened.state, { type: 'record-vote', voterId: 'p1', targetId: 'p4' });
    expect(projectPublicGame(first.state).voting).toMatchObject({ status: 'open', tally: null });
    let state = first.state;
    const events = [opened.event, first.event];
    for (const id of ['p2', 'p3', 'p4']) {
      const vote = run(state, { type: 'record-vote', voterId: id, targetId: 'p4' });
      events.push(vote.event);
      state = vote.state;
    }
    const closed = close(state);
    events.push(closed.event);
    expect(replayGame(base, events)).toEqual({ valid: true, state: closed.state });
    expect(projectPublicGame(closed.state).voting!.tally).toMatchObject({
      counts: [
        { playerId: 'p3', votes: 0 },
        { playerId: 'p4', votes: 4 },
      ],
    });
    expect(JSON.stringify(projectPublicGame(closed.state))).not.toMatch(
      /voterId|eligibleVoter|roleIds|teamIds|PRIVATE_|SECRET_/,
    );
    expect(closed.event.disclosure).toEqual({ audience: 'moderator' });
    expect(closed.state.disclosures.filter((entry) => entry.kind === 'vote')).toHaveLength(2);
  });

  it('omits private voting and allows an undisclosed close to be undone as a new event', () => {
    let state = open(votingGame(4, [votingStage({ visibility: 'moderator' })])).state;
    state = close(castBallots(state, ['p4', 'p4', 'p4', 'p4'])).state;
    expect(projectPublicGame(state)).not.toHaveProperty('voting');
    const undone = run(state, { type: 'undo-command' }).state;
    expect(undone.voting!.closedAt).toBeNull();
    expect(undone.phase!.resolved).toBe(false);
  });

  it('rejects a forged closed tally without relying on undo checkpoints', () => {
    const clean: any = clone(close(castBallots(open(votingGame()).state, ['p4', 'p4', 'p4', 'p4'])).state);
    clean.undoStack = [];
    clean.redoStack = [];
    expect(validateGameState(clean).valid).toBe(true);
    clean.voting.result.counts[1].votes = 3;
    clean.publicState.voting.tally.counts[1].votes = 3;
    const validation = validateGameState(clean);
    expect(validation.valid).toBe(false);
    expect(validation.issues.some((issue) => issue.code === 'VOTE_RESULT_MISMATCH')).toBe(true);
  });

  it('rejects publishing a moderator-only stage from an imported snapshot', () => {
    const forged: any = clone(open(votingGame(4, [votingStage({ visibility: 'moderator' })])).state);
    forged.undoStack = [];
    forged.redoStack = [];
    forged.publicState.voting = {
      ballotId: forged.voting.id,
      stageId: 'decision',
      publicLabel: votingStage().publicLabel,
      round: 1,
      candidateIds: ['p3', 'p4'],
      status: 'open',
      tally: null,
    };
    expect(validateGameState(forged).issues.some((issue) => issue.code === 'VOTE_PUBLIC_MISMATCH')).toBe(
      true,
    );
  });

  it.each(['future', 'reopened', 'older', 'terminal', 'omitted'] as const)(
    'rejects an unreachable %s retained public stage',
    (kind) => {
      const first = votingStage({ id: 'first', visibility: kind === 'future' ? 'moderator' : 'public' });
      const last = votingStage({ id: 'last', visibility: kind === 'future' ? 'public' : 'moderator' });
      const stages = kind === 'older' ? [first, votingStage({ id: 'middle' }), last] : [first, last];
      let state = open(votingGame(4, stages), ['p3', 'p4'], 'first').state;
      let firstPublished: unknown;
      if (kind !== 'future') {
        state = close(castBallots(state, ['p4', 'p4', 'p4', 'p4'])).state;
        firstPublished = clone(state.publicState.voting);
        if (kind === 'older') {
          state = open(state, ['p3', 'p4'], 'middle').state;
          state = close(castBallots(state, ['p4', 'p4', 'p4', 'p4'])).state;
        }
        state = open(state, ['p3', 'p4'], 'last').state;
      }
      const forged: any = clone(state);
      forged.undoStack = [];
      forged.redoStack = [];
      expect(validateGameState(forged).valid).toBe(true);
      if (kind === 'future')
        forged.publicState.voting = {
          ballotId: 'vote:1:2:1',
          stageId: 'last',
          publicLabel: last.publicLabel,
          round: 1,
          candidateIds: ['p3', 'p4'],
          status: 'open',
          tally: null,
        };
      if (kind === 'reopened') {
        forged.publicState.voting.status = 'open';
        forged.publicState.voting.tally = null;
      }
      if (kind === 'older') forged.publicState.voting = firstPublished;
      if (kind === 'terminal') {
        forged.publicState.voting.tally.disposition = 'no-selection';
        forged.publicState.voting.tally.selectedPlayerIds = [];
        forged.publicState.voting.tally.nextStageId = null;
      }
      if (kind === 'omitted') delete forged.publicState.voting;
      const validation = validateGameState(forged);
      expect(validation.valid).toBe(false);
      expect(validation.issues.some((issue) => issue.code === 'VOTE_PUBLIC_MISMATCH')).toBe(true);
    },
  );

  it('requires closure instead of generic phase resolution or a resolving manual ruling', () => {
    const state = votingGame();
    rejected(state, { type: 'resolve-phase' }, 'VOTE_CLOSURE_REQUIRED');
    rejected(
      state,
      {
        type: 'record-manual-ruling',
        rulingId: 'bypass',
        reason: 'Synthetic invalid attempt',
        issueCodes: [],
        effects: [],
        resolvesPhase: true,
      },
      'VOTE_CLOSURE_REQUIRED',
    );
    rejected(state, { type: 'advance-phase', nextPhaseId: 'night' }, 'PHASE_NOT_RESOLVED');
  });

  it('keeps manual final outcomes and later outcome corrections compatible', () => {
    const base = open(votingGame()).state;
    const finished = run(base, {
      type: 'finish-game',
      outcome: {
        kind: 'winners',
        winnerTeamIds: ['town'],
        winnerPlayerIds: [],
        basis: 'manual',
        reason: 'PRIVATE_MANUAL_FINISH',
        ruleRefs: [],
      },
    });
    const corrected = run(finished.state, {
      type: 'correct-outcome',
      reason: 'PRIVATE_CORRECTION',
      outcome: { ...finished.state.outcome!, winnerTeamIds: ['opposition'] },
    });
    expect(finished.state.voting).toEqual(base.voting);
    expect(finished.state.voting!.closedAt).toBeNull();
    expect(finished.state.publicState).not.toHaveProperty('voting');
    expect(projectPublicGame(finished.state)).not.toHaveProperty('voting');
    expect(projectPublicGame(corrected.state)).not.toHaveProperty('voting');
    expect(replayGame(base, [finished.event, corrected.event])).toEqual({
      valid: true,
      state: corrected.state,
    });
    expect(JSON.stringify(projectPublicGame(corrected.state))).not.toContain('PRIVATE_');
  });

  it('ends an open vote through explicit cancellation and preserves stopped audit data through archive', () => {
    const base = open(votingGame()).state;
    const cancelled = run(base, {
      type: 'finish-game',
      outcome: {
        kind: 'cancelled',
        winnerTeamIds: [],
        winnerPlayerIds: [],
        basis: 'manual',
        reason: 'Synthetic cancellation during collection',
        ruleRefs: [],
      },
    });
    expect(cancelled.state.voting).toEqual(base.voting);
    expect(projectPublicGame(cancelled.state)).not.toHaveProperty('voting');
    const archived = run(cancelled.state, { type: 'archive-game' });
    expect(validateGameState(archived.state).valid).toBe(true);
    expect(replayGame(base, [cancelled.event, archived.event])).toEqual({
      valid: true,
      state: archived.state,
    });
  });

  it('retains a closed aggregate when finishing after a completed vote', () => {
    const voted = close(castBallots(open(votingGame()).state, ['p4', 'p4', 'p4', 'p4'])).state;
    const finished = run(voted, {
      type: 'finish-game',
      outcome: {
        kind: 'winners',
        winnerTeamIds: ['town'],
        winnerPlayerIds: [],
        basis: 'manual',
        reason: 'Synthetic explicit finish',
        ruleRefs: [],
      },
    }).state;
    expect(projectPublicGame(finished).voting).toEqual(projectPublicGame(voted).voting);
    expect(projectPublicGame(finished).voting!.status).toBe('closed');
  });

  it.each(['version', 'threshold', 'role', 'stages', 'first-source', 'early-elimination'] as const)(
    'refuses an invalid %s policy',
    (kind) => {
      const scenario: any = clone(votingGame().scenario);
      const policy = scenario.phases.find((phase: any) => phase.id === 'day').voting;
      if (kind === 'version') policy.version = 2;
      if (kind === 'threshold') delete policy.stages[0].threshold.denominator;
      if (kind === 'role') policy.stages[0].voters.roleIds = ['absent'];
      if (kind === 'stages')
        policy.stages = Array.from({ length: 11 }, (_, index) => ({
          ...policy.stages[0],
          id: `stage${index}`,
        }));
      if (kind === 'first-source') policy.stages[0].candidateSource = 'previous-selected';
      if (kind === 'early-elimination')
        policy.stages = [
          { ...policy.stages[0], resultEffect: 'eliminate-selected' },
          { ...policy.stages[0], id: 'later' },
        ];
      expect(validateScenario(scenario).valid).toBe(false);
    },
  );

  it('requires the declared capability and refuses undefined same-phase action ordering', () => {
    const missing = votingGame(4, [votingStage()], (scenario) => ({ ...scenario, requiredCapabilities: [] }));
    expect(validateScenario(missing.scenario)).toMatchObject({ valid: true, executable: false });
    expect(
      executeCommand(
        missing,
        envelope(missing, { type: 'open-vote', stageId: 'decision', candidateIds: ['p3', 'p4'] }),
      ),
    ).toMatchObject({ status: 'needs-ruling' });
    const mixed = votingGame(4, [votingStage()], (scenario) => ({
      ...scenario,
      roles: scenario.roles.map((role, index) =>
        index === 0
          ? { ...role, abilities: [{ ...syntheticScenario().roles[0]!.abilities[0]!, phaseIds: ['day'] }] }
          : role,
      ),
    }));
    expect(
      executeCommand(
        mixed,
        envelope(mixed, { type: 'open-vote', stageId: 'decision', candidateIds: ['p3', 'p4'] }),
      ),
    ).toMatchObject({ status: 'needs-ruling' });
  });
});

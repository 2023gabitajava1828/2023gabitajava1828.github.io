import { describe, expect, it, vi } from 'vitest';
import { projectPublicGame } from '../../src/domain';
import type { PublicGameView } from '../../src/domain/types';
import {
  PUBLIC_MAX_PUBLISHERS,
  PUBLIC_STALE_AFTER_MS,
  PUBLIC_STATE_REQUEST,
  PublicSubscription,
  parsePublicChannelMessage,
  publicChannelName,
  publicStateMessage,
} from '../../src/app/public-channel';
import { run, started } from '../domain/fixtures';

const gameId = 'game-fixture';
function view(overrides: Partial<PublicGameView> = {}): PublicGameView {
  return {
    id: gameId,
    name: 'Public fixture',
    lifecycle: 'active',
    phaseName: { fa: 'روز', en: 'Day' },
    players: [
      { id: 'p1', name: 'Player one', seat: 1, status: 'alive' },
      { id: 'p2', name: 'Player two', seat: 2, status: 'eliminated' },
    ],
    announcement: null,
    outcome: null,
    timer: null,
    ...overrides,
  };
}
function state(publisherId = 'publisher-a', revision = 1, value = view()) {
  return { type: 'public-state', publisherId, revision, value };
}
const finalOutcome = {
  kind: 'winners' as const,
  winnerTeamIds: ['town'],
  winnerPlayerIds: ['p1'],
  winnerTeamNames: [{ fa: 'شهر', en: 'Town' }],
};

describe('public projection protocol allowlist', () => {
  const publicVote = (): NonNullable<PublicGameView['voting']> => ({
    ballotId: 'vote:1:1:1',
    stageId: 'final',
    publicLabel: { fa: 'رای نهایی', en: 'Final vote' },
    round: 1,
    candidateIds: ['p1', 'p2'],
    status: 'closed',
    tally: {
      counts: [
        { playerId: 'p1', votes: 1 },
        { playerId: 'p2', votes: 0 },
      ],
      abstentions: 1,
      ballots: 2,
      denominator: 2,
      selectedPlayerIds: ['p1'],
      tiedPlayerIds: [],
      disposition: 'selected',
      nextStageId: null,
    },
  });

  it('accepts only aggregate voting data and rejects nested private ballot or selector fields', () => {
    const voting = publicVote();
    expect(parsePublicChannelMessage(state('a', 1, view({ voting })), gameId)).not.toBeNull();
    for (const extra of [
      { eligibleVoterIds: ['p1'] },
      { voters: { roleIds: ['SECRET_ROLE'] } },
      { ballots: [{ voterId: 'p1', targetId: 'p2' }] },
    ])
      expect(
        parsePublicChannelMessage(state('a', 1, view({ voting: { ...voting, ...extra } })), gameId),
      ).toBeNull();
    const nested = { ...voting, tally: { ...voting.tally!, choices: [{ voterId: 'p1' }] } };
    expect(parsePublicChannelMessage(state('a', 1, view({ voting: nested })), gameId)).toBeNull();
    expect(
      parsePublicChannelMessage(
        state('a', 1, view({ voting: { ...voting, status: 'open', tally: null } })),
        gameId,
      ),
    ).not.toBeNull();
    expect(
      parsePublicChannelMessage(
        state('a', 1, view({ lifecycle: 'archived', voting: { ...voting, status: 'open', tally: null } })),
        gameId,
      ),
    ).not.toBeNull();
    expect(
      parsePublicChannelMessage(
        state(
          'a',
          1,
          view({
            lifecycle: 'archived',
            outcome: { kind: 'draw', winnerTeamIds: [], winnerPlayerIds: [], winnerTeamNames: [] },
            voting: { ...voting, status: 'open', tally: null },
          }),
        ),
        gameId,
      ),
    ).toBeNull();
    expect(
      parsePublicChannelMessage(
        state('a', 1, view({ lifecycle: 'finished', voting: { ...voting, status: 'open', tally: null } })),
        gameId,
      ),
    ).toBeNull();
  });

  it('accepts a closed empty candidate set and checks policy-independent count invariants', () => {
    const voting = publicVote();
    const empty = {
      ...voting,
      candidateIds: [],
      tally: {
        ...voting.tally!,
        counts: [],
        abstentions: 0,
        ballots: 0,
        denominator: 0,
        selectedPlayerIds: [],
        disposition: 'no-selection' as const,
      },
    };
    expect(parsePublicChannelMessage(state('a', 1, view({ voting: empty })), gameId)).not.toBeNull();
    for (const invalid of [
      { ...voting, round: 2 },
      { ...voting, tally: { ...voting.tally!, denominator: 0 } },
      {
        ...voting,
        tally: {
          ...voting.tally!,
          abstentions: 0,
          ballots: 2,
          denominator: 1,
          counts: [
            { playerId: 'p1', votes: 1 },
            { playerId: 'p2', votes: 1 },
          ],
        },
      },
      {
        ...voting,
        round: 20,
        ballotId: 'vote:1:1:20',
        tally: {
          ...voting.tally!,
          disposition: 'revote' as const,
          selectedPlayerIds: [],
          tiedPlayerIds: ['p1', 'p2'],
          nextStageId: 'final',
        },
      },
    ])
      expect(parsePublicChannelMessage(state('a', 1, view({ voting: invalid })), gameId)).toBeNull();
  });

  it('accepts an independent immutable copy of the exact public schema', () => {
    const input = state();
    const parsed = parsePublicChannelMessage(input, gameId);
    expect(parsed).toEqual(input);
    expect(parsed).not.toBe(input);
    expect(Object.isFrozen(parsed)).toBe(true);
    input.value = view({ name: 'External mutation' });
    expect(parsed?.type === 'public-state' && parsed.value.name).toBe('Public fixture');
    expect(parsePublicChannelMessage(PUBLIC_STATE_REQUEST, gameId)).toEqual(PUBLIC_STATE_REQUEST);
    expect(
      parsePublicChannelMessage({ type: 'public-closed', publisherId: 'publisher-a' }, gameId),
    ).not.toBeNull();
  });

  it.each([
    ['top-level command', { ...state(), command: { type: 'set-note' } }],
    ['full game value', state('a', 1, started() as unknown as PublicGameView)],
    ['notes', state('a', 1, { ...view(), notes: [{ text: 'SECRET_NOTE' }] } as PublicGameView)],
    ['scenario', state('a', 1, { ...view(), scenario: { roles: [] } } as PublicGameView)],
    [
      'player role',
      state(
        'a',
        1,
        view({
          players: [{ ...view().players[0], roleId: 'SECRET_ROLE' }],
        } as unknown as Partial<PublicGameView>),
      ),
    ],
    [
      'player team',
      state(
        'a',
        1,
        view({
          players: [{ ...view().players[0], teamId: 'SECRET_TEAM' }],
        } as unknown as Partial<PublicGameView>),
      ),
    ],
    [
      'private rights',
      state(
        'a',
        1,
        view({
          players: [{ ...view().players[0], rights: { mayAct: false } }],
        } as unknown as Partial<PublicGameView>),
      ),
    ],
    [
      'phase extra property',
      state(
        'a',
        1,
        view({
          phaseName: { fa: 'روز', en: 'Day', secret: 'SECRET_PHASE' },
        } as unknown as Partial<PublicGameView>),
      ),
    ],
    [
      'audit reason',
      state(
        'a',
        1,
        view({
          lifecycle: 'finished',
          outcome: { ...finalOutcome, reason: 'SECRET_REASON' },
        } as unknown as Partial<PublicGameView>),
      ),
    ],
    [
      'rule references',
      state(
        'a',
        1,
        view({
          lifecycle: 'finished',
          outcome: { ...finalOutcome, ruleRefs: ['SECRET_REF'] },
        } as unknown as Partial<PublicGameView>),
      ),
    ],
    [
      'private timer',
      state(
        'a',
        1,
        view({
          timer: {
            durationMs: 100,
            remainingMs: 100,
            running: false,
            deadline: null,
            visibility: 'moderator',
          },
        }),
      ),
    ],
    ['request command', { type: 'request-public-state', command: 'unlock' }],
    ['closed payload', { type: 'public-closed', publisherId: 'a', value: view() }],
  ])('rejects %s instead of stripping or exposing it', (_name, input) => {
    expect(parsePublicChannelMessage(input, gameId)).toBeNull();
  });

  it('rejects malformed values, conflicting identities, unknown winners and premature results', () => {
    const invalid = [
      state('a', 0),
      state('a', Number.NaN),
      state('a', 1, view({ id: 'another-game' })),
      state('a', 1, view({ players: [view().players[0], view().players[0]] })),
      state('a', 1, view({ players: [{ ...view().players[1], seat: 1 }, view().players[0]] })),
      state(
        'a',
        1,
        view({ lifecycle: 'finished', outcome: { ...finalOutcome, winnerPlayerIds: ['unknown'] } }),
      ),
      state('a', 1, view({ lifecycle: 'finished', outcome: { ...finalOutcome, winnerTeamNames: [] } })),
      state('a', 1, view({ outcome: finalOutcome })),
      state('a', 1, view({ lifecycle: 'finished', outcome: { ...finalOutcome, kind: 'draw' } })),
      state(
        'a',
        1,
        view({
          timer: { durationMs: 20, remainingMs: 40, running: false, deadline: null, visibility: 'public' },
        }),
      ),
      state(
        'a',
        1,
        view({
          timer: {
            durationMs: 20,
            remainingMs: 20,
            running: true,
            deadline: 'not-a-date',
            visibility: 'public',
          },
        }),
      ),
      state('a', 1, view({ announcement: 'x'.repeat(80_001) })),
    ];
    for (const input of invalid) expect(parsePublicChannelMessage(input, gameId)).toBeNull();
  });

  it('never invokes accessors or accepts prototype/control payloads', () => {
    const getter = vi.fn(() => 'public-state');
    const input = Object.defineProperty({}, 'type', { enumerable: true, get: getter });
    expect(parsePublicChannelMessage(input, gameId)).toBeNull();
    expect(getter).not.toHaveBeenCalled();
    expect(
      parsePublicChannelMessage(
        JSON.parse('{"type":"request-public-state","__proto__":{"secret":1}}'),
        gameId,
      ),
    ).toBeNull();
    expect(parsePublicChannelMessage({ type: 'execute-command', value: 'anything' }, gameId)).toBeNull();
  });

  it('transports final team/player winners while audit reasons, notes and roles stay private', () => {
    let game = run(started(), { type: 'set-note', note: { id: 'private-note', text: 'SECRET_NOTE' } }).state;
    expect(projectPublicGame(game).outcome).toBeNull();
    game = run(game, {
      type: 'finish-game',
      outcome: {
        kind: 'winners',
        winnerTeamIds: ['town', 'independent'],
        winnerPlayerIds: ['p1'],
        basis: 'manual',
        reason: 'SECRET_AUDIT_REASON',
        ruleRefs: ['SECRET_RULE_REFERENCE'],
      },
    }).state;
    const message = publicStateMessage('publisher-a', game.revision, projectPublicGame(game));
    expect(message.value.outcome).toEqual({
      kind: 'winners',
      winnerTeamIds: ['town', 'independent'],
      winnerPlayerIds: ['p1'],
      winnerTeamNames: [
        { fa: 'تیم الف', en: 'Team A' },
        { fa: 'تیم ج', en: 'Team C' },
      ],
    });
    expect(JSON.stringify(message)).not.toContain('SECRET_');
    expect(
      parsePublicChannelMessage(state('a', game.revision, game as unknown as PublicGameView), gameId),
    ).toBeNull();
  });

  it('accepts a hidden phase title and a valid public countdown without guessing a title', () => {
    const value = view({
      phaseName: null,
      timer: {
        durationMs: 60_000,
        remainingMs: 60_000,
        running: true,
        deadline: '2026-11-23T10:00:00.000Z',
        visibility: 'public',
      },
    });
    expect(publicStateMessage('publisher-a', 1, value).value).toEqual(value);
  });
});

describe('read-only public subscription ordering and liveness', () => {
  it('isolates workspaces and delimiter-containing identifiers', () => {
    expect(publicChannelName('workspace-a', gameId)).not.toBe(publicChannelName('workspace-b', gameId));
    expect(publicChannelName('a:b', 'c')).not.toBe(publicChannelName('a', 'b:c'));
  });

  it('keeps the view when one publisher closes and another current publisher remains', () => {
    const receiver = new PublicSubscription(gameId);
    receiver.receive(state('a', 5), 0);
    receiver.receive(state('b', 5), 1);
    const result = receiver.receive({ type: 'public-closed', publisherId: 'a' }, 2);
    expect(result).toMatchObject({
      accepted: true,
      requestRefresh: true,
      snapshot: { revision: 5, connected: true, publisherCount: 1, view: view() },
    });
    expect(receiver.receive(state('a', 5), 3).accepted).toBe(false); // closed instance cannot revive by a delayed message
    expect(receiver.snapshot.connected).toBe(true);
  });

  it('never rolls back to an older publisher or accepts conflicting content at one revision', () => {
    const receiver = new PublicSubscription(gameId),
      newest = view({ announcement: 'Latest result' });
    receiver.receive(state('a', 5, newest), 0);
    expect(receiver.receive(state('b', 3), 1).requestRefresh).toBe(true);
    expect(receiver.receive(state('b', 3), 2).requestRefresh).toBe(false); // no request/reply feedback loop
    expect(receiver.snapshot.view).toEqual(newest);
    expect(receiver.receive(state('a', 4), 3).accepted).toBe(false);
    expect(receiver.receive(state('c', 5, view({ announcement: 'Conflicting result' })), 4).accepted).toBe(
      false,
    );
    expect(receiver.snapshot).toMatchObject({ revision: 5, view: newest });
    receiver.receive({ type: 'public-closed', publisherId: 'a' }, 5);
    expect(receiver.snapshot).toMatchObject({ revision: 5, connected: false, view: newest });
    receiver.receive(state('b', 6, view({ announcement: 'Newer result' })), 6);
    expect(receiver.snapshot).toMatchObject({
      revision: 6,
      connected: true,
      view: { announcement: 'Newer result' },
    });
  });

  it('expires absent publishers and labels the retained last public state stale', () => {
    const receiver = new PublicSubscription(gameId);
    receiver.receive(state('a', 2), 0);
    expect(receiver.expire(PUBLIC_STALE_AFTER_MS).snapshot.connected).toBe(true);
    const result = receiver.expire(PUBLIC_STALE_AFTER_MS + 1);
    expect(result).toMatchObject({
      requestRefresh: true,
      snapshot: { connected: false, publisherCount: 0, revision: 2, view: view() },
    });
    receiver.receive(state('a', 2), PUBLIC_STALE_AFTER_MS + 2);
    expect(receiver.snapshot.connected).toBe(true);
  });

  it('requests refresh on unknown data or an unknown close without accepting its payload', () => {
    const receiver = new PublicSubscription(gameId);
    receiver.receive(state('a'), 0);
    expect(receiver.receive({ type: 'unknown', notes: ['SECRET'] }, 1)).toMatchObject({
      accepted: false,
      requestRefresh: true,
    });
    expect(receiver.receive({ type: 'public-closed', publisherId: 'unknown' }, 2).requestRefresh).toBe(true);
    expect(receiver.receive(PUBLIC_STATE_REQUEST, 3)).toMatchObject({
      accepted: true,
      requestRefresh: false,
    });
    expect(receiver.snapshot).toMatchObject({ connected: true, publisherCount: 1, view: view() });
    expect(JSON.stringify(receiver.snapshot)).not.toContain('SECRET');
  });

  it('bounds publisher state and reuses space after expiry', () => {
    const receiver = new PublicSubscription(gameId);
    for (let i = 0; i < PUBLIC_MAX_PUBLISHERS; i++) receiver.receive(state(`publisher-${i}`), 0);
    expect(receiver.receive(state('overflow'), 1).accepted).toBe(false);
    expect(receiver.snapshot.publisherCount).toBe(PUBLIC_MAX_PUBLISHERS);
    receiver.expire(PUBLIC_STALE_AFTER_MS + 1);
    expect(receiver.receive(state('new-instance'), PUBLIC_STALE_AFTER_MS + 2).accepted).toBe(true);
    expect(receiver.snapshot.publisherCount).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { aggregateStatistics, deriveTimeline, type GameTimeline } from '../../src/app/statistics';
import { manualScenario } from '../../src/data/manual-scenario';
import type {
  GameEvent,
  GameEventType,
  GameMode,
  GameOutcome,
  GamePosition,
  GameState,
  JsonObject,
  PlayerState,
  ScenarioDefinition,
} from '../../src/domain/types';

// Written journal positions and literal expectations. No engine reducer, clock,
// RNG, replay helper, or production aggregation helper builds expected results.
const at = (minute: number) => new Date(Date.UTC(2026, 10, 23, 0, minute)).toISOString();
const rights = { maySpeak: true, mayVote: true, mayAct: true, mayBeTargeted: true };
const people = (): PlayerState[] => [
  {
    id: 'p1',
    name: 'Same name',
    initialRoleId: 'citizen',
    roleId: 'citizen',
    initialTeamId: 'citizens',
    teamId: 'citizens',
    status: 'alive',
    rights,
  },
  {
    id: 'p2',
    name: 'Same name',
    initialRoleId: 'citizen',
    roleId: 'citizen',
    initialTeamId: 'citizens',
    teamId: 'citizens',
    status: 'alive',
    rights,
  },
  {
    id: 'p3',
    name: 'Third',
    initialRoleId: 'mafia',
    roleId: 'mafia',
    initialTeamId: 'mafia',
    teamId: 'mafia',
    status: 'alive',
    rights,
  },
  {
    id: 'p4',
    name: 'Fourth',
    initialRoleId: 'independent',
    roleId: 'independent',
    initialTeamId: 'independent',
    teamId: 'independent',
    status: 'alive',
    rights,
  },
];
const phase = (id: string, phaseId: string, minute: number) => ({
  id,
  phaseId,
  number: Number(id.split(':')[1]),
  startedAt: at(minute),
  resolved: false,
  announced: false,
});
const outcome = (change: Partial<GameOutcome> = {}): GameOutcome => ({
  kind: 'winners',
  winnerTeamIds: ['citizens'],
  winnerPlayerIds: [],
  basis: 'manual',
  reason: 'Independent test ruling',
  ruleRefs: [],
  ...change,
});
function journal(
  options: { id?: string; players?: PlayerState[]; mode?: GameMode; scenario?: ScenarioDefinition } = {},
) {
  const assigned = options.players ?? people();
  let position: GamePosition = {
    name: 'Fixture session',
    category: null,
    lifecycle: 'setup',
    archivedFrom: null,
    timer: { durationMs: 0, remainingMs: 0, running: false, deadline: null, visibility: 'moderator' },
    players: assigned.map((p) => ({
      ...p,
      initialRoleId: null,
      roleId: null,
      initialTeamId: null,
      teamId: null,
    })),
    seats: assigned.map((p, i) => ({ number: i + 1, playerId: p.id })),
    allocationMethod: 'unassigned',
    phase: null,
    resources: [],
    intents: [],
    observations: [],
    votes: [],
    rulings: [],
    notes: [],
    overrides: [],
    outcome: null,
    publicState: {
      playerStatuses: assigned.map((p) => ({ playerId: p.id, status: p.status })),
      announcement: null,
      outcome: null,
    },
  };
  const metadata = {
    schemaVersion: 1 as const,
    engineContract: '1.0.0' as const,
    id: options.id ?? 'stats-fixture',
    createdAt: at(0),
    scenario: options.scenario ?? manualScenario,
    mode: options.mode ?? ('custom' as const),
    presetId: null,
    disclosures: [],
    undoStack: [],
    redoStack: [],
  };
  let game: GameState = { ...metadata, ...position, revision: 1, lastSequence: 1, updatedAt: at(0) };
  const events: GameEvent[] = [
    {
      schemaVersion: 1,
      engineContract: '1.0.0',
      id: 'event1',
      gameId: game.id,
      commandId: 'event1',
      sequence: 1,
      revision: 1,
      index: 0,
      batchSize: 1,
      at: at(0),
      type: 'game.created',
      disclosure: { audience: 'moderator' },
      ruleRefs: [],
      payload: { state: structuredClone(game) as unknown as JsonObject },
    },
  ];
  const push = (minute: number, type: GameEventType, change: Partial<GamePosition>) => {
    position = { ...position, ...structuredClone(change) };
    const sequence = events.length + 1;
    events.push({
      schemaVersion: 1,
      engineContract: '1.0.0',
      id: `event${sequence}`,
      gameId: game.id,
      commandId: `event${sequence}`,
      sequence,
      revision: sequence,
      index: 0,
      batchSize: 1,
      at: at(minute),
      type,
      disclosure: { audience: 'moderator' },
      ruleRefs: [],
      payload: { position: structuredClone(position) as unknown as JsonObject },
    });
    game = { ...metadata, ...position, revision: sequence, lastSequence: sequence, updatedAt: at(minute) };
  };
  push(0, 'setup.allocation-set', { players: assigned, allocationMethod: 'manual' });
  return {
    get game() {
      return game;
    },
    events,
    push,
    start: (minute = 1) =>
      push(minute, 'game.started', { lifecycle: 'active', phase: phase('phase:1', 'day', minute) }),
    finish: (minute = 10, result = outcome()) =>
      push(minute, 'game.finished', {
        lifecycle: 'finished',
        outcome: result,
        publicState: { ...position.publicState, outcome: result },
      }),
  };
}
function known(j: ReturnType<typeof journal>, minute = 100): GameTimeline {
  const result = deriveTimeline(j.game, j.events, at(minute));
  expect(result.status).toBe('known');
  if (result.status !== 'known') throw new Error(result.reason);
  return result.value;
}
const completed = (
  options: Parameters<typeof journal>[0] = {},
  result = outcome(),
  start = 1,
  finish = 10,
) => {
  const j = journal(options);
  j.start(start);
  j.finish(finish, result);
  return known(j);
};

describe('journal-derived active duration', () => {
  it('excludes setup and paused intervals using recorded positions', () => {
    const j = journal();
    j.start(2);
    j.push(7, 'game.paused', { lifecycle: 'paused' });
    j.push(12, 'game.resumed', { lifecycle: 'active' });
    j.finish(20);
    expect(known(j).activeMs).toBe(13 * 60_000);
    expect(known(j).firstActiveAt).toBe(at(2));
    expect(known(j).finishedAt).toBe(at(20));
  });
  it('does not add finished rename, category, archive or unarchive time', () => {
    const j = journal();
    j.start(2);
    j.finish(7);
    j.push(30, 'game.renamed', { name: 'Renamed after finish' });
    j.push(40, 'game.category-set', { category: 'Later filing' });
    j.push(60, 'game.archived', { lifecycle: 'archived', archivedFrom: 'finished' });
    j.push(90, 'game.unarchived', { lifecycle: 'finished', archivedFrom: null });
    expect(known(j, 120).activeMs).toBe(5 * 60_000);
    expect(known(j, 120).finishedAt).toBe(at(7));
  });
  it('counts a closed-browser active gap through explicit asOf only', () => {
    const j = journal();
    j.start(2);
    j.push(5, 'note.set', { notes: [{ id: 'n', text: 'last interaction' }] });
    expect(known(j, 32)).toMatchObject({ activeMs: 30 * 60_000, hasOpenActiveInterval: true, asOf: at(32) });
    expect(known(j, 62).activeMs).toBe(60 * 60_000);
  });
  it('does not extend a paused or archived tail to asOf', () => {
    const j = journal();
    j.start(2);
    j.push(7, 'game.paused', { lifecycle: 'paused' });
    expect(known(j, 62)).toMatchObject({ activeMs: 5 * 60_000, hasOpenActiveInterval: false });
    j.push(70, 'game.archived', { lifecycle: 'archived', archivedFrom: 'paused' });
    expect(known(j, 90).activeMs).toBe(5 * 60_000);
  });
  it('excludes archived active-game time but resumes counting after unarchive', () => {
    const j = journal();
    j.start(2);
    j.push(7, 'game.archived', { lifecycle: 'archived', archivedFrom: 'active' });
    j.push(17, 'game.unarchived', { lifecycle: 'active', archivedFrom: null });
    j.finish(22);
    expect(known(j).activeMs).toBe(10 * 60_000);
  });
  it('undoing Pause changes subsequent time without rewriting the paused interval', () => {
    const j = journal();
    j.start(1);
    j.push(4, 'game.paused', { lifecycle: 'paused' });
    j.push(9, 'history.undone', { lifecycle: 'active' });
    j.finish(12);
    expect(known(j).activeMs).toBe(6 * 60_000);
  });
  it('does not mutate input snapshots or journals', () => {
    const j = journal();
    j.start();
    j.finish();
    const before = JSON.stringify({ game: j.game, events: j.events });
    aggregateStatistics([known(j)]);
    expect(JSON.stringify({ game: j.game, events: j.events })).toBe(before);
  });
});

describe('observed phase IDs', () => {
  it('counts an undone and revisited ID once, with a later new day counted separately', () => {
    const j = journal();
    j.start();
    j.push(2, 'phase.advanced', { phase: phase('phase:2', 'night', 2) });
    j.push(3, 'history.undone', { phase: phase('phase:1', 'day', 1) });
    j.push(4, 'history.redone', { phase: phase('phase:2', 'night', 2) });
    j.push(5, 'phase.advanced', { phase: phase('phase:3', 'day', 5) });
    j.finish(6);
    expect(known(j).phases).toEqual({ total: 3, days: 2, nights: 1, other: 0, ambiguousIds: [] });
  });
  it('keeps total IDs but refuses a day/night guess when Undo reuses an ID across kinds', () => {
    const j = journal();
    j.start();
    j.push(2, 'phase.advanced', { phase: phase('phase:2', 'night', 2) });
    j.push(3, 'history.undone', { phase: phase('phase:1', 'day', 1) });
    j.push(4, 'phase.advanced', { phase: phase('phase:2', 'day', 4) });
    j.finish(6);
    expect(known(j).phases).toEqual({
      total: 2,
      days: null,
      nights: null,
      other: null,
      ambiguousIds: ['phase:2'],
    });
    const stats = aggregateStatistics([known(j)]);
    expect(stats.scenarios[0]).toMatchObject({ phaseSamples: 0, phaseUnknown: 1, observedPhases: 2 });
  });
  it('does not count a phase while still in setup', () => {
    expect(known(journal()).phases).toEqual({ total: 0, days: 0, nights: 0, other: 0, ambiguousIds: [] });
  });
});

describe('unknown journals do not become zero statistics', () => {
  it('returns unknown for a missing journal', () => {
    const j = journal();
    expect(deriveTimeline(j.game, [], at(100))).toEqual({ status: 'unknown', reason: 'HISTORY_EMPTY' });
  });
  it('refuses an incomplete journal head', () => {
    const j = journal();
    j.start();
    j.finish();
    expect(deriveTimeline(j.game, j.events.slice(0, -1), at(100))).toEqual({
      status: 'unknown',
      reason: 'HISTORY_HEAD_MISMATCH',
    });
  });
  it('refuses a sequence gap without sorting it away', () => {
    const j = journal();
    j.start();
    j.finish();
    const events = structuredClone(j.events);
    events[1] = { ...events[1], sequence: 7 };
    expect(deriveTimeline(j.game, events, at(100))).toEqual({ status: 'unknown', reason: 'HISTORY_GAP' });
  });
  it('refuses a missing post-event position', () => {
    const j = journal();
    j.start();
    j.finish();
    const events = structuredClone(j.events);
    events[2] = { ...events[2], payload: {} };
    expect(deriveTimeline(j.game, events, at(100))).toEqual({
      status: 'unknown',
      reason: 'HISTORY_POSITION_INVALID',
    });
  });
  it('refuses a backwards recorded clock', () => {
    const j = journal();
    j.start(3);
    j.push(2, 'game.paused', { lifecycle: 'paused' });
    expect(deriveTimeline(j.game, j.events, at(100))).toEqual({
      status: 'unknown',
      reason: 'HISTORY_CLOCK_INVALID',
    });
  });
  it('refuses invalid asOf and an asOf before the recorded tail', () => {
    const j = journal();
    j.start(3);
    expect(deriveTimeline(j.game, j.events, 'bad time')).toEqual({
      status: 'unknown',
      reason: 'HISTORY_CLOCK_INVALID',
    });
    expect(deriveTimeline(j.game, j.events, at(2))).toEqual({
      status: 'unknown',
      reason: 'HISTORY_CLOCK_INVALID',
    });
  });
  it('refuses a final position that differs from the supplied snapshot', () => {
    const j = journal();
    j.start();
    j.finish();
    expect(deriveTimeline({ ...j.game, name: 'Other snapshot' }, j.events, at(100))).toEqual({
      status: 'unknown',
      reason: 'HISTORY_HEAD_MISMATCH',
    });
  });
  it('refuses a phase definition missing from the pinned scenario', () => {
    const j = journal();
    j.start();
    j.push(2, 'phase.advanced', { phase: phase('phase:2', 'missing', 2) });
    expect(deriveTimeline(j.game, j.events, at(100))).toEqual({
      status: 'unknown',
      reason: 'HISTORY_PHASE_UNKNOWN',
    });
  });
});

describe('initial compositions and explicit outcomes', () => {
  it('uses the corrected result once and retains original finish time and active duration', () => {
    const j = journal();
    j.start(1);
    j.finish(10);
    const previousEvent = structuredClone(j.events.at(-1));
    const result = outcome({
      winnerTeamIds: ['mafia'],
      winnerPlayerIds: ['p4'],
      reason: 'Corrected written result',
    });
    j.push(100, 'game.outcome-corrected', {
      outcome: result,
      publicState: { ...j.game.publicState, outcome: result },
    });
    const summary = known(j, 100);
    expect(summary).toMatchObject({ activeMs: 9 * 60_000, finishedAt: at(10), outcome: result });
    expect(j.events.at(-2)).toEqual(previousEvent);
    const stats = aggregateStatistics([summary]);
    expect(stats).toMatchObject({ completed: 1, cancelled: 0 });
    expect(stats.teams.find((team) => team.teamId === 'citizens')).toMatchObject({
      played: 1,
      won: 0,
      lost: 1,
    });
    expect(stats.teams.find((team) => team.teamId === 'mafia')).toMatchObject({ played: 1, won: 1, lost: 0 });
    expect(stats.players.find((player) => player.id === 'p4')).toMatchObject({
      played: 1,
      explicitIndividualWins: 1,
    });
  });

  it.each([true, false])(
    'applies cancellation correction in either direction, final cancelled: %s',
    (finalCancelled) => {
      const j = journal();
      const cancelled = outcome({ kind: 'cancelled', winnerTeamIds: [] });
      j.start();
      j.finish(10, finalCancelled ? outcome() : cancelled);
      const result = finalCancelled ? cancelled : outcome();
      j.push(20, 'game.outcome-corrected', {
        outcome: result,
        publicState: { ...j.game.publicState, outcome: result },
      });
      expect(aggregateStatistics([known(j)])).toMatchObject({
        completed: finalCancelled ? 0 : 1,
        cancelled: finalCancelled ? 1 : 0,
      });
    },
  );

  it('groups the initial multiset despite different names, seats, current roles and teams', () => {
    const a = completed({ id: 'a' });
    const altered = people()
      .reverse()
      .map((p) => ({ ...p, name: 'A different label', roleId: 'mafia', teamId: 'mafia' }));
    const b = completed({ id: 'b', players: altered });
    expect(b.compositionKey).toBe(a.compositionKey);
    expect(b.composition?.map((r) => [r.roleId, r.count])).toEqual([
      ['citizen', 2],
      ['independent', 1],
      ['mafia', 1],
    ]);
    expect(aggregateStatistics([a, b]).compositions[0].completed).toBe(2);
  });
  it('keeps exact versions and modes separate even when labels and decks match', () => {
    const a = completed({ id: 'a' }),
      b = completed({ id: 'b', scenario: { ...manualScenario, version: '2.0.0' } }),
      c = completed({ id: 'c', mode: 'standard' });
    expect(new Set([a.compositionKey, b.compositionKey, c.compositionKey]).size).toBe(3);
    const stats = aggregateStatistics([a, b, c]);
    expect(stats.scenarios).toHaveLength(3);
    expect(stats.compositions).toHaveLength(3);
  });
  it('does not replace a missing initial role with a current role', () => {
    const players = people();
    players[0] = { ...players[0], initialRoleId: null };
    const g = completed({ players });
    expect(g.composition).toBeNull();
    expect(g.compositionKey).toBeNull();
    expect(aggregateStatistics([g])).toMatchObject({
      completed: 1,
      unknownCompositions: 1,
      compositions: [],
    });
  });
  it('keeps equal names as separate IDs and updates a reused ID’s display name', () => {
    const a = completed({ id: 'a' }),
      players = people();
    players[0] = { ...players[0], name: 'Later label for p1' };
    const b = completed({ id: 'b', players }, outcome(), 30, 40);
    const stats = aggregateStatistics([b, a]);
    expect(stats.players).toHaveLength(4);
    expect(stats.players.find((p) => p.id === 'p1')).toMatchObject({ name: 'Later label for p1', played: 2 });
    expect(stats.players.find((p) => p.id === 'p2')).toMatchObject({ name: 'Same name', played: 2 });
  });
  it('counts manual and shared team wins once each without conflating individual wins', () => {
    const g = completed({}, outcome({ winnerTeamIds: ['citizens', 'mafia'], winnerPlayerIds: ['p4'] }));
    const stats = aggregateStatistics([g]);
    expect(stats.scenarios[0]).toMatchObject({ completed: 1, manual: 1 });
    expect(stats.teams.find((team) => team.teamId === 'citizens')).toMatchObject({
      played: 1,
      won: 1,
      lost: 0,
      sharedWins: 1,
      manual: 1,
    });
    expect(stats.teams.find((team) => team.teamId === 'mafia')).toMatchObject({
      played: 1,
      won: 1,
      lost: 0,
      sharedWins: 1,
    });
    expect(stats.teams.find((team) => team.teamId === 'independent')).toMatchObject({
      played: 1,
      won: 0,
      lost: 1,
      sharedWins: 0,
    });
    expect(stats.players.find((p) => p.id === 'p1')).toMatchObject({
      winningTeamMembership: 1,
      explicitIndividualWins: 0,
    });
    expect(stats.players.find((p) => p.id === 'p4')).toMatchObject({
      winningTeamMembership: 0,
      explicitIndividualWins: 1,
      losingTeamMembership: 1,
    });
  });
  it('labels an eliminated winning-team member without inventing an explicit individual win', () => {
    const players = people();
    players[0] = { ...players[0], status: 'eliminated' };
    const stats = aggregateStatistics([completed({ players })]);
    expect(stats.players.find((p) => p.id === 'p1')).toMatchObject({
      winningTeamMembership: 1,
      explicitIndividualWins: 0,
    });
  });
  it('keeps draw, no-winner and individual-only distinct and excludes cancelled results', () => {
    const draw = completed({ id: 'draw' }, outcome({ kind: 'draw', winnerTeamIds: [] }));
    const none = completed({ id: 'none' }, outcome({ kind: 'no-winner', winnerTeamIds: [] }));
    const individual = completed(
      { id: 'individual' },
      outcome({ winnerTeamIds: [], winnerPlayerIds: ['p4'] }),
    );
    const cancelled = completed({ id: 'cancelled' }, outcome({ kind: 'cancelled', winnerTeamIds: [] }));
    const stats = aggregateStatistics([draw, none, individual, cancelled]);
    expect(stats).toMatchObject({ completed: 3, cancelled: 1 });
    expect(stats.teams.find((team) => team.teamId === 'citizens')).toMatchObject({
      played: 3,
      won: 0,
      lost: 0,
      drawn: 1,
      noWinner: 1,
      individualOnly: 1,
    });
    expect(stats.players.find((p) => p.id === 'p4')).toMatchObject({
      played: 3,
      explicitIndividualWins: 1,
      winningTeamMembership: 0,
      drawn: 1,
      noWinner: 1,
    });
  });
  it('retains an initial participating team after all of its players change teams', () => {
    const players = people().map((p) => ({ ...p, teamId: 'independent' }));
    const stats = aggregateStatistics([completed({ players }, outcome({ winnerTeamIds: ['independent'] }))]);
    expect(stats.teams.map((team) => [team.teamId, team.won, team.lost]).sort()).toEqual([
      ['citizens', 0, 1],
      ['independent', 1, 0],
      ['mafia', 0, 1],
    ]);
  });
  it('counts changed rules separately from a manual result', () => {
    const j = journal();
    j.start();
    j.push(2, 'note.set', {
      overrides: [{ id: 'house', description: 'Changed exercise condition', reason: 'Test only' }],
    });
    j.finish(10, outcome({ basis: 'rule' }));
    expect(aggregateStatistics([known(j)]).compositions[0]).toMatchObject({
      completed: 1,
      manual: 0,
      overridden: 1,
    });
  });
});

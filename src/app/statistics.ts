import type {
  GameEvent,
  GameMode,
  GameOutcome,
  GameState,
  Lifecycle,
  LocalizedText,
  PhaseDefinition,
} from '../domain/types';

export type TimelineIssue =
  | 'HISTORY_EMPTY'
  | 'HISTORY_GAP'
  | 'HISTORY_HEAD_MISMATCH'
  | 'HISTORY_POSITION_INVALID'
  | 'HISTORY_CLOCK_INVALID'
  | 'HISTORY_PHASE_UNKNOWN';
export interface StatisticalPlayer {
  id: string;
  name: string;
  initialRoleId: string | null;
  initialTeamId: string | null;
  teamId: string | null;
}
export interface ObservedPhases {
  total: number;
  days: number | null;
  nights: number | null;
  other: number | null;
  ambiguousIds: string[];
}
export interface CompositionRole {
  roleId: string;
  name: LocalizedText;
  count: number;
}
export interface GameTimeline {
  gameId: string;
  name: string;
  revision: number;
  scenarioId: string;
  scenarioVersion: string;
  scenarioName: LocalizedText;
  mode: GameMode;
  lifecycle: Lifecycle;
  archivedFrom: Lifecycle | null;
  createdAt: string;
  firstActiveAt: string | null;
  finishedAt: string | null;
  lastEventAt: string;
  asOf: string;
  activeMs: number;
  hasOpenActiveInterval: boolean;
  phases: ObservedPhases;
  outcome: GameOutcome | null;
  players: StatisticalPlayer[];
  teamNames: Record<string, LocalizedText>;
  compositionKey: string | null;
  composition: CompositionRole[] | null;
  overrideCount: number;
}
export type TimelineResult =
  | { status: 'known'; value: GameTimeline }
  | { status: 'unknown'; reason: TimelineIssue };
type Position = {
  name: string;
  lifecycle: Lifecycle;
  archivedFrom: Lifecycle | null;
  phase: { id: string; phaseId: string } | null;
  players: StatisticalPlayer[];
  outcome: GameOutcome | null;
  overrideCount: number;
};
const lifecycleValues: readonly string[] = ['setup', 'active', 'paused', 'finished', 'archived'];
const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const nullableId = (v: unknown): v is string | null => v === null || typeof v === 'string';
const stringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const unknown = (reason: TimelineIssue): TimelineResult => ({ status: 'unknown', reason });
const cloneLabel = (v: LocalizedText): LocalizedText => ({ fa: v.fa, en: v.en });

function readPosition(value: unknown): Position | null {
  if (
    !isRecord(value) ||
    typeof value.name !== 'string' ||
    !lifecycleValues.includes(String(value.lifecycle)) ||
    !(value.archivedFrom === null || lifecycleValues.includes(String(value.archivedFrom))) ||
    !Array.isArray(value.players) ||
    !Array.isArray(value.overrides)
  )
    return null;
  const phase = value.phase;
  if (
    !(
      phase === null ||
      (isRecord(phase) && typeof phase.id === 'string' && typeof phase.phaseId === 'string')
    )
  )
    return null;
  const players: StatisticalPlayer[] = [];
  const ids = new Set<string>();
  for (const p of value.players) {
    if (
      !isRecord(p) ||
      typeof p.id !== 'string' ||
      typeof p.name !== 'string' ||
      ids.has(p.id) ||
      !nullableId(p.initialRoleId) ||
      !nullableId(p.initialTeamId) ||
      !nullableId(p.teamId)
    )
      return null;
    ids.add(p.id);
    players.push({
      id: p.id,
      name: p.name,
      initialRoleId: p.initialRoleId,
      initialTeamId: p.initialTeamId,
      teamId: p.teamId,
    });
  }
  const o = value.outcome;
  if (
    o !== null &&
    (!isRecord(o) ||
      !['winners', 'draw', 'no-winner', 'cancelled'].includes(String(o.kind)) ||
      !['rule', 'manual'].includes(String(o.basis)) ||
      !stringArray(o.winnerTeamIds) ||
      !stringArray(o.winnerPlayerIds) ||
      typeof o.reason !== 'string' ||
      !stringArray(o.ruleRefs))
  )
    return null;
  return {
    name: value.name,
    lifecycle: value.lifecycle as Lifecycle,
    archivedFrom: value.archivedFrom as Lifecycle | null,
    phase: phase === null ? null : { id: String(phase.id), phaseId: String(phase.phaseId) },
    players,
    outcome:
      o === null
        ? null
        : {
            kind: o.kind as GameOutcome['kind'],
            basis: o.basis as GameOutcome['basis'],
            winnerTeamIds: [...(o.winnerTeamIds as string[])],
            winnerPlayerIds: [...(o.winnerPlayerIds as string[])],
            reason: o.reason as string,
            ruleRefs: [...(o.ruleRefs as string[])],
          },
    overrideCount: value.overrides.length,
  };
}

/** Journal positions and explicit timestamps only; no reducer, clock, I/O, or
 * phase.number approximation. See docs/statistics-contract.md. */
export function deriveTimeline(game: GameState, events: readonly GameEvent[], asOf: string): TimelineResult {
  if (!events.length) return unknown('HISTORY_EMPTY');
  const first = events[0],
    last = events.at(-1)!;
  if (
    events.length !== game.lastSequence ||
    last.sequence !== game.lastSequence ||
    last.revision !== game.revision
  )
    return unknown('HISTORY_HEAD_MISMATCH');
  const initial = first.payload?.state;
  if (
    first.type !== 'game.created' ||
    !isRecord(initial) ||
    initial.id !== game.id ||
    !isRecord(initial.scenario) ||
    initial.scenario.id !== game.scenario.id ||
    initial.scenario.version !== game.scenario.version ||
    initial.mode !== game.mode
  )
    return unknown('HISTORY_POSITION_INVALID');
  const end = Date.parse(asOf);
  if (!Number.isFinite(end)) return unknown('HISTORY_CLOCK_INVALID');
  const kinds = new Map(game.scenario.phases.map((p) => [p.id, p.kind]));
  const observed = new Map<string, Set<PhaseDefinition['kind']>>();
  let prior: Position | null = null,
    priorTime = 0,
    activeMs = 0,
    firstActiveAt: string | null = null,
    finishedAt: string | null = null;
  let previousEvent: GameEvent | null = null;
  const eventIds = new Set<string>(),
    commandIds = new Set<string>();
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    if (!isRecord(event.payload)) return unknown('HISTORY_POSITION_INVALID');
    if (
      event.gameId !== game.id ||
      event.sequence !== i + 1 ||
      eventIds.has(event.id) ||
      event.engineContract !== game.engineContract ||
      event.schemaVersion !== game.schemaVersion ||
      !Number.isSafeInteger(event.batchSize) ||
      event.batchSize < 1 ||
      !Number.isSafeInteger(event.index) ||
      event.index < 0 ||
      event.index >= event.batchSize
    )
      return unknown('HISTORY_GAP');
    if (event.index === 0) {
      if (
        commandIds.has(event.commandId) ||
        event.revision !== (previousEvent ? previousEvent.revision + 1 : 1) ||
        (previousEvent && previousEvent.index !== previousEvent.batchSize - 1)
      )
        return unknown('HISTORY_GAP');
      commandIds.add(event.commandId);
    } else if (
      !previousEvent ||
      event.commandId !== previousEvent.commandId ||
      event.revision !== previousEvent.revision ||
      event.batchSize !== previousEvent.batchSize ||
      event.index !== previousEvent.index + 1 ||
      event.at !== previousEvent.at
    )
      return unknown('HISTORY_GAP');
    if (i > 0 && event.type === 'game.created') return unknown('HISTORY_GAP');
    eventIds.add(event.id);
    const time = Date.parse(event.at);
    if (!Number.isFinite(time) || (i > 0 && time < priorTime) || time > end)
      return unknown('HISTORY_CLOCK_INVALID');
    const position = readPosition(i === 0 ? event.payload.state : event.payload.position);
    if (!position) return unknown('HISTORY_POSITION_INVALID');
    if (prior?.lifecycle === 'active') activeMs += time - priorTime;
    if (position.lifecycle === 'active' && firstActiveAt === null) firstActiveAt = event.at;
    if (position.lifecycle === 'finished' && finishedAt === null) finishedAt = event.at;
    if (position.phase) {
      const kind = kinds.get(position.phase.phaseId);
      if (!kind) return unknown('HISTORY_PHASE_UNKNOWN');
      const seen = observed.get(position.phase.id) ?? new Set<PhaseDefinition['kind']>();
      seen.add(kind);
      observed.set(position.phase.id, seen);
    }
    prior = position;
    priorTime = time;
    previousEvent = event;
  }
  if (last.index !== last.batchSize - 1) return unknown('HISTORY_GAP');
  const final = prior!,
    expected = readPosition(game);
  if (
    !expected ||
    JSON.stringify(final) !== JSON.stringify(expected) ||
    last.at !== game.updatedAt ||
    first.at !== game.createdAt
  )
    return unknown('HISTORY_HEAD_MISMATCH');
  if (final.lifecycle === 'active') activeMs += end - priorTime;
  const ambiguousIds = [...observed]
    .filter(([, values]) => values.size > 1)
    .map(([id]) => id)
    .sort();
  const counts = { day: 0, night: 0, other: 0 };
  for (const values of observed.values()) {
    if (values.size !== 1) continue;
    const kind = [...values][0];
    if (kind === 'day') counts.day++;
    else if (kind === 'night') counts.night++;
    else counts.other++;
  }
  const phases: ObservedPhases = {
    total: observed.size,
    days: ambiguousIds.length ? null : counts.day,
    nights: ambiguousIds.length ? null : counts.night,
    other: ambiguousIds.length ? null : counts.other,
    ambiguousIds,
  };
  const roles = new Map(game.scenario.roles.map((r) => [r.id, r]));
  const roleCounts = new Map<string, number>();
  const assigned =
    final.players.length > 0 &&
    final.players.every((p) => p.initialRoleId !== null && roles.has(p.initialRoleId));
  if (assigned)
    for (const p of final.players)
      roleCounts.set(p.initialRoleId!, (roleCounts.get(p.initialRoleId!) ?? 0) + 1);
  const composition = assigned
    ? [...roleCounts]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([roleId, count]) => ({ roleId, count, name: cloneLabel(roles.get(roleId)!.name) }))
    : null;
  const compositionKey = composition
    ? JSON.stringify([
        game.scenario.id,
        game.scenario.version,
        game.mode,
        composition.map((r) => [r.roleId, r.count]),
      ])
    : null;
  return {
    status: 'known',
    value: {
      gameId: game.id,
      name: final.name,
      revision: game.revision,
      scenarioId: game.scenario.id,
      scenarioVersion: game.scenario.version,
      scenarioName: cloneLabel(game.scenario.name),
      mode: game.mode,
      lifecycle: final.lifecycle,
      archivedFrom: final.archivedFrom,
      createdAt: first.at,
      firstActiveAt,
      finishedAt,
      lastEventAt: last.at,
      asOf,
      activeMs,
      hasOpenActiveInterval: final.lifecycle === 'active',
      phases,
      outcome: final.outcome,
      players: final.players,
      teamNames: Object.fromEntries(game.scenario.teams.map((team) => [team.id, cloneLabel(team.name)])),
      compositionKey,
      composition,
      overrideCount: final.overrideCount,
    },
  };
}

export interface ResultCounts {
  played: number;
  won: number;
  lost: number;
  drawn: number;
  noWinner: number;
  individualOnly: number;
  manual: number;
  sharedWins: number;
}
export interface TeamStatistics extends ResultCounts {
  key: string;
  scenarioId: string;
  scenarioVersion: string;
  scenarioName: LocalizedText;
  mode: GameMode;
  teamId: string;
  name: LocalizedText;
}
export interface PlayerStatistics {
  id: string;
  name: string;
  played: number;
  winningTeamMembership: number;
  losingTeamMembership: number;
  explicitIndividualWins: number;
  drawn: number;
  noWinner: number;
  individualOnly: number;
  manual: number;
  nameObservedAt: string;
}
export interface SessionTotals {
  completed: number;
  manual: number;
  overridden: number;
  activeMs: number;
  phaseSamples: number;
  phaseUnknown: number;
  observedPhases: number;
  days: number;
  nights: number;
}
export interface ScenarioStatistics extends SessionTotals {
  key: string;
  scenarioId: string;
  scenarioVersion: string;
  scenarioName: LocalizedText;
  mode: GameMode;
}
export interface CompositionStatistics extends ScenarioStatistics {
  composition: CompositionRole[];
  playerCount: number;
  teams: { teamId: string; name: LocalizedText; results: ResultCounts }[];
}
export interface LocalStatistics {
  completed: number;
  cancelled: number;
  unfinished: number;
  unknownCompositions: number;
  scenarios: ScenarioStatistics[];
  teams: TeamStatistics[];
  players: PlayerStatistics[];
  compositions: CompositionStatistics[];
}
const blankResults = (): ResultCounts => ({
  played: 0,
  won: 0,
  lost: 0,
  drawn: 0,
  noWinner: 0,
  individualOnly: 0,
  manual: 0,
  sharedWins: 0,
});
const blankTotals = (): SessionTotals => ({
  completed: 0,
  manual: 0,
  overridden: 0,
  activeMs: 0,
  phaseSamples: 0,
  phaseUnknown: 0,
  observedPhases: 0,
  days: 0,
  nights: 0,
});
const scopeKey = (g: GameTimeline) => JSON.stringify([g.scenarioId, g.scenarioVersion, g.mode]);
const scopeFields = (g: GameTimeline) => ({
  scenarioId: g.scenarioId,
  scenarioVersion: g.scenarioVersion,
  scenarioName: g.scenarioName,
  mode: g.mode,
});
const teamLabel = (g: GameTimeline, id: string): LocalizedText => g.teamNames[id] ?? { fa: id, en: id };
function addTotals(total: SessionTotals, g: GameTimeline) {
  total.completed++;
  total.manual += g.outcome!.basis === 'manual' ? 1 : 0;
  total.overridden += g.overrideCount ? 1 : 0;
  total.activeMs += g.activeMs;
  total.observedPhases += g.phases.total;
  if (g.phases.days === null || g.phases.nights === null) total.phaseUnknown++;
  else {
    total.phaseSamples++;
    total.days += g.phases.days;
    total.nights += g.phases.nights;
  }
}
function addTeamResult(total: ResultCounts, g: GameTimeline, teamId: string) {
  const o = g.outcome!;
  total.played++;
  total.manual += o.basis === 'manual' ? 1 : 0;
  if (o.kind === 'draw') total.drawn++;
  else if (o.kind === 'no-winner') total.noWinner++;
  else if (o.winnerTeamIds.length) {
    if (o.winnerTeamIds.includes(teamId)) {
      total.won++;
      total.sharedWins += o.winnerTeamIds.length > 1 ? 1 : 0;
    } else total.lost++;
  } else total.individualOnly++;
}

/** Results remain explicit: team membership is not universal individual victory. */
export function aggregateStatistics(timelines: readonly GameTimeline[]): LocalStatistics {
  const scenarios = new Map<string, ScenarioStatistics>(),
    teams = new Map<string, TeamStatistics>(),
    players = new Map<string, PlayerStatistics>(),
    compositions = new Map<string, CompositionStatistics>();
  let completed = 0,
    cancelled = 0,
    unfinished = 0,
    unknownCompositions = 0;
  for (const g of timelines) {
    if (g.outcome?.kind === 'cancelled') {
      cancelled++;
      continue;
    }
    if (
      !g.outcome ||
      !(g.lifecycle === 'finished' || (g.lifecycle === 'archived' && g.archivedFrom === 'finished'))
    ) {
      unfinished++;
      continue;
    }
    completed++;
    const key = scopeKey(g),
      scope = scopeFields(g);
    const scenario = scenarios.get(key) ?? { ...blankTotals(), ...scope, key };
    addTotals(scenario, g);
    scenarios.set(key, scenario);
    const participants = [
      ...new Set([
        ...g.players.flatMap((p) => [p.initialTeamId, p.teamId].filter((x): x is string => x !== null)),
        ...g.outcome.winnerTeamIds,
      ]),
    ].sort();
    for (const teamId of participants) {
      const teamKey = JSON.stringify([g.scenarioId, g.scenarioVersion, g.mode, teamId]),
        item = teams.get(teamKey) ?? {
          ...blankResults(),
          ...scope,
          key: teamKey,
          teamId,
          name: teamLabel(g, teamId),
        };
      addTeamResult(item, g, teamId);
      teams.set(teamKey, item);
    }
    for (const p of g.players) {
      const at = g.firstActiveAt ?? g.createdAt,
        item = players.get(p.id) ?? {
          id: p.id,
          name: p.name,
          played: 0,
          winningTeamMembership: 0,
          losingTeamMembership: 0,
          explicitIndividualWins: 0,
          drawn: 0,
          noWinner: 0,
          individualOnly: 0,
          manual: 0,
          nameObservedAt: at,
        };
      if (at >= item.nameObservedAt) {
        item.name = p.name;
        item.nameObservedAt = at;
      }
      item.played++;
      item.manual += g.outcome.basis === 'manual' ? 1 : 0;
      if (g.outcome.kind === 'draw') item.drawn++;
      else if (g.outcome.kind === 'no-winner') item.noWinner++;
      else {
        item.explicitIndividualWins += g.outcome.winnerPlayerIds.includes(p.id) ? 1 : 0;
        if (g.outcome.winnerTeamIds.length && p.teamId !== null) {
          if (g.outcome.winnerTeamIds.includes(p.teamId)) item.winningTeamMembership++;
          else item.losingTeamMembership++;
        } else if (!g.outcome.winnerTeamIds.length) item.individualOnly++;
      }
      players.set(p.id, item);
    }
    if (g.compositionKey && g.composition) {
      const item = compositions.get(g.compositionKey) ?? {
        ...blankTotals(),
        ...scope,
        key: g.compositionKey,
        composition: g.composition,
        playerCount: g.composition.reduce((sum, r) => sum + r.count, 0),
        teams: [],
      };
      addTotals(item, g);
      for (const teamId of participants) {
        let team = item.teams.find((t) => t.teamId === teamId);
        if (!team) {
          team = { teamId, name: teamLabel(g, teamId), results: blankResults() };
          item.teams.push(team);
        }
        addTeamResult(team.results, g, teamId);
      }
      compositions.set(g.compositionKey, item);
    } else unknownCompositions++;
  }
  return {
    completed,
    cancelled,
    unfinished,
    unknownCompositions,
    scenarios: [...scenarios.values()].sort(
      (a, b) => b.completed - a.completed || a.key.localeCompare(b.key),
    ),
    teams: [...teams.values()].sort((a, b) => b.played - a.played || a.key.localeCompare(b.key)),
    players: [...players.values()].sort((a, b) => b.played - a.played || a.id.localeCompare(b.id)),
    compositions: [...compositions.values()].sort(
      (a, b) => b.completed - a.completed || a.key.localeCompare(b.key),
    ),
  };
}

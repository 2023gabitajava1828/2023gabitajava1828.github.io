import type { PublicGameView } from '../domain/types';
import { assertJson, canonicalJson, freezeJson } from '../storage/json';

/** Same-origin, read-only projection protocol. This is not authentication and
 * does not open storage, accept commands or carry a workspace session. */
export const PUBLIC_HEARTBEAT_MS = 4_000;
export const PUBLIC_STALE_AFTER_MS = 12_000;
export const PUBLIC_MAX_PUBLISHERS = 16;
const bounds = { maxBytes: 32 * 1024 * 1024, maxStringBytes: 80_000 };

export interface PublicStateMessage {
  readonly type: 'public-state';
  readonly publisherId: string;
  readonly revision: number;
  readonly value: PublicGameView;
}
export interface PublicClosedMessage {
  readonly type: 'public-closed';
  readonly publisherId: string;
}
export interface PublicRequestMessage {
  readonly type: 'request-public-state';
}
export type PublicChannelMessage = PublicStateMessage | PublicClosedMessage | PublicRequestMessage;
export const PUBLIC_STATE_REQUEST: PublicRequestMessage = Object.freeze({ type: 'request-public-state' });

function fail(): never {
  throw new Error('INVALID_PUBLIC_MESSAGE');
}
function object(
  value: unknown,
  keys: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => !keys.includes(key) && !optional.includes(key)) ||
    keys.some((key) => !Object.hasOwn(record, key))
  )
    return fail();
  return record;
}
function text(value: unknown, maximum: number, minimum = 0): asserts value is string {
  if (typeof value !== 'string' || [...value].length > maximum || [...value].length < minimum) fail();
}
function identifier(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.length > 128 || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(value))
    fail();
}
function integer(value: unknown, minimum: number, maximum: number): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) fail();
}
function list(value: unknown, maximum: number): unknown[] {
  if (!Array.isArray(value) || value.length > maximum) return fail();
  return value;
}
function localized(value: unknown): void {
  const label = object(value, ['fa', 'en']);
  text(label.fa, 20_000);
  text(label.en, 20_000);
}
function identifiers(value: unknown, maximum: number): string[] {
  const values = list(value, maximum);
  values.forEach(identifier);
  if (new Set(values).size !== values.length) return fail();
  return values as string[];
}

function validateView(input: unknown, gameId: string): void {
  const view = object(
    input,
    ['id', 'name', 'lifecycle', 'phaseName', 'players', 'announcement', 'outcome', 'timer'],
    ['voting'],
  );
  identifier(view.id);
  if (view.id !== gameId) fail();
  text(view.name, 200, 1);
  if (!['setup', 'active', 'paused', 'finished', 'archived'].includes(view.lifecycle as string)) fail();
  if (view.phaseName !== null) localized(view.phaseName);
  if (view.announcement !== null) text(view.announcement, 20_000);
  const players = list(view.players, 10_000);
  if (!players.length) fail();
  const playerIds = new Set<string>(),
    seats = new Set<number>();
  for (const entry of players) {
    const player = object(entry, ['id', 'name', 'seat', 'status']);
    identifier(player.id);
    text(player.name, 200, 1);
    integer(player.seat, 1, 100_000);
    if (
      !['alive', 'eliminated', 'inactive'].includes(player.status as string) ||
      playerIds.has(player.id) ||
      seats.has(player.seat)
    )
      fail();
    playerIds.add(player.id);
    seats.add(player.seat);
  }
  if (view.voting !== undefined) {
    const voting = object(view.voting, [
      'ballotId',
      'stageId',
      'publicLabel',
      'round',
      'candidateIds',
      'status',
      'tally',
    ]);
    identifier(voting.ballotId);
    identifier(voting.stageId);
    integer(voting.round, 1, 20);
    const ballotParts = /^vote:[1-9]\d*:[1-9]\d*:([1-9]\d*)$/u.exec(voting.ballotId);
    if (!ballotParts || Number(ballotParts[1]) !== voting.round) fail();
    if (voting.publicLabel !== null) localized(voting.publicLabel);
    const candidates = identifiers(voting.candidateIds, players.length);
    if (candidates.some((id) => !playerIds.has(id))) fail();
    if (!['open', 'closed'].includes(voting.status as string)) fail();
    if (voting.status === 'open') {
      if (
        !candidates.length ||
        voting.tally !== null ||
        view.outcome !== null ||
        !['active', 'paused', 'archived'].includes(view.lifecycle as string)
      )
        fail();
    } else {
      const tally = object(voting.tally, [
        'counts',
        'abstentions',
        'ballots',
        'denominator',
        'selectedPlayerIds',
        'tiedPlayerIds',
        'disposition',
        'nextStageId',
      ]);
      const counts = list(tally.counts, candidates.length),
        counted = new Set<string>();
      let total = 0;
      for (const value of counts) {
        const entry = object(value, ['playerId', 'votes']);
        identifier(entry.playerId);
        integer(entry.votes, 0, players.length);
        if (!candidates.includes(entry.playerId) || counted.has(entry.playerId)) fail();
        counted.add(entry.playerId);
        total += entry.votes;
      }
      if (counted.size !== candidates.length) fail();
      integer(tally.abstentions, 0, players.length);
      integer(tally.ballots, 0, players.length);
      integer(tally.denominator, 0, players.length);
      if (total + tally.abstentions !== tally.ballots) fail();
      if (tally.denominator < tally.ballots && tally.denominator !== tally.ballots - tally.abstentions)
        fail();
      const selected = identifiers(tally.selectedPlayerIds, candidates.length);
      const tied = identifiers(tally.tiedPlayerIds, candidates.length);
      if ([...selected, ...tied].some((id) => !candidates.includes(id))) fail();
      if (!['selected', 'no-selection', 'revote'].includes(tally.disposition as string)) fail();
      if (tally.disposition === 'selected' ? !selected.length : selected.length > 0) fail();
      if (selected.length && tally.denominator === 0) fail();
      if (tally.disposition === 'revote' && tied.length < 2) fail();
      if (tally.disposition === 'revote' && voting.round >= 20) fail();
      if (tally.nextStageId !== null) identifier(tally.nextStageId);
      if (tally.disposition === 'no-selection' && tally.nextStageId !== null) fail();
      if (tally.disposition === 'revote' && tally.nextStageId !== voting.stageId) fail();
    }
  }
  if (view.outcome !== null) {
    if (!['finished', 'archived'].includes(view.lifecycle as string)) fail();
    const outcome = object(view.outcome, ['kind', 'winnerTeamIds', 'winnerPlayerIds', 'winnerTeamNames']);
    if (!['winners', 'draw', 'cancelled', 'no-winner'].includes(outcome.kind as string)) fail();
    const teams = identifiers(outcome.winnerTeamIds, 100),
      winners = identifiers(outcome.winnerPlayerIds, 10_000);
    const names = list(outcome.winnerTeamNames, 100);
    names.forEach(localized);
    if (names.length !== teams.length || winners.some((id) => !playerIds.has(id))) fail();
    if (outcome.kind === 'winners' ? !teams.length && !winners.length : teams.length || winners.length)
      fail();
  }
  if (view.timer !== null) {
    const timer = object(view.timer, ['durationMs', 'remainingMs', 'running', 'deadline', 'visibility']);
    integer(timer.durationMs, 0, 604_800_000);
    integer(timer.remainingMs, 0, timer.durationMs);
    if (
      timer.visibility !== 'public' ||
      typeof timer.running !== 'boolean' ||
      timer.running !== (timer.deadline !== null)
    )
      fail();
    if (timer.deadline !== null) {
      if (
        typeof timer.deadline !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(timer.deadline) ||
        !Number.isFinite(Date.parse(timer.deadline))
      )
        fail();
      if (new Date(timer.deadline).toISOString() !== timer.deadline) fail();
    }
    if (timer.running && (view.lifecycle !== 'active' || timer.remainingMs === 0)) fail();
  }
}

/** Reject unknown properties at every nested boundary, not just a few known
 * secret keys. A structurally valid full GameState is still forbidden here. */
export function parsePublicChannelMessage(input: unknown, gameId: string): PublicChannelMessage | null {
  try {
    assertJson(input, bounds);
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const value = input as Record<string, unknown>;
    if (value.type === 'request-public-state') object(value, ['type']);
    else if (value.type === 'public-closed') {
      object(value, ['type', 'publisherId']);
      identifier(value.publisherId);
    } else if (value.type === 'public-state') {
      object(value, ['type', 'publisherId', 'revision', 'value']);
      identifier(value.publisherId);
      integer(value.revision, 1, 1_000_000);
      validateView(value.value, gameId);
    } else return null;
    return freezeJson(structuredClone(value)) as unknown as PublicChannelMessage;
  } catch {
    return null;
  }
}

export function publicStateMessage(
  publisherId: string,
  revision: number,
  value: PublicGameView,
): PublicStateMessage {
  const result = parsePublicChannelMessage({ type: 'public-state', publisherId, revision, value }, value.id);
  if (!result || result.type !== 'public-state') return fail();
  return result;
}

export function publicChannelName(workspaceId: string, gameId: string): string {
  // Encoding each segment also prevents delimiter collisions between namespaces.
  return `mafia-public:${encodeURIComponent(workspaceId)}:${encodeURIComponent(gameId)}`;
}

export interface PublicSubscriptionSnapshot {
  readonly view: PublicGameView | null;
  readonly revision: number | null;
  readonly connected: boolean;
  readonly publisherCount: number;
}
export interface PublicSubscriptionUpdate {
  readonly snapshot: PublicSubscriptionSnapshot;
  readonly changed: boolean;
  readonly requestRefresh: boolean;
  readonly accepted: boolean;
}
interface Publisher {
  readonly revision: number;
  readonly lastSeen: number;
}

/** Only the most recent allowlisted view is kept. Per-publisher state contains
 * revision/liveness, never game documents or another copy of the full view. */
export class PublicSubscription {
  readonly #gameId: string;
  readonly #publishers = new Map<string, Publisher>();
  readonly #closed = new Set<string>();
  readonly #refreshReasons = new Set<string>();
  #view: PublicGameView | null = null;
  #revision: number | null = null;
  #signature = '';

  constructor(gameId: string) {
    this.#gameId = gameId;
  }

  get snapshot(): PublicSubscriptionSnapshot {
    return Object.freeze({
      view: this.#view,
      revision: this.#revision,
      connected: [...this.#publishers.values()].some((publisher) => publisher.revision === this.#revision),
      publisherCount: this.#publishers.size,
    });
  }

  #result(
    previous: PublicSubscriptionSnapshot,
    requestRefresh: boolean,
    accepted: boolean,
  ): PublicSubscriptionUpdate {
    const snapshot = this.snapshot;
    return {
      snapshot,
      requestRefresh,
      accepted,
      changed:
        previous.view !== snapshot.view ||
        previous.revision !== snapshot.revision ||
        previous.connected !== snapshot.connected ||
        previous.publisherCount !== snapshot.publisherCount,
    };
  }

  #expire(now: number): boolean {
    let expired = false;
    for (const [id, publisher] of this.#publishers) {
      if (now - publisher.lastSeen > PUBLIC_STALE_AFTER_MS) {
        this.#publishers.delete(id);
        expired = true;
      }
    }
    return expired;
  }

  #requestOnce(reason: string): boolean {
    if (this.#refreshReasons.has(reason)) return false;
    this.#refreshReasons.add(reason);
    if (this.#refreshReasons.size > 128)
      this.#refreshReasons.delete(this.#refreshReasons.values().next().value!);
    return true;
  }

  expire(now: number): PublicSubscriptionUpdate {
    const previous = this.snapshot;
    return this.#result(previous, this.#expire(now), false);
  }

  receive(input: unknown, now: number): PublicSubscriptionUpdate {
    const previous = this.snapshot,
      expired = this.#expire(now);
    const message = parsePublicChannelMessage(input, this.#gameId);
    if (!message) return this.#result(previous, true, false);
    if (message.type === 'request-public-state') return this.#result(previous, expired, true);
    if (message.type === 'public-closed') {
      this.#publishers.delete(message.publisherId);
      this.#closed.add(message.publisherId);
      if (this.#closed.size > 128) this.#closed.delete(this.#closed.values().next().value!);
      return this.#result(previous, true, true);
    }
    if (this.#closed.has(message.publisherId))
      return this.#result(previous, expired || this.#requestOnce(`closed:${message.publisherId}`), false);
    const publisher = this.#publishers.get(message.publisherId);
    if (
      (publisher && message.revision < publisher.revision) ||
      (!publisher && this.#publishers.size >= PUBLIC_MAX_PUBLISHERS)
    )
      return this.#result(
        previous,
        expired || this.#requestOnce(`stale:${message.publisherId}:${message.revision}`),
        false,
      );
    let signature: string;
    try {
      signature = canonicalJson(message.value, bounds);
    } catch {
      return this.#result(previous, true, false);
    }
    if (message.revision === this.#revision && signature !== this.#signature)
      return this.#result(
        previous,
        expired || this.#requestOnce(`conflict:${message.publisherId}:${message.revision}`),
        false,
      );
    this.#publishers.set(message.publisherId, { revision: message.revision, lastSeen: now });
    if (this.#revision === null || message.revision > this.#revision) {
      this.#revision = message.revision;
      this.#view = message.value;
      this.#signature = signature;
      this.#refreshReasons.clear();
    }
    return this.#result(
      previous,
      expired ||
        (message.revision < this.#revision &&
          this.#requestOnce(`stale:${message.publisherId}:${message.revision}`)),
      true,
    );
  }
}

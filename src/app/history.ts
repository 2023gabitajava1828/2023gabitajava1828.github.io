import type { GameEvent, GameState } from '../domain/types';
import type { LocalStore, WorkspaceSession } from '../storage/types';
import { replayGame, validateEvent, validateGameState, validateScenario } from '../domain';

export async function readAllGameEvents(
  store: LocalStore,
  session: WorkspaceSession,
  gameId: string,
): Promise<GameEvent[]> {
  const events: GameEvent[] = [];
  let afterSequence = 0;
  for (;;) {
    const batch = await store.readGameEvents<GameEvent>(session, gameId, { afterSequence, limit: 1000 });
    if (!batch.length) return events;
    if (batch[0].sequence <= afterSequence || events.length + batch.length > 100000)
      throw new Error('HISTORY_LIMIT');
    events.push(...batch);
    afterSequence = batch.at(-1)!.sequence;
    if (batch.length < 1000) return events;
  }
}

export function sameJsonValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (
    left === null ||
    right === null ||
    typeof left !== 'object' ||
    typeof right !== 'object' ||
    Array.isArray(left) !== Array.isArray(right)
  )
    return false;
  const keys = Object.keys(left),
    other = Object.keys(right);
  return (
    keys.length === other.length &&
    keys.every(
      (key) =>
        Object.hasOwn(right, key) &&
        sameJsonValue((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
    )
  );
}

export function validateHistory(snapshot: unknown, events: readonly unknown[]): void {
  if (!validateGameState(snapshot).valid || events.some((event) => !validateEvent(event).valid))
    throw new Error('INVALID_HISTORY');
  const replay = replayGame(null, events as GameEvent[]);
  if (!replay.valid || !sameJsonValue(replay.state, snapshot)) throw new Error('HISTORY_SNAPSHOT_MISMATCH');
}

export function validateDomainDocument(collection: string, value: unknown): void {
  if (collection === 'games' && !validateGameState(value).valid) throw new Error('INVALID_GAME');
  if (collection === 'scenarios' && !validateScenario(value).valid) throw new Error('INVALID_SCENARIO');
}

export function gameDurationMs(game: GameState): number {
  return Math.max(0, Date.parse(game.updatedAt) - Date.parse(game.createdAt));
}

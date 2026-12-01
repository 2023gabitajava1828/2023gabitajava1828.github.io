import { createGame, executeCommand } from './engine';
import { cloneJson, issue, sameJson } from './safety';
import { validateEvent, validateGameState } from './validation';
import type { CommandEnvelope, CreateGameInput, GameEvent, GameState, ReplayResult } from './types';

/**
 * Verify the recorded results against the exact frozen rules and engine contract.
 * Allocation results and timestamps are in the log; replay never samples randomness/time.
 * A mismatch is corruption/incompatibility, never permission to replace a recorded outcome.
 */
export function replayGame(base: GameState | null, rawEvents: readonly GameEvent[]): ReplayResult {
  if (base !== null) {
    const valid = validateGameState(base);
    if (!valid.valid) return { valid: false, issues: valid.issues };
  }
  if (!Array.isArray(rawEvents) || rawEvents.length > 100_000)
    return { valid: false, issues: [issue('REPLAY_LIMIT')] };
  let state = base === null ? null : cloneJson(base);
  const commandIds = new Set<string>();
  for (const raw of rawEvents) {
    const validation = validateEvent(raw);
    if (!validation.valid) return { valid: false, issues: validation.issues };
    const event = cloneJson(raw);
    if (commandIds.has(event.commandId)) return { valid: false, issues: [issue('DUPLICATE_REPLAY_COMMAND')] };
    commandIds.add(event.commandId);
    if (event.index !== 0 || event.batchSize !== 1 || event.id !== event.commandId)
      return { valid: false, issues: [issue('EVENT_BATCH_CONTRACT')] };
    if (state === null) {
      if (event.type !== 'game.created' || event.revision !== 1 || event.sequence !== 1)
        return { valid: false, issues: [issue('CREATION_EVENT_REQUIRED')] };
      const created = createGame(event.payload.input as unknown as CreateGameInput);
      if (created.status !== 'accepted') return { valid: false, issues: created.issues };
      if (!sameJson(created.events[0], event))
        return { valid: false, issues: [issue('REPLAY_RESULT_MISMATCH')] };
      state = created.nextState;
      continue;
    }
    if (
      event.type === 'game.created' ||
      event.gameId !== state.id ||
      event.sequence !== state.lastSequence + 1 ||
      event.revision !== state.revision + 1
    )
      return { valid: false, issues: [issue('EVENT_GAP_OR_ORDER')] };
    const envelope: CommandEnvelope = {
      gameId: event.gameId,
      commandId: event.commandId,
      expectedRevision: state.revision,
      at: event.at,
      actor: event.payload.actor as unknown as CommandEnvelope['actor'],
      command: event.payload.command as unknown as CommandEnvelope['command'],
    };
    const applied = executeCommand(state, envelope);
    if (applied.status !== 'accepted') return { valid: false, issues: applied.issues };
    if (!sameJson(applied.events[0], event))
      return { valid: false, issues: [issue('REPLAY_RESULT_MISMATCH')] };
    state = applied.nextState;
  }
  return state === null
    ? { valid: false, issues: [issue('CREATION_EVENT_REQUIRED')] }
    : { valid: true, state };
}

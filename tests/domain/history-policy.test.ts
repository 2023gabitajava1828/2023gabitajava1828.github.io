import { describe, expect, it } from 'vitest';
import frozenP0 from '../fixtures/p0-saved-game.json';
import largeLegacyDigest from '../fixtures/p0-large-history-digest.json';
import { createGame, executeCommand, replayGame, validateGameState } from '../../src/domain';
import { HISTORY_BUDGET_V1, historyCost, measureKnownJson } from '../../src/domain/history';
import { validateJsonSafety } from '../../src/domain/safety';
import { clone, createInput, envelope, run } from './fixtures';
import type { GameEvent, GameState } from '../../src/domain';

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('opt-in budgeted-v1 undo retention', () => {
  it('preserves the captured legacy outputs even when old history exceeds the new string budget', async () => {
    expect(validateGameState(frozenP0.snapshot).valid).toBe(true);
    let state = clone(frozenP0.snapshot) as unknown as GameState;
    const events: GameEvent[] = [];
    for (let index = 0; index < largeLegacyDigest.commandCount; index += 1) {
      const result = run(state, {
        type: 'set-note',
        note: {
          id: `${largeLegacyDigest.noteIdPrefix}${index}`,
          text: String.fromCharCode(largeLegacyDigest.firstCodePoint + index).repeat(
            largeLegacyDigest.noteLength,
          ),
        },
      });
      state = result.state;
      events.push(result.event);
    }
    expect(state).not.toHaveProperty('historyPolicy');
    expect(state.undoStack).toHaveLength(largeLegacyDigest.undoCount);
    expect(historyCost(state.undoStack, state.redoStack).stringUnits).toBeGreaterThan(
      HISTORY_BUDGET_V1.stringUnits,
    );
    expect(await sha256(JSON.stringify(state))).toBe(largeLegacyDigest.snapshotSha256);
    expect(await sha256(JSON.stringify(events))).toBe(largeLegacyDigest.eventsSha256);
    expect(replayGame(frozenP0.snapshot as unknown as GameState, events)).toEqual({ valid: true, state });
  }, 15_000);

  it('trims old checkpoints deterministically while retaining all notes and events', () => {
    const created = createGame({ ...createInput(), historyPolicy: 'budgeted-v1' });
    if (created.status !== 'accepted') throw new Error(JSON.stringify(created));
    let state = created.nextState;
    const events: GameEvent[] = [...created.events];
    let trimmingObserved = false;
    for (let index = 0; index < 13; index += 1) {
      const result = executeCommand(
        state,
        envelope(state, {
          type: 'set-note',
          note: { id: `large-${index}`, text: String.fromCharCode(65 + index).repeat(20_000) },
        }),
      );
      if (result.status !== 'accepted') throw new Error(JSON.stringify(result));
      state = result.nextState;
      events.push(...result.events);
      trimmingObserved ||= result.warnings.some((entry) => entry.code === 'HISTORY_TRIMMED');
    }
    const cost = historyCost(state.undoStack, state.redoStack);
    expect(trimmingObserved).toBe(true);
    expect(state.historyPolicy).toBe('budgeted-v1');
    expect(state.notes).toHaveLength(13);
    expect(events).toHaveLength(14);
    expect(state.undoStack.length).toBeLessThan(13);
    expect(cost.nodes).toBeLessThanOrEqual(HISTORY_BUDGET_V1.nodes);
    expect(cost.stringUnits).toBeLessThanOrEqual(HISTORY_BUDGET_V1.stringUnits);
    expect(measureKnownJson(state).nodes).toBeLessThanOrEqual(500_000);
    expect(replayGame(null, events)).toEqual({ valid: true, state });
    state = run(state, { type: 'undo-command' }).state;
    expect(state.notes).toHaveLength(12);
    state = run(state, { type: 'redo-command' }).state;
    expect(state.notes).toHaveLength(13);
    expect(validateGameState(state).valid).toBe(true);
  }, 15_000);

  it('rejects forged budgeted snapshots rather than silently changing imported history', () => {
    expect(validateGameState({ ...frozenP0.snapshot, historyPolicy: 'unknown-v99' }).valid).toBe(false);
    let state = frozenP0.snapshot as unknown as GameState;
    for (let index = 0; index < 13; index += 1)
      state = run(state, {
        type: 'set-note',
        note: { id: `large-${index}`, text: 'X'.repeat(20_000) },
      }).state;
    const forged = { ...state, historyPolicy: 'budgeted-v1' };
    const original = JSON.stringify(forged);
    expect(validateGameState(forged).valid).toBe(false);
    expect(JSON.stringify(forged)).toBe(original);
  }, 15_000);

  it('keeps input and returned output detached after removing the redundant whole-input clone', () => {
    const created = createGame({ ...createInput(), historyPolicy: 'budgeted-v1' });
    if (created.status !== 'accepted') throw new Error(JSON.stringify(created));
    const state = created.nextState;
    const before = clone(state);
    const result = run(state, { type: 'rename-game', name: 'A new name' });
    const changed: any = result.state;
    changed.scenario.roles[0].name.en = 'Mutated output';
    changed.undoStack[0].before.players[0].name = 'Mutated checkpoint';
    expect(state).toEqual(before);
    expect(JSON.stringify(result.event)).not.toContain('Mutated output');
    expect(JSON.stringify(result.event)).not.toContain('Mutated checkpoint');
  });

  it('rejects a custom array prototype before inherited serialization hooks can execute', () => {
    let executed = false;
    class HostArray extends Array<unknown> {
      toJSON(): unknown[] {
        executed = true;
        return [];
      }
    }
    expect(validateJsonSafety(new HostArray('untrusted')).valid).toBe(false);
    expect(executed).toBe(false);
  });
});

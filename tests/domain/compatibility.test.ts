import { describe, expect, it } from 'vitest';
import frozenP0 from '../fixtures/p0-saved-game.json';
import { replayGame, validateEvent, validateGameState } from '../../src/domain';
import type { GameEvent } from '../../src/domain';

describe('frozen P0 engine 1.0.0 compatibility', () => {
  it('imports the original snapshot without adding new defaults', () => {
    const before = JSON.stringify(frozenP0.snapshot);
    expect(validateGameState(frozenP0.snapshot)).toEqual({ valid: true, issues: [] });
    expect(JSON.stringify(frozenP0.snapshot)).toBe(before);
    expect(frozenP0.snapshot).not.toHaveProperty('phaseResolution');
    expect(frozenP0.snapshot.phase).not.toHaveProperty('correctionPending');
  });

  it('replays the exact creation/allocation/start/ruling/announcement events to the original snapshot', () => {
    for (const event of frozenP0.events) expect(validateEvent(event).valid).toBe(true);
    // Cast follows successful fixed event validation; the frozen file remains independent test input.
    const result = replayGame(null, frozenP0.events as unknown as readonly GameEvent[]);
    expect(result).toEqual({ valid: true, state: frozenP0.snapshot });
  });
});

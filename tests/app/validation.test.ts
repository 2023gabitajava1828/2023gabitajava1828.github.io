import { describe, expect, it, vi } from 'vitest';
import {
  APP_RECORD_LIMITS,
  validateDocument as validateStoredDocument,
  validateStoredEvent,
  validateStoredHistory,
} from '../../src/app/validation';
import { createGame, executeCommand, validateGameState } from '../../src/domain';
import { createInput, envelope, syntheticScenario } from '../domain/fixtures';

function validateDocument(collection: string, value: unknown): void {
  const document = value as { id?: string; version?: string };
  const recordId =
    collection === 'scenarios' ? `${document?.id}@${document?.version}` : (document?.id ?? 'fixture');
  validateStoredDocument(collection, value, recordId);
}

function group() {
  return {
    id: 'group-fixture',
    name: 'گروه نمونه',
    players: [
      { id: 'p1', name: 'نام تکراری' },
      { id: 'p2', name: 'نام تکراری' },
    ],
  };
}
function preset() {
  return {
    id: 'preset-fixture',
    name: 'ترکیب نمونه',
    scenarioId: 'synthetic-scenario',
    scenarioVersion: '1.0.0',
    roleCounts: { citizen: 7, mafia: 3, independent: 0 },
    playerCount: 10,
  };
}
function created() {
  const result = createGame(createInput());
  if (result.status !== 'accepted') throw new Error('fixture creation refused');
  return result;
}

describe('trusted player group validation', () => {
  it('accepts distinct identities with duplicate names and preserves the input', () => {
    const value = group();
    const before = structuredClone(value);
    Object.freeze(value.players[0]);
    Object.freeze(value.players[1]);
    Object.freeze(value.players);
    Object.freeze(value);
    expect(() => validateDocument('groups', value)).not.toThrow();
    expect(value).toEqual(before);
  });

  it.each([
    ['blank group name', () => ({ ...group(), name: '  ' })],
    ['missing field', () => ({ id: 'a', players: [] })],
    ['additional group field', () => ({ ...group(), secretRoles: ['role'] })],
    ['empty group', () => ({ ...group(), players: [] })],
    [
      'duplicate player identity',
      () => ({
        ...group(),
        players: [
          { id: 'p1', name: 'A' },
          { id: 'p1', name: 'B' },
        ],
      }),
    ],
    [
      'additional player field',
      () => ({ ...group(), players: [{ id: 'p1', name: 'A', roleId: 'unrelated' }] }),
    ],
    ['blank player name', () => ({ ...group(), players: [{ id: 'p1', name: '' }] })],
    ['invalid player identifier', () => ({ ...group(), players: [{ id: 'player with spaces', name: 'A' }] })],
    ['wrong scalar type', () => ({ ...group(), name: 123 })],
    [
      'oversized player name',
      () => ({ ...group(), players: [{ id: 'p1', name: 'x'.repeat(APP_RECORD_LIMITS.playerName + 1) }] }),
    ],
    ['control characters', () => ({ ...group(), name: 'line\nbreak' })],
    [
      'resource count limit',
      () => ({
        ...group(),
        players: Array.from({ length: APP_RECORD_LIMITS.players + 1 }, (_, i) => ({
          id: `p${i}`,
          name: 'Fixture',
        })),
      }),
    ],
  ] as const)('rejects %s', (_label, makeValue) => {
    expect(() => validateDocument('groups', makeValue())).toThrow('INVALID_GROUP');
  });
});

describe('trusted favorite composition validation', () => {
  it('accepts exact counts and does not invent a balance constraint', () => {
    expect(() => validateDocument('presets', preset())).not.toThrow();
    expect(() =>
      validateDocument('presets', { ...preset(), roleCounts: { unusualTeamRole: 10 } }),
    ).not.toThrow();
    // The scenario can be imported later; this callback cannot invent its roles.
    expect(() => validateDocument('presets', { ...preset(), scenarioId: 'not-installed-yet' })).not.toThrow();
  });

  it.each([
    ['mismatched total', () => ({ ...preset(), playerCount: 9 })],
    ['zero players', () => ({ ...preset(), playerCount: 0, roleCounts: { citizen: 0 } })],
    ['negative copies', () => ({ ...preset(), roleCounts: { citizen: -1, mafia: 11 } })],
    ['fractional copies', () => ({ ...preset(), roleCounts: { citizen: 7.5, mafia: 2.5 } })],
    ['array instead of count map', () => ({ ...preset(), roleCounts: [7, 3] })],
    [
      'missing scenario version',
      () => {
        const value: Record<string, unknown> = preset();
        delete value.scenarioVersion;
        return value;
      },
    ],
    ['blank version', () => ({ ...preset(), scenarioVersion: ' ' })],
    ['empty role map', () => ({ ...preset(), roleCounts: {} })],
    ['unsafe role identifier', () => ({ ...preset(), roleCounts: { 'role/invalid': 10 } })],
    [
      'too many role definitions',
      () => ({
        ...preset(),
        playerCount: 1,
        roleCounts: Object.fromEntries(
          Array.from({ length: APP_RECORD_LIMITS.roleKinds + 1 }, (_, i) => [`role${i}`, i === 0 ? 1 : 0]),
        ),
      }),
    ],
    [
      'copy limit',
      () => ({
        ...preset(),
        playerCount: APP_RECORD_LIMITS.roleCopies + 1,
        roleCounts: { citizen: APP_RECORD_LIMITS.roleCopies + 1 },
      }),
    ],
    ['additional authority claim', () => ({ ...preset(), official: true })],
  ] as const)('rejects %s', (_label, makeValue) => {
    expect(() => validateDocument('presets', makeValue())).toThrow('INVALID_PRESET');
  });
});

describe('domain and history adapters', () => {
  it('binds identity-bearing payloads to their actual storage key', () => {
    const game = created().nextState;
    const scenario = syntheticScenario();
    for (const [collection, value, key] of [
      ['groups', group(), group().id],
      ['presets', preset(), preset().id],
      ['games', game, game.id],
      ['scenarios', scenario, `${scenario.id}@${scenario.version}`],
    ] as const) {
      expect(() => validateStoredDocument(collection, value, key)).not.toThrow();
      expect(() => validateStoredDocument(collection, value, 'different-record')).toThrow(
        'RECORD_ID_MISMATCH',
      );
    }
    expect(() => validateStoredDocument('scenarios', scenario, `${scenario.id}@old-version`)).toThrow(
      'RECORD_ID_MISMATCH',
    );
    expect(() =>
      validateStoredDocument('settings', { id: 'draft-content' }, 'draft.setup.new'),
    ).not.toThrow();
  });

  it('accepts valid domain values and rejects unknown versions', () => {
    const game = created();
    expect(() => validateDocument('games', game.nextState)).not.toThrow();
    expect(() => validateDocument('scenarios', syntheticScenario())).not.toThrow();
    expect(() => validateDocument('games', { ...game.nextState, engineContract: 'unknown' })).toThrow(
      'INVALID_GAME',
    );
    expect(() => validateDocument('scenarios', { ...syntheticScenario(), roles: [] })).toThrow(
      'INVALID_SCENARIO',
    );
    expect(() => validateStoredEvent(game.events[0])).not.toThrow();
    expect(() => validateStoredEvent({ ...game.events[0], engineContract: 'unknown' })).toThrow(
      'INVALID_EVENT',
    );
  });

  it('replays complete history and accepts different object key order', () => {
    const game = created();
    const next = executeCommand(
      game.nextState,
      envelope(game.nextState, { type: 'rename-game', name: 'Saved fixture' }),
    );
    if (next.status !== 'accepted') throw new Error('fixture command refused');
    const reverseKeyOrder = Object.fromEntries(Object.entries(next.nextState).reverse());
    expect(() => validateStoredHistory(reverseKeyOrder, [...game.events, ...next.events])).not.toThrow();
    expect(() => validateStoredHistory(next.nextState, next.events)).toThrow();
    expect(() => validateStoredHistory(next.nextState, [])).toThrow();
  });

  it('rejects a valid snapshot with a different semantic history', () => {
    const game = created();
    const forged = { ...game.nextState, name: 'Forged valid snapshot' };
    expect(validateGameState(forged).valid).toBe(true);
    expect(() => validateStoredHistory(forged, game.events)).toThrow('HISTORY_SNAPSHOT_MISMATCH');
  });

  it('uses the aggregate history budget while retaining the per-event bound', () => {
    const makeEvent = (length: number) => ({
      values: Array.from({ length: 5 }, () => Array<number>(length).fill(0)),
    });
    // These are deliberately not domain events. Both individually safe records
    // reach semantic validation instead of failing the old total 500k-node cap.
    expect(() => validateStoredHistory({}, [makeEvent(60_000), makeEvent(60_000)])).toThrow(
      'INVALID_HISTORY',
    );
    expect(() => validateStoredHistory({}, [makeEvent(100_000)])).toThrowError(
      expect.objectContaining({ code: 'LIMIT_EXCEEDED', details: { limit: 'nodes' } }),
    );
  });

  it('does not execute accessors or accept active/non-JSON values', () => {
    const getter = vi.fn(() => 'private');
    const input = Object.defineProperty({}, 'secret', { enumerable: true, get: getter });
    expect(() => validateDocument('settings', input)).toThrow();
    expect(getter).not.toHaveBeenCalled();
    expect(() => validateDocument('settings', { createdAt: new Date() })).toThrow();
    expect(() =>
      validateDocument('settings', JSON.parse('{"constructor":{"prototype":{"polluted":true}}}')),
    ).toThrow();
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('allows inert incomplete drafts but rejects an unknown collection', () => {
    expect(() => validateDocument('settings', { name: '', players: [], counts: {} })).not.toThrow();
    expect(() => validateDocument('history', { aggregateVersion: 1, games: [] })).not.toThrow();
    expect(() => validateDocument('arbitrary', {})).toThrow('INVALID_COLLECTION');
  });
});

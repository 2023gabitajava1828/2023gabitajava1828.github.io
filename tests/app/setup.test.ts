import { describe, it, expect } from 'vitest';
import { makeAllocation, countRoles, swapAllocation } from '../../src/app/setup';

describe('setup contract', () => {
  it.each([4, 7, 10, 13, 15, 20, 30, 50, 100])('preserves the exact deck for %i players', (count) => {
    const players = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
    const mafia = Math.floor(count / 3),
      counts = { citizen: count - mafia, mafia };
    const allocation = makeAllocation(players, counts, 'random');
    expect(countRoles(allocation)).toEqual(counts);
    expect(new Set(allocation.map((x) => x.playerId)).size).toBe(count);
  });
  it('rejects fractional, negative and mismatched decks', () => {
    expect(() => makeAllocation([{ id: 'p', name: 'P' }], { a: 0.5 }, 'random')).toThrow();
    expect(() => makeAllocation([{ id: 'p', name: 'P' }], { a: -1 }, 'random')).toThrow();
    expect(() => makeAllocation([{ id: 'p', name: 'P' }], { a: 2 }, 'ordered')).toThrow();
  });
  it('ordered allocation uses the specified deck order without changing the inputs', () => {
    const players = [
      { id: 'one', name: 'A' },
      { id: 'two', name: 'B' },
      { id: 'three', name: 'C' },
    ];
    expect(makeAllocation(players, { x: 2, y: 1 }, 'ordered').map((p) => p.roleId)).toEqual(['x', 'x', 'y']);
    expect(players[0].id).toBe('one');
  });
  it('swaps two explicit seats while preserving a standard deck with repeated roles', () => {
    const players = [
      { id: 'a', roleId: 'citizen' },
      { id: 'b', roleId: 'citizen' },
      { id: 'c', roleId: 'mafia' },
    ];
    const swapped = swapAllocation(players, 'a', 'c');
    expect(swapped).toEqual([
      { playerId: 'a', roleId: 'mafia' },
      { playerId: 'b', roleId: 'citizen' },
      { playerId: 'c', roleId: 'citizen' },
    ]);
    expect(countRoles(swapped)).toEqual(countRoles(players));
    expect(players[0].roleId).toBe('citizen');
  });
  it('does not invent cards for an incomplete or invalid swap', () => {
    const players = [
      { id: 'a', roleId: 'citizen' },
      { id: 'b', roleId: null },
    ];
    expect(() => swapAllocation(players, 'a', 'b')).toThrow('INVALID_ROLE_SWAP');
    expect(() => swapAllocation(players, 'a', 'missing')).toThrow('INVALID_ROLE_SWAP');
    expect(() => swapAllocation(players, 'a', 'a')).toThrow('INVALID_ROLE_SWAP');
  });
});

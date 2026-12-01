import { describe, it, expect } from 'vitest';
import { randomBelow, shuffle, boundedJson, elapsedTimer } from '../../src/app/utilities';
describe('application safety utilities', () => {
  it('rejects high unsigned words instead of producing modulo bias', () => {
    let i = 0;
    const words = [0xffffffff, 5];
    expect(
      randomBelow(3, (a) => {
        a[0] = words[i++];
        return a;
      }),
    ).toBe(2);
    expect(i).toBe(2);
  });
  it('shuffles a copy and preserves the complete multiset', () => {
    const input = ['a', 'b', 'b', 'c'];
    const output = shuffle(input, () => 0);
    expect(input).toEqual(['a', 'b', 'b', 'c']);
    expect(output).not.toEqual(input);
    expect([...output].sort()).toEqual([...input].sort());
  });
  it('rejects unsafe imported keys at nested depth', () => {
    expect(() => boundedJson('{"roles":[{"__proto__":{"admin":true}}]}')).toThrow('UNSAFE_KEY');
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  });
  it('rejects oversized or excessively deep input', () => {
    expect(() => boundedJson('"long"', 2)).toThrow('FILE_TOO_LARGE');
    expect(() => boundedJson('['.repeat(25) + '0' + ']'.repeat(25))).toThrow('JSON_LIMIT_EXCEEDED');
  });
  it('derives elapsed time from a deadline after background suspension', () => {
    expect(
      elapsedTimer(
        { running: true, deadline: '2026-11-23T18:00:30Z', remainingMs: 60000 },
        Date.parse('2026-11-23T18:00:25Z'),
      ),
    ).toBe(5000);
    expect(elapsedTimer({ running: false, deadline: null, remainingMs: 12000 }, 0)).toBe(12000);
  });
});

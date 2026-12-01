import { describe, expect, it, vi } from 'vitest';
import { SessionRefreshQueue } from '../../src/app/refreshQueue';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('workspace refresh ordering', () => {
  it('merges queued duplicate records but rereads a change arriving during an active read', async () => {
    const queue = new SessionRefreshQueue(),
      session = {},
      barrier = deferred();
    const firstRead = vi.fn(() => barrier.promise),
      laterRead = vi.fn(async () => {});
    const first = queue.enqueue(session, 'games:a', firstRead);
    expect(queue.enqueue(session, 'games:a', firstRead)).toBe(first);
    await Promise.resolve();
    expect(firstRead).toHaveBeenCalledTimes(1);
    const second = queue.enqueue(session, 'games:a', laterRead);
    expect(second).not.toBe(first);
    expect(queue.enqueue(session, 'games:a', laterRead)).toBe(second);
    expect(laterRead).not.toHaveBeenCalled();
    barrier.resolve();
    await Promise.all([first, second]);
    expect(laterRead).toHaveBeenCalledTimes(1);
  });

  it('keeps a pending old workspace from blocking a new workspace', async () => {
    const queue = new SessionRefreshQueue(),
      barrier = deferred(),
      fresh = vi.fn(async () => {});
    const old = queue.enqueue({}, '*', () => barrier.promise);
    await queue.enqueue({}, '*', fresh);
    expect(fresh).toHaveBeenCalledOnce();
    barrier.resolve();
    await old;
  });

  it('keeps notifications after a full snapshot and recovers after a failed read', async () => {
    const queue = new SessionRefreshQueue(),
      session = {},
      order: string[] = [];
    const full = queue.enqueue(session, '*', async () => {
      order.push('full');
    });
    const failed = queue.enqueue(session, 'games:bad', async () => {
      order.push('failed');
      throw new Error('CORRUPT');
    });
    const later = queue.enqueue(session, 'games:good', async () => {
      order.push('good');
    });
    await expect(failed).rejects.toThrow('CORRUPT');
    await Promise.all([full, later]);
    expect(order).toEqual(['full', 'failed', 'good']);
  });
});

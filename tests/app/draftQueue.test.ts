import { describe, expect, it, vi } from 'vitest';
import { DraftQueue, type DraftPersistence } from '../../src/app/draftQueue';

interface Draft {
  text: string;
}
const valid = (input: unknown): input is Draft =>
  Boolean(input && typeof input === 'object' && typeof (input as Draft).text === 'string');
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function makeQueue(persistence: DraftPersistence<Draft>, text = 'Initial') {
  const onChange = vi.fn(),
    onError = vi.fn();
  return {
    queue: new DraftQueue({ initial: { text }, valid, persistence, onChange, onError }),
    onChange,
    onError,
  };
}

describe('workspace draft persistence queue', () => {
  it('keeps pending true until both in-flight and queued changes commit', async () => {
    const first = deferred<{ revision: number }>(),
      second = deferred<{ revision: number }>();
    const startedFirst = deferred<void>(),
      startedSecond = deferred<void>();
    const write = vi
      .fn<DraftPersistence<Draft>['write']>()
      .mockImplementationOnce(() => {
        startedFirst.resolve();
        return first.promise;
      })
      .mockImplementationOnce(() => {
        startedSecond.resolve();
        return second.promise;
      });
    const { queue, onChange } = makeQueue({
      read: async () => ({ revision: 5, value: { text: 'Stored' } }),
      write,
    });
    await queue.load();
    queue.update({ text: 'A' });
    expect(queue.snapshot.pending).toBe(true); // synchronous, before React renders
    await startedFirst.promise;
    queue.update({ text: 'AB' });
    onChange.mockClear();
    first.resolve({ revision: 6 });
    await startedSecond.promise;
    expect(queue.snapshot).toMatchObject({ value: { text: 'AB' }, pending: true });
    expect(onChange.mock.calls.every(([snapshot]) => snapshot.pending)).toBe(true);
    expect(write.mock.calls).toEqual([
      [{ text: 'A' }, 5],
      [{ text: 'AB' }, 6],
    ]);
    second.resolve({ revision: 7 });
    expect(await queue.flush()).toBe(true);
    expect(queue.snapshot.pending).toBe(false);
  });

  it('flush also waits for changes appended while it awaits the previous tail', async () => {
    const first = deferred<{ revision: number }>(),
      second = deferred<{ revision: number }>();
    const startedFirst = deferred<void>(),
      startedSecond = deferred<void>();
    const write = vi
      .fn<DraftPersistence<Draft>['write']>()
      .mockImplementationOnce(() => {
        startedFirst.resolve();
        return first.promise;
      })
      .mockImplementationOnce(() => {
        startedSecond.resolve();
        return second.promise;
      });
    const { queue } = makeQueue({ read: async () => null, write });
    await queue.load();
    queue.update({ text: 'A' });
    await startedFirst.promise;
    let flushed = false;
    const result = queue.flush().then((value) => {
      flushed = true;
      return value;
    });
    // Allow flush to capture the first tail before appending a new write.
    await Promise.resolve();
    queue.update({ text: 'AB' });
    first.resolve({ revision: 1 });
    await startedSecond.promise;
    await Promise.resolve();
    expect(flushed).toBe(false);
    second.resolve({ revision: 2 });
    expect(await result).toBe(true);
  });

  it('coalesces edits before a job starts without saving duplicate revisions', async () => {
    const write = vi.fn<DraftPersistence<Draft>['write']>().mockResolvedValue({ revision: 1 });
    const { queue } = makeQueue({ read: async () => null, write });
    await queue.load();
    queue.update({ text: 'A' });
    queue.update({ text: 'AB' });
    queue.update({ text: 'ABC' });
    expect(await queue.flush()).toBe(true);
    expect(write.mock.calls).toEqual([[{ text: 'ABC' }, null]]);
    expect(queue.snapshot).toMatchObject({ value: { text: 'ABC' }, pending: false, conflict: false });
  });

  it('suspends after CAS failure, preserves newer local edits and never retries automatically', async () => {
    const writeResult = deferred<{ revision: number }>(),
      started = deferred<void>();
    const write = vi.fn<DraftPersistence<Draft>['write']>(() => {
      started.resolve();
      return writeResult.promise;
    });
    const { queue, onError } = makeQueue({
      read: async () => ({ revision: 3, value: { text: 'Stored' } }),
      write,
    });
    await queue.load();
    queue.update({ text: 'A' });
    await started.promise;
    queue.update({ text: 'AB' });
    const flushed = queue.flush();
    const conflict = new Error('REVISION_CONFLICT');
    writeResult.reject(conflict);
    expect(await flushed).toBe(false);
    expect(queue.snapshot).toMatchObject({ value: { text: 'AB' }, pending: false, conflict: true });
    expect(onError).toHaveBeenCalledExactlyOnceWith(conflict);
    expect(write).toHaveBeenCalledTimes(1);
    expect(queue.update({ text: 'ABC retained locally' })).toBe(false);
    expect(queue.snapshot.value.text).toBe('ABC retained locally');
    expect(await queue.flush()).toBe(false);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('does not let a late read error block or report against a new context', async () => {
    const oldRead = deferred<{ revision: number; value: Draft } | null>();
    const old = makeQueue({ read: () => oldRead.promise, write: async () => ({ revision: 8 }) }, 'Old');
    const loading = old.queue.load();
    old.queue.dispose();
    const newWrite = vi.fn<DraftPersistence<Draft>['write']>().mockResolvedValue({ revision: 1 });
    const fresh = makeQueue({ read: async () => null, write: newWrite }, 'New');
    await fresh.queue.load();
    oldRead.reject(new Error('WORKSPACE_LOCKED'));
    await loading;
    expect(old.onError).not.toHaveBeenCalled();
    expect(old.onChange).not.toHaveBeenCalled();
    expect(fresh.queue.snapshot).toEqual({
      value: { text: 'New' },
      ready: true,
      pending: false,
      conflict: false,
    });
    fresh.queue.update({ text: 'New edit' });
    expect(await fresh.queue.flush()).toBe(true);
    expect(newWrite).toHaveBeenCalledExactlyOnceWith({ text: 'New edit' }, null);
    expect(await old.queue.flush()).toBe(false);
  });

  it('ignores a disposed read success and sends already requested writes only to their old adapter', async () => {
    const lateRead = deferred<{ revision: number; value: Draft } | null>();
    const late = makeQueue({ read: () => lateRead.promise, write: async () => ({ revision: 2 }) });
    const loading = late.queue.load();
    late.queue.dispose();
    lateRead.resolve({ revision: 100, value: { text: 'Late secret' } });
    await loading;
    expect(late.queue.snapshot.value.text).toBe('Initial');
    expect(late.onChange).not.toHaveBeenCalled();

    const first = deferred<{ revision: number }>(),
      started = deferred<void>(),
      finishedSecond = deferred<void>();
    const write = vi
      .fn<DraftPersistence<Draft>['write']>()
      .mockImplementationOnce(() => {
        started.resolve();
        return first.promise;
      })
      .mockImplementationOnce(async () => {
        finishedSecond.resolve();
        return { revision: 2 };
      });
    const old = makeQueue({ read: async () => null, write });
    await old.queue.load();
    old.queue.update({ text: 'Old A' });
    await started.promise;
    old.queue.update({ text: 'Old AB' });
    old.queue.dispose();
    old.onChange.mockClear();
    expect(old.queue.update({ text: 'Late ignored edit' })).toBe(false);
    first.resolve({ revision: 1 });
    await finishedSecond.promise;
    await Promise.resolve();
    expect(write.mock.calls).toEqual([
      [{ text: 'Old A' }, null],
      [{ text: 'Old AB' }, 1],
    ]);
    expect(old.onChange).not.toHaveBeenCalled();
    expect(old.onError).not.toHaveBeenCalled();
    expect(await old.queue.flush()).toBe(false);
  });

  it('waits for initial loading and refuses unreadable data without overwriting it', async () => {
    const read = deferred<{ revision: number; value: Draft } | null>();
    const write = vi.fn<DraftPersistence<Draft>['write']>();
    const { queue, onError } = makeQueue({ read: () => read.promise, write });
    let completed = false;
    const result = queue.flush().then((value) => {
      completed = true;
      return value;
    });
    await Promise.resolve();
    expect(completed).toBe(false);
    expect(queue.update({ text: 'Before loading' })).toBe(false);
    read.resolve({ revision: 5, value: { text: 7 } as unknown as Draft });
    expect(await result).toBe(false);
    expect(queue.snapshot).toMatchObject({ value: { text: 'Initial' }, ready: false, conflict: true });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
  });

  it('captures a value independently of later caller mutation', async () => {
    const write = vi.fn<DraftPersistence<Draft>['write']>().mockResolvedValue({ revision: 1 });
    const { queue } = makeQueue({ read: async () => null, write });
    await queue.load();
    const input = { text: 'Save this value' };
    queue.update(input);
    input.text = 'Changed outside queue';
    expect(await queue.flush()).toBe(true);
    expect(write).toHaveBeenCalledExactlyOnceWith({ text: 'Save this value' }, null);
  });
});

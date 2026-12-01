import { StorageError } from './errors';

export function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw new StorageError('OPERATION_ABORTED');
}

/** Observe a rejection even after cancellation wins. A cooperative validator
 * receives the same signal to terminate its CPU work; no IDB transaction here. */
export async function awaitAbortable<T>(action: () => T | Promise<T>, signal?: AbortSignal): Promise<T> {
  checkAbort(signal);
  if (!signal) return action();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (value: T | undefined, error?: unknown) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', abort);
      if (error !== undefined) reject(error);
      else resolve(value as T);
    };
    const abort = () => finish(undefined, new StorageError('OPERATION_ABORTED'));
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    Promise.resolve()
      .then(() => {
        checkAbort(signal);
        return action();
      })
      .then(
        (value) => finish(value),
        (error) => {
          // Promise.reject(undefined) is still rejection, never a successful check.
          finish(undefined, error ?? new StorageError('INVALID_DATA'));
        },
      );
  });
}

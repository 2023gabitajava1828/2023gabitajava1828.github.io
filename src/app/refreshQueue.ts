/** Serializes reads within one workspace session without blocking a newly opened
 * session on an obsolete read. Queued reads of the same key share one request;
 * a change arriving after a read starts always schedules a fresh read. */
export class SessionRefreshQueue {
  readonly #sessions = new WeakMap<
    object,
    {
      tail: Promise<void>;
      queued: Map<string, Promise<void>>;
    }
  >();

  enqueue(session: object, key: string, read: () => Promise<void>): Promise<void> {
    let queue = this.#sessions.get(session);
    if (!queue) {
      queue = { tail: Promise.resolve(), queued: new Map() };
      this.#sessions.set(session, queue);
    }
    const existing = queue.queued.get(key);
    if (existing) return existing;
    const owner = queue;
    const request = owner.tail.then(async () => {
      // Do not merge a later notification into an already-started read: its
      // readonly transaction may contain an older, internally valid snapshot.
      owner.queued.delete(key);
      await read();
    });
    owner.queued.set(key, request);
    // A failed read is reported to its caller and must not poison the queue.
    owner.tail = request.catch(() => {});
    return request;
  }
}

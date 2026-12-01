import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './AppProvider';
import { DraftQueue, type DraftSnapshot } from './draftQueue';

/** Drafts use the workspace's own storage/encryption. Context changes create an
 * independent queue; an old completion cannot change the newly visible draft. */
export function useDraft<T>(id: string, initial: () => T, valid: (input: unknown) => input is T) {
  const { store, session, report } = useApp();
  const initialRef = useRef(initial),
    validRef = useRef(valid),
    reportRef = useRef(report);
  initialRef.current = initial;
  validRef.current = valid;
  reportRef.current = report;
  const scope = useMemo(() => ({ store, session, id, initial: initialRef.current() }), [store, session, id]);
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const active = useRef<{ scope: typeof scope; queue: DraftQueue<T> } | null>(null);
  const [view, setView] = useState<{ scope: typeof scope; snapshot: DraftSnapshot<T> }>(() => ({
    scope,
    snapshot: { value: scope.initial, ready: false, pending: false, conflict: false },
  }));

  const replaceQueue = useCallback(() => {
    if (currentScope.current !== scope || !scope.store || !scope.session) return null;
    if (active.current?.scope === scope) active.current.queue.dispose();
    const db = scope.store,
      workspace = scope.session;
    const queue = new DraftQueue<T>({
      initial: scope.initial,
      valid: validRef.current,
      persistence: {
        read: () => db.read<T>(workspace, 'settings', scope.id),
        write: (value, expectedRevision) =>
          db.put(workspace, 'settings', scope.id, value, { expectedRevision }),
      },
      onChange: (snapshot) => {
        if (currentScope.current === scope && active.current?.queue === queue) setView({ scope, snapshot });
      },
      onError: (error) => {
        if (currentScope.current === scope && active.current?.queue === queue) reportRef.current(error);
      },
    });
    active.current = { scope, queue };
    setView({ scope, snapshot: queue.snapshot });
    return queue;
  }, [scope]);

  useEffect(() => {
    const queue = replaceQueue();
    if (!queue) return;
    void queue.load();
    return () => {
      // An explicit reload can have replaced the original queue for this scope.
      if (active.current?.scope === scope) {
        active.current.queue.dispose();
        active.current = null;
      }
    };
  }, [scope, replaceQueue]);

  const update = useCallback(
    (next: T) => {
      if (currentScope.current !== scope || active.current?.scope !== scope) return false;
      return active.current.queue.update(next);
    },
    [scope],
  );
  const flush = useCallback(async () => {
    if (currentScope.current !== scope || active.current?.scope !== scope) return false;
    return active.current.queue.flush();
  }, [scope]);
  const reload = useCallback(async (): Promise<DraftSnapshot<T> | null> => {
    if (currentScope.current !== scope || active.current?.scope !== scope) return null;
    // Only explicit callers may reload/review a conflict. Never race requested
    // writes or silently rebase the previous queue on a new document revision.
    if (active.current.queue.snapshot.pending) return null;
    const queue = replaceQueue();
    if (!queue) return null;
    await queue.load();
    if (currentScope.current !== scope || active.current?.queue !== queue) return null;
    return queue.snapshot;
  }, [scope, replaceQueue]);

  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => {
      // Read the queue itself: React may not have rendered the pending state yet.
      if (active.current?.queue.snapshot.pending) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, []);

  // Do not expose the previous workspace's draft during the render before the
  // new effect runs. That context starts unready, unblocked and at revision null.
  const snapshot: DraftSnapshot<T> =
    view.scope === scope
      ? view.snapshot
      : {
          value: scope.initial,
          ready: false,
          pending: false,
          conflict: false,
        };
  return { ...snapshot, update, flush, reload };
}

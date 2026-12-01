import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type {
  Collection,
  LocalStore,
  OpenLocalStoreOptions,
  StorageChange,
  StoredDocument,
  WorkspaceInfo,
  WorkspaceSession,
} from '../../src/storage/types';
import { makeGame } from '../domain/fixtures';
import { executeCommand } from '../../src/domain';
import type { EngineWorkerRequest } from '../../src/app/engineClient';
import { HookHarness } from './hookHarness';

const bridge = vi.hoisted(() => ({ open: vi.fn(), language: 'en' as 'fa' | 'en' }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/storage', () => ({
  openLocalStore: (options: OpenLocalStoreOptions) => bridge.open(options),
}));
vi.mock('../../src/ui/preferences', () => {
  const value = {
    prefs: {
      get language() {
        return bridge.language;
      },
    },
    t: (fa: string, en: string) => (bridge.language === 'fa' ? fa : en),
  };
  return { usePrefs: () => value };
});
import { AppProvider, type useApp } from '../../src/app/AppProvider';

type App = ReturnType<typeof useApp>;
const mounted: HookHarness<unknown>[] = [];
const workers: MockWorker[] = [];
class MockWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  readonly postMessage = vi.fn();
  readonly terminate = vi.fn();
  constructor() {
    workers.push(this);
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function mount() {
  const runner = new HookHarness<App>(() => {
    const tree = AppProvider({ children: null });
    // Inspect the actual provider output; keep the dialog notice wrapper intact.
    const dataProvider = tree.props.children as ReactElement<{ value: App }>;
    return dataProvider.props.value;
  });
  mounted.push(runner);
  runner.render();
  return runner;
}

function setup() {
  const workspaces: WorkspaceInfo[] = ['A', 'B'].map((id) => ({
    id,
    label: `Synthetic ${id}`,
    protection: 'encrypted',
    lockEpoch: 0,
    createdAt: '2026-11-23T10:00:00.000Z',
  }));
  const active = new Set<WorkspaceSession>(),
    listeners = new Set<(change: StorageChange) => void>();
  const games = {
    A: { ...makeGame(), id: 'game-A', name: 'Synthetic A' },
    B: { ...makeGame(), id: 'game-B', name: 'Synthetic B' },
  };
  const check = (session: WorkspaceSession) => {
    if (!active.has(session))
      throw Object.assign(new Error('WORKSPACE_LOCKED'), { code: 'WORKSPACE_LOCKED' });
  };
  const api = {
    listWorkspaces: vi.fn(async () => workspaces),
    unlockWorkspace: vi.fn(async (workspaceId: string) => {
      const session = Object.freeze({ workspaceId, encrypted: true }) as WorkspaceSession;
      active.add(session);
      return session;
    }),
    discardSession: vi.fn((session: WorkspaceSession) => {
      active.delete(session);
    }),
    lock: vi.fn(async (session: WorkspaceSession) => {
      check(session);
      for (const token of active) if (token.workspaceId === session.workspaceId) active.delete(token);
    }),
    refreshSession: vi.fn(async (session: WorkspaceSession) => {
      check(session);
    }),
    list: vi.fn(async (session: WorkspaceSession, collection: Collection): Promise<StoredDocument[]> => {
      check(session);
      if (collection !== 'games') return [];
      const game = games[session.workspaceId as 'A' | 'B'];
      return [{ id: game.id, revision: game.revision, value: game }];
    }),
    read: vi.fn(
      async (
        session: WorkspaceSession,
        collection: Collection,
        id: string,
      ): Promise<StoredDocument | null> => {
        check(session);
        if (collection !== 'games') return null;
        const game = games[session.workspaceId as 'A' | 'B'];
        return game.id === id ? { id, revision: game.revision, value: game } : null;
      },
    ),
    put: vi.fn(
      async (
        session: WorkspaceSession,
        _collection: Collection,
        id: string,
        value: unknown,
      ): Promise<StoredDocument> => {
        check(session);
        return { id, revision: 1, value };
      },
    ),
    commitGame: vi.fn(),
    subscribe: vi.fn((listener: (change: StorageChange) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    close: vi.fn(() => {
      active.clear();
    }),
  };
  bridge.open.mockResolvedValue(api as unknown as LocalStore);
  return {
    api,
    games,
    active,
    workspaces,
    emit: (change: StorageChange) => {
      for (const listener of listeners) listener(change);
    },
  };
}

async function unlock(runner: HookHarness<App>, id: string) {
  const result = runner.value.unlock(id, 'synthetic phrase');
  await runner.settle();
  expect(await result).toBe(true);
  await runner.settle();
  expect(runner.value.session?.workspaceId).toBe(id);
}

beforeEach(() => {
  bridge.open.mockReset();
  bridge.language = 'en';
  workers.splice(0);
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { location: { href: 'https://example.test/mafia/' } }),
  );
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
  vi.stubGlobal('Worker', MockWorker);
});
afterEach(async () => {
  mounted.splice(0).forEach((runner) => runner.unmount());
  for (let turn = 0; turn < 10; turn++) await Promise.resolve();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AppProvider session and async lifecycle', () => {
  it('replaces a rejected command notice on retry while retaining any new storage failure', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const rejected = runner.value.command(fixture.games.A, { type: 'rename-game', name: '' });
    const worker = workers[0];
    const reply = (request: EngineWorkerRequest) => {
      if (request.operation !== 'executeCommand') throw new Error('Unexpected test operation');
      queueMicrotask(() =>
        worker.onmessage?.({
          data: {
            version: 1,
            requestId: request.requestId,
            generation: request.generation,
            operation: request.operation,
            status: 'success',
            value: executeCommand(request.payload.state, request.payload.envelope),
          },
        } as MessageEvent),
      );
    };
    worker.postMessage.mockImplementation(reply);
    reply(worker.postMessage.mock.calls[0][0]);
    fixture.api.commitGame.mockImplementation(async (_session, commit) => {
      Object.assign(fixture.games, { A: commit.snapshot });
    });
    await runner.settle();
    expect(await rejected).toBeNull();
    expect(runner.value.notice?.issueCodes?.length).toBeGreaterThan(0);
    expect(fixture.api.commitGame).not.toHaveBeenCalled();

    const repaired = runner.value.command(fixture.games.A, {
      type: 'rename-game',
      name: 'Synthetic repaired name',
    });
    runner.render();
    expect(runner.value.notice).toBeNull();
    await runner.settle();
    expect((await repaired)?.name).toBe('Synthetic repaired name');
    expect(runner.value.games[0].name).toBe('Synthetic repaired name');
    expect(runner.value.notice).toBeNull();

    fixture.api.commitGame.mockRejectedValueOnce({ code: 'REVISION_CONFLICT' });
    const stale = runner.value.command(fixture.games.A, { type: 'rename-game', name: 'Uncommitted name' });
    await runner.settle();
    expect(await stale).toBeNull();
    expect(runner.value.notice?.code).toBe('REVISION_CONFLICT');
    expect(runner.value.games[0].name).toBe('Synthetic repaired name');
  });

  it('translates an existing notice without reopening storage or changing the session', async () => {
    setup();
    const runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const session = runner.value.session;
    runner.value.notify('پیام فارسی', 'English notice', 'warn');
    runner.render();
    expect(runner.value.notice?.text).toBe('English notice');
    bridge.language = 'fa';
    runner.render();
    expect(runner.value.notice?.text).toBe('پیام فارسی');
    expect(runner.value.session).toBe(session);
    expect(bridge.open).toHaveBeenCalledOnce();
    expect(workers.every((worker) => worker.terminate.mock.calls.length === 0)).toBe(true);
    runner.value.report(
      Object.assign(new Error('private data must not appear'), { code: 'REVISION_CONFLICT' }),
    );
    runner.render();
    expect(runner.value.notice?.text).toContain('تب دیگری');
    bridge.language = 'en';
    runner.render();
    expect(runner.value.notice?.text).toContain('another tab');
    expect(runner.value.notice?.text).not.toContain('private data');
  });

  it('translates a late storage lifecycle callback using the current language', async () => {
    const fixture = setup();
    const runner = mount();
    await runner.settle();
    bridge.language = 'fa';
    runner.render();
    fixture.emit({ type: 'closed' });
    runner.render();
    expect(runner.value.notice?.code).toBe('DATABASE_CLOSED');
    expect(runner.value.notice?.text).toContain('ارتباط نسخه فعلی');
    bridge.language = 'en';
    runner.render();
    expect(runner.value.notice?.text).toContain('storage connection closed');
    expect(bridge.open).toHaveBeenCalledOnce();
  });

  it('refreshes one changed game without decoding all other games and collections', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    const savedGames = Array.from({ length: 100 }, (_, index) => ({
      ...fixture.games.A,
      id: `game-${index}`,
      name: `Synthetic game ${index}`,
    }));
    fixture.api.list.mockImplementation(async (_session, collection) =>
      collection === 'games'
        ? savedGames.map((game) => ({ id: game.id, revision: game.revision, value: game }))
        : [],
    );
    await unlock(runner, 'A');
    fixture.api.list.mockClear();
    const untouched = runner.value.games.find((game) => game.id === 'game-99');
    const changed = { ...savedGames[0], name: 'Updated game', revision: savedGames[0].revision + 1 };
    fixture.api.read.mockResolvedValue({ id: changed.id, revision: changed.revision, value: changed });
    const notification: StorageChange = {
      type: 'document-changed',
      workspaceId: 'A',
      collection: 'games',
      id: changed.id,
      revision: changed.revision,
    };
    fixture.emit(notification);
    fixture.emit(notification);
    await runner.settle();
    expect(fixture.api.list).not.toHaveBeenCalled();
    expect(fixture.api.read).toHaveBeenCalledTimes(1);
    expect(fixture.api.read).toHaveBeenCalledWith(runner.value.session, 'games', changed.id);
    expect(runner.value.games).toHaveLength(100);
    expect(runner.value.games.find((game) => game.id === changed.id)).toBe(changed);
    expect(runner.value.games.find((game) => game.id === 'game-99')).toBe(untouched);
  });

  it('applies a notification after an in-flight full refresh instead of losing the newer record', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const full = deferred<StoredDocument[]>();
    fixture.api.list.mockImplementationOnce(() => full.promise);
    const refreshed = runner.value.refresh();
    await runner.settle();
    const changed = {
      ...fixture.games.A,
      name: 'Newer persisted game',
      revision: fixture.games.A.revision + 1,
    };
    fixture.api.read.mockResolvedValue({ id: changed.id, revision: changed.revision, value: changed });
    fixture.emit({
      type: 'document-changed',
      workspaceId: 'A',
      collection: 'games',
      id: changed.id,
      revision: changed.revision,
    });
    await runner.settle();
    expect(fixture.api.read).not.toHaveBeenCalled();
    full.resolve([{ id: fixture.games.A.id, revision: fixture.games.A.revision, value: fixture.games.A }]);
    await refreshed;
    await runner.settle();
    expect(runner.value.games[0]).toBe(changed);
    expect(fixture.api.read).toHaveBeenCalledOnce();
  });

  it('does not reveal an old record result after switching workspaces or block the new session', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const old = deferred<StoredDocument | null>();
    fixture.api.read.mockImplementationOnce(() => old.promise);
    fixture.emit({
      type: 'document-changed',
      workspaceId: 'A',
      collection: 'games',
      id: fixture.games.A.id,
      revision: 2,
    });
    await runner.settle();
    await unlock(runner, 'B');
    old.resolve({ id: fixture.games.A.id, revision: 2, value: { ...fixture.games.A, revision: 2 } });
    await runner.settle();
    expect(runner.value.games).toEqual([fixture.games.B]);
    expect(runner.value.notice).toBeNull();
  });

  it('keeps the last valid record on a failed read, recovers, and removes a persisted tombstone', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const notification: StorageChange = {
      type: 'document-changed',
      workspaceId: 'A',
      collection: 'games',
      id: fixture.games.A.id,
      revision: 2,
    };
    fixture.api.read.mockRejectedValueOnce(
      Object.assign(new Error('private damaged data'), { code: 'INVALID_DATA' }),
    );
    fixture.emit(notification);
    await runner.settle();
    expect(runner.value.games).toEqual([fixture.games.A]);
    expect(runner.value.notice?.code).toBe('INVALID_DATA');
    expect(runner.value.notice?.text).not.toContain('private damaged data');
    fixture.api.read.mockResolvedValueOnce(null);
    fixture.emit(notification);
    await runner.settle();
    expect(runner.value.games).toEqual([]);
    expect(fixture.api.list).toHaveBeenCalledTimes(4);
  });

  it('refreshes only a saved group even when its local storage notification is also delivered', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    fixture.api.list.mockClear();
    const group = { id: 'group-a', name: 'Synthetic group', players: [] };
    const record = { id: group.id, revision: 1, value: group };
    fixture.api.read.mockResolvedValue(record);
    fixture.api.put.mockImplementationOnce(async () => {
      fixture.emit({
        type: 'document-changed',
        workspaceId: 'A',
        collection: 'groups',
        id: group.id,
        revision: 1,
      });
      return record;
    });
    const saved = runner.value.saveDocument('groups', group.id, group, null);
    await runner.settle();
    expect(await saved).toBe(true);
    expect(fixture.api.list).not.toHaveBeenCalled();
    expect(fixture.api.read.mock.calls.length).toBeLessThanOrEqual(2);
    expect(
      fixture.api.read.mock.calls.every(([, collection, id]) => collection === 'groups' && id === group.id),
    ).toBe(true);
    expect(runner.value.groups).toEqual([record]);
    expect(runner.value.games).toEqual([fixture.games.A]);
  });

  it('does not let an old write completion invalidate a new workspace load', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const oldSession = runner.value.session!,
      oldWrite = deferred<StoredDocument>();
    fixture.api.put.mockImplementationOnce(() => oldWrite.promise);
    const saved = runner.value.saveDocument('settings', 'fixture', { preserved: true }, null);
    await runner.settle();
    const newGames = deferred<StoredDocument[]>(),
      list = fixture.api.list.getMockImplementation()!;
    fixture.api.list.mockImplementation((session, collection) =>
      session.workspaceId === 'B' && collection === 'games' ? newGames.promise : list(session, collection),
    );
    const switched = runner.value.unlock('B', 'synthetic phrase');
    await runner.settle();
    expect(runner.value.session?.workspaceId).toBe('B');
    expect(runner.value.games).toEqual([]);
    oldWrite.resolve({ id: 'fixture', revision: 1, value: { preserved: true } });
    expect(await saved).toBe(false);
    await runner.settle();
    newGames.resolve([{ id: fixture.games.B.id, revision: 1, value: fixture.games.B }]);
    expect(await switched).toBe(true);
    await runner.settle();
    expect(runner.value.games.map((game) => game.id)).toEqual(['game-B']);
    expect(runner.value.notice).toBeNull();
    // No read is attempted for the old token after it has been locked.
    expect(fixture.api.list.mock.calls.filter(([session]) => session === oldSession)).toHaveLength(4);
  });

  it('reports an attach read failure after clearing private state and discards its key token', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    fixture.api.list.mockRejectedValueOnce(
      Object.assign(new Error('private payload must not be echoed'), { code: 'INVALID_DATA' }),
    );
    const opened = runner.value.unlock('A', 'synthetic phrase');
    await runner.settle();
    expect(await opened).toBe(false);
    await runner.settle();
    expect(runner.value.session).toBeNull();
    expect(runner.value.games).toEqual([]);
    expect(runner.value.notice).toMatchObject({ code: 'INVALID_DATA', tone: 'danger' });
    expect(runner.value.notice?.text).not.toContain('private payload');
    expect(fixture.api.discardSession).toHaveBeenCalledTimes(1);
    expect(fixture.active.size).toBe(0);
    expect(fixture.api.lock).not.toHaveBeenCalled();
  });

  it('does not report a stale attach failure over a newer explicit notice', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    const waiting = deferred<StoredDocument[]>();
    fixture.api.list.mockImplementationOnce(() => waiting.promise);
    const opened = runner.value.unlock('A', 'synthetic phrase');
    await runner.settle();
    await runner.value.lock();
    await runner.settle();
    runner.value.notify('پیام تازه', 'New explicit notice', 'warn');
    await runner.settle();
    waiting.reject(Object.assign(new Error('old read'), { code: 'INVALID_DATA' }));
    expect(await opened).toBe(false);
    await runner.settle();
    expect(runner.value.notice?.text).toBe('New explicit notice');
    expect(fixture.api.discardSession).toHaveBeenCalledTimes(1);
  });

  it('returns false when the session is locked during the final attach refresh', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    const refreshed = deferred<WorkspaceInfo[]>();
    fixture.api.listWorkspaces.mockImplementationOnce(() => refreshed.promise);
    const opened = runner.value.unlock('A', 'synthetic phrase');
    await runner.settle();
    const token = runner.value.session!;
    expect(token.workspaceId).toBe('A');
    await runner.value.lock();
    await runner.settle();
    refreshed.resolve(fixture.workspaces);
    expect(await opened).toBe(false);
    await runner.settle();
    expect(runner.value.session).toBeNull();
    expect(runner.value.games).toEqual([]);
    expect(fixture.api.discardSession).toHaveBeenCalledWith(token);
  });

  it('discards a late unused unlock without locking other sessions of that workspace', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    const late = deferred<WorkspaceSession>();
    fixture.api.unlockWorkspace.mockImplementationOnce(() => late.promise);
    const opened = runner.value.unlock('A', 'synthetic phrase');
    await runner.settle();
    await runner.value.lock();
    await runner.settle();
    const token = { workspaceId: 'A', encrypted: true } as WorkspaceSession;
    fixture.active.add(token);
    late.resolve(token);
    expect(await opened).toBe(false);
    await runner.settle();
    expect(fixture.api.discardSession).toHaveBeenCalledWith(token);
    expect(fixture.api.lock).not.toHaveBeenCalled();
    expect(fixture.active.size).toBe(0);
  });

  it('checks a delayed lock message against the live token instead of clearing a newly unlocked session', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const token = runner.value.session;
    fixture.emit({ type: 'workspace-locked', workspaceId: 'A', lockEpoch: 0 });
    await runner.settle();
    expect(fixture.api.refreshSession).toHaveBeenCalledWith(token);
    expect(runner.value.session).toBe(token);
    expect(runner.value.games.map((game) => game.id)).toEqual(['game-A']);
  });

  it('terminates active compute and clears private data when the storage connection closes', async () => {
    const fixture = setup(),
      runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const computed = runner.value.compute('evaluateWin', { state: fixture.games.A });
    const rejection = expect(computed).rejects.toMatchObject({ code: 'ENGINE_CONTEXT_CHANGED' });
    const worker = workers[0],
      lateMessage = worker.onmessage;
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    fixture.emit({ type: 'closed' });
    await rejection;
    await runner.settle();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(runner.value.session).toBeNull();
    expect(runner.value.store).toBeNull();
    expect(runner.value.games).toEqual([]);
    expect(runner.value.notice?.code).toBe('DATABASE_CLOSED');
    lateMessage?.({ data: { private: 'obsolete response' } } as MessageEvent);
    await runner.settle();
    expect(runner.value.games).toEqual([]);
    expect(fixture.api.commitGame).not.toHaveBeenCalled();
  });

  it('forwards the storage history signal into the real EngineClient replay operation', async () => {
    setup();
    const runner = mount();
    await runner.settle();
    await unlock(runner, 'A');
    const options = bridge.open.mock.calls[0][0] as OpenLocalStoreOptions;
    const controller = new AbortController();
    const checked = options.validateGameHistory!({}, [], { signal: controller.signal });
    const rejection = expect(checked).rejects.toMatchObject({ code: 'ENGINE_CANCELLED' });
    expect(workers[0].postMessage.mock.calls[0][0]).toMatchObject({
      operation: 'replay',
      payload: { base: null, events: [] },
    });
    controller.abort();
    await rejection;
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
    expect(runner.value.session?.workspaceId).toBe('A');
  });
});

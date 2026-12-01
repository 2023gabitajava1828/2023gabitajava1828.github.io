import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { openLocalStore } from '../storage';
import type {
  LocalStore,
  WorkspaceInfo,
  WorkspaceSession,
  WorkspaceProtection,
  StoredDocument,
  WritableCollection,
  Collection,
} from '../storage/types';
import type {
  CreateGameInput,
  GameCommand,
  GameState,
  ScenarioDefinition,
  GameEvent,
  EngineResult,
} from '../domain/types';
import { newId, plainError } from './utilities';
import { usePrefs } from '../ui/preferences';
import { engineMessage } from '../ui/engineMessages';
import { DialogNoticeContext, type AppNotice } from '../ui/noticeContext';
import { validateDocument, validateStoredEvent } from './validation';
import { sameJsonValue } from './history';
import { SessionRefreshQueue } from './refreshQueue';
import { localDataLocation } from './storageLocation';
import {
  EngineClient,
  EngineClientError,
  type EngineOperation,
  type EnginePayload,
  type EngineOutput,
} from './engineClient';

export interface PlayerGroup {
  id: string;
  name: string;
  players: { id: string; name: string }[];
}
export interface Preset {
  id: string;
  name: string;
  scenarioId: string;
  scenarioVersion: string;
  roleCounts: Record<string, number>;
  playerCount: number;
}
type Notice = AppNotice;
function translatedNotice(tone: Notice['tone'], fa: string, en: string, code?: string): Notice {
  return { tone, text: fa, translations: [fa, en], ...(code ? { code } : {}) };
}
interface DataContext {
  store: LocalStore | null;
  session: WorkspaceSession | null;
  workspaces: WorkspaceInfo[];
  workspace: WorkspaceInfo | undefined;
  games: GameState[];
  groups: StoredDocument<PlayerGroup>[];
  presets: StoredDocument<Preset>[];
  scenarios: StoredDocument<ScenarioDefinition>[];
  loading: boolean;
  saving: boolean;
  notice: Notice | null;
  clearNotice: () => void;
  notify: (fa: string, en: string, tone?: Notice['tone']) => void;
  report: (error: unknown) => void;
  compute: <K extends EngineOperation>(
    operation: K,
    payload: EnginePayload<K>,
    options?: { signal?: AbortSignal },
  ) => Promise<EngineOutput<K>>;
  refresh: () => Promise<void>;
  refreshWorkspaces: () => Promise<void>;
  createWorkspace: (label: string, protection: WorkspaceProtection) => Promise<boolean>;
  unlock: (id: string, passphrase?: string) => Promise<boolean>;
  lock: () => Promise<void>;
  create: (
    input: Omit<CreateGameInput, 'id' | 'commandId' | 'at' | 'historyPolicy'>,
  ) => Promise<GameState | null>;
  command: (game: GameState, command: GameCommand) => Promise<GameState | null>;
  deleteGame: (game: GameState) => Promise<void>;
  saveDocument: <T>(
    collection: WritableCollection,
    id: string,
    value: T,
    revision: number | null,
  ) => Promise<boolean>;
  deleteDocument: (collection: WritableCollection, id: string, revision: number) => Promise<void>;
}
const Context = createContext<DataContext | null>(null);

function replaceRecord<T extends { id: string; revision: number }>(
  values: T[],
  id: string,
  record: T | null,
): T[] {
  const index = values.findIndex((value) => value.id === id);
  if (!record) return index < 0 ? values : values.filter((value) => value.id !== id);
  // A persisted revision identifies one immutable value. Avoid re-rendering
  // the workspace when a local commit and its notification read it twice.
  if (index >= 0 && values[index].revision === record.revision) return values;
  const next = [...values];
  if (index < 0) next.push(record);
  else next[index] = record;
  return next;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { prefs } = usePrefs();
  const [engine] = useState(() => new EngineClient());
  const [refreshQueue] = useState(() => new SessionRefreshQueue());
  const [store, setStore] = useState<LocalStore | null>(null),
    [session, setSession] = useState<WorkspaceSession | null>(null),
    [workspaces, setWorkspaces] = useState<WorkspaceInfo[]>([]);
  const [games, setGames] = useState<GameState[]>([]),
    [groups, setGroups] = useState<StoredDocument<PlayerGroup>[]>([]),
    [presets, setPresets] = useState<StoredDocument<Preset>[]>([]),
    [scenarios, setScenarios] = useState<StoredDocument<ScenarioDefinition>[]>([]);
  const [loading, setLoading] = useState(true),
    [pending, setPending] = useState(0),
    [noticeValue, setNotice] = useState<Notice | null>(null);
  const notice = noticeValue && {
    ...noticeValue,
    text: noticeValue.translations
      ? noticeValue.translations[prefs.language === 'fa' ? 0 : 1]
      : noticeValue.issueCodes
        ? noticeValue.issueCodes.map((code) => engineMessage(code, prefs.language)).join(' · ')
        : noticeValue.text,
  };
  const storeRef = useRef<LocalStore | null>(null),
    sessionRef = useRef<WorkspaceSession | null>(null),
    authenticationEpoch = useRef(0),
    authenticating = useRef(false);
  const begin = () => setPending((count) => count + 1),
    end = () => setPending((count) => Math.max(0, count - 1));
  const clearSession = useCallback(() => {
    authenticationEpoch.current++;
    sessionRef.current = null;
    engine.setContext(null);
    setSession(null);
    setGames([]);
    setGroups([]);
    setPresets([]);
    setScenarios([]);
    setNotice(null);
  }, [engine]);
  const report = useCallback(
    (error: unknown, sourceSession?: WorkspaceSession | null) => {
      // A late result from a locked/switched workspace must never clear or alert in the new one.
      if (sourceSession && sessionRef.current !== sourceSession) return;
      const code = plainError(error);
      if (['ENGINE_CONTEXT_CHANGED', 'ENGINE_CANCELLED', 'ENGINE_CLOSED', 'OPERATION_ABORTED'].includes(code))
        return;
      if (['WORKSPACE_LOCKED', 'WORKSPACE_NOT_FOUND', 'DATABASE_CLOSED'].includes(code) && sourceSession)
        clearSession();
      if (code === 'DATABASE_CLOSED') {
        storeRef.current = null;
        setStore(null);
      }
      const messages: Record<string, [string, string]> = {
        STORAGE_BLOCKED: [
          'برای ارتقای داده، تب‌های قدیمی این برنامه را ببند و سپس صفحه را دوباره بارگذاری کن. داده موجود حذف نشده است.',
          'Close older tabs of this app, then reload to upgrade local storage. Existing data has not been deleted.',
        ],
        DATABASE_CLOSED: [
          'ارتباط این نسخه با داده محلی بسته شد؛ صفحه را دوباره بارگذاری کن.',
          'This version’s connection to local storage was closed. Reload the page.',
        ],
        WORKSPACE_NOT_FOUND: [
          'این فضای محلی دیگر وجود ندارد. از فهرست، فضای دیگری را باز کن.',
          'This workspace no longer exists. Open another workspace from the list.',
        ],
        BACKUP_TOO_LARGE: [
          'این خروجی از ظرفیت فایل پشتیبان بیشتر است. فشرده‌سازی نسخه ۲ یا انتخاب کوچک‌تر را امتحان کن. تاریخچه حذف و رمزگذاری خاموش نشده است.',
          'This export exceeds backup capacity. Try version 2 compression or a smaller selection. History was not discarded and encryption was not disabled.',
        ],
        COMPRESSION_UNAVAILABLE: [
          'این مرورگر فشرده‌سازی محلی این قالب را پشتیبانی نمی‌کند. برای ساخت فایل، گزینه فشرده‌سازی را بردار؛ برای ورود فایل نسخه ۲ از مرورگر سازگار استفاده کن.',
          'This browser does not support local compression for this format. Export with compression off, or use a compatible browser to import a version 2 file.',
        ],
        REVISION_CONFLICT: [
          'این داده در تب دیگری تغییر کرده است. وضعیت تازه را بارگذاری کنید و تصمیم خود را دوباره بررسی کنید.',
          'This record changed in another tab. Reload the latest state and review your action.',
        ],
        WORKSPACE_LOCKED: [
          'این فضای محلی قفل شده است. دوباره آن را باز کنید.',
          'This workspace was locked. Unlock it again.',
        ],
        INVALID_PASSPHRASE_OR_CORRUPT: [
          'عبارت عبور درست نیست یا فایل آسیب دیده است. داده قبلی تغییر نکرد.',
          'The passphrase is incorrect or the file is damaged. Existing data was not changed.',
        ],
        QUOTA_EXCEEDED: [
          'فضای کافی برای ذخیره نیست. یک نسخه پشتیبان مستقل تهیه کنید.',
          'There is not enough storage. Export an independent backup.',
        ],
        ENGINE_TIMEOUT: [
          'محاسبه در زمان مجاز تمام نشد. هیچ نتیجه‌ای ثبت نشده؛ تعداد یا پیچیدگی داده را بررسی کن.',
          'Computation did not finish within the allowed time. No result was committed; review the data size and complexity.',
        ],
        ENGINE_UNAVAILABLE: [
          'مرورگر نتوانست موتور محلی را باز کند. فایل‌های آفلاین و پشتیبانی Worker مرورگر را بررسی کن.',
          'The browser could not open the local engine. Check the offline files and browser Worker support.',
        ],
      };
      const [fa, en] = messages[code] || [
        'عملیات کامل نشد. آخرین داده ذخیره‌شده حفظ شده است.',
        'The operation did not complete. The last saved data has been preserved.',
      ];
      setNotice(translatedNotice('danger', fa, en, code));
    },
    [clearSession],
  );
  const refreshWorkspaces = useCallback(async () => {
    const db = storeRef.current;
    if (db) setWorkspaces(await db.listWorkspaces());
  }, []);
  const load = useCallback(
    async (s: WorkspaceSession) => {
      const db = storeRef.current;
      if (!db || sessionRef.current !== s) return;
      await refreshQueue.enqueue(s, '*', async () => {
        if (sessionRef.current !== s || storeRef.current !== db) return;
        const [g, gr, p, sc] = await Promise.all([
          db.list<GameState>(s, 'games'),
          db.list<PlayerGroup>(s, 'groups'),
          db.list<Preset>(s, 'presets'),
          db.list<ScenarioDefinition>(s, 'scenarios'),
        ]);
        if (sessionRef.current !== s || storeRef.current !== db) return;
        setGames(g.map((record) => record.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        setGroups(gr);
        setPresets(p);
        setScenarios(sc);
      });
    },
    [refreshQueue],
  );
  const loadRecord = useCallback(
    async (s: WorkspaceSession, collection: Collection, id: string) => {
      const db = storeRef.current;
      if (!db || sessionRef.current !== s || collection === 'settings' || collection === 'history') return;
      await refreshQueue.enqueue(s, `${collection}:${id}`, async () => {
        if (sessionRef.current !== s || storeRef.current !== db) return;
        // Read through the repository so decrypting, validation, lock checks and
        // tombstones retain their existing semantics. Notifications carry no data.
        const record = await db.read(s, collection, id);
        if (sessionRef.current !== s || storeRef.current !== db) return;
        switch (collection) {
          case 'games':
            setGames((values) => {
              const next = replaceRecord(values, id, (record?.value as GameState | undefined) ?? null);
              return next === values ? values : next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            });
            break;
          case 'groups':
            setGroups((values) => replaceRecord(values, id, record as StoredDocument<PlayerGroup> | null));
            break;
          case 'presets':
            setPresets((values) => replaceRecord(values, id, record as StoredDocument<Preset> | null));
            break;
          case 'scenarios':
            setScenarios((values) =>
              replaceRecord(values, id, record as StoredDocument<ScenarioDefinition> | null),
            );
            break;
        }
      });
    },
    [refreshQueue],
  );
  const refresh = useCallback(async () => {
    const s = sessionRef.current;
    try {
      if (s) await load(s);
      await refreshWorkspaces();
    } catch (error) {
      report(error, s);
    }
  }, [load, refreshWorkspaces, report]);
  const attach = useCallback(
    async (s: WorkspaceSession) => {
      const epoch = authenticationEpoch.current,
        owner = storeRef.current;
      sessionRef.current = s;
      engine.setContext(s);
      setSession(s);
      try {
        localStorage.setItem('mafia-active-workspace', s.workspaceId);
      } catch {}
      try {
        await load(s);
        if (sessionRef.current !== s || epoch !== authenticationEpoch.current) return false;
        await refreshWorkspaces();
        return sessionRef.current === s && epoch === authenticationEpoch.current;
      } catch (error) {
        // Clear and report the current attach failure together. Its own clear changes
        // the epoch; an outer auth catch must not mistake that for an obsolete error.
        if (sessionRef.current === s && epoch === authenticationEpoch.current) {
          clearSession();
          report(error);
        }
        return false;
      } finally {
        if (sessionRef.current !== s || epoch !== authenticationEpoch.current) owner?.discardSession(s);
      }
    },
    [engine, load, refreshWorkspaces, clearSession, report],
  );
  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    openLocalStore({
      name: localDataLocation(window.location.href).databaseName,
      validateDocument,
      validateEvent: validateStoredEvent,
      validateGameHistory: async (snapshot, events, options) => {
        const result = await engine.run(
          'replay',
          { base: null, events: events as GameEvent[] },
          { signal: options?.signal },
        );
        if (!result.valid || !sameJsonValue(result.state, snapshot))
          throw new Error('HISTORY_SNAPSHOT_MISMATCH');
      },
      onBlocked: () =>
        setNotice(
          translatedNotice(
            'warn',
            'یک تب قدیمی مانع باز شدن داده‌ها شده است. آن تب را ببندید.',
            'An older tab is blocking storage. Close that tab.',
          ),
        ),
    })
      .then(async (db) => {
        if (disposed) {
          db.close();
          return;
        }
        storeRef.current = db;
        setStore(db);
        unsubscribe = db.subscribe((change) => {
          if (change.type === 'data-reset') {
            clearSession();
            void refreshWorkspaces().catch(report);
          } else if (change.type === 'workspace-deleted') {
            if (sessionRef.current?.workspaceId === change.workspaceId) clearSession();
            void refreshWorkspaces().catch(report);
          } else if (
            change.type === 'workspace-locked' &&
            sessionRef.current?.workspaceId === change.workspaceId
          ) {
            const s = sessionRef.current;
            void db.refreshSession(s).catch((error) => report(error, s));
          } else if (change.type === 'closed') {
            clearSession();
            storeRef.current = null;
            setStore(null);
            setNotice(
              translatedNotice(
                'warn',
                'ارتباط نسخه فعلی با داده محلی بسته شد. برای ادامه صفحه را دوباره بارگذاری کن.',
                'The current storage connection closed. Reload the page to continue.',
                'DATABASE_CLOSED',
              ),
            );
          } else if (
            change.type === 'document-changed' &&
            sessionRef.current?.workspaceId === change.workspaceId &&
            !['settings', 'history'].includes(change.collection)
          ) {
            const s = sessionRef.current;
            void loadRecord(s, change.collection, change.id).catch((error) => report(error, s));
          } else if (change.type === 'workspace-created') void refreshWorkspaces().catch(report);
        });
        const all = await db.listWorkspaces();
        if (disposed) return;
        setWorkspaces(all);
        let preferred: string | null = null;
        try {
          preferred = localStorage.getItem('mafia-active-workspace');
        } catch {}
        const current = all.find((workspace) => workspace.id === preferred) || all[0];
        if (current?.protection === 'plain') {
          const epoch = authenticationEpoch.current,
            s = await db.unlockWorkspace(current.id);
          if (!disposed && epoch === authenticationEpoch.current) await attach(s);
          else db.discardSession(s);
        }
      })
      .catch((error) => {
        if (!disposed) report(error);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
      authenticationEpoch.current++;
      unsubscribe?.();
      sessionRef.current = null;
      storeRef.current?.close();
      storeRef.current = null;
      engine.dispose();
    };
    // Store lifecycle is independent from visual/language settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const resume = () => {
      if (document.visibilityState !== 'visible') return;
      const db = storeRef.current,
        s = sessionRef.current;
      if (db && s)
        void db
          .refreshSession(s)
          .then(() => load(s))
          .catch((error) => report(error, s));
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [load, report]);

  const authenticate = async (operation: (db: LocalStore) => Promise<WorkspaceSession>) => {
    if (!store || authenticating.current) return false;
    authenticating.current = true;
    begin();
    const previous = sessionRef.current;
    clearSession();
    const epoch = authenticationEpoch.current;
    try {
      if (previous) await store.lock(previous);
      const next = await operation(store);
      if (epoch !== authenticationEpoch.current) {
        store.discardSession(next);
        return false;
      }
      return await attach(next);
    } catch (error) {
      if (epoch === authenticationEpoch.current) report(error);
      return false;
    } finally {
      authenticating.current = false;
      end();
    }
  };
  const createWorkspace = (label: string, protection: WorkspaceProtection) =>
    authenticate((db) => db.createWorkspace({ label, protection }));
  const unlock = (id: string, passphrase?: string) =>
    authenticate((db) => db.unlockWorkspace(id, passphrase));
  const lock = async () => {
    const s = sessionRef.current;
    clearSession();
    if (!store || !s) return;
    try {
      await store.lock(s);
    } catch (error) {
      setNotice(
        translatedNotice(
          'danger',
          'داده در این تب پنهان شد، اما ثبت قفل در تب‌های دیگر کامل نشد. تب‌های دیگر این فضا را ببند.',
          'Data is hidden in this tab, but locking the other tabs could not be confirmed. Close the other tabs of this workspace.',
          plainError(error),
        ),
      );
    }
  };
  const compute = async <K extends EngineOperation>(
    operation: K,
    payload: EnginePayload<K>,
    options?: { signal?: AbortSignal },
  ): Promise<EngineOutput<K>> => {
    if (!session || sessionRef.current !== session) throw new EngineClientError('ENGINE_CONTEXT_CHANGED');
    const result = await engine.run(operation, payload, options);
    if (sessionRef.current !== session) throw new EngineClientError('ENGINE_CONTEXT_CHANGED');
    return result;
  };
  const showEngineFailure = (result: Exclude<EngineResult, { status: 'accepted' }>) =>
    setNotice({
      tone: 'warn',
      text: '',
      issueCodes: result.issues.map((issue) => issue.code),
      code: result.issues.map((issue) => issue.code).join(', '),
    });
  const showWarnings = (result: Extract<EngineResult, { status: 'accepted' }>) => {
    if (result.warnings.some((issue) => issue.code === 'HISTORY_TRIMMED'))
      setNotice(
        translatedNotice(
          'warn',
          'برای کنترل حجم داده، قدیمی‌ترین نقاط Undo کنار گذاشته شدند. تاریخچه رویدادها و بازپخش کامل حفظ شده است.',
          'To bound memory use, the oldest Undo checkpoints were removed. The complete event history and replay are retained.',
          'HISTORY_TRIMMED',
        ),
      );
  };
  const create: DataContext['create'] = async (input) => {
    if (!store || !session || sessionRef.current !== session) return null;
    begin();
    try {
      const id = newId('game'),
        commandId = newId('command');
      const result = await compute('createGame', {
        ...input,
        historyPolicy: 'budgeted-v1',
        id,
        commandId,
        at: new Date().toISOString(),
      });
      if (result.status !== 'accepted') {
        showEngineFailure(result);
        return null;
      }
      if (sessionRef.current !== session) return null;
      await store.commitGame(session, {
        gameId: id,
        expectedRevision: null,
        snapshot: result.nextState,
        events: result.events,
        commitId: commandId,
      });
      await loadRecord(session, 'games', id);
      if (sessionRef.current !== session) return null;
      showWarnings(result);
      return result.nextState;
    } catch (error) {
      report(error, session);
      return null;
    } finally {
      end();
    }
  };
  const command: DataContext['command'] = async (game, action) => {
    if (!store || !session || sessionRef.current !== session) return null;
    setNotice(null);
    begin();
    try {
      const commandId = newId('command'),
        at = action.type === 'record-intent' ? action.intent.submittedAt : new Date().toISOString();
      const result = await compute('executeCommand', {
        state: game,
        envelope: {
          gameId: game.id,
          commandId,
          expectedRevision: game.revision,
          at,
          actor: { kind: 'moderator' },
          command: action,
        },
      });
      if (result.status !== 'accepted') {
        showEngineFailure(result);
        return null;
      }
      if (sessionRef.current !== session) return null;
      await store.commitGame(session, {
        gameId: game.id,
        expectedRevision: game.revision,
        snapshot: result.nextState,
        events: result.events,
        commitId: commandId,
      });
      await loadRecord(session, 'games', game.id);
      if (sessionRef.current !== session) return null;
      showWarnings(result);
      return result.nextState;
    } catch (error) {
      report(error, session);
      return null;
    } finally {
      end();
    }
  };
  const deleteGame: DataContext['deleteGame'] = async (game) => {
    if (!store || !session || sessionRef.current !== session) return;
    begin();
    try {
      await store.delete(session, 'games', game.id, { expectedRevision: game.revision });
      await loadRecord(session, 'games', game.id);
    } catch (error) {
      report(error, session);
    } finally {
      end();
    }
  };
  const saveDocument: DataContext['saveDocument'] = async (collection, id, value, revision) => {
    if (!store || !session || sessionRef.current !== session) return false;
    begin();
    try {
      await store.put(session, collection, id, value, { expectedRevision: revision });
      await loadRecord(session, collection, id);
      return sessionRef.current === session;
    } catch (error) {
      report(error, session);
      return false;
    } finally {
      end();
    }
  };
  const deleteDocument: DataContext['deleteDocument'] = async (collection, id, revision) => {
    if (!store || !session || sessionRef.current !== session) return;
    begin();
    try {
      await store.delete(session, collection, id, { expectedRevision: revision });
      await loadRecord(session, collection, id);
    } catch (error) {
      report(error, session);
    } finally {
      end();
    }
  };
  return (
    <DialogNoticeContext.Provider value={notice}>
      <Context.Provider
        value={{
          store,
          session,
          workspaces,
          workspace: workspaces.find((workspace) => workspace.id === session?.workspaceId),
          games,
          groups,
          presets,
          scenarios,
          loading,
          saving: pending > 0,
          notice,
          clearNotice: () => setNotice(null),
          notify: (fa, en, tone = 'good') => setNotice(translatedNotice(tone, fa, en)),
          report: (error) => report(error, session),
          compute,
          refresh,
          refreshWorkspaces,
          createWorkspace,
          unlock,
          lock,
          create,
          command,
          deleteGame,
          saveDocument,
          deleteDocument,
        }}
      >
        {children}
      </Context.Provider>
    </DialogNoticeContext.Provider>
  );
}
export function useApp() {
  const context = useContext(Context);
  if (!context) throw new Error('Missing AppProvider');
  return context;
}

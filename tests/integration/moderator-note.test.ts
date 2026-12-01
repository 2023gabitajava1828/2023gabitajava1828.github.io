import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameCommand, GameState } from '../../src/domain';
import { makeGame, run } from '../domain/fixtures';
import { HookHarness } from './hookHarness';

const bridge = vi.hoisted(() => ({ app: {} as Record<string, unknown> }));
vi.mock('react', async () => (await import('./hookHarness')).mockReactHooks);
vi.mock('../../src/app/AppProvider', () => ({ useApp: () => bridge.app }));
import { useModeratorNote } from '../../src/app/useModeratorNote';
import { useDraft } from '../../src/app/useDraft';

interface NoteDraft {
  text: string;
  baseText: string;
}
const noteId = 'moderator-notebook';
const draftId = (game: GameState) => `draft.note.${game.id}.${noteId}`;
const mounted: HookHarness<unknown>[] = [];
function mount<T>(hook: () => T) {
  const runner = new HookHarness(hook);
  mounted.push(runner);
  runner.render();
  return runner;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

function setup(initialText = 'Original committed note') {
  let game = run(makeGame(), { type: 'set-note', note: { id: noteId, text: initialText } }).state;
  const documents = new Map<string, { revision: number; value: NoteDraft }>();
  documents.set(draftId(game), { revision: 1, value: { text: initialText, baseText: initialText } });
  const command = vi.fn(async (expected: GameState, action: GameCommand) => {
    if (expected.revision !== game.revision) return null;
    game = run(game, action).state;
    return game;
  });
  const report = vi.fn();
  const store = {
    read: vi.fn(async (_session: unknown, _collection: string, id: string) =>
      structuredClone(documents.get(id) ?? null),
    ),
    put: vi.fn(
      async (
        _session: unknown,
        _collection: string,
        id: string,
        value: NoteDraft,
        options: { expectedRevision: number | null },
      ) => {
        const previous = documents.get(id);
        if ((previous?.revision ?? null) !== options.expectedRevision)
          throw Object.assign(new Error('REVISION_CONFLICT'), { code: 'REVISION_CONFLICT' });
        const saved = { revision: (previous?.revision ?? 0) + 1, value: structuredClone(value) };
        documents.set(id, saved);
        return saved;
      },
    ),
  };
  bridge.app = { store, session: { workspaceId: 'fixture-workspace' }, command, report };
  return {
    get game() {
      return game;
    },
    documents,
    command,
    report,
    store,
    externalCommand(action: GameCommand) {
      game = run(game, action).state;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  const events = new EventTarget();
  vi.stubGlobal('window', {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
});
afterEach(async () => {
  mounted.splice(0).forEach((runner) => runner.unmount());
  for (let step = 0; step < 15; step++) await Promise.resolve();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('moderator note + durable draft integration', () => {
  it('persists the draft before sending its game command', async () => {
    const fixture = setup(),
      runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    expect(runner.value.ready).toBe(true);
    runner.value.update('Edited private note');
    await runner.settle();
    expect(fixture.documents.get(draftId(fixture.game))?.value.text).toBe('Edited private note');
    expect(fixture.command).not.toHaveBeenCalled();
    await runner.value.flush();
    await runner.settle();
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe('Edited private note');
    expect(fixture.command).toHaveBeenCalledTimes(1);
    expect(runner.value.status).toBe('saved');
  });

  it('recovers a durable uncommitted draft when the notebook is reopened', async () => {
    const fixture = setup(),
      runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    runner.value.update('Recover after leaving');
    await runner.settle();
    runner.unmount();
    await runner.settle();
    const reopened = mount(() => useModeratorNote(fixture.game, noteId));
    await reopened.settle(50);
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe('Recover after leaving');
    expect(reopened.value.text).toBe('Recover after leaving');
  });

  it('offers recovery when another tab changed the draft document itself', async () => {
    const fixture = setup(),
      runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    fixture.documents.set(draftId(fixture.game), {
      revision: 2,
      value: { text: 'Other tab draft', baseText: 'Original committed note' },
    });
    runner.value.update('My edit must remain recoverable');
    await runner.settle();
    await runner.value.flush();
    await runner.settle();
    expect(fixture.report).toHaveBeenCalledWith(expect.objectContaining({ code: 'REVISION_CONFLICT' }));
    expect(runner.value.text).toBe('My edit must remain recoverable');
    expect(fixture.command).not.toHaveBeenCalled();
    expect(runner.value.conflict).toEqual({ kind: 'draft', storedText: null, reviewed: false });
    expect(await runner.value.saveReviewedDraft()).toBe(false);
    const attemptedWrites = fixture.store.put.mock.calls.length;
    expect(await runner.value.reloadDraft()).toBe(true);
    await runner.settle();
    expect(fixture.store.put).toHaveBeenCalledTimes(attemptedWrites);
    expect(fixture.command).not.toHaveBeenCalled();
    expect(runner.value.text).toBe('My edit must remain recoverable');
    expect(runner.value.conflict).toEqual({ kind: 'draft', storedText: 'Other tab draft', reviewed: true });
    expect(await runner.value.saveReviewedDraft()).toBe(true);
    await runner.settle();
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe(
      'My edit must remain recoverable',
    );
    expect(fixture.documents.get(draftId(fixture.game))?.value).toEqual({
      text: 'My edit must remain recoverable',
      baseText: 'My edit must remain recoverable',
    });
  });

  it('preserves a settled draft on page unmount without claiming a cleanup game commit', async () => {
    const fixture = setup(),
      runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    runner.value.update('Include me in the game backup');
    await runner.settle();
    expect(fixture.documents.get(draftId(fixture.game))?.value.text).toBe('Include me in the game backup');
    // The entire page leaves. Changing its visible tab now retains this hook.
    runner.unmount();
    await runner.settle(50);
    expect(fixture.command).not.toHaveBeenCalled();
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe('Original committed note');
    expect(await runner.value.flush()).toBe(false);
  });

  it('joins concurrent flush callers and drains newer typing before either succeeds', async () => {
    const fixture = setup(),
      started = deferred<void>(),
      release = deferred<void>();
    const command = fixture.command.getMockImplementation()!;
    fixture.command.mockImplementationOnce(async (...arguments_) => {
      started.resolve();
      await release.promise;
      return command(...arguments_);
    });
    const runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    runner.value.update('First text');
    await runner.settle();
    const first = runner.value.flush();
    await started.promise;
    runner.value.update('Newer text while the command was pending');
    await runner.settle();
    const second = runner.value.flush();
    expect(second).toBe(first);
    let completed = false;
    void second.then(() => {
      completed = true;
    });
    await runner.settle();
    expect(completed).toBe(false);
    release.resolve();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    await runner.settle();
    expect(fixture.command).toHaveBeenCalledTimes(2);
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe(
      'Newer text while the command was pending',
    );
    expect(fixture.documents.get(draftId(fixture.game))?.value).toEqual({
      text: 'Newer text while the command was pending',
      baseText: 'Newer text while the command was pending',
    });
    expect(runner.value.status).toBe('saved');
  });

  it('does not overwrite a different committed note without an explicit reviewed choice', async () => {
    const fixture = setup(),
      runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    runner.value.update('Local private draft');
    await runner.settle();
    fixture.externalCommand({ type: 'set-note', note: { id: noteId, text: 'Committed in the other tab' } });
    runner.render();
    expect(await runner.value.flush()).toBe(false);
    await runner.settle();
    expect(fixture.command).not.toHaveBeenCalled();
    expect(runner.value.conflict).toEqual({
      kind: 'game',
      storedText: 'Committed in the other tab',
      reviewed: true,
    });
    expect(await runner.value.saveReviewedDraft()).toBe(true);
    await runner.settle();
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe('Local private draft');
  });

  it('treats an interrupted draft acknowledgement already present in the game as clean', async () => {
    const fixture = setup('Already committed');
    fixture.documents.set(draftId(fixture.game), {
      revision: 2,
      value: { text: 'Already committed', baseText: 'Earlier base' },
    });
    const runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    expect(await runner.value.flush()).toBe(true);
    await runner.settle();
    expect(fixture.command).not.toHaveBeenCalled();
    expect(runner.value.conflict).toBeNull();
    expect(fixture.documents.get(draftId(fixture.game))?.value).toEqual({
      text: 'Already committed',
      baseText: 'Already committed',
    });
  });

  it('requires renewed review if the game note changes again after the conflict was displayed', async () => {
    const fixture = setup(),
      runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    runner.value.update('My reviewed edit');
    await runner.settle();
    fixture.externalCommand({ type: 'set-note', note: { id: noteId, text: 'Remote version one' } });
    runner.render();
    expect(await runner.value.flush()).toBe(false);
    await runner.settle();
    fixture.externalCommand({ type: 'set-note', note: { id: noteId, text: 'Remote version two' } });
    runner.render();
    expect(await runner.value.saveReviewedDraft()).toBe(false);
    await runner.settle();
    expect(fixture.command).not.toHaveBeenCalled();
    expect(runner.value.conflict?.storedText).toBe('Remote version two');
    expect(await runner.value.saveReviewedDraft()).toBe(true);
    await runner.settle();
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe('My reviewed edit');
  });

  it('keeps domain-valid legacy 20,000-character notes readable and editable', async () => {
    const fixture = setup('L'.repeat(20_000)),
      runner = mount(() => useModeratorNote(fixture.game, noteId));
    await runner.settle();
    expect(runner.value.ready).toBe(true);
    runner.value.update('Edited legacy note');
    await runner.settle();
    expect(await runner.value.flush()).toBe(true);
    await runner.settle();
    expect(fixture.game.notes.find((note) => note.id === noteId)?.text).toBe('Edited legacy note');
  });

  it('makes an old queue flush fail after explicit reload and never auto-writes the new revision', async () => {
    const fixture = setup();
    const runner = mount(() =>
      useDraft(
        draftId(fixture.game),
        () => ({ text: '', baseText: '' }),
        (value: unknown): value is NoteDraft =>
          !!value &&
          typeof (value as NoteDraft).text === 'string' &&
          typeof (value as NoteDraft).baseText === 'string',
      ),
    );
    await runner.settle();
    const oldFlush = runner.value.flush();
    const replacement = runner.value.reload();
    expect(await oldFlush).toBe(false);
    expect(await replacement).toMatchObject({ ready: true, conflict: false });
    await runner.settle();
    expect(fixture.store.put).not.toHaveBeenCalled();
    expect(await runner.value.flush()).toBe(true);
  });
});

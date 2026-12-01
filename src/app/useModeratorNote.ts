import { useEffect, useRef, useState } from 'react';
import { useApp } from './AppProvider';
import { useDraft } from './useDraft';
import type { GameState } from '../domain/types';

interface NoteDraft {
  text: string;
  baseText: string;
}
export interface NoteConflict {
  readonly kind: 'game' | 'draft';
  readonly storedText: string | null;
  /** A failed draft CAS must be explicitly reloaded before either choice. */
  readonly reviewed: boolean;
}
export const MODERATOR_NOTE_LIMIT = 20_000;
const validNoteDraft = (value: unknown): value is NoteDraft => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const note = value as NoteDraft;
  return (
    typeof note.text === 'string' &&
    typeof note.baseText === 'string' &&
    [...note.text].length <= MODERATOR_NOTE_LIMIT &&
    [...note.baseText].length <= MODERATOR_NOTE_LIMIT
  );
};
const savedNote = (game: GameState, id: string) => game.notes.find((note) => note.id === id)?.text ?? '';

/** Keep this hook mounted for the whole game page. Drafts survive leaving the
 * page; an explicit successful flush is required before a game-only backup. */
export function useModeratorNote(game: GameState, id: string) {
  const app = useApp(),
    saved = savedNote(game, id);
  const local = useDraft<NoteDraft>(
    `draft.note.${game.id}.${id}`,
    () => ({ text: saved, baseText: saved }),
    validNoteDraft,
  );
  const [text, setText] = useState(saved);
  const [status, setStatus] = useState<'saved' | 'editing' | 'saving' | 'error'>('saved');
  const [conflict, setConflict] = useState<NoteConflict | null>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef(game),
    appRef = useRef(app),
    localRef = useRef(local);
  const draft = useRef(saved),
    persisted = useRef(saved),
    dirty = useRef(false),
    mounted = useRef(true),
    initialized = useRef(false);
  const context = useRef({ gameId: game.id, noteId: id, session: app.session });
  const problem = useRef<NoteConflict | null>(null),
    running = useRef<Promise<boolean> | null>(null);
  const reviewedGameText = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    flushRef = useRef<() => Promise<boolean>>(async () => false);
  // A command result can precede the provider's render. Never replace it with
  // an older prop merely because an unrelated local state update rendered.
  if (game.id !== latest.current.id || game.revision >= latest.current.revision) latest.current = game;
  appRef.current = app;
  localRef.current = local;
  const current = () =>
    mounted.current &&
    context.current.gameId === latest.current.id &&
    context.current.noteId === id &&
    context.current.session === appRef.current.session;
  const updateStatus = (next: typeof status) => {
    if (current()) setStatus(next);
  };
  const publishConflict = (next: NoteConflict | null) => {
    problem.current = next;
    reviewedGameText.current = next ? savedNote(latest.current, id) : null;
    if (current()) {
      setConflict(next);
      if (next) setStatus('error');
    }
  };
  const draftFailure = () => publishConflict({ kind: 'draft', storedText: null, reviewed: false });
  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const drain = async (): Promise<boolean> => {
    if (!current() || !initialized.current || problem.current) return false;
    updateStatus('saving');
    for (;;) {
      // This also waits for the clean acknowledgement following a game commit.
      if (!(await localRef.current.flush())) {
        if (current()) draftFailure();
        return false;
      }
      if (!current() || problem.current) return false;
      if (!dirty.current) {
        updateStatus('saved');
        return true;
      }
      const state = latest.current,
        committed = savedNote(state, id),
        candidate = draft.current;
      if (committed !== persisted.current && committed !== candidate) {
        publishConflict({ kind: 'game', storedText: committed, reviewed: true });
        return false;
      }
      if (candidate !== committed) {
        const next = await appRef.current.command(state, { type: 'set-note', note: { id, text: candidate } });
        if (!current()) return false;
        if (!next) {
          updateStatus('error');
          return false;
        }
        if (next.revision >= latest.current.revision) latest.current = next;
      }
      persisted.current = candidate;
      dirty.current = draft.current !== candidate;
      // Typing during the command becomes the next iteration, with the newly
      // committed base. A concurrent caller joins this same complete drain.
      if (!localRef.current.update({ text: draft.current, baseText: candidate })) {
        draftFailure();
        return false;
      }
    }
  };
  const flush = (): Promise<boolean> => {
    clearTimer();
    if (running.current) return running.current;
    const task = drain()
      .catch((error) => {
        if (current()) {
          appRef.current.report(error);
          updateStatus('error');
        }
        return false;
      })
      .finally(() => {
        if (running.current === task) running.current = null;
      });
    running.current = task;
    return task;
  };
  flushRef.current = flush;

  useEffect(() => {
    if (!current()) return;
    if (local.conflict) {
      draftFailure();
      return;
    }
    if (!local.ready || initialized.current) return;
    initialized.current = true;
    setReady(true);
    const recovered = local.value,
      committed = savedNote(latest.current, id);
    // A clean historical draft follows the game. An interrupted acknowledgement
    // whose text already equals the game is also safe to mark clean.
    if (recovered.text === recovered.baseText || recovered.text === committed) {
      persisted.current = committed;
      draft.current = committed;
      setText(committed);
      if (recovered.text !== recovered.baseText)
        localRef.current.update({ text: committed, baseText: committed });
      return;
    }
    draft.current = recovered.text;
    persisted.current = recovered.baseText;
    dirty.current = true;
    setText(recovered.text);
    if (committed !== recovered.baseText)
      publishConflict({ kind: 'game', storedText: committed, reviewed: true });
    else {
      setStatus('editing');
      void flushRef.current();
    }
  }, [local.ready, local.conflict]);
  useEffect(() => {
    if (initialized.current && !dirty.current && !running.current && !problem.current) {
      persisted.current = saved;
      draft.current = saved;
      setText(saved);
    }
  }, [saved]);
  useEffect(() => {
    mounted.current = true;
    const leaving = (event: BeforeUnloadEvent) => {
      if (dirty.current || running.current || localRef.current.pending) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leaving);
    return () => {
      mounted.current = false;
      clearTimer();
      window.removeEventListener('beforeunload', leaving);
      // Requested draft writes may finish in their original queue. Browser/SPA
      // cleanup is not a guarantee that a new game command can be committed.
    };
  }, []);

  const update = (next: string) => {
    if (!current() || !initialized.current) return;
    draft.current = next;
    dirty.current = true;
    setText(next);
    clearTimer();
    if (problem.current || localRef.current.conflict) {
      updateStatus('error');
      return;
    }
    updateStatus('editing');
    if (!localRef.current.update({ text: next, baseText: persisted.current })) {
      draftFailure();
      return;
    }
    timer.current = setTimeout(() => void flushRef.current(), 600);
  };
  const reloadDraft = async (): Promise<boolean> => {
    clearTimer();
    if (!current() || running.current) return false;
    // The replacement queue's ready event must not run automatic first-load
    // recovery before this explicit review has returned to its caller.
    initialized.current = true;
    const recovered = await localRef.current.reload();
    if (!current()) return false;
    if (!recovered?.ready || recovered.conflict) {
      draftFailure();
      return false;
    }
    // Reload never replaces the user's local edit or starts a new write.
    initialized.current = true;
    setReady(true);
    publishConflict({ kind: 'draft', storedText: recovered.value.text, reviewed: true });
    return true;
  };
  const saveChoice = async (candidate: string): Promise<boolean> => {
    clearTimer();
    if (!current() || running.current || !initialized.current) return false;
    if (problem.current?.kind === 'draft' && !problem.current.reviewed) return false;
    const committed = savedNote(latest.current, id);
    // A review is tied to the game text the user saw. A later remote change
    // requires another review instead of being silently used as a fresh base.
    if (
      (problem.current && committed !== reviewedGameText.current) ||
      (!problem.current && committed !== persisted.current && committed !== candidate)
    ) {
      publishConflict(
        problem.current?.kind === 'draft'
          ? { ...problem.current }
          : { kind: 'game', storedText: committed, reviewed: true },
      );
      return false;
    }
    draft.current = candidate;
    persisted.current = committed;
    dirty.current = candidate !== committed;
    setText(candidate);
    if (!localRef.current.update({ text: candidate, baseText: committed })) {
      draftFailure();
      return false;
    }
    publishConflict(null);
    return flushRef.current();
  };
  const acceptStored = () => saveChoice(problem.current?.storedText ?? savedNote(latest.current, id));
  const saveReviewedDraft = () => saveChoice(draft.current);
  return {
    text: current() ? text : saved,
    update,
    status: local.pending && status === 'saved' ? ('saving' as const) : status,
    flush,
    conflict,
    acceptStored,
    saveReviewedDraft,
    reloadDraft,
    committedText: savedNote(latest.current, id),
    ready: current() && ready && local.ready,
  };
}

export type ModeratorNoteModel = ReturnType<typeof useModeratorNote>;

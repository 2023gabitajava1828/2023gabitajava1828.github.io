import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameCommand, GameState } from '../../src/domain';
import { assigned, run } from '../domain/fixtures';
import { HookHarness } from './hookHarness';

const bridge = vi.hoisted(() => ({
  app: {} as Record<string, unknown>,
  download: (_blob: Blob, _filename: string) => {},
}));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('react/jsx-runtime', () => ({
  jsx: (type: unknown, props: unknown) => ({ type, props }),
  jsxs: (type: unknown, props: unknown) => ({ type, props }),
  Fragment: 'Fragment',
}));
vi.mock('../../src/app/AppProvider', () => ({ useApp: () => bridge.app }));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ t: (_fa: string, en: string) => en, n: String, prefs: { language: 'en' } }),
}));
vi.mock('../../src/app/utilities', () => ({
  downloadBlob: (blob: Blob, filename: string) => bridge.download(blob, filename),
  shuffle: (values: unknown[]) => [...values],
}));
vi.mock('../../src/ui/components', () => ({
  Badge: 'Badge',
  Button: 'Button',
  Empty: 'Empty',
  Field: 'Field',
  Modal: 'Modal',
  PageTitle: 'PageTitle',
}));
vi.mock('../../src/ui/Icons', () => ({ Icon: 'Icon' }));
vi.mock('../../src/features/PrivateCards', () => ({
  PrivateCards: 'PrivateCards',
  PrivateObservation: 'PrivateObservation',
  PrintCards: 'PrintCards',
}));
vi.mock('../../src/features/ModeratorControls', () => ({
  FinishGameDialog: 'FinishGameDialog',
  ManualRulingDialog: 'ManualRulingDialog',
  PhaseActions: 'PhaseActions',
  TimerControls: 'TimerControls',
  VotingPanel: 'VotingPanel',
}));
vi.mock('../../src/features/PublicDisplay', () => ({ usePublicProjection: () => undefined }));
vi.mock('../../src/features/GameHistory', () => ({ GameHistory: 'GameHistory' }));
import { GamePage } from '../../src/features/GamePage';
import { RoleGlyph } from '../../src/ui/RoleGlyph';

interface Element {
  type: unknown;
  props: Record<string, unknown>;
}
const mounted: HookHarness<unknown>[] = [];
function mount<T>(hook: () => T) {
  const runner = new HookHarness(hook);
  mounted.push(runner);
  runner.render();
  return runner;
}
function elements(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const element = value as Element;
  return [element, ...elements(element.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join('');
  return typeof value === 'string' ? value : '';
}
function find(value: unknown, predicate: (element: Element) => boolean): Element {
  const result = elements(value).find(predicate);
  if (!result) throw new Error('Expected UI element not found');
  return result;
}
function click(element: Element) {
  expect(element.props.disabled).not.toBe(true);
  (element.props.onClick as () => void)();
}
function change(element: Element, target: Record<string, unknown>) {
  (element.props.onChange as (event: { target: unknown }) => void)({ target });
}
function child(element: Element) {
  return (element.type as (props: Record<string, unknown>) => unknown)(element.props);
}
function component(value: unknown, name: string) {
  return find(value, (element) => typeof element.type === 'function' && element.type.name === name);
}
function button(value: unknown, label: string) {
  return find(
    value,
    (element) =>
      ['button', 'Button'].includes(String(element.type)) && text(element.props.children) === label,
  );
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

function setup() {
  let game = run(assigned(), {
    type: 'set-note',
    note: { id: 'moderator-notebook', text: 'Original note' },
  }).state;
  let draft = { revision: 1, value: { text: 'Original note', baseText: 'Original note' } };
  const downloaded = vi.fn<(blob: Blob, filename: string) => void>();
  bridge.download = downloaded;
  const exportBackup = vi.fn(async () => new Blob([JSON.stringify(game)], { type: 'application/json' }));
  const command = vi.fn(async (expected: GameState, action: GameCommand) => {
    if (expected.revision !== game.revision) return null;
    game = run(game, action).state;
    return game;
  });
  const notify = vi.fn(),
    report = vi.fn();
  bridge.app = {
    session: { workspaceId: 'fixture-workspace' },
    saving: false,
    command,
    notify,
    report,
    store: {
      read: async () => structuredClone(draft),
      put: async (
        _session: unknown,
        _collection: string,
        _id: string,
        value: typeof draft.value,
        options: { expectedRevision: number },
      ) => {
        if (options.expectedRevision !== draft.revision)
          throw Object.assign(new Error('REVISION_CONFLICT'), { code: 'REVISION_CONFLICT' });
        draft = { revision: draft.revision + 1, value: structuredClone(value) };
        return draft;
      },
      exportBackup,
    },
  };
  const page = mount(() => GamePage({ game, navigate: vi.fn() }));
  return {
    page,
    command,
    exportBackup,
    downloaded,
    notify,
    report,
    changeOtherDraft() {
      draft = { revision: draft.revision + 1, value: { text: 'Other tab draft', baseText: 'Original note' } };
    },
  };
}

async function editNotebook(fixture: ReturnType<typeof setup>, value: string) {
  await fixture.page.settle();
  click(button(fixture.page.value, 'Notes'));
  fixture.page.render();
  const notebook = child(component(fixture.page.value, 'ModeratorNotes'));
  const textarea = find(notebook, (element) => element.type === 'textarea');
  expect(textarea.props.disabled).toBe(false);
  change(textarea, { value });
  await fixture.page.settle();
}

function openBackup(fixture: ReturnType<typeof setup>) {
  click(button(fixture.page.value, 'Table'));
  fixture.page.render();
  expect(
    elements(fixture.page.value).some(
      (element) => typeof element.type === 'function' && element.type.name === 'ModeratorNotes',
    ),
  ).toBe(false);
  click(button(fixture.page.value, 'Backup'));
  fixture.page.render();
  const modalElement = component(fixture.page.value, 'GameBackup');
  const modal = mount(() => child(modalElement));
  change(
    find(modal.value, (element) => element.type === 'input' && element.props.type === 'checkbox'),
    { checked: false },
  );
  modal.render();
  return modal;
}

beforeEach(() => {
  vi.useFakeTimers();
  const events = new EventTarget();
  vi.stubGlobal('window', {
    location: { href: 'https://fixture.invalid/#/game/example' },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
});
afterEach(async () => {
  mounted.splice(0).forEach((runner) => runner.unmount());
  for (let index = 0; index < 15; index++) await Promise.resolve();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('GamePage notebook to game backup flow', () => {
  it('keeps the hook mounted across Notes → Table and commits its draft before export', async () => {
    const fixture = setup();
    await editNotebook(fixture, 'Include the latest private note');
    expect(fixture.command).not.toHaveBeenCalled();
    const modal = openBackup(fixture);
    click(button(modal.value, 'Download backup'));
    await fixture.page.settle(60);
    await modal.settle();
    expect(fixture.command).toHaveBeenCalledTimes(1);
    expect(fixture.exportBackup).toHaveBeenCalledTimes(1);
    expect(fixture.downloaded).toHaveBeenCalledTimes(1);
    const snapshot = JSON.parse(await fixture.downloaded.mock.calls[0][0].text()) as GameState;
    expect(snapshot.notes.find((note) => note.id === 'moderator-notebook')?.text).toBe(
      'Include the latest private note',
    );
  });

  it('returns to Notes and creates no backup file when the draft has a CAS conflict', async () => {
    const fixture = setup();
    await fixture.page.settle();
    fixture.changeOtherDraft();
    await editNotebook(fixture, 'Preserve the losing local draft');
    const modal = openBackup(fixture);
    click(button(modal.value, 'Download backup'));
    await fixture.page.settle(60);
    expect(fixture.exportBackup).not.toHaveBeenCalled();
    expect(fixture.downloaded).not.toHaveBeenCalled();
    expect(fixture.notify).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('no backup file'),
      'warn',
    );
    const notebook = child(component(fixture.page.value, 'ModeratorNotes'));
    expect(find(notebook, (element) => element.type === 'textarea').props.value).toBe(
      'Preserve the losing local draft',
    );
    expect(button(notebook, 'Download my draft')).toBeDefined();
    modal.unmount();
  });

  it('renders only the private-card branch while retaining the note controller in memory', async () => {
    const fixture = setup();
    await editNotebook(fixture, 'Keep this notebook out of the private-card DOM');
    click(button(fixture.page.value, 'Reveal roles privately'));
    fixture.page.render();
    expect((fixture.page.value as unknown as Element).type).toBe('PrivateCards');
    expect(elements(fixture.page.value)).toHaveLength(1);
  });

  it('does not mount role artwork on concealed seats and removes it when roles are hidden again', async () => {
    const fixture = setup();
    await fixture.page.settle();
    const artwork = () => elements(fixture.page.value).filter((element) => element.type === RoleGlyph);
    const visibilityControl = () =>
      find(
        find(
          fixture.page.value,
          (element) =>
            element.type === 'label' && text(element.props.children) === 'Show roles at the private table',
        ),
        (element) => element.type === 'input',
      );
    expect(artwork()).toHaveLength(0);
    change(visibilityControl(), { checked: true });
    fixture.page.render();
    expect(artwork()).toHaveLength(assigned().players.length);
    change(visibilityControl(), { checked: false });
    fixture.page.render();
    expect(artwork()).toHaveLength(0);
  });

  it('does not download a late export after its dialog was closed', async () => {
    const fixture = setup(),
      started = deferred<void>(),
      result = deferred<Blob>();
    await editNotebook(fixture, 'Committed before the export');
    fixture.exportBackup.mockImplementationOnce(() => {
      started.resolve();
      return result.promise;
    });
    const modal = openBackup(fixture);
    click(button(modal.value, 'Download backup'));
    await fixture.page.settle(60);
    await started.promise;
    modal.unmount();
    result.resolve(new Blob(['late private file']));
    await fixture.page.settle();
    expect(fixture.downloaded).not.toHaveBeenCalled();
  });
});

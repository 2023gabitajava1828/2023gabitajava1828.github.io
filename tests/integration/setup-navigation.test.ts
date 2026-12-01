import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { HookHarness } from './hookHarness';

const bridge = vi.hoisted(() => ({ app: {} as Record<string, unknown>, draft: null as any }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/app/AppProvider', () => ({ useApp: () => bridge.app }));
vi.mock('../../src/app/useDraft', () => ({
  useDraft: (_key: string, initial: () => unknown) => {
    if (!bridge.draft) {
      bridge.draft = {
        value: initial(),
        ready: true,
        pending: false,
        conflict: false,
        flush: vi.fn(async () => true),
        reload: vi.fn(async () => ({ ready: true, conflict: false, value: bridge.draft.value })),
        update: (next: unknown) => {
          bridge.draft.value = next;
        },
      };
    }
    return bridge.draft;
  },
}));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ prefs: { language: 'en' }, t: (_fa: string, en: string) => en, n: String }),
}));
import { SetupPage } from '../../src/features/SetupPage';
import { RolePicker } from '../../src/features/setup/RolePicker';
import { workshopScenario } from '../../src/data/workshop-scenario';
import { findProjectScenario, projectScenarios } from '../../src/features/catalog/builtins';

type Props = Record<string, any>;
function elements(value: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Props>(value)) return [];
  return [value, ...elements(value.props.children), ...elements(value.props.actions)];
}
function fieldControl(tree: ReactNode, label: string): ReactElement<Props> {
  const field = elements(tree).find((item) => item.props.label === label);
  if (!field || !isValidElement<Props>(field.props.children)) throw new Error(`Missing field ${label}`);
  return field.props.children;
}
const mounted: HookHarness<ReactNode>[] = [];
function mount(options: { favoriteId?: string; copyId?: string } = {}) {
  const navigate = vi.fn();
  const runner = new HookHarness<ReactNode>(() => SetupPage({ navigate, ...options }));
  mounted.push(runner);
  runner.render();
  return { runner, navigate };
}
beforeEach(() => {
  bridge.draft = null;
  bridge.app = {
    games: [],
    scenarios: [],
    groups: [],
    presets: [],
    saving: false,
    create: vi.fn(async () => ({ id: 'new-game' })),
    command: vi.fn(async (game) => game),
    saveDocument: vi.fn(async () => true),
    notify: vi.fn(),
    report: vi.fn(),
  };
});
afterEach(() => mounted.splice(0).forEach((runner) => runner.unmount()));

describe('game setup interaction flow', () => {
  const favorite = () => ({
    id: 'favorite-seven',
    revision: 4,
    value: {
      id: 'favorite-seven',
      name: 'Saved seven',
      scenarioId: 'custom-manual',
      scenarioVersion: '1.0.0',
      playerCount: 7,
      roleCounts: { citizen: 5, mafia: 2, independent: 0 },
    },
  });

  it('opens the exact favorite selected in Groups and saves edits with its captured revision', async () => {
    bridge.app.presets = [favorite()];
    const { runner } = mount({ favoriteId: 'favorite-seven' });
    expect(bridge.draft.value).toMatchObject({
      name: 'Saved seven',
      favoriteId: 'favorite-seven',
      favoriteRevision: 4,
      scenarioKey: 'custom-manual@1.0.0',
    });
    expect(bridge.draft.value.players).toHaveLength(7);
    expect(bridge.draft.value.counts).toEqual({ citizen: 5, mafia: 2, independent: 0 });
    bridge.draft.value.name = 'Edited seven';
    runner.render();
    elements(runner.value)
      .find((element) => element.props.children === 'Update this composition')!
      .props.onClick();
    await runner.settle();
    expect(bridge.app.saveDocument).toHaveBeenCalledExactlyOnceWith(
      'presets',
      'favorite-seven',
      { ...favorite().value, name: 'Edited seven' },
      4,
    );
    expect(bridge.draft.value.favoriteRevision).toBe(5);
    expect(bridge.draft.value.favoriteId).toBe('favorite-seven');
  });

  it('retains edited favorite data after refresh and refuses to overwrite a newer revision', async () => {
    bridge.app.presets = [favorite()];
    const { runner } = mount({ favoriteId: 'favorite-seven' });
    bridge.draft.value.name = 'Unsaved local name';
    bridge.draft.value.counts = { citizen: 4, mafia: 2, independent: 1 };
    bridge.app.presets = [
      { ...favorite(), revision: 5, value: { ...favorite().value, name: 'Other tab name' } },
    ];
    runner.render();
    expect(bridge.draft.value.name).toBe('Unsaved local name');
    expect(bridge.draft.value.counts.independent).toBe(1);
    expect(bridge.draft.value.favoriteRevision).toBe(4);
    expect(
      elements(runner.value).find((element) => element.props.children === 'Update this composition')!.props
        .disabled,
    ).toBe(true);
    elements(runner.value)
      .find((element) => element.props.children === 'Replace with stored version')!
      .props.onClick();
    await runner.settle();
    expect(bridge.draft.reload).toHaveBeenCalledOnce();
    expect(bridge.draft.value.name).toBe('Other tab name');
    expect(bridge.draft.value.favoriteRevision).toBe(5);
  });

  it('keeps the captured favorite revision and edited text when a durable save fails', async () => {
    bridge.app.presets = [favorite()];
    bridge.app.saveDocument = vi.fn(async () => false);
    const { runner } = mount({ favoriteId: 'favorite-seven' });
    bridge.draft.value.name = 'Keep this edit';
    runner.render();
    elements(runner.value)
      .find((element) => element.props.children === 'Update this composition')!
      .props.onClick();
    await runner.settle();
    expect(bridge.draft.value.name).toBe('Keep this edit');
    expect(bridge.draft.value.favoriteRevision).toBe(4);
    expect(bridge.app.notify).not.toHaveBeenCalled();
  });

  it('blocks an absent scenario version instead of using the manual fallback for a favorite', () => {
    bridge.app.presets = [
      {
        ...favorite(),
        value: { ...favorite().value, scenarioId: 'not-installed', scenarioVersion: '9.0.0' },
      },
    ];
    const { runner } = mount({ favoriteId: 'favorite-seven' });
    expect(bridge.draft.value.scenarioKey).toBe('not-installed@9.0.0');
    expect(
      elements(runner.value).find((element) => element.props.children === 'Create game')!.props.disabled,
    ).toBe(true);
    expect(bridge.app.create).not.toHaveBeenCalled();
  });

  it('offers no development exercise in a fresh game or the bundled catalog', () => {
    const { runner } = mount();
    const options = elements(fieldControl(runner.value, 'Scenario').props.children);
    expect(options.map((option) => option.props.value)).toEqual(['custom-manual@1.0.0']);
    expect(projectScenarios.some((scenario) => scenario.id === 'moderator-workshop')).toBe(false);
  });

  it('retains the exact retired scenario, roster and deck when restoring an existing draft', () => {
    const { runner } = mount();
    const players = bridge.draft.value.players.map((player: { id: string; name: string }, index: number) => ({
      ...player,
      name: `Saved player ${index + 1}`,
    }));
    const restored = {
      ...bridge.draft.value,
      name: 'Saved workshop session',
      scenarioKey: 'moderator-workshop@1.0.0',
      mode: 'standard',
      presetId: 'practice-10',
      players,
      counts: { attacker: 1, investigator: 1, mafia: 2, citizen: 6 },
    };
    bridge.draft.value = restored;
    runner.render();
    expect(bridge.draft.value).toEqual(restored);
    expect(elements(runner.value).find((item) => item.type === RolePicker)?.props.scenario).toBe(
      workshopScenario,
    );
    expect(elements(runner.value).find((item) => item.props.children === 'Create game')?.props.disabled).toBe(
      false,
    );
    expect(findProjectScenario('project:moderator-workshop@1.0.0')).toBe(workshopScenario);
  });

  it('applies a favorite as a complete matching deck while keeping existing player names', () => {
    bridge.app.presets = [
      {
        id: 'seven',
        revision: 3,
        value: {
          name: 'Seven-player custom deck',
          scenarioId: 'custom-manual',
          scenarioVersion: '1.0.0',
          playerCount: 7,
          roleCounts: { citizen: 5, mafia: 2, independent: 0 },
        },
      },
    ];
    const { runner } = mount();
    bridge.draft.value.players[0].name = 'Sara';
    const originalIds = bridge.draft.value.players.map((p: { id: string }) => p.id);
    fieldControl(runner.value, 'Favorite composition').props.onChange({ target: { value: 'seven' } });
    runner.render();
    expect(bridge.draft.value.players).toHaveLength(7);
    expect(bridge.draft.value.players[0].name).toBe('Sara');
    expect(bridge.draft.value.players.map((p: { id: string }) => p.id)).toEqual(originalIds.slice(0, 7));
    expect(bridge.draft.value.counts).toEqual({ citizen: 5, mafia: 2, independent: 0 });
    expect(elements(runner.value).find((x) => x.props.children === 'Create game')?.props.disabled).toBe(
      false,
    );
  });

  it('opens the created moderator page only after draft persistence and role allocation', async () => {
    const order: string[] = [];
    bridge.app.create = vi.fn(async (input) => {
      order.push('create');
      return { id: 'game-created', ...input };
    });
    bridge.app.command = vi.fn(async (game) => {
      order.push('allocation');
      return game;
    });
    const { runner, navigate } = mount();
    bridge.draft.flush = vi.fn(async () => {
      order.push('flush');
      return true;
    });
    const action = elements(runner.value).find((x) => x.props.children === 'Create game')!;
    expect(action.props.disabled).toBe(false);
    action.props.onClick();
    await runner.settle();
    expect(order).toEqual(['flush', 'create', 'allocation']);
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/game/game-created');
    const call = (bridge.app.command as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(call.type).toBe('set-allocation');
    expect(call.allocation).toHaveLength(10);
    expect(call.allocation.filter((x: { roleId: string }) => x.roleId === 'mafia')).toHaveLength(3);
  });

  it('keeps the user in setup if the durable draft cannot be committed', async () => {
    const { runner, navigate } = mount();
    bridge.draft.flush = vi.fn(async () => false);
    elements(runner.value)
      .find((x) => x.props.children === 'Create game')!
      .props.onClick();
    await runner.settle();
    expect(bridge.app.create).not.toHaveBeenCalled();
    expect(bridge.app.command).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('applies a visible scenario preset, preserves names, and unlocks only on customization', () => {
    bridge.app.scenarios = [{ id: 'saved-teaching-definition', value: workshopScenario }];
    const { runner } = mount();
    bridge.draft.value.players[0].name = 'Sara';
    fieldControl(runner.value, 'Scenario').props.onChange({
      target: { value: 'moderator-workshop@1.0.0' },
    });
    runner.render();
    const preset = elements(runner.value).find(
      (item) => item.props['aria-label'] === '7-player teaching exercise',
    )!;
    expect(preset.type).toBe('button');
    preset.props.onClick();
    runner.render();

    expect(bridge.draft.value.players).toHaveLength(7);
    expect(bridge.draft.value.players[0].name).toBe('Sara');
    expect(bridge.draft.value.mode).toBe('standard');
    expect(bridge.draft.value.presetId).toBe('practice-7');
    expect(bridge.draft.value.counts).toEqual({ attacker: 1, investigator: 1, mafia: 1, citizen: 4 });
    expect(fieldControl(runner.value, 'Player count').props.disabled).toBe(true);
    expect(elements(runner.value).find((item) => item.type === RolePicker)?.props.locked).toBe(true);
    expect(elements(runner.value).find((x) => x.props.children === 'Create game')?.props.disabled).toBe(
      false,
    );

    elements(runner.value)
      .find((item) => item.props.children === 'Customize this composition')!
      .props.onClick();
    runner.render();
    expect(bridge.draft.value.mode).toBe('custom');
    expect(bridge.draft.value.presetId).toBeNull();
    expect(fieldControl(runner.value, 'Player count').props.disabled).toBe(false);
    expect(elements(runner.value).find((item) => item.type === RolePicker)?.props.locked).toBe(false);
    expect(bridge.draft.value.counts).toEqual({ attacker: 1, investigator: 1, mafia: 1, citizen: 4 });

    fieldControl(runner.value, 'Game mode').props.onChange({ target: { value: 'standard' } });
    runner.render();
    expect(bridge.draft.value.mode).toBe('standard');
    expect(bridge.draft.value.presetId).toBe('practice-7');
    expect(elements(runner.value).find((x) => x.props.children === 'Create game')?.props.disabled).toBe(
      false,
    );
  });

  it('keeps creation blocked until a role-picker edit restores one card per player', () => {
    const { runner } = mount();
    let picker = elements(runner.value).find((item) => item.type === RolePicker)!;
    expect(picker.props.scenario.roles.map((role: { id: string }) => role.id)).toEqual([
      'citizen',
      'mafia',
      'independent',
    ]);
    picker.props.onChange('mafia', 4);
    runner.render();
    expect(elements(runner.value).find((x) => x.props.children === 'Create game')?.props.disabled).toBe(true);
    picker = elements(runner.value).find((item) => item.type === RolePicker)!;
    picker.props.onChange('citizen', 6);
    runner.render();
    expect(elements(runner.value).find((x) => x.props.children === 'Create game')?.props.disabled).toBe(
      false,
    );
    expect(bridge.draft.value.counts).toEqual({ citizen: 6, mafia: 4, independent: 0 });
  });

  it('selects an exact-size scenario preset without trimming names when no preset matches', () => {
    bridge.app.scenarios = [{ id: 'saved-teaching-definition', value: workshopScenario }];
    const { runner } = mount();
    bridge.draft.value.players[0].name = 'Sara';
    const originalPlayers = bridge.draft.value.players.map((player: { id: string; name: string }) => ({
      ...player,
    }));
    fieldControl(runner.value, 'Scenario').props.onChange({
      target: { value: 'moderator-workshop@1.0.0' },
    });
    runner.render();
    expect(bridge.draft.value.scenarioKey).toBe('moderator-workshop@1.0.0');
    expect(bridge.draft.value.mode).toBe('standard');
    expect(bridge.draft.value.presetId).toBe('practice-10');
    expect(bridge.draft.value.players).toEqual(originalPlayers);
    expect(bridge.draft.value.counts).toEqual({ attacker: 1, investigator: 1, mafia: 2, citizen: 6 });
    expect(
      elements(runner.value).find((item) => item.props['aria-label'] === '10-player teaching exercise')
        ?.props['aria-pressed'],
    ).toBe(true);
    expect(elements(runner.value).find((x) => x.props.children === 'Create game')?.props.disabled).toBe(
      false,
    );

    fieldControl(runner.value, 'Scenario').props.onChange({
      target: { value: 'custom-manual@1.0.0' },
    });
    runner.render();
    expect(bridge.draft.value.mode).toBe('custom');
    fieldControl(runner.value, 'Player count').props.onChange({ target: { value: '13' } });
    runner.render();
    bridge.draft.value.players[12].name = 'Last named player';
    fieldControl(runner.value, 'Scenario').props.onChange({
      target: { value: 'moderator-workshop@1.0.0' },
    });
    runner.render();
    expect(bridge.draft.value.mode).toBe('custom');
    expect(bridge.draft.value.presetId).toBeNull();
    expect(bridge.draft.value.players).toHaveLength(13);
    expect(bridge.draft.value.players[12].name).toBe('Last named player');
    expect(bridge.draft.value.players.slice(0, 10)).toEqual(originalPlayers);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { HookHarness } from './hookHarness';

vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ prefs: { language: 'en' }, t: (_fa: string, en: string) => en, n: String }),
}));
import { RolePicker } from '../../src/features/setup/RolePicker';
import { manualScenario } from '../../src/data/manual-scenario';
import { workshopScenario } from '../../src/data/workshop-scenario';
import type { ScenarioDefinition } from '../../src/domain/types';

type Props = Record<string, any>;
function elements(value: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Props>(value)) return [];
  return [value, ...elements(value.props.children)];
}
function labelled(tree: ReactNode, label: string) {
  const element = elements(tree).find((item) => item.props['aria-label'] === label);
  if (!element) throw new Error(`Missing control: ${label}`);
  return element;
}
function text(value: ReactNode): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(text).join('');
  return isValidElement<Props>(value) ? text(value.props.children) : '';
}

const mounted: HookHarness<ReactNode>[] = [];
function mount(scenario = manualScenario, initial = { citizen: 7, mafia: 3 } as Record<string, number>) {
  const state = { counts: initial, locked: false };
  const onChange = vi.fn((roleId: string, count: number) => {
    state.counts = { ...state.counts, [roleId]: count };
  });
  const runner = new HookHarness<ReactNode>(() =>
    RolePicker({ scenario, counts: state.counts, playerCount: 10, locked: state.locked, onChange }),
  );
  mounted.push(runner);
  runner.render();
  return { runner, state, onChange };
}
afterEach(() => mounted.splice(0).forEach((runner) => runner.unmount()));

describe('role selection controls', () => {
  it('changes one card with a stepper and reports missing and extra slots without altering other roles', () => {
    const { runner, state } = mount();
    labelled(runner.value, 'Add one card: Mafia member').props.onClick();
    runner.render();
    expect(state.counts).toEqual({ citizen: 7, mafia: 4 });
    expect(text(runner.value)).toContain('Remove 1 extra card.');
    labelled(runner.value, 'Remove one card: Citizen').props.onClick();
    runner.render();
    expect(state.counts).toEqual({ citizen: 6, mafia: 4 });
    expect(text(runner.value)).toContain('One card is ready for every player.');
    labelled(runner.value, 'Remove one card: Citizen').props.onClick();
    runner.render();
    expect(text(runner.value)).toContain('Add 1 more card.');
  });

  it('enforces scenario copy limits and integer input, while keeping unbounded roles editable', () => {
    const { runner, state, onChange } = mount(workshopScenario, {
      attacker: 1,
      investigator: 1,
      citizen: 6,
      mafia: 2,
    });
    const restricted = labelled(runner.value, 'Role count: Attacker');
    expect(restricted.props.min).toBe(1);
    expect(restricted.props.max).toBe(1);
    expect(labelled(runner.value, 'Add one card: Attacker').props.disabled).toBe(true);
    expect(labelled(runner.value, 'Remove one card: Attacker').props.disabled).toBe(true);
    for (const value of ['0', '2', '-1', '0.5', 'NaN', '1001']) {
      restricted.props.onChange({ target: { value } });
    }
    expect(onChange).not.toHaveBeenCalled();
    labelled(runner.value, 'Role count: Citizen').props.onChange({ target: { value: '20' } });
    runner.render();
    expect(state.counts.citizen).toBe(20);
    const citizen = labelled(runner.value, 'Role count: Citizen');
    citizen.props.onChange({ target: { value: '-1' } });
    citizen.props.onChange({ target: { value: '1001' } });
    citizen.props.onChange({ target: { value: '1.5' } });
    expect(state.counts.citizen).toBe(20);
  });

  it('does not mutate a locked standard composition through any count control', () => {
    const { runner, state, onChange } = mount();
    state.locked = true;
    runner.render();
    const input = labelled(runner.value, 'Role count: Citizen');
    expect(input.props.disabled).toBe(true);
    input.props.onChange({ target: { value: '5' } });
    labelled(runner.value, 'Add one card: Citizen').props.onClick();
    labelled(runner.value, 'Remove one card: Citizen').props.onClick();
    expect(onChange).not.toHaveBeenCalled();
    expect(state.counts).toEqual({ citizen: 7, mafia: 3 });
  });

  it('allows keyboard replacement across intermediate values below a role minimum', () => {
    const scenario: ScenarioDefinition = {
      ...manualScenario,
      roles: manualScenario.roles.map((role) =>
        role.id === 'citizen' ? { ...role, minCopies: 2, maxCopies: 20 } : role,
      ),
    };
    const { runner, state, onChange } = mount(scenario);
    labelled(runner.value, 'Role count: Citizen').props.onChange({ target: { value: '1' } });
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('1');
    expect(state.counts.citizen).toBe(7);
    expect(onChange).not.toHaveBeenCalled();

    labelled(runner.value, 'Role count: Citizen').props.onChange({ target: { value: '10' } });
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('10');
    expect(state.counts.citizen).toBe(10);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('citizen', 10);

    labelled(runner.value, 'Role count: Citizen').props.onChange({ target: { value: '' } });
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('');
    expect(state.counts.citizen).toBe(10);
    labelled(runner.value, 'Role count: Citizen').props.onBlur();
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('10');

    labelled(runner.value, 'Role count: Citizen').props.onChange({ target: { value: '25' } });
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props['aria-invalid']).toBe(true);
    expect(state.counts.citizen).toBe(10);
    labelled(runner.value, 'Role count: Citizen').props.onBlur();
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('10');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('discards incomplete input after an external count change or a preset lock', () => {
    const { runner, state } = mount();
    labelled(runner.value, 'Role count: Citizen').props.onChange({ target: { value: '' } });
    runner.render();
    state.counts = { ...state.counts, citizen: 5 };
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('5');
    state.counts = { ...state.counts, citizen: 7 };
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('7');

    labelled(runner.value, 'Role count: Citizen').props.onChange({ target: { value: '' } });
    runner.render();
    state.locked = true;
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('7');
    state.locked = false;
    runner.render();
    expect(labelled(runner.value, 'Role count: Citizen').props.value).toBe('7');
  });

  it('filters only the selected scenario, retains hidden counts, and resets an empty search', () => {
    const scenario: ScenarioDefinition = {
      ...manualScenario,
      roles: [
        ...manualScenario.roles,
        {
          ...manualScenario.roles[0],
          id: 'custom-one',
          name: { fa: 'کارآگاه تمرینی', en: 'Practice detective' },
        },
        { ...manualScenario.roles[0], id: 'custom-two', name: { fa: 'نقش دوم', en: 'Second role' } },
      ],
    };
    const { runner, state, onChange } = mount(scenario);
    const search = elements(runner.value).find((item) => item.props.type === 'search')!;
    search.props.onChange({ target: { value: 'كارآگاه' } });
    runner.render();
    expect(elements(runner.value).filter((item) => item.props.type === 'number')).toHaveLength(1);
    expect(labelled(runner.value, 'Role count: Practice detective')).toBeDefined();
    expect(state.counts).toEqual({ citizen: 7, mafia: 3 });
    expect(text(runner.value)).toContain('One card is ready for every player.');
    elements(runner.value)
      .find((item) => item.props.type === 'search')!
      .props.onChange({ target: { value: 'not-in-this-scenario' } });
    runner.render();
    expect(elements(runner.value).filter((item) => item.props.type === 'number')).toHaveLength(0);
    elements(runner.value)
      .find((item) => item.props.children === 'Show all roles')!
      .props.onClick();
    runner.render();
    expect(elements(runner.value).filter((item) => item.props.type === 'number')).toHaveLength(5);
    elements(runner.value)
      .find((item) => item.type === 'button' && text(item) === 'Mafia')!
      .props.onClick();
    runner.render();
    expect(elements(runner.value).filter((item) => item.props.type === 'number')).toHaveLength(1);
    expect(labelled(runner.value, 'Role count: Mafia member')).toBeDefined();
    expect(onChange).not.toHaveBeenCalled();
  });
});

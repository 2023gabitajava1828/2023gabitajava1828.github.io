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

import { RoleArtPicker } from '../../src/ui/RoleArtPicker';
import { RoleGlyph, roleArtChoices, roleArtIconId, resolveRoleGlyph } from '../../src/ui/RoleGlyph';
import { Modal } from '../../src/ui/components';

type Props = Record<string, any>;
function elements(value: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Props>(value)) return [];
  return [value, ...elements(value.props.children)];
}

const mounted: HookHarness<ReactNode>[] = [];
function mount(initial = 'imported:unrecognized-art') {
  const state = { value: initial };
  const onChange = vi.fn((value: string) => {
    state.value = value;
  });
  const runner = new HookHarness<ReactNode>(() =>
    RoleArtPicker({ name: { fa: 'دکتر', en: 'Doctor' }, value: state.value, team: 'town', onChange }),
  );
  mounted.push(runner);
  runner.render();
  return { runner, state, onChange };
}
function open(runner: HookHarness<ReactNode>) {
  elements(runner.value)
    .find((element) => element.props['aria-haspopup'] === 'dialog')!
    .props.onClick();
  runner.render();
}
afterEach(() => mounted.splice(0).forEach((runner) => runner.unmount()));

describe('role artwork chooser', () => {
  it('labels and marks the displayed artwork for a legacy generic identifier without rewriting it', () => {
    const { runner, state, onChange } = mount('citizen');
    const doctor = roleArtChoices.find((choice) => choice.id === 'doctor')!;
    expect(
      elements(runner.value).some(
        (element) => element.type === 'strong' && element.props.children === doctor.name.en,
      ),
    ).toBe(true);
    open(runner);
    const pressed = elements(runner.value).filter((element) => element.props['aria-pressed']);
    expect(pressed).toHaveLength(1);
    expect(pressed[0].props['aria-label']).toBe(`Choose ${doctor.name.en}`);
    elements(runner.value)
      .find((element) => element.type === Modal)!
      .props.onClose();
    runner.render();
    expect(state.value).toBe('citizen');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('preserves unknown imported artwork through open, Persian search and cancellation', () => {
    const { runner, state, onChange } = mount();
    expect(elements(runner.value).filter((element) => element.type === RoleGlyph)).toHaveLength(1);
    expect(elements(runner.value).some((element) => element.type === Modal)).toBe(false);
    open(runner);
    expect(
      elements(runner.value).filter((element) => element.props.className === 'role-art-choice'),
    ).toHaveLength(roleArtChoices.length);
    elements(runner.value)
      .find((element) => element.props.type === 'search')!
      .props.onChange({ target: { value: 'كارآگاه' } });
    runner.render();
    expect(elements(runner.value).some((element) => element.props['aria-label'] === 'Choose Detective')).toBe(
      true,
    );
    elements(runner.value)
      .find((element) => element.type === Modal)!
      .props.onClose();
    runner.render();
    expect(state.value).toBe('imported:unrecognized-art');
    expect(onChange).not.toHaveBeenCalled();
    expect(elements(runner.value).some((element) => element.type === Modal)).toBe(false);
    open(runner);
    expect(elements(runner.value).find((element) => element.props.type === 'search')?.props.value).toBe('');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('commits only the explicit owned choice and lets generic artwork override the role name', () => {
    const { runner, state, onChange } = mount();
    const citizen = roleArtChoices.find((choice) => choice.id === 'citizen')!;
    open(runner);
    elements(runner.value)
      .find((element) => element.props['aria-label'] === `Choose ${citizen.name.en}`)!
      .props.onClick();
    runner.render();
    expect(onChange).toHaveBeenCalledExactlyOnceWith(roleArtIconId('citizen'));
    expect(resolveRoleGlyph('دکتر Doctor', state.value)).toBe('citizen');
    expect(elements(runner.value).some((element) => element.type === Modal)).toBe(false);
    open(runner);
    const pressed = elements(runner.value).filter((element) => element.props['aria-pressed']);
    expect(pressed).toHaveLength(1);
    expect(pressed[0].props['aria-label']).toBe(`Choose ${citizen.name.en}`);
  });

  it('leaves a saved choice untouched when a search has no matches and the dialog is canceled', () => {
    const initial = roleArtIconId('detective');
    const { runner, state, onChange } = mount(initial);
    open(runner);
    elements(runner.value)
      .find((element) => element.props.type === 'search')!
      .props.onChange({ target: { value: 'no-matching-artwork-9382' } });
    runner.render();
    expect(
      elements(runner.value).filter((element) => element.props.className === 'role-art-choice'),
    ).toHaveLength(0);
    elements(runner.value)
      .find((element) => element.props.children === 'Cancel')!
      .props.onClick();
    runner.render();
    expect(state.value).toBe(initial);
    expect(onChange).not.toHaveBeenCalled();
  });
});

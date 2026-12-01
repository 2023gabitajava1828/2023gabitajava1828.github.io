import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { HookHarness } from './hookHarness';
import { run, started } from '../domain/fixtures';

const bridge = vi.hoisted(() => ({ app: {} as Record<string, any> }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/app/AppProvider', () => ({ useApp: () => bridge.app }));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ prefs: { language: 'en' }, t: (_fa: string, en: string) => en, n: String }),
}));
vi.mock('../../src/app/useGameCalculation', () => ({
  useGameCalculation: () => ({ value: null, loading: false }),
}));
import { FinishGameDialog } from '../../src/features/ModeratorControls';

type Props = Record<string, any>;
function elements(value: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Props>(value)) return [];
  return [value, ...elements(value.props.children)];
}
const game = () =>
  run(started(), {
    type: 'finish-game',
    outcome: {
      kind: 'winners',
      winnerTeamIds: ['town'],
      winnerPlayerIds: [],
      basis: 'manual',
      reason: 'Original result',
      ruleRefs: [],
    },
  }).state;
const mounted: HookHarness<ReactNode>[] = [];
function mount() {
  const onClose = vi.fn();
  const current = game();
  const runner = new HookHarness<ReactNode>(() =>
    FinishGameDialog({ game: current, correction: true, onClose }),
  );
  mounted.push(runner);
  runner.render();
  return { runner, onClose, current };
}
function submit(runner: HookHarness<ReactNode>) {
  return elements(runner.value).find((element) => element.props.children === 'Record correction')!;
}
beforeEach(() => {
  bridge.app = { saving: false, command: vi.fn(async () => game()) };
});
afterEach(() => mounted.splice(0).forEach((runner) => runner.unmount()));

describe('final result correction form', () => {
  it('requires a fresh reason and retains the current winners for deliberate editing', () => {
    const { runner } = mount();
    expect(submit(runner).props.disabled).toBe(true);
    const checked = elements(runner.value).filter(
      (element) => element.type === 'input' && element.props.checked,
    );
    expect(checked).toHaveLength(1);
    expect(bridge.app.command).not.toHaveBeenCalled();
  });

  it('sends a compensating correction and closes only after the save succeeds', async () => {
    const { runner, onClose, current } = mount();
    elements(runner.value)
      .find((element) => element.type === 'textarea')!
      .props.onChange({ target: { value: 'Corrected after reviewing the vote' } });
    runner.render();
    expect(submit(runner).props.disabled).toBe(false);
    submit(runner).props.onClick();
    await runner.settle();
    expect(bridge.app.command).toHaveBeenCalledExactlyOnceWith(current, {
      type: 'correct-outcome',
      reason: 'Corrected after reviewing the vote',
      outcome: { ...current.outcome, reason: 'Corrected after reviewing the vote', ruleRefs: [] },
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps the reason available when saving fails', async () => {
    bridge.app.command = vi.fn(async () => null);
    const { runner, onClose } = mount();
    elements(runner.value)
      .find((element) => element.type === 'textarea')!
      .props.onChange({ target: { value: 'Keep this private audit reason' } });
    runner.render();
    submit(runner).props.onClick();
    await runner.settle();
    expect(onClose).not.toHaveBeenCalled();
    expect(elements(runner.value).find((element) => element.type === 'textarea')!.props.value).toBe(
      'Keep this private audit reason',
    );
  });
});

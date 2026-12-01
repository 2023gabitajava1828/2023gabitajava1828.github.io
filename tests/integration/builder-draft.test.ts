import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { HookHarness } from './hookHarness';
import { manualScenario } from '../../src/data/manual-scenario';
import { validateScenario } from '../../src/domain/validation';

const bridge = vi.hoisted(() => ({ draft: null as any }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/app/AppProvider', () => ({
  useApp: () => ({
    scenarios: [],
    session: { workspaceId: 'builder-draft-workspace' },
    saving: false,
    saveDocument: vi.fn(),
    notify: vi.fn(),
    report: vi.fn(),
  }),
}));
vi.mock('../../src/app/useDraft', () => ({
  useDraft: (_key: string, initial: () => unknown) => {
    if (!bridge.draft) bridge.draft = { value: initial() };
    return { ...bridge.draft, ready: true, pending: false, conflict: false, flush: vi.fn(async () => true) };
  },
}));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ prefs: { language: 'en' }, t: (_fa: string, en: string) => en, n: String }),
}));
import { BuilderPage } from '../../src/features/BuilderPage';
import { Modal } from '../../src/ui/components';

type Props = Record<string, any>;
function elements(value: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Props>(value)) return [];
  return [value, ...elements(value.props.children)];
}
function text(value: ReactNode): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(text).join(' ');
  return isValidElement<Props>(value) ? text(value.props.children) : '';
}
const mounted: HookHarness<ReactNode>[] = [];
function mount() {
  const runner = new HookHarness<ReactNode>(() => {
    const editor = BuilderPage({ navigate: vi.fn() });
    return (editor.type as (props: Props) => ReactNode)(editor.props);
  });
  mounted.push(runner);
  runner.render();
  return runner;
}
beforeEach(() => {
  bridge.draft = null;
});
afterEach(() => mounted.splice(0).forEach((runner) => runner.unmount()));

describe('scenario builder draft defaults and feedback', () => {
  it('starts a plain manual draft without claiming incomplete automation', () => {
    const runner = mount();
    expect(bridge.draft.value.execution).toBe('manual');
    expect(bridge.draft.value.phases).toEqual(manualScenario.phases);
    expect(
      validateScenario(bridge.draft.value).issues.some(
        (issue) => issue.code === 'INCOMPLETE_AUTOMATION_CONTRACT',
      ),
    ).toBe(false);
    expect(text(runner.value)).not.toContain('Not every phase can be calculated');
  });

  it('preserves a restored assisted draft and keeps raw validation codes in optional technical details', () => {
    const saved = {
      ...structuredClone(manualScenario),
      execution: 'assisted',
      name: { fa: 'سناریوی ذخیره‌شده', en: 'Saved scenario' },
    };
    bridge.draft = { value: saved };
    const runner = mount();
    expect(bridge.draft.value).toEqual(saved);
    expect(text(runner.value)).toContain('Not every phase can be calculated');
    expect(text(runner.value)).not.toContain('INCOMPLETE_AUTOMATION_CONTRACT');
    elements(runner.value)
      .find((element) => element.props.children === 'Check structure')!
      .props.onClick();
    runner.render();
    const modal = elements(runner.value).find((element) => element.type === Modal)!;
    const details = elements(modal).find((element) => element.type === 'details')!;
    expect(details.props.open).toBeUndefined();
    expect(text(details)).toContain('INCOMPLETE_AUTOMATION_CONTRACT');
    expect(bridge.draft.value).toEqual(saved);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { HookHarness } from './hookHarness';
import { manualScenario } from '../../src/data/manual-scenario';
import { validateScenario } from '../../src/domain/validation';
import { workshopScenario } from '../../src/data/workshop-scenario';
import { AbilityEditor, Choices } from '../../src/features/catalog/BuilderControls';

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
    return {
      ...bridge.draft,
      ready: true,
      pending: false,
      conflict: false,
      flush: vi.fn(async () => true),
      update: (value: unknown) => {
        bridge.draft.value = value;
      },
    };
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
  it('creates explicit bounded protection from the editor and declares its capability', () => {
    bridge.draft = { value: structuredClone(workshopScenario) };
    const runner = mount();
    const editor = elements(runner.value).find((element) => element.type === AbilityEditor)!;
    const tree = AbilityEditor(editor.props as Parameters<typeof AbilityEditor>[0]);
    const effect = elements(tree).find((element) => element.props.label === 'Effect 1')!;
    (effect.props.children as ReactElement<Props>).props.onChange({ target: { value: 'protect' } });
    runner.render();
    const definition = bridge.draft.value;
    expect(definition.requiredCapabilities).toContain('phase-protection.v1');
    expect(definition.roles[0].abilities[0].effects).toEqual([
      {
        kind: 'protect',
        target: 'selected',
        against: ['eliminate'],
        limit: 'one-effect',
        duration: 'phase',
        stacking: 'queue',
      },
    ]);
    expect(validateScenario(definition).valid).toBe(true);
  });

  it('lets a block name particular versioned abilities and keeps a valid explicit scope', () => {
    bridge.draft = { value: structuredClone(workshopScenario) };
    const runner = mount();
    let editor = elements(runner.value).find((element) => element.type === AbilityEditor)!;
    let tree = AbilityEditor(editor.props as Parameters<typeof AbilityEditor>[0]);
    const effect = elements(tree).find((element) => element.props.label === 'Effect 1')!;
    (effect.props.children as ReactElement<Props>).props.onChange({ target: { value: 'block' } });
    runner.render();
    editor = elements(runner.value).find((element) => element.type === AbilityEditor)!;
    tree = AbilityEditor(editor.props as Parameters<typeof AbilityEditor>[0]);
    const scope = elements(tree).find((element) => element.props.label === 'Block scope')!;
    (scope.props.children as ReactElement<Props>).props.onChange({ target: { value: 'selected' } });
    runner.render();
    editor = elements(runner.value).find((element) => element.type === AbilityEditor)!;
    tree = AbilityEditor(editor.props as Parameters<typeof AbilityEditor>[0]);
    const blocked = elements(tree).find(
      (element) => element.type === Choices && element.props.label === 'Blocked abilities',
    )!;
    const abilityId = bridge.draft.value.roles[1].abilities[0].id;
    blocked.props.onChange([abilityId]);
    expect(bridge.draft.value.requiredCapabilities).toContain('phase-block.v1');
    expect(bridge.draft.value.roles[0].abilities[0].effects[0]).toEqual({
      kind: 'block',
      target: 'selected',
      abilityIds: [abilityId],
      duration: 'phase',
    });
    expect(validateScenario(bridge.draft.value).valid).toBe(true);
  });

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

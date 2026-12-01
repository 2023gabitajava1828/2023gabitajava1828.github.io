import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { HookHarness } from './hookHarness';
import { manualScenario } from '../../src/data/manual-scenario';
import { workshopScenario } from '../../src/data/workshop-scenario';
import type { ScenarioDefinition } from '../../src/domain/types';
import { validateScenario } from '../../src/domain/validation';
import { AbilityEditor, Choices, OrderEditor } from '../../src/features/catalog/BuilderControls';
import { createVotingStage, VotingPolicyEditor } from '../../src/features/catalog/VotingPolicyEditor';
import { validScenarioDraft } from '../../src/features/catalog/drafts';
import { exportScenarioPackage, parseScenarioPackage } from '../../src/features/catalog/packages';
import { Button, Field } from '../../src/ui/components';

const bridge = vi.hoisted(() => ({ draft: null as { value: ScenarioDefinition } | null, notify: vi.fn() }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/app/AppProvider', () => ({
  useApp: () => ({
    scenarios: [],
    session: { workspaceId: 'voting-builder-test' },
    saving: false,
    saveDocument: vi.fn(),
    notify: bridge.notify,
    report: vi.fn(),
  }),
}));
vi.mock('../../src/app/useDraft', () => ({
  useDraft: (_key: string, initial: () => ScenarioDefinition, valid: typeof validScenarioDraft) => {
    if (!bridge.draft) bridge.draft = { value: initial() };
    return {
      ...bridge.draft,
      ready: true,
      pending: false,
      conflict: false,
      flush: vi.fn(async () => true),
      update: (value: ScenarioDefinition) => {
        if (!valid(value)) throw new Error('INVALID_DRAFT');
        bridge.draft!.value = value;
      },
    };
  },
}));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ prefs: { language: 'en' }, t: (_fa: string, en: string) => en, n: String }),
}));
import { BuilderPage } from '../../src/features/BuilderPage';

type Props = Record<string, any>;
function elements(value: ReactNode, expand = false): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap((child) => elements(child, expand));
  if (!isValidElement<Props>(value)) return [];
  if (expand && typeof value.type === 'function' && value.type !== Field && value.type !== Button) {
    return [value, ...elements((value.type as (props: Props) => ReactNode)(value.props), true)];
  }
  return [value, ...elements(value.props.children, expand)];
}
function text(value: ReactNode): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(text).join(' ');
  return isValidElement<Props>(value) ? text(value.props.children) : '';
}
const mounted: HookHarness<ReactNode>[] = [];
function mount(source: ScenarioDefinition = manualScenario) {
  bridge.draft = { value: structuredClone(source) };
  const runner = new HookHarness<ReactNode>(() => {
    const editor = BuilderPage({ navigate: vi.fn() });
    return (editor.type as (props: Props) => ReactNode)(editor.props);
  });
  mounted.push(runner);
  runner.render();
  return runner;
}
function editorTree(runner: HookHarness<ReactNode>, phaseId = 'day') {
  runner.render();
  const editor = elements(runner.value).find(
    (entry) => entry.type === VotingPolicyEditor && entry.props.phaseId === phaseId,
  )!;
  return VotingPolicyEditor(editor.props as Parameters<typeof VotingPolicyEditor>[0]);
}
function phaseCard(runner: HookHarness<ReactNode>, phaseId: string) {
  runner.render();
  return elements(runner.value).find((node) => {
    if (node.type !== 'details') return false;
    const children = Array.isArray(node.props.children) ? node.props.children : [node.props.children];
    return children.some(
      (child) =>
        isValidElement<Props>(child) && child.type === VotingPolicyEditor && child.props.phaseId === phaseId,
    );
  })!;
}
function mixedImportedScenario(): ScenarioDefinition {
  return {
    ...structuredClone(workshopScenario),
    requiredCapabilities: [...workshopScenario.requiredCapabilities, 'phase-voting.v1'],
    phases: workshopScenario.phases.map((phase) =>
      phase.id === 'night'
        ? { ...phase, resolution: 'manual', voting: { version: 1, stages: [createVotingStage('decision')] } }
        : phase,
    ),
  };
}
function field(tree: ReactNode, label: string) {
  const entry = elements(tree, true).find((node) => node.type === Field && node.props.label === label);
  if (!entry) throw new Error(`Field missing: ${label}`);
  return elements(entry.props.children).find((node) => node.type === 'input' || node.type === 'select')!;
}
function check(tree: ReactNode, label: string) {
  const entry = elements(tree, true).find(
    (node) => node.type === 'label' && text(node.props.children).trim() === label,
  );
  if (!entry) throw new Error(`Checkbox missing: ${label}`);
  return elements(entry.props.children).find((node) => node.type === 'input')!;
}
function button(tree: ReactNode, label: string) {
  const entry = elements(tree, true).find(
    (node) => node.type === Button && text(node.props.children) === label,
  );
  if (!entry) throw new Error(`Button missing: ${label}`);
  return entry;
}
function stageTree(runner: HookHarness<ReactNode>, index = 0, phaseId = 'day') {
  return elements(editorTree(runner, phaseId), true).filter((node) => node.type === 'details')[index];
}
function selectorTree(tree: ReactNode, kind: 'Voters' | 'Candidates') {
  return elements(tree, true).find(
    (node) =>
      node.type === 'fieldset' &&
      elements(node.props.children).some((child) => child.type === 'legend' && child.props.children === kind),
  )!;
}
function setField(runner: HookHarness<ReactNode>, label: string, value: string | number, stage = 0) {
  field(stageTree(runner, stage), label).props.onChange({ target: { value: String(value) } });
}
function enable(runner: HookHarness<ReactNode>, enabled = true, phaseId = 'day') {
  check(editorTree(runner, phaseId), 'Enable versioned voting').props.onChange({
    target: { checked: enabled },
  });
  runner.render();
}
const current = () => bridge.draft!.value;
const stage = (index = 0) => current().phases.find((phase) => phase.id === 'day')!.voting!.stages[index];

beforeEach(() => {
  bridge.draft = null;
  bridge.notify.mockClear();
});
afterEach(() => mounted.splice(0).forEach((runner) => runner.unmount()));

describe('versioned voting policy builder', () => {
  it('only declares voting after an explicit edit and sets a separate manual-resolution phase', () => {
    const runner = mount();
    expect(current()).toEqual(manualScenario);
    expect(elements(runner.value).filter((entry) => entry.type === VotingPolicyEditor)).toHaveLength(2);
    expect(check(editorTree(runner), 'Enable versioned voting').props.checked).toBe(false);
    expect(current().requiredCapabilities).not.toContain('phase-voting.v1');
    enable(runner);
    expect(current().requiredCapabilities).toEqual(['phase-voting.v1']);
    expect(current().phases[0].resolution).toBe('manual');
    expect(current().phases[0].voting?.version).toBe(1);
    expect(current().execution).toBe('manual');
    expect(current().roles).toEqual(manualScenario.roles);
    expect(text(editorTree(runner))).toContain('The defaults are editable choices for your table');
    expect(text(editorTree(runner))).toContain('The current mode keeps all outcomes manual');
    expect(text(runner.value)).toContain('Versioned voting policy');
    expect(validateScenario(current()).valid).toBe(true);
  });

  it('exports all authored v1 fields from the form and imports them without loss', () => {
    const runner = mount();
    enable(runner);
    setField(runner, 'Voting stage ID', 'nomination');
    setField(runner, 'Ballot visibility', 'public');
    setField(runner, 'Public title for this stage', 'custom');
    setField(runner, 'Visible ballot title · Persian', 'رای نامزدی');
    setField(runner, 'Visible ballot title · English', 'Nomination ballot');

    let voters = selectorTree(stageTree(runner), 'Voters');
    check(voters, 'Eliminated').props.onChange({ target: { checked: true } });
    voters = selectorTree(stageTree(runner), 'Voters');
    check(voters, 'Require the right to vote').props.onChange({ target: { checked: false } });
    voters = selectorTree(stageTree(runner), 'Voters');
    check(voters, 'Any team').props.onChange({ target: { checked: false } });
    expect(stage().voters.teamIds).toEqual([]);
    expect(validateScenario(current()).valid).toBe(false);
    voters = selectorTree(stageTree(runner), 'Voters');
    expect(
      elements(voters, true).some(
        (node) => node.props.role === 'alert' && text(node).includes('Select at least one item'),
      ),
    ).toBe(true);
    check(voters, 'Town').props.onChange({ target: { checked: true } });
    voters = selectorTree(stageTree(runner), 'Voters');
    check(voters, 'Any role').props.onChange({ target: { checked: false } });
    voters = selectorTree(stageTree(runner), 'Voters');
    check(voters, 'Citizen').props.onChange({ target: { checked: true } });
    let candidates = selectorTree(stageTree(runner), 'Candidates');
    check(candidates, 'Any team').props.onChange({ target: { checked: false } });
    candidates = selectorTree(stageTree(runner), 'Candidates');
    check(candidates, 'Mafia').props.onChange({ target: { checked: true } });
    candidates = selectorTree(stageTree(runner), 'Candidates');
    check(candidates, 'Any role').props.onChange({ target: { checked: false } });
    candidates = selectorTree(stageTree(runner), 'Candidates');
    check(candidates, 'Mafia member').props.onChange({ target: { checked: true } });

    for (const [label, value] of [
      ['Eligibility moment', 'closing'],
      ['Ballot completeness', 'recorded-only'],
      ['Minimum recorded ballots', 2],
      ['Threshold population', 'cast-ballots'],
      ['Minimum votes per candidate', 2],
      ['Threshold numerator', 2],
      ['Threshold denominator', 3],
      ['Threshold comparison', 'gt'],
      ['Selection among qualified candidates', 'all-qualified'],
      ['Top-count tie', 'select-all'],
      ['Maximum rounds in this stage', 20],
      ['Tie after the last round', 'select-all'],
    ] as const)
      setField(runner, label, value);
    check(stageTree(runner), 'Allow self voting').props.onChange({ target: { checked: true } });
    check(stageTree(runner), 'Allow abstention').props.onChange({ target: { checked: false } });
    button(editorTree(runner), 'Add voting stage').props.onClick();
    setField(runner, 'Voting stage ID', 'final', 1);
    setField(runner, 'Candidate source', 'previous-selected', 1);
    setField(runner, 'Threshold population', 'non-abstaining', 1);
    setField(runner, 'Top-count tie', 'no-selection', 1);
    setField(runner, 'Final selection effect', 'eliminate-selected', 1);

    expect(stage()).toEqual({
      id: 'nomination',
      publicLabel: { fa: 'رای نامزدی', en: 'Nomination ballot' },
      voters: {
        statuses: ['alive', 'eliminated'],
        teamIds: ['citizens'],
        roleIds: ['citizen'],
        requireRight: false,
      },
      candidates: { statuses: ['alive'], teamIds: ['mafia'], roleIds: ['mafia'], requireRight: true },
      eligibilityMoment: 'closing',
      selfVote: true,
      abstention: false,
      completeness: 'recorded-only',
      minimumBallots: 2,
      denominator: 'cast-ballots',
      threshold: { minimumVotes: 2, numerator: 2, denominator: 3, comparison: 'gt' },
      selection: 'all-qualified',
      tie: 'select-all',
      maxRounds: 20,
      exhaustedTie: 'select-all',
      candidateSource: 'explicit',
      resultEffect: 'none',
      visibility: 'public',
    });
    expect(stage(1)).toMatchObject({
      candidateSource: 'previous-selected',
      denominator: 'non-abstaining',
      tie: 'no-selection',
      resultEffect: 'eliminate-selected',
      publicLabel: null,
      visibility: 'moderator',
    });
    expect(validateScenario(current()).valid).toBe(true);
    expect(parseScenarioPackage(exportScenarioPackage([current()]))).toEqual([current()]);
    expect(
      current().requiredCapabilities.filter((capability) => capability === 'phase-voting.v1'),
    ).toHaveLength(1);
  });

  it('preserves restored data on render and removes the optional field when disabled', () => {
    const first = mount();
    enable(first);
    const restored = {
      ...structuredClone(current()),
      requiredCapabilities: ['phase-protection.v1', 'phase-block.v1'],
    };
    const runner = mount(restored);
    expect(current()).toEqual(restored);
    setField(runner, 'Minimum recorded ballots', 0);
    expect(current().requiredCapabilities).toEqual([
      'phase-protection.v1',
      'phase-block.v1',
      'phase-voting.v1',
    ]);
    enable(runner, true, 'night');
    enable(runner, false);
    expect(Object.hasOwn(current().phases[0], 'voting')).toBe(false);
    expect(current().requiredCapabilities).toContain('phase-voting.v1');
    enable(runner, false, 'night');
    expect(current().phases.every((phase) => !Object.hasOwn(phase, 'voting'))).toBe(true);
    expect(current().requiredCapabilities).toEqual(['phase-protection.v1', 'phase-block.v1']);
    expect(JSON.parse(JSON.stringify(current()))).toEqual(current());
    expect(validateScenario(current()).valid).toBe(true);
  });

  it('restores all filters and a hidden public title to explicit null values', () => {
    const runner = mount();
    enable(runner);
    check(selectorTree(stageTree(runner), 'Voters'), 'Any team').props.onChange({
      target: { checked: false },
    });
    check(selectorTree(stageTree(runner), 'Voters'), 'Town').props.onChange({ target: { checked: true } });
    check(selectorTree(stageTree(runner), 'Voters'), 'Any team').props.onChange({
      target: { checked: true },
    });
    check(selectorTree(stageTree(runner), 'Candidates'), 'Any role').props.onChange({
      target: { checked: false },
    });
    check(selectorTree(stageTree(runner), 'Candidates'), 'Citizen').props.onChange({
      target: { checked: true },
    });
    check(selectorTree(stageTree(runner), 'Candidates'), 'Any role').props.onChange({
      target: { checked: true },
    });
    setField(runner, 'Public title for this stage', 'custom');
    setField(runner, 'Visible ballot title · English', 'My title');
    setField(runner, 'Public title for this stage', 'hidden');
    expect(stage().voters.teamIds).toBeNull();
    expect(stage().candidates.roleIds).toBeNull();
    expect(stage().publicLabel).toBeNull();
    expect(
      elements(stageTree(runner), true).some(
        (node) => node.type === Field && node.props.label === 'Visible ballot title · English',
      ),
    ).toBe(false);
    expect(parseScenarioPackage(exportScenarioPackage([current()]))).toEqual([current()]);
  });

  it('requires a separate action phase and preserves abilities and action orders', () => {
    const runner = mount(workshopScenario);
    const before = structuredClone(current());
    const blocked = check(editorTree(runner, 'night'), 'Enable versioned voting');
    expect(blocked.props.disabled).toBe(true);
    expect(text(editorTree(runner, 'night'))).toContain('Voting needs a separate phase');
    blocked.props.onChange({ target: { checked: true } });
    expect(current()).toEqual(before);
    enable(runner);
    const afterEnable = structuredClone(current());
    const ability = elements(runner.value).find((node) => node.type === AbilityEditor)!;
    const abilityTree = AbilityEditor(ability.props as Parameters<typeof AbilityEditor>[0]);
    elements(abilityTree)
      .find((node) => node.type === Choices && node.props.label === 'Allowed phases')!
      .props.onChange(['day', 'night']);
    expect(current()).toEqual(afterEnable);
    expect(bridge.notify).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.stringContaining('Abilities need a separate phase'),
      'warn',
    );
    const dayCard = phaseCard(runner, 'day');
    elements(dayCard)
      .find((node) => node.type === OrderEditor && node.props.label === 'Ability collection order')!
      .props.onChange(['mafia-kill']);
    expect(current()).toEqual(afterEnable);
    const resolution = field(dayCard, 'Resolution method for this phase');
    expect(resolution.props.disabled).toBe(true);
    resolution.props.onChange({ target: { value: 'sequential' } });
    expect(current()).toEqual(afterEnable);
    expect(current().roles).toEqual(before.roles);
    expect(current().phases.find((phase) => phase.id === 'night')).toEqual(
      before.phases.find((phase) => phase.id === 'night'),
    );
    elements(runner.value)
      .find((node) => node.type === Button && node.props.children === 'Add ability')!
      .props.onClick();
    expect(current().roles[0].abilities.at(-1)!.phaseIds).toEqual(['night']);
    expect(current().roles[0].abilities[0]).toEqual(before.roles[0].abilities[0]);
  });

  it('allows reducing existing action orders without removing an imported voting policy', () => {
    const source = mixedImportedScenario();
    expect(validateScenario(source).valid).toBe(true);
    const runner = mount(source);
    for (const [label, property] of [
      ['Ability collection order', 'collectionOrder'],
      ['Ability effect order', 'effectOrder'],
    ] as const) {
      const order = () =>
        elements(phaseCard(runner, 'night')).find(
          (node) => node.type === OrderEditor && node.props.label === label,
        )!;
      order().props.onChange(['observe-team']);
      expect(current().phases[1][property]).toEqual(['observe-team']);
      order().props.onChange(['observe-team', 'mafia-kill']);
      expect(current().phases[1][property]).toEqual(['observe-team']);
      order().props.onChange([]);
      expect(current().phases[1][property]).toEqual([]);
    }
    expect(current().phases[1].voting).toEqual(source.phases[1].voting);
    expect(current().roles).toEqual(source.roles);
    expect(current().requiredCapabilities).toEqual(source.requiredCapabilities);
  });

  it('allows moving one retained conflicting ability while another still needs repair', () => {
    const base = mixedImportedScenario();
    const source: ScenarioDefinition = {
      ...base,
      roles: base.roles.map((role, index) =>
        index === 0
          ? { ...role, abilities: [...role.abilities, { ...role.abilities[0], id: 'second-kill' }] }
          : role,
      ),
      phases: base.phases.map((phase) =>
        phase.id === 'night'
          ? {
              ...phase,
              collectionOrder: [...phase.collectionOrder, 'second-kill'],
              effectOrder: [...phase.effectOrder, 'second-kill'],
            }
          : phase,
      ),
    };
    expect(validateScenario(source).valid).toBe(true);
    const runner = mount(source);
    const abilityPhases = () => {
      runner.render();
      const editor = elements(runner.value).find(
        (node) => node.type === AbilityEditor && node.props.value.id === 'mafia-kill',
      )!;
      return elements(AbilityEditor(editor.props as Parameters<typeof AbilityEditor>[0])).find(
        (node) => node.type === Choices && node.props.label === 'Allowed phases',
      )!;
    };
    abilityPhases().props.onChange(['day']);
    expect(current().roles[0].abilities[0].phaseIds).toEqual(['day']);
    expect(current().roles[0].abilities[1].phaseIds).toEqual(['night']);
    expect(text(editorTree(runner, 'night'))).toContain('Voting needs a separate phase');
    abilityPhases().props.onChange(['day', 'night']);
    expect(current().roles[0].abilities[0].phaseIds).toEqual(['day']);
    expect(current().phases[1].voting).toEqual(source.phases[1].voting);
    expect(current().requiredCapabilities).toEqual(source.requiredCapabilities);
  });

  it('keeps authored stage semantics when moving or removing stages and explains invalid order', () => {
    const runner = mount();
    enable(runner);
    setField(runner, 'Voting stage ID', 'first');
    button(editorTree(runner), 'Add voting stage').props.onClick();
    setField(runner, 'Voting stage ID', 'last', 1);
    setField(runner, 'Candidate source', 'previous-selected', 1);
    setField(runner, 'Final selection effect', 'eliminate-selected', 1);
    const authored = structuredClone(current().phases[0].voting!.stages);
    button(stageTree(runner, 1), 'Move stage up').props.onClick();
    expect(current().phases[0].voting!.stages).toEqual([authored[1], authored[0]]);
    expect(validateScenario(current()).issues.some((issue) => issue.code === 'VOTE_STAGE_POLICY')).toBe(true);
    expect(
      elements(stageTree(runner), true).some(
        (node) => node.props.role === 'alert' && text(node).includes('first stage must use explicit'),
      ),
    ).toBe(true);
    expect(
      elements(stageTree(runner), true).some(
        (node) =>
          node.props.role === 'alert' && text(node).includes('Elimination is allowed only in the final'),
      ),
    ).toBe(true);
    button(stageTree(runner), 'Move stage down').props.onClick();
    expect(current().phases[0].voting!.stages).toEqual(authored);
    expect(validateScenario(current()).valid).toBe(true);
    button(stageTree(runner), 'Remove voting stage').props.onClick();
    expect(current().phases[0].voting!.stages).toEqual([authored[1]]);
    expect(validateScenario(current()).valid).toBe(false);
    setField(runner, 'Candidate source', 'explicit');
    expect(validateScenario(current()).valid).toBe(true);
  });

  it('shows concrete schema errors for empty selectors, invalid integers and duplicate stages', () => {
    const runner = mount();
    enable(runner);
    const voters = selectorTree(stageTree(runner), 'Voters');
    check(voters, 'Alive').props.onChange({ target: { checked: false } });
    expect(validateScenario(current()).valid).toBe(false);
    expect(
      elements(stageTree(runner), true).some(
        (node) => node.props.role === 'alert' && text(node) === 'Select at least one status.',
      ),
    ).toBe(true);
    check(selectorTree(stageTree(runner), 'Voters'), 'Inactive').props.onChange({
      target: { checked: true },
    });
    for (const [label, invalid, valid] of [
      ['Maximum rounds in this stage', 21, 20],
      ['Threshold denominator', 0, 1],
      ['Minimum recorded ballots', 0.5, 0],
    ] as const) {
      setField(runner, label, invalid);
      expect(validateScenario(current()).valid).toBe(false);
      expect(field(stageTree(runner), label).props['aria-invalid']).toBe(true);
      expect(
        elements(stageTree(runner), true).some(
          (node) => node.props.role === 'alert' && text(node).includes('Enter an integer'),
        ),
      ).toBe(true);
      setField(runner, label, valid);
      expect(field(stageTree(runner), label).props['aria-invalid']).toBeUndefined();
    }
    setField(runner, 'Voting stage ID', 'same');
    button(editorTree(runner), 'Add voting stage').props.onClick();
    setField(runner, 'Voting stage ID', 'same', 1);
    expect(validateScenario(current()).issues.some((issue) => issue.code === 'DUPLICATE_ID')).toBe(true);
    expect(field(stageTree(runner, 1), 'Voting stage ID').props['aria-invalid']).toBe(true);
    expect(text(stageTree(runner, 1))).toContain('Each stage ID must be nonempty and unique');
    setField(runner, 'Voting stage ID', 'different', 1);
    expect(field(stageTree(runner, 1), 'Voting stage ID').props['aria-invalid']).toBeUndefined();
    expect(validateScenario(current()).valid).toBe(true);
    setField(runner, 'Voting stage ID', 'unfinished ID', 1);
    expect(field(stageTree(runner, 1), 'Voting stage ID').props['aria-invalid']).toBe(true);
    expect(text(stageTree(runner, 1))).toContain('using the permitted letters and symbols');
    expect(validateScenario(current()).valid).toBe(false);
  });

  it('bounds stage controls and restricts first candidates and elimination without rewriting values', () => {
    const runner = mount();
    enable(runner);
    expect(button(editorTree(runner), 'Remove voting stage').props.disabled).toBe(true);
    for (let count = 1; count < 10; count++) button(editorTree(runner), 'Add voting stage').props.onClick();
    expect(current().phases[0].voting!.stages).toHaveLength(10);
    expect(button(editorTree(runner), 'Add voting stage').props.disabled).toBe(true);
    expect(button(stageTree(runner, 8), 'Move stage up').props['aria-label']).toBe('Move stage up 9');
    expect(button(stageTree(runner, 8), 'Move stage down').props['aria-label']).toBe('Move stage down 9');
    expect(button(stageTree(runner, 8), 'Remove voting stage').props['aria-label']).toBe(
      'Remove voting stage 9',
    );
    expect(
      elements(field(stageTree(runner), 'Candidate source')).find(
        (node) => node.type === 'option' && node.props.value === 'previous-selected',
      )!.props.disabled,
    ).toBe(true);
    expect(
      elements(field(stageTree(runner), 'Final selection effect')).find(
        (node) => node.type === 'option' && node.props.value === 'eliminate-selected',
      )!.props.disabled,
    ).toBe(true);
    expect(
      elements(field(stageTree(runner, 9), 'Final selection effect')).find(
        (node) => node.type === 'option' && node.props.value === 'eliminate-selected',
      )!.props.disabled,
    ).toBe(false);
    expect(validateScenario(current()).valid).toBe(true);
  });
});

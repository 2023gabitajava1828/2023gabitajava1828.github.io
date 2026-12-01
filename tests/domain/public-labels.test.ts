import { describe, expect, it } from 'vitest';
import { projectPublicGame, validateScenario } from '../../src/domain';
import { started } from './fixtures';
import type { PhaseDefinition } from '../../src/domain';

describe('public phase labels', () => {
  it.each([
    ['intro', 'Introduction'],
    ['day', 'Day'],
    ['night', 'Night'],
    ['vote', 'Voting'],
    ['custom', 'Special phase'],
  ] as const)(
    'uses only the generic %s kind when an internal phase name is confidential',
    (kind, expected) => {
      const state = started();
      const privateScenario = {
        ...state.scenario,
        phases: state.scenario.phases.map((phase) => ({
          ...phase,
          kind,
          name: { fa: 'دستور محرمانه', en: 'SECRET_INTERNAL_PHASE_INSTRUCTION' },
        })),
      };
      const projected = projectPublicGame({ ...state, scenario: privateScenario });
      expect(projected.phaseName?.en).toBe(expected);
      expect(JSON.stringify(projected)).not.toContain('SECRET_INTERNAL_PHASE_INSTRUCTION');
      expect(privateScenario.phases[0]).not.toHaveProperty('publicLabel');
    },
  );

  it.each([
    [null, null],
    [
      { fa: 'عنوان عمومی', en: 'Public label' },
      { fa: 'عنوان عمومی', en: 'Public label' },
    ],
  ] as const)('honors an explicit public label or explicit suppression', (publicLabel, expected) => {
    const state = started();
    const phases: readonly PhaseDefinition[] = state.scenario.phases.map((phase) => ({
      ...phase,
      name: { fa: 'دستور محرمانه', en: 'SECRET_INTERNAL_PHASE' },
      publicLabel,
    }));
    const scenario = { ...state.scenario, phases };
    expect(validateScenario(scenario).valid).toBe(true);
    expect(projectPublicGame({ ...state, scenario }).phaseName).toEqual(expected);
    expect(JSON.stringify(projectPublicGame({ ...state, scenario }))).not.toContain('SECRET_INTERNAL_PHASE');
  });
});

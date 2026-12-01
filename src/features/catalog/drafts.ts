import { checkScenario } from '../../domain/generated/validators.js';
import { validateJsonSafety } from '../../domain/safety';
import type { ScenarioDefinition } from '../../domain/types';

/** Draft recovery checks types, enums and bounds, while allowing temporarily
 * incomplete form values. The ORIGINAL data is restored; placeholders below
 * are only a shape-check view and are never saved or used as published rules.
 * Publication still requires validateScenario on the unmodified definition. */
export function validScenarioDraft(input: unknown): input is ScenarioDefinition {
  if (!validateJsonSafety(input, 1024 * 1024).valid) return false;
  const relaxed = (value: unknown, path: string[]): unknown => {
    const key = path.at(-1);
    const votingStage =
      path[0] === 'phases' &&
      /^\d+$/.test(path[1] ?? '') &&
      path[2] === 'voting' &&
      path[3] === 'stages' &&
      /^\d+$/.test(path[4] ?? '');
    if (typeof value === 'number') {
      if (
        path.length === 4 &&
        path[0] === 'phases' &&
        /^\d+$/.test(path[1] ?? '') &&
        path[2] === 'voting' &&
        key === 'version'
      )
        return value;
      if (votingStage && path.length === 6 && key === 'maxRounds')
        return Math.max(1, Math.min(20, Math.round(value)));
      return key === 'schemaVersion' ? value : Math.max(1, Math.min(10000, Math.round(value)));
    }
    if (typeof value === 'string') {
      if (votingStage && path.length === 6 && key === 'id' && value.length <= 128) return 'draft-stage';
      if (key === 'version') return 'draft';
      if (key === 'title') return 'Draft source';
      if (key === 'url') return 'https://example.invalid/';
      if (key === 'accessedAt') return '2026-01-01T00:00:00.000Z';
      return value;
    }
    if (Array.isArray(value)) {
      if (
        !value.length &&
        votingStage &&
        path.length === 7 &&
        (path[5] === 'voters' || path[5] === 'candidates') &&
        (key === 'teamIds' || key === 'roleIds')
      )
        return ['draft-filter'];
      if (!value.length && key === 'roles' && path.includes('presets'))
        return [{ roleId: 'draft-role', count: 1 }];
      if (!value.length && key === 'winnerTeamIds') return ['draft-team'];
      if (!value.length && key === 'phaseIds') return ['draft-phase'];
      if (!value.length && key === 'statuses') return ['alive'];
      return value.map((child, i) => relaxed(child, [...path, String(i)]));
    }
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, relaxed(v, [...path, k])]));
    return value;
  };
  return checkScenario(relaxed(input, []));
}

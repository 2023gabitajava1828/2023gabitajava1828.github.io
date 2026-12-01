import { describe, expect, it, vi } from 'vitest';
import { DraftQueue, type DraftPersistence } from '../../src/app/draftQueue';
import { manualScenario } from '../../src/data/manual-scenario';
import type { ScenarioDefinition, VotingStageV1 } from '../../src/domain/types';
import { validateScenario } from '../../src/domain/validation';
import { changeVotingPolicy, createVotingStage } from '../../src/features/catalog/VotingPolicyEditor';
import { validScenarioDraft } from '../../src/features/catalog/drafts';
import { exportScenarioPackage, parseScenarioPackage } from '../../src/features/catalog/packages';

function source(): ScenarioDefinition {
  return changeVotingPolicy(manualScenario, 'day', { version: 1, stages: [createVotingStage('decision')] });
}
function withStage(change: Partial<VotingStageV1>): ScenarioDefinition {
  const value = source();
  return {
    ...value,
    phases: value.phases.map((phase) =>
      phase.id === 'day'
        ? { ...phase, voting: { version: 1, stages: [{ ...phase.voting!.stages[0], ...change }] } }
        : phase,
    ),
  };
}
const eligibility = { statuses: ['alive'], teamIds: null, roleIds: null, requireRight: true } as const;
const incomplete: { name: string; change: Partial<VotingStageV1> }[] = [
  { name: 'empty voter team filter', change: { voters: { ...eligibility, teamIds: [] } } },
  { name: 'empty candidate role filter', change: { candidates: { ...eligibility, roleIds: [] } } },
  { name: 'empty eligible statuses', change: { voters: { ...eligibility, statuses: [] } } },
  { name: 'blank stage ID', change: { id: '' } },
  { name: 'stage ID during replacement', change: { id: 'نام رای / pending' } },
  { name: 'round limit above20', change: { maxRounds: 21 } },
  { name: 'round limit below1', change: { maxRounds: 0 } },
  { name: 'fractional ballot minimum', change: { minimumBallots: 0.5 } },
  {
    name: 'zero threshold denominator',
    change: { threshold: { minimumVotes: 1, numerator: 1, denominator: 0, comparison: 'gte' } },
  },
  {
    name: 'negative threshold numerator',
    change: { threshold: { minimumVotes: 1, numerator: -1, denominator: 2, comparison: 'gte' } },
  },
];

describe('persisted voting form drafts', () => {
  it.each(incomplete)('persists, reloads and repairs $name without a queue conflict', async ({ change }) => {
    const edited = withStage(change);
    const original = structuredClone(edited);
    expect(validScenarioDraft(edited)).toBe(true);
    expect(edited).toEqual(original);
    expect(validateScenario(edited).valid).toBe(false);
    expect(() => exportScenarioPackage([edited])).toThrow('INVALID_SCENARIO');
    expect(() => parseScenarioPackage(JSON.stringify(edited))).toThrow('INVALID_SCENARIO');

    const model: { document: { value: ScenarioDefinition; revision: number } | null } = { document: null };
    const persistence: DraftPersistence<ScenarioDefinition> = {
      read: async () => structuredClone(model.document),
      write: async (value, expectedRevision) => {
        expect(expectedRevision).toBe(model.document?.revision ?? null);
        const revision = (model.document?.revision ?? 0) + 1;
        model.document = { value: structuredClone(value), revision };
        return { revision };
      },
    };
    const onError = vi.fn();
    const queue = () =>
      new DraftQueue({
        initial: source(),
        valid: validScenarioDraft,
        persistence,
        onChange: () => {},
        onError,
      });
    const first = queue();
    await first.load();
    expect(first.update(edited)).toBe(true);
    expect(first.snapshot.conflict).toBe(false);
    expect(first.snapshot.value).toEqual(original);
    expect(await first.flush()).toBe(true);
    expect(model.document).toEqual({ value: original, revision: 1 });
    first.dispose();

    const restored = queue();
    await restored.load();
    expect(restored.snapshot).toMatchObject({ value: original, ready: true, conflict: false });
    const repaired = source();
    expect(restored.update(repaired)).toBe(true);
    expect(await restored.flush()).toBe(true);
    expect(model.document).toEqual({ value: repaired, revision: 2 });
    expect(parseScenarioPackage(exportScenarioPackage([restored.snapshot.value]))).toEqual([repaired]);
    expect(onError).not.toHaveBeenCalled();
    restored.dispose();
  });

  it('keeps voting draft data bounded and rejects unknown versions, fields and values', () => {
    const valid = source();
    const policy = valid.phases[0].voting!;
    const variants: unknown[] = [
      withStage({ id: 'x'.repeat(129) }),
      withStage({ maxRounds: Number.POSITIVE_INFINITY }),
      withStage({
        voters: { ...eligibility, teamIds: Array.from({ length: 1001 }, (_, index) => `team${index}`) },
      }),
      {
        ...valid,
        phases: [
          {
            ...valid.phases[0],
            voting: {
              ...policy,
              stages: Array.from({ length: 11 }, (_, index) => createVotingStage(`stage${index}`)),
            },
          },
          valid.phases[1],
        ],
      },
      { ...valid, phases: [{ ...valid.phases[0], voting: { ...policy, version: 2 } }, valid.phases[1]] },
      { ...valid, phases: [{ ...valid.phases[0], voting: { ...policy, version: 0 } }, valid.phases[1]] },
      { ...valid, phases: [{ ...valid.phases[0], voting: { ...policy, version: 1.4 } }, valid.phases[1]] },
      {
        ...valid,
        phases: [
          {
            ...valid.phases[0],
            voting: { ...policy, stages: [{ ...policy.stages[0], visibility: 'broadcast' }] },
          },
          valid.phases[1],
        ],
      },
      {
        ...valid,
        phases: [
          { ...valid.phases[0], voting: { ...policy, stages: [{ ...policy.stages[0], selfVote: 'yes' }] } },
          valid.phases[1],
        ],
      },
      {
        ...valid,
        phases: [
          { ...valid.phases[0], voting: { ...policy, stages: [{ ...policy.stages[0], script: 'run()' }] } },
          valid.phases[1],
        ],
      },
      { ...valid, description: { fa: '', en: 'x'.repeat(1024 * 1024) } },
      JSON.parse(
        JSON.stringify(valid)
          .replace('"decision"', '"__proto__"')
          .replace('"visibility":"moderator"', '"__proto__":{"polluted":true},"visibility":"moderator"'),
      ),
    ];
    for (const variant of variants) expect(validScenarioDraft(variant)).toBe(false);
  });
});

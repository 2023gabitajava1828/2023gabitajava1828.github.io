import { describe, it, expect } from 'vitest';
import { manualScenario } from '../../src/data/manual-scenario';
import { workshopScenario } from '../../src/data/workshop-scenario';
import { validateScenario } from '../../src/domain/validation';
import {
  parseScenarioPackage,
  exportScenarioPackage,
  classifyImport,
  scenarioDiff,
  structuralNotes,
  phaseSupport,
  PACKAGE_MAX_SCENARIOS,
} from '../../src/features/catalog/packages';
import { validScenarioDraft } from '../../src/features/catalog/drafts';

const copy = () => structuredClone(manualScenario);
describe('bounded scenario package boundary', () => {
  it('roundtrips multiple exact versions without changing the original', () => {
    const a = copy(),
      b = { ...copy(), version: '2.0.0' };
    const before = JSON.stringify(a);
    expect(parseScenarioPackage(exportScenarioPackage([a, b]))).toEqual([a, b]);
    expect(JSON.stringify(a)).toBe(before);
  });
  it('rejects the entire package when a later entry is invalid', () => {
    expect(() =>
      parseScenarioPackage(
        JSON.stringify({
          format: 'mafia-scenarios',
          version: 1,
          scenarios: [copy(), { ...copy(), id: 'broken', initialPhaseId: 'missing' }],
        }),
      ),
    ).toThrow('INVALID_SCENARIO');
  });
  it('refuses duplicate versions inside a package and distinguishes existing conflicts', () => {
    const a = copy();
    expect(() =>
      parseScenarioPackage(JSON.stringify({ format: 'mafia-scenarios', version: 1, scenarios: [a, a] })),
    ).toThrow('DUPLICATE_PACKAGE_VERSION');
    expect(classifyImport(a, [copy()])).toBe('duplicate');
    expect(classifyImport({ ...a, description: { fa: 'تغییر', en: 'changed' } }, [copy()])).toBe('conflict');
    expect(classifyImport({ ...a, version: '2.0.0' }, [copy()])).toBe('new');
  });
  it('rejects executable extensions, unsafe keys, unknown package versions and oversized counts', () => {
    expect(() =>
      parseScenarioPackage(JSON.stringify({ ...copy(), official: true, tested: true, script: 'alert(1)' })),
    ).toThrow('INVALID_SCENARIO');
    expect(() => parseScenarioPackage('{"__proto__":{"admin":true}}')).toThrow('UNSAFE_KEY');
    expect(() =>
      parseScenarioPackage(JSON.stringify({ format: 'mafia-scenarios', version: 2, scenarios: [copy()] })),
    ).toThrow('UNSUPPORTED_PACKAGE');
    expect(() =>
      parseScenarioPackage(
        JSON.stringify({
          format: 'mafia-scenarios',
          version: 1,
          scenarios: Array.from({ length: PACKAGE_MAX_SCENARIOS + 1 }, (_, i) => ({
            ...copy(),
            version: String(i),
          })),
        }),
      ),
    ).toThrow('PACKAGE_COUNT');
  });
  it('does not promote a declared validated/automatic import into executable support', () => {
    const declared = {
      ...copy(),
      execution: 'automatic',
      provenance: { ...copy().provenance, kind: 'creator', declaredRulesStatus: 'validated' },
    };
    const [parsed] = parseScenarioPackage(JSON.stringify(declared));
    expect(validateScenario(parsed).executable).toBe(false);
  });
  it('keeps markup as inert text and refuses non-HTTP source links', () => {
    const a = { ...copy(), name: { fa: '<img src=x onerror=alert(1)>', en: '<script>alert(1)</script>' } };
    expect(parseScenarioPackage(JSON.stringify(a))[0].name).toEqual(a.name);
    expect(() =>
      parseScenarioPackage(
        JSON.stringify({
          ...copy(),
          provenance: {
            ...copy().provenance,
            sources: [{ id: 's', title: 'x', url: 'javascript:alert(1)', locator: null, accessedAt: null }],
          },
        }),
      ),
    ).toThrow('INVALID_SCENARIO');
  });
  it('reports a disconnected phase without pretending to simulate outcomes', () => {
    const s = {
      ...copy(),
      phases: [...copy().phases, { ...copy().phases[0], id: 'isolated', transitions: [] }],
    };
    expect(structuralNotes(s)).toContainEqual({ code: 'UNREACHABLE_PHASE', detail: 'isolated' });
    expect(structuralNotes(s)).toContainEqual({ code: 'MANUAL_ENDING', detail: '' });
  });
  it('diffs the actual changed definition, without mutating either version', () => {
    const a = copy(),
      b = { ...copy(), name: { fa: 'نام تازه', en: 'New title' } };
    expect(scenarioDiff(a, b).map((x) => x.path)).toEqual(['name.en', 'name.fa']);
    expect(a.name.fa).toBe('ترکیب شخصی');
    const c = { ...copy(), roles: copy().roles.map((r) => (r.id === 'mafia' ? { ...r, maxCopies: 2 } : r)) };
    expect(scenarioDiff(a, c)).toContainEqual({ path: 'roles[mafia].maxCopies', before: 'null', after: '2' });
  });
});
describe('phase support remains separate from source authority', () => {
  it('recognizes a supported sequential night without calling the manual day or whole scenario automatic', () => {
    expect(phaseSupport(workshopScenario, workshopScenario.phases[0]!).status).toBe('ruling-required');
    expect(phaseSupport(workshopScenario, workshopScenario.phases[1]!)).toEqual({
      status: 'sequential-candidate',
      reasons: [],
    });
    expect(validateScenario(workshopScenario).executable).toBe(false);
    expect(structuralNotes(workshopScenario)).toContainEqual({
      code: 'SEQUENTIAL_DEFINITION_SUPPORTED',
      detail: 'night',
    });
    expect(structuralNotes(workshopScenario).some((note) => note.code === 'EFFECTS_REQUIRE_RULING')).toBe(
      false,
    );
  });
  it('requires rulings for incomplete order, manual consumption, simultaneous or unknown mechanics', () => {
    const cases = [
      {
        ...structuredClone(workshopScenario),
        phases: workshopScenario.phases.map((p) => (p.id === 'night' ? { ...p, effectOrder: [] } : p)),
      },
      {
        ...structuredClone(workshopScenario),
        phases: workshopScenario.phases.map((p) =>
          p.id === 'night' ? { ...p, resolution: 'simultaneous' as const } : p,
        ),
      },
      { ...structuredClone(workshopScenario), requiredCapabilities: ['unknown.v1'] },
      {
        ...structuredClone(workshopScenario),
        provenance: { ...workshopScenario.provenance, unresolved: ['Order is unresolved.'] },
      },
      {
        ...structuredClone(workshopScenario),
        roles: workshopScenario.roles.map((r) => ({
          ...r,
          abilities: r.abilities.map((a) => ({ ...a, consumeOn: 'manual' as const })),
        })),
      },
    ];
    for (const s of cases) expect(phaseSupport(s, s.phases[1]!).status).toBe('ruling-required');
  });
  it('roundtrips public-label absence, suppression, explicit labels and phase-resolved predicates', () => {
    for (const phase of [
      workshopScenario.phases[1]!,
      { ...workshopScenario.phases[1]!, publicLabel: null },
      { ...workshopScenario.phases[1]!, publicLabel: { fa: 'شب', en: 'Night' } },
    ]) {
      const value = { ...structuredClone(workshopScenario), phases: [workshopScenario.phases[0]!, phase] };
      const parsed = parseScenarioPackage(exportScenarioPackage([value]))[0]!;
      expect(parsed.phases[1]).toEqual(phase);
      expect(parsed.winRules[0]!.when).toEqual(value.winRules[0]!.when);
    }
  });
});
describe('local builder draft recovery', () => {
  it('retains incomplete form values as drafts but refuses publishing them', () => {
    const d = {
      ...copy(),
      version: '',
      presets: [{ id: 'p', name: { fa: '', en: '' }, playerCount: 0, roles: [] }],
      provenance: {
        ...copy().provenance,
        sources: [{ id: 's', title: '', url: 'unfinished', locator: null, accessedAt: null }],
      },
    };
    const before = JSON.stringify(d);
    expect(validScenarioDraft(d)).toBe(true);
    expect(validateScenario(d).valid).toBe(false);
    expect(JSON.stringify(d)).toBe(before);
  });
  it('rejects malformed nested objects, unknown enums, extra properties and wrong contracts', () => {
    expect(validScenarioDraft({ ...copy(), roles: [{ id: 'x' }] })).toBe(false);
    expect(validScenarioDraft({ ...copy(), phases: [{ ...copy().phases[0], kind: 'execute-code' }] })).toBe(
      false,
    );
    expect(validScenarioDraft({ ...copy(), schemaVersion: 2 })).toBe(false);
    expect(validScenarioDraft({ ...copy(), script: 'run' })).toBe(false);
  });
});

import { boundedJson } from '../../app/utilities';
import { validateScenario } from '../../domain/validation';
import type { EngineIssue, PhaseDefinition, ScenarioDefinition } from '../../domain/types';

export const PACKAGE_MAX_BYTES = 4 * 1024 * 1024;
export const PACKAGE_MAX_SCENARIOS = 25;
export interface ScenarioPackage {
  format: 'mafia-scenarios';
  version: 1;
  scenarios: ScenarioDefinition[];
}
export class CatalogImportError extends Error {
  constructor(
    public readonly code: string,
    public readonly issues: readonly EngineIssue[] = [],
  ) {
    super(code);
    this.name = 'CatalogImportError';
  }
}
export const scenarioKey = (s: Pick<ScenarioDefinition, 'id' | 'version'>) => `${s.id}@${s.version}`;

/** Every member is checked before the caller is allowed to offer any writes. */
export function parseScenarioPackage(text: string): ScenarioDefinition[] {
  let value: unknown;
  try {
    value = boundedJson(text, PACKAGE_MAX_BYTES);
  } catch (error) {
    throw new CatalogImportError(error instanceof Error ? error.message : 'INVALID_JSON');
  }
  let values: unknown[];
  if (value && typeof value === 'object' && !Array.isArray(value) && 'format' in value) {
    const pack = value as Record<string, unknown>;
    if (
      pack.format !== 'mafia-scenarios' ||
      pack.version !== 1 ||
      Object.keys(pack).some((k) => !['format', 'version', 'scenarios'].includes(k))
    )
      throw new CatalogImportError('UNSUPPORTED_PACKAGE');
    if (!Array.isArray(pack.scenarios)) throw new CatalogImportError('INVALID_PACKAGE');
    values = pack.scenarios;
  } else values = [value];
  if (!values.length || values.length > PACKAGE_MAX_SCENARIOS) throw new CatalogImportError('PACKAGE_COUNT');
  const out: ScenarioDefinition[] = [];
  const keys = new Set<string>();
  for (const value of values) {
    const result = validateScenario(value);
    if (!result.valid || !result.scenario) throw new CatalogImportError('INVALID_SCENARIO', result.issues);
    const key = scenarioKey(result.scenario);
    if (keys.has(key)) throw new CatalogImportError('DUPLICATE_PACKAGE_VERSION');
    keys.add(key);
    out.push(result.scenario);
  }
  return out;
}

function stable(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return `{${Object.keys(value)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}
export function classifyImport(
  incoming: ScenarioDefinition,
  existing: readonly ScenarioDefinition[],
): 'new' | 'duplicate' | 'conflict' {
  const prior = existing.find((s) => scenarioKey(s) === scenarioKey(incoming));
  return !prior ? 'new' : stable(prior) === stable(incoming) ? 'duplicate' : 'conflict';
}
export function exportScenarioPackage(scenarios: readonly ScenarioDefinition[]): string {
  const text = JSON.stringify({ format: 'mafia-scenarios', version: 1, scenarios }, null, 2);
  parseScenarioPackage(text); // Export cannot create a file this import path refuses.
  return text;
}
export interface ScenarioChange {
  path: string;
  before: string;
  after: string;
}
export function scenarioDiff(before: ScenarioDefinition, after: ScenarioDefinition): ScenarioChange[] {
  const changes: ScenarioChange[] = [];
  const print = (v: unknown) => (v === undefined ? '∅' : JSON.stringify(v).slice(0, 240));
  const walk = (a: unknown, b: unknown, path: string, depth: number) => {
    if (changes.length >= 200 || stable(a) === stable(b)) return;
    if (depth < 10 && Array.isArray(a) && Array.isArray(b)) {
      const identity = (items: unknown[], key: string) =>
        items.every(
          (v) => v && typeof v === 'object' && typeof (v as Record<string, unknown>)[key] === 'string',
        ) && new Set(items.map((v) => (v as Record<string, unknown>)[key])).size === items.length;
      const key = ['id', 'roleId'].find((k) => identity(a, k) && identity(b, k));
      if (key) {
        const aa = new Map(a.map((v) => [String((v as Record<string, unknown>)[key]), v])),
          bb = new Map(b.map((v) => [String((v as Record<string, unknown>)[key]), v]));
        if (stable([...aa.keys()]) !== stable([...bb.keys()]))
          changes.push({
            path: `${path}.$order`,
            before: print([...aa.keys()]),
            after: print([...bb.keys()]),
          });
        [...new Set([...aa.keys(), ...bb.keys()])].forEach((id) =>
          walk(aa.get(id), bb.get(id), `${path}[${id}]`, depth + 1),
        );
      } else if (a.some((v) => v && typeof v === 'object') || b.some((v) => v && typeof v === 'object')) {
        for (let i = 0; i < Math.max(a.length, b.length); i++) walk(a[i], b[i], `${path}[${i}]`, depth + 1);
      } else changes.push({ path, before: print(a), after: print(b) });
    } else if (
      depth < 10 &&
      a &&
      b &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      !Array.isArray(a) &&
      !Array.isArray(b)
    ) {
      const aa = a as Record<string, unknown>,
        bb = b as Record<string, unknown>;
      [...new Set([...Object.keys(aa), ...Object.keys(bb)])]
        .sort()
        .forEach((k) => walk(aa[k], bb[k], path ? `${path}.${k}` : k, depth + 1));
    } else changes.push({ path, before: print(a), after: print(b) });
  };
  walk(before, after, '', 0);
  return changes;
}
export interface StructuralNote {
  code: string;
  detail: string;
}
export interface PhaseSupport {
  status: 'sequential-candidate' | 'ruling-required';
  reasons: readonly string[];
}
/** Definition admission only. Runtime decisions, actor eligibility and budgets
 * are still checked by the resolver; this never verifies a source or a Golden Test. */
export function phaseSupport(s: ScenarioDefinition, p: PhaseDefinition): PhaseSupport {
  const validation = validateScenario(s);
  const reasons: string[] = [];
  if (!validation.valid) reasons.push('INVALID_SCENARIO');
  if (s.execution === 'manual') reasons.push('MANUAL_EXECUTION');
  if (validation.unsupportedCapabilities.length) reasons.push('UNSUPPORTED_CAPABILITY');
  if (s.provenance.unresolved.length) reasons.push('UNRESOLVED_RULES');
  if (p.resolution !== 'sequential')
    reasons.push(p.resolution === 'manual' ? 'MANUAL_PHASE' : 'SIMULTANEOUS_UNSUPPORTED');
  const abilities = s.roles.flatMap((r) => r.abilities).filter((a) => a.phaseIds.includes(p.id));
  const expected = abilities.map((a) => a.id).sort(),
    actual = [...p.effectOrder].sort();
  if (expected.length !== actual.length || expected.some((id, i) => id !== actual[i]))
    reasons.push('INCOMPLETE_EFFECT_ORDER');
  if (abilities.some((a) => a.consumeOn === 'manual' || a.effects.some((e) => e.kind === 'manual')))
    reasons.push('MANUAL_ABILITY');
  return { status: reasons.length ? 'ruling-required' : 'sequential-candidate', reasons };
}
export function supportedPhaseIds(s: ScenarioDefinition): string[] {
  return s.phases.filter((p) => phaseSupport(s, p).status === 'sequential-candidate').map((p) => p.id);
}
/** Graph inspection only. It does not execute actions or certify balance/rule truth. */
export function structuralNotes(s: ScenarioDefinition): StructuralNote[] {
  const notes: StructuralNote[] = [];
  const byId = new Map(s.phases.map((p) => [p.id, p]));
  const reached = new Set<string>();
  const queue = [s.initialPhaseId];
  while (queue.length) {
    const id = queue.shift()!;
    if (reached.has(id)) continue;
    reached.add(id);
    for (const edge of byId.get(id)?.transitions ?? []) {
      if (edge.when.op === 'literal' && !edge.when.value) continue;
      queue.push(edge.to);
    }
  }
  for (const p of s.phases) {
    if (!reached.has(p.id)) notes.push({ code: 'UNREACHABLE_PHASE', detail: p.id });
    if (!p.transitions.length) notes.push({ code: 'TERMINAL_PHASE', detail: p.id });
    const enabled = s.roles.flatMap((r) => r.abilities).filter((a) => a.phaseIds.includes(p.id));
    for (const id of [...p.collectionOrder, ...p.effectOrder])
      if (!enabled.some((a) => a.id === id))
        notes.push({ code: 'ORDER_OUTSIDE_PHASE', detail: `${p.id}: ${id}` });
  }
  if (!s.winRules.length) notes.push({ code: 'MANUAL_ENDING', detail: '' });
  for (const p of s.phases) {
    if (p.resolution === 'manual') continue;
    const support = phaseSupport(s, p);
    notes.push({
      code:
        support.status === 'sequential-candidate'
          ? 'SEQUENTIAL_DEFINITION_SUPPORTED'
          : 'PHASE_REQUIRES_RULING',
      detail: `${p.id}${support.reasons.length ? `: ${support.reasons.join(', ')}` : ''}`,
    });
  }
  if (!s.name.fa.trim() && !s.name.en.trim()) notes.push({ code: 'EMPTY_TITLE', detail: '' });
  return notes;
}
export function nextVersion(version: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return m ? `${m[1]}.${m[2]}.${Number(m[3]) + 1}` : `${version.slice(0, 60)}-draft`;
}

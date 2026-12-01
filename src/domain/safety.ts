import type { EngineIssue, ValidationResult } from './types';

export const LIMITS = Object.freeze({
  jsonDepth: 32,
  jsonNodes: 500_000,
  jsonStringUnits: 16 * 1024 * 1024,
  scenarioStringUnits: 1 * 1024 * 1024,
  predicateDepth: 16,
  predicateNodes: 2_000,
  evaluationSteps: 100_000,
  resolvedEffects: 2_000,
  historyCheckpoints: 50,
});

export function issue(
  code: string,
  path?: readonly (string | number)[],
  severity: EngineIssue['severity'] = 'error',
): EngineIssue {
  return { code, severity, messageKey: `engine.${code.toLowerCase()}`, ...(path ? { path } : {}) };
}

/** Reject executable/host objects, accessors, unsafe keys, excessive data and cycles before schema traversal. */
export function validateJsonSafety(input: unknown, stringLimit = LIMITS.jsonStringUnits): ValidationResult {
  let nodes = 0;
  let stringUnits = 0;
  const ancestors = new Set<object>();
  let failure: EngineIssue | undefined;
  const path: (string | number)[] = [];
  const fail = (code: string): void => {
    failure = issue(code, [...path]);
  };
  const visit = (value: unknown, depth: number): void => {
    if (failure) return;
    nodes += 1;
    if (depth > LIMITS.jsonDepth || nodes > LIMITS.jsonNodes) {
      fail('DATA_LIMIT');
      return;
    }
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) fail('NON_FINITE_NUMBER');
      return;
    }
    if (typeof value === 'string') {
      stringUnits += value.length;
      if (stringUnits > stringLimit) fail('DATA_LIMIT');
      return;
    }
    if (typeof value !== 'object') {
      fail('NOT_JSON_DATA');
      return;
    }
    if (ancestors.has(value)) {
      fail('CYCLIC_DATA');
      return;
    }
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) {
      fail('UNSAFE_PROTOTYPE');
      return;
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      fail('NOT_JSON_DATA');
      return;
    }
    ancestors.add(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (array && Object.keys(descriptors).length !== value.length + 1) {
      fail('SPARSE_OR_EXTENDED_ARRAY');
    }
    for (const key of Object.keys(descriptors)) {
      if (failure) break;
      if (array && key === 'length') continue;
      const arrayIndex = array && /^(0|[1-9][0-9]*)$/.test(key);
      path.push(arrayIndex ? Number(key) : key);
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        fail('UNSAFE_KEY');
        path.pop();
        break;
      }
      const descriptor = descriptors[key]!;
      if (!('value' in descriptor) || !descriptor.enumerable) {
        fail('NOT_JSON_DATA');
        path.pop();
        break;
      }
      if (array && (!arrayIndex || Number(key) >= value.length)) {
        path.pop();
        fail('SPARSE_OR_EXTENDED_ARRAY');
        break;
      }
      stringUnits += key.length;
      if (stringUnits > stringLimit) {
        fail('DATA_LIMIT');
        path.pop();
        break;
      }
      visit(descriptor.value, depth + 1);
      path.pop();
    }
    ancestors.delete(value);
  };
  try {
    visit(input, 0);
  } catch {
    failure = issue('UNREADABLE_DATA');
  }
  return failure ? { valid: false, issues: [failure] } : { valid: true, issues: [] };
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function validTimestamp(value: string): boolean {
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === value;
}

export function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const a = Object.keys(left),
    b = Object.keys(right);
  if (a.length !== b.length) return false;
  return a.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      sameJson((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
  );
}

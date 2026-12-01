import { StorageError } from './errors';
import { COLLECTIONS, type Collection } from './types';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export const LIMITS = Object.freeze({
  fileBytes: 64 * 1024 * 1024,
  depth: 32,
  nodes: 500_000,
  aggregateNodes: 4_194_304,
  stringBytes: 1024 * 1024,
  idCharacters: 128,
  recordIdCharacters: 256,
  workspaces: 64,
  documents: 10_000,
  events: 100_000,
  minIterations: 600_000,
  maxIterations: 2_000_000,
});
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);
const encoder = new TextEncoder();
export const AGGREGATE_JSON_OPTIONS = Object.freeze({ maxNodes: LIMITS.aggregateNodes });
export interface JsonSafetyOptions {
  maxStringBytes?: number;
  maxBytes?: number;
  maxNodes?: number;
}

export function byteLength(text: string): number {
  return encoder.encode(text).byteLength;
}

export function assertJson(value: unknown, options: JsonSafetyOptions = {}): asserts value is JsonValue {
  const maxStringBytes = options.maxStringBytes ?? LIMITS.stringBytes;
  const maxBytes = options.maxBytes ?? LIMITS.fileBytes;
  const maxNodes = options.maxNodes ?? LIMITS.nodes;
  let nodes = 0;
  let bytes = 0;
  const ancestors = new Set<object>();
  const addText = (text: string) => {
    if (text.length > maxStringBytes) throw new StorageError('LIMIT_EXCEEDED', { limit: 'stringBytes' });
    const size = byteLength(text);
    if (size > maxStringBytes) throw new StorageError('LIMIT_EXCEEDED', { limit: 'stringBytes' });
    bytes += size;
    if (bytes > maxBytes) throw new StorageError('LIMIT_EXCEEDED', { limit: 'fileBytes' });
  };
  const visit = (item: unknown, depth: number) => {
    if (++nodes > maxNodes) throw new StorageError('LIMIT_EXCEEDED', { limit: 'nodes' });
    if (depth > LIMITS.depth) throw new StorageError('LIMIT_EXCEEDED', { limit: 'depth' });
    if (item === null || typeof item === 'boolean') return;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) throw new StorageError('INVALID_DATA');
      return;
    }
    if (typeof item === 'string') {
      addText(item);
      return;
    }
    if (typeof item !== 'object' || ancestors.has(item)) throw new StorageError('INVALID_DATA');
    const array = Array.isArray(item);
    const prototype = Object.getPrototypeOf(item);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) {
      throw new StorageError('INVALID_DATA');
    }
    ancestors.add(item);
    const keys = Reflect.ownKeys(item);
    if (keys.some((key) => typeof key !== 'string')) throw new StorageError('INVALID_DATA');
    if (array) {
      if (item.length > LIMITS.events || keys.length !== item.length + 1) {
        throw new StorageError(item.length > LIMITS.events ? 'LIMIT_EXCEEDED' : 'INVALID_DATA', {
          limit: 'arrayLength',
        });
      }
      for (let i = 0; i < item.length; i++) {
        const descriptor = Object.getOwnPropertyDescriptor(item, String(i));
        if (!descriptor || !('value' in descriptor) || !descriptor.enumerable)
          throw new StorageError('INVALID_DATA');
        visit(descriptor.value, depth + 1);
      }
    } else {
      for (const key of keys as string[]) {
        if (forbiddenKeys.has(key)) throw new StorageError('INVALID_DATA');
        addText(key);
        const descriptor = Object.getOwnPropertyDescriptor(item, key);
        if (!descriptor || !('value' in descriptor) || !descriptor.enumerable)
          throw new StorageError('INVALID_DATA');
        visit(descriptor.value, depth + 1);
      }
    }
    ancestors.delete(item);
  };
  visit(value, 0);
}

/** Stable key order for checksums/AAD; never a JavaScript/object-path evaluator. */
export function canonicalJson(value: unknown, options?: JsonSafetyOptions): string {
  assertJson(value, options);
  const encode = (item: JsonValue): string => {
    if (item === null || typeof item !== 'object') return JSON.stringify(item);
    if (Array.isArray(item)) return `[${item.map(encode).join(',')}]`;
    return `{${Object.keys(item)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${encode(item[key])}`)
      .join(',')}}`;
  };
  const result = encode(value);
  if (
    result.length > (options?.maxBytes ?? LIMITS.fileBytes) ||
    byteLength(result) > (options?.maxBytes ?? LIMITS.fileBytes)
  ) {
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'fileBytes' });
  }
  return result;
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(canonicalJson(value)) as T;
}

export function freezeJson<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeJson(child);
    Object.freeze(value);
  }
  return value;
}

export function parseBoundedJson(text: string, options?: JsonSafetyOptions): JsonValue {
  const maxBytes = options?.maxBytes ?? LIMITS.fileBytes;
  if (text.length > maxBytes || byteLength(text) > maxBytes)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'fileBytes' });
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new StorageError('INVALID_JSON');
  }
  assertJson(value, options);
  return value;
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new StorageError('INVALID_DATA');
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new StorageError('INVALID_DATA');
  return value as Record<string, unknown>;
}

export function exactKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = [],
): void {
  const allowed = new Set([...required, ...optional]);
  if (
    required.some((key) => !Object.hasOwn(value, key)) ||
    Object.keys(value).some((key) => !allowed.has(key))
  ) {
    throw new StorageError('INVALID_DATA');
  }
}

export function id(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    [...value].length > LIMITS.idCharacters ||
    /[\u0000-\u001f\u007f]/u.test(value)
  ) {
    throw new StorageError('INVALID_DATA');
  }
}

/** Document keys may include a domain id, @version and a draft prefix. These
 * are literal IDB keys, never paths; domain entity IDs keep their smaller bound. */
export function recordKey(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    [...value].length > LIMITS.recordIdCharacters ||
    /[\u0000-\u001f\u007f]/u.test(value)
  ) {
    throw new StorageError('INVALID_DATA');
  }
}

export function integer(value: unknown, min = 0): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
    throw new StorageError('INVALID_DATA');
}

export function expectedRevision(value: unknown): asserts value is number | null {
  if (value !== null) integer(value, 1);
}

export function collection(value: unknown): asserts value is Collection {
  if (!COLLECTIONS.includes(value as Collection)) throw new StorageError('INVALID_DATA');
}

export function label(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    [...value].length > 200 ||
    /[\u0000-\u001f\u007f]/u.test(value)
  )
    throw new StorageError('INVALID_DATA');
}

export function timestamp(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.length !== 24) throw new StorageError('INVALID_DATA');
  const time = new Date(value);
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== value)
    throw new StorageError('INVALID_DATA');
}

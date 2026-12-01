import { createGame, executeCommand, evaluateWin, replayGame, resolvePhasePreview } from './index';
import { AGGREGATE_JSON_OPTIONS, assertJson, LIMITS } from '../storage/json';
import type { EngineOperation, EngineWorkerRequest, EngineWorkerResponse } from '../app/engineClient';

const operations = new Set<EngineOperation>([
  'createGame',
  'executeCommand',
  'resolvePhase',
  'evaluateWin',
  'replay',
]);
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function exact(
  value: Record<string, unknown>,
  keys: readonly string[],
  optional: readonly string[] = [],
): boolean {
  return (
    keys.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => keys.includes(key) || optional.includes(key))
  );
}
function numberId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Pure dispatcher, also exercised directly by worker-protocol unit tests.
 * No storage, network, keys, dynamic imports or caller-provided function paths. */
export function processEngineRequest(input: unknown): EngineWorkerResponse {
  let requestId = 0,
    generation = 0,
    operation: EngineOperation | null = null;
  const error = (code: 'ENGINE_INVALID_REQUEST' | 'ENGINE_FAILED'): EngineWorkerResponse => ({
    version: 1,
    requestId,
    generation,
    operation,
    status: 'error',
    code,
  });
  try {
    assertJson(input, AGGREGATE_JSON_OPTIONS);
  } catch {
    return error('ENGINE_INVALID_REQUEST');
  }
  if (!isRecord(input)) return error('ENGINE_INVALID_REQUEST');
  if (numberId(input.requestId)) requestId = input.requestId;
  if (numberId(input.generation)) generation = input.generation;
  if (operations.has(input.operation as EngineOperation)) operation = input.operation as EngineOperation;
  if (
    !requestId ||
    !generation ||
    !operation ||
    input.version !== 1 ||
    !exact(input, ['version', 'requestId', 'generation', 'operation', 'payload']) ||
    !isRecord(input.payload)
  )
    return error('ENGINE_INVALID_REQUEST');
  const payload = input.payload;
  if (
    operation === 'executeCommand' &&
    (!exact(payload, ['state', 'envelope']) || !isRecord(payload.state) || !isRecord(payload.envelope))
  )
    return error('ENGINE_INVALID_REQUEST');
  if (operation === 'resolvePhase' && (!exact(payload, ['state']) || !isRecord(payload.state)))
    return error('ENGINE_INVALID_REQUEST');
  if (
    operation === 'evaluateWin' &&
    (!exact(payload, ['state'], ['checkpoint']) ||
      !isRecord(payload.state) ||
      (Object.hasOwn(payload, 'checkpoint') &&
        !['manual', 'after-phase', 'after-elimination'].includes(payload.checkpoint as string)))
  )
    return error('ENGINE_INVALID_REQUEST');
  if (
    operation === 'replay' &&
    (!exact(payload, ['base', 'events']) ||
      (payload.base !== null && !isRecord(payload.base)) ||
      !Array.isArray(payload.events))
  )
    return error('ENGINE_INVALID_REQUEST');
  try {
    if (operation === 'createGame') assertJson(payload);
    else if (operation === 'replay') {
      if (payload.base !== null) assertJson(payload.base);
      const events = payload.events as unknown[];
      if (events.length > LIMITS.events) return error('ENGINE_INVALID_REQUEST');
      for (const event of events) assertJson(event);
    } else {
      assertJson(payload.state);
      if (operation === 'executeCommand') assertJson(payload.envelope);
    }
  } catch {
    return error('ENGINE_INVALID_REQUEST');
  }
  const request = input as unknown as EngineWorkerRequest;
  try {
    const base = { version: 1 as const, requestId, generation, status: 'success' as const };
    switch (request.operation) {
      case 'createGame':
        return { ...base, operation: request.operation, value: createGame(request.payload) };
      case 'executeCommand':
        return {
          ...base,
          operation: request.operation,
          value: executeCommand(request.payload.state, request.payload.envelope),
        };
      case 'resolvePhase':
        return { ...base, operation: request.operation, value: resolvePhasePreview(request.payload.state) };
      case 'evaluateWin':
        return {
          ...base,
          operation: request.operation,
          value: evaluateWin(request.payload.state, request.payload.checkpoint),
        };
      case 'replay':
        return {
          ...base,
          operation: request.operation,
          value: replayGame(request.payload.base, request.payload.events),
        };
    }
  } catch {
    return error('ENGINE_FAILED');
  }
}

interface WorkerEndpoint {
  postMessage(value: EngineWorkerResponse): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
}
// Importing the pure dispatcher in a Node test must not install a window handler.
const endpoint = globalThis as unknown as Partial<WorkerEndpoint> & { document?: unknown };
if (
  typeof endpoint.document === 'undefined' &&
  typeof endpoint.postMessage === 'function' &&
  typeof endpoint.addEventListener === 'function'
) {
  endpoint.addEventListener('message', (event) => endpoint.postMessage!(processEngineRequest(event.data)));
}

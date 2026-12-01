import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EngineClient,
  type EngineClientOptions,
  type EngineOperation,
  type EngineWorkerPort,
  type EngineWorkerRequest,
} from '../../src/app/engineClient';
import { processEngineRequest } from '../../src/domain/engine.worker';
import type { GameEvent } from '../../src/domain/types';
import { createInput, envelope, started } from '../domain/fixtures';

class MockWorker implements EngineWorkerPort {
  onmessage: EngineWorkerPort['onmessage'] = null;
  onerror: EngineWorkerPort['onerror'] = null;
  onmessageerror: EngineWorkerPort['onmessageerror'] = null;
  readonly requests: EngineWorkerRequest[] = [];
  terminated = false;
  postMessage(message: unknown): void {
    this.requests.push(structuredClone(message) as EngineWorkerRequest);
  }
  terminate(): void {
    this.terminated = true;
  }
  response(request = this.requests.at(-1)!, value: unknown = { status: 'ongoing' }): unknown {
    return {
      version: 1,
      requestId: request.requestId,
      generation: request.generation,
      operation: request.operation,
      status: 'success',
      value,
    };
  }
  emit(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent<unknown>);
  }
  succeed(value: unknown = { status: 'ongoing' }): void {
    this.emit(this.response(undefined, value));
  }
}
const clients: EngineClient[] = [];
function fixture(options: Omit<EngineClientOptions, 'workerFactory'> = {}) {
  const workers: MockWorker[] = [];
  const factory = vi.fn(() => {
    const worker = new MockWorker();
    workers.push(worker);
    return worker;
  });
  const client = new EngineClient({ ...options, workerFactory: factory });
  clients.push(client);
  const context = { privateContext: 'CONTEXT_TOKEN_MUST_NOT_TRAVEL' };
  client.setContext(context);
  return { client, workers, factory, context };
}
const win = () => ({ state: started() });
afterEach(() => {
  for (const client of clients.splice(0)) client.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('EngineClient queue and cancellation', () => {
  it('uses FIFO snapshots and sends only data/protocol ids, never the context token', async () => {
    const { client, workers, context } = fixture();
    const first = client.run('evaluateWin', win());
    const payload = win(),
      name = payload.state.name;
    const second = client.run('evaluateWin', payload);
    (payload.state as { name: string }).name = 'Changed after enqueue';
    expect(client.pendingCount).toBe(2);
    expect(workers[0].requests).toHaveLength(1);
    client.setContext(context);
    expect(workers[0].terminated).toBe(false);
    expect(JSON.stringify(workers[0].requests)).not.toContain('CONTEXT_TOKEN_MUST_NOT_TRAVEL');
    expect(Object.keys(workers[0].requests[0]).sort()).toEqual([
      'generation',
      'operation',
      'payload',
      'requestId',
      'version',
    ]);
    workers[0].succeed();
    expect(await first).toEqual({ status: 'ongoing' });
    expect(workers[0].requests).toHaveLength(2);
    expect((workers[0].requests[1].payload as { state: { name: string } }).state.name).toBe(name);
    workers[0].succeed();
    expect(await second).toEqual({ status: 'ongoing' });
    expect(client.pendingCount).toBe(0);
  });

  it('bounds active plus waiting work before another payload is queued', async () => {
    const { client, workers } = fixture({ maxPending: 2 });
    const first = client.run('evaluateWin', win()),
      second = client.run('evaluateWin', win());
    await expect(client.run('evaluateWin', win())).rejects.toMatchObject({ code: 'ENGINE_QUEUE_FULL' });
    expect(client.pendingCount).toBe(2);
    expect(workers[0].requests).toHaveLength(1);
    workers[0].succeed();
    await first;
    workers[0].succeed();
    await second;
  });

  it('cancels waiting work without terminating another active request', async () => {
    const { client, workers } = fixture();
    const controller = new AbortController();
    const active = client.run('evaluateWin', win());
    const queued = client.run('evaluateWin', win(), { signal: controller.signal });
    const rejected = expect(queued).rejects.toMatchObject({ code: 'ENGINE_CANCELLED' });
    controller.abort();
    await rejected;
    expect(workers[0].terminated).toBe(false);
    expect(client.pendingCount).toBe(1);
    workers[0].succeed();
    await active;
    expect(workers[0].requests).toHaveLength(1);
  });

  it('terminates active CPU work and rejects even a captured late callback from the old worker', async () => {
    const { client, workers } = fixture();
    const controller = new AbortController();
    const first = client.run('evaluateWin', win(), { signal: controller.signal });
    const rejected = expect(first).rejects.toMatchObject({ code: 'ENGINE_CANCELLED' });
    const old = workers[0],
      late = old.onmessage!;
    let secondFinished = false;
    const second = client.run('evaluateWin', win()).then((value) => {
      secondFinished = true;
      return value;
    });
    controller.abort();
    await rejected;
    expect(old.terminated).toBe(true);
    expect(workers).toHaveLength(2);
    // Even matching the new job's ids cannot turn an old worker into its owner.
    late({ data: workers[1].response() } as MessageEvent<unknown>);
    await Promise.resolve();
    expect(secondFinished).toBe(false);
    workers[1].succeed();
    expect(await second).toEqual({ status: 'ongoing' });
  });

  it('invalidates active and queued work on context change, and null context cannot run', async () => {
    const { client, workers } = fixture();
    const first = client.run('evaluateWin', win()),
      second = client.run('evaluateWin', win());
    const results = Promise.allSettled([first, second]);
    const old = workers[0],
      late = old.onmessage!;
    client.setContext({ another: 'context' });
    expect(
      (await results).every(
        (result) => result.status === 'rejected' && result.reason.code === 'ENGINE_CONTEXT_CHANGED',
      ),
    ).toBe(true);
    expect(old.terminated).toBe(true);
    expect(client.pendingCount).toBe(0);
    const fresh = client.run('evaluateWin', win());
    expect(workers[1].requests[0].generation).not.toBe(old.requests[0].generation);
    late({ data: old.response() } as MessageEvent<unknown>);
    expect(client.pendingCount).toBe(1);
    workers[1].succeed();
    await fresh;
    client.setContext(null);
    expect(workers[1].terminated).toBe(true);
    await expect(client.run('evaluateWin', win())).rejects.toMatchObject({ code: 'ENGINE_NO_CONTEXT' });
  });

  it('ignores old request ids and generations without settling the current job', async () => {
    const { client, workers } = fixture();
    const result = client.run('evaluateWin', win());
    workers[0].emit({ ...(workers[0].response() as object), requestId: 999 });
    workers[0].emit({ ...(workers[0].response() as object), generation: 999 });
    expect(client.pendingCount).toBe(1);
    workers[0].succeed();
    await result;
  });

  it('terminates on timeout and continues queued work on a fresh worker', async () => {
    vi.useFakeTimers();
    const { client, workers } = fixture({ timeoutMs: 10 });
    const first = client.run('evaluateWin', win()),
      second = client.run('evaluateWin', win());
    const rejected = expect(first).rejects.toMatchObject({ code: 'ENGINE_TIMEOUT' });
    await vi.advanceTimersByTimeAsync(10);
    await rejected;
    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);
    workers[1].succeed();
    await second;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects pre-aborted work and permanently closes all work on dispose', async () => {
    const { client, workers } = fixture();
    const controller = new AbortController();
    controller.abort();
    await expect(client.run('evaluateWin', win(), { signal: controller.signal })).rejects.toMatchObject({
      code: 'ENGINE_CANCELLED',
    });
    expect(workers).toHaveLength(0);
    const active = client.run('evaluateWin', win()),
      queued = client.run('evaluateWin', win());
    const results = Promise.allSettled([active, queued]);
    client.dispose();
    client.dispose();
    expect(
      (await results).every(
        (result) => result.status === 'rejected' && result.reason.code === 'ENGINE_CLOSED',
      ),
    ).toBe(true);
    expect(workers[0].terminated).toBe(true);
    await expect(client.run('evaluateWin', win())).rejects.toMatchObject({ code: 'ENGINE_CLOSED' });
    expect(() => client.setContext({})).toThrow('ENGINE_CLOSED');
  });
});

describe('EngineClient transport failures and data boundary', () => {
  it('contains worker errors without echoing exception messages, and replaces the failed worker', async () => {
    const { client, workers } = fixture();
    const active = client.run('evaluateWin', win()),
      queued = client.run('evaluateWin', win());
    const rejected = expect(active).rejects.toMatchObject({
      code: 'ENGINE_FAILED',
      message: 'ENGINE_FAILED',
    });
    const preventDefault = vi.fn();
    workers[0].onerror?.({ message: 'SECRET_WORKER_EXCEPTION', preventDefault } as unknown as ErrorEvent);
    await rejected;
    expect(preventDefault).toHaveBeenCalled();
    expect(workers[0].terminated).toBe(true);
    workers[1].succeed();
    await queued;
  });

  it.each(['messageerror', 'bad-shape', 'wrong-operation', 'extra-field', 'unknown-error'] as const)(
    'rejects %s and terminates the faulty transport',
    async (kind) => {
      const { client, workers } = fixture();
      const result = client.run('evaluateWin', win());
      const rejected = expect(result).rejects.toMatchObject({
        code: 'ENGINE_INVALID_RESPONSE',
        message: 'ENGINE_INVALID_RESPONSE',
      });
      const response = workers[0].response() as Record<string, unknown>;
      if (kind === 'messageerror') workers[0].onmessageerror?.({} as MessageEvent<unknown>);
      else if (kind === 'bad-shape')
        workers[0].emit({ ...response, value: { private: 'SECRET_BAD_RESULT' } });
      else if (kind === 'wrong-operation') workers[0].emit({ ...response, operation: 'replay' });
      else if (kind === 'extra-field') workers[0].emit({ ...response, secret: 'SECRET_EXTRA' });
      else
        workers[0].emit({
          version: 1,
          requestId: response.requestId,
          generation: response.generation,
          operation: 'evaluateWin',
          status: 'error',
          code: 'SECRET_ARBITRARY_ERROR',
        });
      await rejected;
      expect(workers[0].terminated).toBe(true);
      expect(client.pendingCount).toBe(0);
    },
  );

  it('has no synchronous fallback when Worker is absent or construction fails', async () => {
    vi.stubGlobal('Worker', undefined);
    const client = new EngineClient();
    clients.push(client);
    client.setContext({});
    await expect(client.run('createGame', createInput())).rejects.toMatchObject({
      code: 'ENGINE_UNAVAILABLE',
    });
    const failed = new EngineClient({
      workerFactory: () => {
        throw new Error('SECRET_CSP_DETAILS');
      },
    });
    clients.push(failed);
    failed.setContext({});
    await expect(failed.run('createGame', createInput())).rejects.toMatchObject({
      code: 'ENGINE_UNAVAILABLE',
      message: 'ENGINE_UNAVAILABLE',
    });
  });

  it('refuses executable/non-JSON payloads without invoking accessors', async () => {
    const { client, workers } = fixture();
    const getter = vi.fn();
    const input = Object.defineProperty({}, 'secret', { enumerable: true, get: getter });
    await expect(client.run('createGame', input as ReturnType<typeof createInput>)).rejects.toMatchObject({
      code: 'ENGINE_INVALID_REQUEST',
    });
    expect(getter).not.toHaveBeenCalled();
    expect(workers).toHaveLength(0);
    await expect(client.run('unknown' as EngineOperation, win())).rejects.toMatchObject({
      code: 'ENGINE_INVALID_REQUEST',
    });
  });
});

describe('data-only worker dispatcher', () => {
  it('lets the replay transport carry more than 500k aggregate nodes while preserving per-event checks', async () => {
    const { client, workers } = fixture();
    const event = { syntheticPadding: Array.from({ length: 5 }, () => Array<number>(60_000).fill(0)) };
    const result = client.run('replay', { base: null, events: [event, event] as unknown as GameEvent[] });
    expect(workers[0].requests).toHaveLength(1);
    const response = processEngineRequest(workers[0].requests[0]);
    // Domain schema rejects these deliberately non-game fixtures. The transport
    // must not confuse the aggregate size with one event's 500k safety budget.
    expect(response).toMatchObject({ status: 'success', operation: 'replay', value: { valid: false } });
    workers[0].emit(response);
    expect(await result).toMatchObject({ valid: false });
  });

  it('dispatches the five stable domain operations and can replay their created event chain', () => {
    const request = (operation: EngineOperation, payload: unknown) =>
      processEngineRequest({ version: 1, requestId: 1, generation: 1, operation, payload });
    const created = request('createGame', createInput());
    if (
      created.status !== 'success' ||
      created.operation !== 'createGame' ||
      created.value.status !== 'accepted'
    )
      throw new Error('fixture rejected');
    expect(created.value.nextState).toMatchObject({ id: 'game-fixture', revision: 1, lifecycle: 'setup' });
    const updated = request('executeCommand', {
      state: created.value.nextState,
      envelope: envelope(created.value.nextState, { type: 'rename-game', name: 'Worker renamed fixture' }),
    });
    if (
      updated.status !== 'success' ||
      updated.operation !== 'executeCommand' ||
      updated.value.status !== 'accepted'
    )
      throw new Error('fixture rejected');
    expect(updated.value.nextState).toMatchObject({ revision: 2, name: 'Worker renamed fixture' });
    expect(request('resolvePhase', { state: started() })).toMatchObject({
      status: 'success',
      value: { status: 'needs-ruling' },
    });
    expect(request('evaluateWin', { state: started(), checkpoint: 'manual' })).toMatchObject({
      status: 'success',
      value: { status: 'needs-ruling', issues: [{ code: 'WIN_RULES_INCOMPLETE' }] },
    });
    expect(
      request('replay', { base: null, events: [...created.value.events, ...updated.value.events] }),
    ).toMatchObject({
      status: 'success',
      value: { valid: true, state: { id: 'game-fixture', revision: 2, name: 'Worker renamed fixture' } },
    });
  });

  it('rejects unknown operations, context fields, accessors and malformed envelopes', () => {
    const basic = { version: 1, requestId: 1, generation: 1, operation: 'evaluateWin', payload: win() };
    for (const input of [
      { ...basic, operation: 'SECRET_EVAL_FUNCTION' },
      { ...basic, contextToken: 'SECRET_CONTEXT' },
      { ...basic, version: 9 },
      { ...basic, payload: { ...win(), execute: 'code' } },
    ]) {
      const result = processEngineRequest(input);
      expect(result).toMatchObject({ status: 'error', code: 'ENGINE_INVALID_REQUEST' });
      expect(JSON.stringify(result)).not.toContain('SECRET_');
    }
    const getter = vi.fn();
    expect(
      processEngineRequest(Object.defineProperty({}, 'operation', { enumerable: true, get: getter })),
    ).toMatchObject({ status: 'error', code: 'ENGINE_INVALID_REQUEST' });
    expect(getter).not.toHaveBeenCalled();
  });
});

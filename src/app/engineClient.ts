import type {
  CommandEnvelope,
  CreateGameInput,
  EngineResult,
  GameEvent,
  GameState,
  ReplayResult,
  ResolutionPreview,
  WinCheckpoint,
  WinEvaluation,
} from '../domain/types';
import { AGGREGATE_JSON_OPTIONS, assertJson, freezeJson, LIMITS } from '../storage/json';

/** Compile-time operation map. Imported content cannot extend this allowlist. */
export interface EngineOperations {
  createGame: { payload: CreateGameInput; result: EngineResult };
  executeCommand: {
    payload: { readonly state: GameState; readonly envelope: CommandEnvelope };
    result: EngineResult;
  };
  /** A pure preview. Commit via executeCommand({command:{type:'resolve-phase'}}). */
  resolvePhase: { payload: { readonly state: GameState }; result: ResolutionPreview };
  evaluateWin: {
    payload: { readonly state: GameState; readonly checkpoint?: WinCheckpoint };
    result: WinEvaluation;
  };
  replay: {
    payload: { readonly base: GameState | null; readonly events: readonly GameEvent[] };
    result: ReplayResult;
  };
}
export type EngineOperation = keyof EngineOperations;
export type EnginePayload<K extends EngineOperation> = EngineOperations[K]['payload'];
export type EngineOutput<K extends EngineOperation> = EngineOperations[K]['result'];
export type EngineWorkerRequest = {
  [K in EngineOperation]: {
    readonly version: 1;
    readonly requestId: number;
    readonly generation: number;
    readonly operation: K;
    readonly payload: EnginePayload<K>;
  };
}[EngineOperation];
export type EngineWorkerResponse =
  | {
      [K in EngineOperation]: {
        readonly version: 1;
        readonly requestId: number;
        readonly generation: number;
        readonly operation: K;
        readonly status: 'success';
        readonly value: EngineOutput<K>;
      };
    }[EngineOperation]
  | {
      readonly version: 1;
      readonly requestId: number;
      readonly generation: number;
      readonly operation: EngineOperation | null;
      readonly status: 'error';
      readonly code: 'ENGINE_INVALID_REQUEST' | 'ENGINE_FAILED';
    };

export type EngineClientErrorCode =
  | 'ENGINE_UNAVAILABLE'
  | 'ENGINE_NO_CONTEXT'
  | 'ENGINE_CONTEXT_CHANGED'
  | 'ENGINE_CANCELLED'
  | 'ENGINE_CLOSED'
  | 'ENGINE_QUEUE_FULL'
  | 'ENGINE_INVALID_REQUEST'
  | 'ENGINE_INVALID_RESPONSE'
  | 'ENGINE_FAILED'
  | 'ENGINE_TIMEOUT';
export class EngineClientError extends Error {
  readonly name = 'EngineClientError';
  constructor(readonly code: EngineClientErrorCode) {
    super(code);
  }
}

export interface EngineWorkerPort {
  onmessage: ((event: MessageEvent<unknown>) => unknown) | null;
  onerror: ((event: ErrorEvent) => unknown) | null;
  onmessageerror: ((event: MessageEvent<unknown>) => unknown) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}
export interface EngineClientOptions {
  /** Active + waiting requests, not an unbounded background work list. */
  readonly maxPending?: number;
  readonly timeoutMs?: number;
  /** Trusted test/platform adapter only; never read from imported game data. */
  readonly workerFactory?: () => EngineWorkerPort;
}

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
function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function payloadSafety(operation: EngineOperation, payload: unknown): void {
  assertJson(payload, AGGREGATE_JSON_OPTIONS);
  if (!isRecord(payload)) throw new Error();
  if (operation === 'createGame') {
    assertJson(payload);
    return;
  }
  if (operation === 'replay') {
    if (payload.base !== null) assertJson(payload.base);
    if (!Array.isArray(payload.events) || payload.events.length > LIMITS.events) throw new Error();
    for (const event of payload.events) assertJson(event);
    return;
  }
  assertJson(payload.state);
  if (operation === 'executeCommand') assertJson(payload.envelope);
}

function outputSafety(operation: EngineOperation, value: unknown): void {
  if (!isRecord(value)) throw new Error();
  if ((operation === 'createGame' || operation === 'executeCommand') && value.status === 'accepted') {
    assertJson(value.nextState);
    if (!Array.isArray(value.events) || value.events.length > LIMITS.events) throw new Error();
    for (const event of value.events) assertJson(event);
  } else if (operation === 'replay' && value.valid === true) assertJson(value.state);
  else assertJson(value);
}

/** Cheap transport-shape checks only. Accepted state still passes the trusted
 * storage validator/CAS before persistence; no rule evaluation runs here. */
function outputShape(operation: EngineOperation, value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (operation === 'createGame' || operation === 'executeCommand') {
    if (value.status === 'accepted')
      return (
        exact(value, ['status', 'baseRevision', 'nextRevision', 'nextState', 'events', 'warnings']) &&
        nonnegative(value.baseRevision) &&
        nonnegative(value.nextRevision) &&
        value.nextRevision === value.baseRevision + 1 &&
        isRecord(value.nextState) &&
        value.nextState.revision === value.nextRevision &&
        Array.isArray(value.events) &&
        value.events.length > 0 &&
        Array.isArray(value.warnings)
      );
    if (value.status === 'rejected') return exact(value, ['status', 'issues']) && Array.isArray(value.issues);
    if (value.status === 'needs-ruling')
      return (
        exact(value, ['status', 'issues'], ['preview']) &&
        Array.isArray(value.issues) &&
        (!Object.hasOwn(value, 'preview') || outputShape('resolvePhase', value.preview))
      );
    return false;
  }
  if (operation === 'resolvePhase')
    return (
      exact(value, ['baseRevision', 'phaseInstanceId', 'status', 'effects', 'issues']) &&
      nonnegative(value.baseRevision) &&
      typeof value.phaseInstanceId === 'string' &&
      ['ready', 'needs-ruling', 'rejected'].includes(value.status as string) &&
      Array.isArray(value.effects) &&
      Array.isArray(value.issues)
    );
  if (operation === 'evaluateWin') {
    if (value.status === 'ongoing') return exact(value, ['status']);
    if (value.status === 'resolved') return exact(value, ['status', 'outcome']) && isRecord(value.outcome);
    return (
      value.status === 'needs-ruling' && exact(value, ['status', 'issues']) && Array.isArray(value.issues)
    );
  }
  return value.valid === true
    ? exact(value, ['valid', 'state']) && isRecord(value.state)
    : value.valid === false && exact(value, ['valid', 'issues']) && Array.isArray(value.issues);
}

function defaultWorkerFactory(): EngineWorkerPort {
  if (typeof Worker === 'undefined') throw new EngineClientError('ENGINE_UNAVAILABLE');
  return new Worker(new URL('../domain/engine.worker.ts', import.meta.url), {
    type: 'module',
    name: 'mafia-engine',
  });
}

interface Job {
  readonly id: number;
  readonly generation: number;
  readonly operation: EngineOperation;
  payload: unknown;
  readonly resolve: (value: unknown) => void;
  readonly reject: (reason: EngineClientError) => void;
  readonly signal?: AbortSignal;
  abort?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  settled: boolean;
}

/** Single-worker FIFO. Context identity remains main-thread-only. Changing it
 * terminates CPU work and rejects all old promises; it never writes game data. */
export class EngineClient {
  readonly #factory: () => EngineWorkerPort;
  readonly #maxPending: number;
  readonly #timeoutMs: number;
  #context: object | null = null;
  #generation = 0;
  #nextId = 1;
  #closed = false;
  #worker: EngineWorkerPort | null = null;
  #active: Job | null = null;
  #queue: Job[] = [];

  constructor(options: EngineClientOptions = {}) {
    const maximum = options.maxPending ?? 8,
      timeout = options.timeoutMs ?? 30_000;
    if (
      !Number.isSafeInteger(maximum) ||
      maximum < 1 ||
      maximum > 64 ||
      !Number.isSafeInteger(timeout) ||
      timeout < 1 ||
      timeout > 300_000
    )
      throw new EngineClientError('ENGINE_INVALID_REQUEST');
    this.#maxPending = maximum;
    this.#timeoutMs = timeout;
    this.#factory = options.workerFactory ?? defaultWorkerFactory;
  }

  get pendingCount(): number {
    return this.#queue.length + (this.#active ? 1 : 0);
  }

  setContext(token: object | null): void {
    if (this.#closed) throw new EngineClientError('ENGINE_CLOSED');
    if (token !== null && typeof token !== 'object') throw new EngineClientError('ENGINE_INVALID_REQUEST');
    if (this.#context === token) return;
    this.#context = token;
    this.#generation++;
    this.#cancelAll('ENGINE_CONTEXT_CHANGED');
  }

  run<K extends EngineOperation>(
    operation: K,
    payload: EnginePayload<K>,
    options: { readonly signal?: AbortSignal } = {},
  ): Promise<EngineOutput<K>> {
    if (this.#closed) return Promise.reject(new EngineClientError('ENGINE_CLOSED'));
    if (!this.#context) return Promise.reject(new EngineClientError('ENGINE_NO_CONTEXT'));
    if (options.signal?.aborted) return Promise.reject(new EngineClientError('ENGINE_CANCELLED'));
    if (!operations.has(operation)) return Promise.reject(new EngineClientError('ENGINE_INVALID_REQUEST'));
    if (this.pendingCount >= this.#maxPending)
      return Promise.reject(new EngineClientError('ENGINE_QUEUE_FULL'));
    let copy: unknown;
    try {
      payloadSafety(operation, payload);
      copy = freezeJson(structuredClone(payload));
    } catch {
      return Promise.reject(new EngineClientError('ENGINE_INVALID_REQUEST'));
    }
    return new Promise<EngineOutput<K>>((resolve, reject) => {
      const job: Job = {
        id: this.#nextId++,
        generation: this.#generation,
        operation,
        payload: copy,
        resolve: (value) => resolve(value as EngineOutput<K>),
        reject,
        signal: options.signal,
        settled: false,
      };
      if (job.signal) {
        job.abort = () => this.#cancel(job, 'ENGINE_CANCELLED');
        job.signal.addEventListener('abort', job.abort, { once: true });
      }
      this.#queue.push(job);
      if (job.signal?.aborted) this.#cancel(job, 'ENGINE_CANCELLED');
      else this.#pump();
    });
  }

  #settle(job: Job, value: unknown, error?: EngineClientErrorCode): void {
    if (job.settled) return;
    job.settled = true;
    job.payload = null;
    if (job.timer !== undefined) clearTimeout(job.timer);
    if (job.abort) job.signal?.removeEventListener('abort', job.abort);
    if (error) job.reject(new EngineClientError(error));
    else job.resolve(value);
  }

  #dropWorker(): void {
    const worker = this.#worker;
    this.#worker = null;
    if (!worker) return;
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    try {
      worker.terminate();
    } catch {
      /* Clearing ownership still rejects late events. */
    }
  }

  #cancelAll(code: EngineClientErrorCode): void {
    const active = this.#active,
      queued = this.#queue;
    this.#active = null;
    this.#queue = [];
    this.#dropWorker();
    if (active) this.#settle(active, undefined, code);
    for (const job of queued) this.#settle(job, undefined, code);
  }

  #cancel(job: Job, code: EngineClientErrorCode): void {
    if (job.settled) return;
    if (this.#active === job) {
      this.#active = null;
      this.#dropWorker();
      this.#settle(job, undefined, code);
      this.#pump();
    } else {
      const index = this.#queue.indexOf(job);
      if (index >= 0) {
        this.#queue.splice(index, 1);
        this.#settle(job, undefined, code);
      }
    }
  }

  #ensureWorker(): EngineWorkerPort {
    if (this.#worker) return this.#worker;
    const worker = this.#factory();
    this.#worker = worker;
    worker.onmessage = (event) => {
      if (this.#worker === worker) this.#receive(event.data);
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      if (this.#worker === worker) {
        if (this.#active) this.#cancel(this.#active, 'ENGINE_FAILED');
        else this.#dropWorker();
      }
    };
    worker.onmessageerror = () => {
      if (this.#worker === worker) {
        if (this.#active) this.#cancel(this.#active, 'ENGINE_INVALID_RESPONSE');
        else this.#dropWorker();
      }
    };
    return worker;
  }

  #pump(): void {
    if (this.#closed || !this.#context || this.#active || !this.#queue.length) return;
    const job = this.#queue.shift()!;
    this.#active = job;
    let worker: EngineWorkerPort;
    try {
      worker = this.#ensureWorker();
    } catch {
      this.#cancelAll('ENGINE_UNAVAILABLE');
      return;
    }
    const message = {
      version: 1,
      requestId: job.id,
      generation: job.generation,
      operation: job.operation,
      payload: job.payload,
    };
    job.timer = setTimeout(() => this.#cancel(job, 'ENGINE_TIMEOUT'), this.#timeoutMs);
    try {
      worker.postMessage(message);
      job.payload = null;
    } catch {
      this.#cancel(job, 'ENGINE_FAILED');
    }
  }

  #receive(input: unknown): void {
    const job = this.#active;
    if (!job) return;
    try {
      assertJson(input, AGGREGATE_JSON_OPTIONS);
      if (!isRecord(input) || !nonnegative(input.requestId) || !nonnegative(input.generation))
        throw new Error();
      // Valid-looking messages for previous requests are ignored, never applied.
      if (
        input.requestId !== job.id ||
        input.generation !== job.generation ||
        job.generation !== this.#generation
      )
        return;
      if (input.version !== 1 || input.operation !== job.operation) throw new Error();
      if (input.status === 'error') {
        if (
          !exact(input, ['version', 'requestId', 'generation', 'operation', 'status', 'code']) ||
          !['ENGINE_INVALID_REQUEST', 'ENGINE_FAILED'].includes(input.code as string)
        )
          throw new Error();
        this.#cancel(job, input.code as EngineClientErrorCode);
        return;
      }
      if (
        input.status !== 'success' ||
        !exact(input, ['version', 'requestId', 'generation', 'operation', 'status', 'value']) ||
        !outputShape(job.operation, input.value)
      )
        throw new Error();
      outputSafety(job.operation, input.value);
      const result = freezeJson(structuredClone(input.value));
      this.#active = null;
      this.#settle(job, result);
      this.#pump();
    } catch {
      this.#cancel(job, 'ENGINE_INVALID_RESPONSE');
    }
  }

  dispose(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#context = null;
    this.#generation++;
    this.#cancelAll('ENGINE_CLOSED');
  }
}

/** Test-only hook scheduler for deterministic Promise/effect interleavings.
 * It exercises the real hooks/controllers, but is not a browser rendering test. */
type Effect = () => void | (() => void);
type Cell = { kind: string; value?: unknown; dependencies?: readonly unknown[]; cleanup?: () => void };
let active: HookHarness<unknown> | null = null;

const sameDependencies = (left: readonly unknown[] | undefined, right: readonly unknown[] | undefined) =>
  left !== undefined &&
  right !== undefined &&
  left.length === right.length &&
  left.every((value, index) => Object.is(value, right[index]));

export class HookHarness<T> {
  readonly #hook: () => T;
  readonly #cells: Cell[] = [];
  #cursor = 0;
  #effects: { cell: Cell; effect: Effect }[] = [];
  #mounted = true;
  #dirty = true;
  #value!: T;

  constructor(hook: () => T) {
    this.#hook = hook;
  }
  get value(): T {
    return this.#value;
  }

  cell(kind: string, initial: () => Omit<Cell, 'kind'>): Cell {
    const index = this.#cursor++;
    if (!this.#cells[index]) this.#cells[index] = { kind, ...initial() };
    const cell = this.#cells[index];
    if (cell.kind !== kind) throw new Error('The hook order changed in the test');
    return cell;
  }

  markDirty(): void {
    if (this.#mounted) this.#dirty = true;
  }
  effect(cell: Cell, effect: Effect): void {
    this.#effects.push({ cell, effect });
  }

  render(): T {
    if (!this.#mounted) throw new Error('Cannot render an unmounted test hook');
    let attempts = 0;
    do {
      if (++attempts > 30) throw new Error('Unexpected synchronous render loop');
      this.#dirty = false;
      this.#cursor = 0;
      this.#effects = [];
      active = this as HookHarness<unknown>;
      try {
        this.#value = this.#hook();
      } finally {
        active = null;
      }
      for (const { cell, effect } of this.#effects) {
        cell.cleanup?.();
        const cleanup = effect();
        cell.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
      }
    } while (this.#dirty);
    return this.#value;
  }

  /** All persistence in these tests is controlled Promise-based I/O. */
  async settle(turns = 30): Promise<void> {
    for (let turn = 0; turn < turns; turn++) {
      await Promise.resolve();
      if (this.#mounted && this.#dirty) this.render();
    }
  }

  unmount(): void {
    if (!this.#mounted) return;
    this.#mounted = false;
    // Effects are cleaned in hook declaration order, as on React unmount.
    for (const cell of this.#cells) cell.cleanup?.();
  }
}

function current(): HookHarness<unknown> {
  if (!active) throw new Error('Mock React hook was called outside the test scheduler');
  return active;
}

export const mockReactHooks = {
  useRef<T>(value: T): { current: T } {
    return current().cell('ref', () => ({ value: { current: value } })).value as { current: T };
  },
  useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void] {
    const owner = current();
    const cell = owner.cell('state', () => ({
      value: typeof initial === 'function' ? (initial as () => T)() : initial,
    }));
    return [
      cell.value as T,
      (next) => {
        const value = typeof next === 'function' ? (next as (previous: T) => T)(cell.value as T) : next;
        if (!Object.is(value, cell.value)) {
          cell.value = value;
          owner.markDirty();
        }
      },
    ];
  },
  useMemo<T>(factory: () => T, dependencies: readonly unknown[]): T {
    const cell = current().cell('memo', () => ({}));
    if (!sameDependencies(cell.dependencies, dependencies)) {
      cell.value = factory();
      cell.dependencies = [...dependencies];
    }
    return cell.value as T;
  },
  useCallback<T>(callback: T, dependencies: readonly unknown[]): T {
    return mockReactHooks.useMemo(() => callback, dependencies);
  },
  useEffect(effect: Effect, dependencies?: readonly unknown[]): void {
    const owner = current(),
      cell = owner.cell('effect', () => ({}));
    if (!sameDependencies(cell.dependencies, dependencies)) {
      cell.dependencies = dependencies === undefined ? undefined : [...dependencies];
      owner.effect(cell, effect);
    }
  },
};

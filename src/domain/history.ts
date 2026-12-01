import { LIMITS } from './safety';
import type { GameState, HistoryCheckpoint } from './types';

/** Pinned semantics for the explicit budgeted-v1 policy; changes need a new policy ID. */
export const HISTORY_BUDGET_V1 = Object.freeze({ nodes: 100_000, stringUnits: 2 * 1024 * 1024 });

export interface JsonCost {
  readonly nodes: number;
  readonly stringUnits: number;
}

/** Only called on data that passed JSON preflight, or freshly constructed domain data. */
export function measureKnownJson(value: unknown): JsonCost {
  let nodes = 0,
    stringUnits = 0;
  const visit = (entry: unknown): void => {
    nodes += 1;
    if (typeof entry === 'string') {
      stringUnits += entry.length;
      return;
    }
    if (entry === null || typeof entry !== 'object') return;
    for (const key of Object.keys(entry)) {
      stringUnits += key.length;
      visit((entry as Record<string, unknown>)[key]);
    }
  };
  visit(value);
  return { nodes, stringUnits };
}

function arrayKeyUnits(length: number): number {
  let units = 0;
  for (let index = 0; index < length; index += 1) units += String(index).length;
  return units;
}

export function historyCost(
  undoStack: readonly HistoryCheckpoint[],
  redoStack: readonly HistoryCheckpoint[],
): JsonCost {
  const costs = [...undoStack, ...redoStack].map(measureKnownJson);
  return {
    nodes: costs.reduce((sum, cost) => sum + cost.nodes, 0),
    stringUnits:
      costs.reduce((sum, cost) => sum + cost.stringUnits, 0) +
      arrayKeyUnits(undoStack.length) +
      arrayKeyUnits(redoStack.length),
  };
}

/** Retains the nearest undo suffix, then the nearest redo suffix, without deleting the event log. */
export function budgetHistory(state: GameState): {
  readonly undoStack: readonly HistoryCheckpoint[];
  readonly redoStack: readonly HistoryCheckpoint[];
  readonly removed: number;
} {
  const undo = [...state.undoStack],
    redo = [...state.redoStack];
  const undoCosts = undo.map(measureKnownJson),
    redoCosts = redo.map(measureKnownJson);
  const base = measureKnownJson({ ...state, undoStack: [], redoStack: [] });
  const nodeAllowance = Math.min(HISTORY_BUDGET_V1.nodes, LIMITS.jsonNodes - base.nodes);
  const stringAllowance = Math.min(HISTORY_BUDGET_V1.stringUnits, LIMITS.jsonStringUnits - base.stringUnits);
  let nodes = [...undoCosts, ...redoCosts].reduce((sum, cost) => sum + cost.nodes, 0);
  let strings = [...undoCosts, ...redoCosts].reduce((sum, cost) => sum + cost.stringUnits, 0);
  let removed = 0;
  while (
    (undo.length + redo.length > LIMITS.historyCheckpoints ||
      nodes > nodeAllowance ||
      strings + arrayKeyUnits(undo.length) + arrayKeyUnits(redo.length) > stringAllowance) &&
    undo.length + redo.length > 0
  ) {
    const cost = undo.length ? (undo.shift(), undoCosts.shift()!) : (redo.shift(), redoCosts.shift()!);
    nodes -= cost.nodes;
    strings -= cost.stringUnits;
    removed += 1;
  }
  return { undoStack: undo, redoStack: redo, removed };
}

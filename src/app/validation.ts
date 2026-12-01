import { validateEvent } from '../domain';
import { AGGREGATE_JSON_OPTIONS, assertJson } from '../storage/json';
import type { Collection } from '../storage/types';
import { validateDomainDocument, validateHistory } from './history';

/** Internal UI resource profile, not official player counts or balance rules. */
export const APP_RECORD_LIMITS = Object.freeze({
  id: 128,
  groupName: 100,
  playerName: 100,
  presetName: 160,
  scenarioVersion: 80,
  players: 1000,
  roleKinds: 500,
  roleCopies: 1000,
});

type RecordValue = Record<string, unknown>;
const identifier = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u;
const controlCharacters = /[\u0000-\u001f\u007f]/u;

function fail(code: string): never {
  throw new Error(code);
}

function record(value: unknown, keys: readonly string[], code: string): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(code);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return fail(code);
  const found = Object.keys(value);
  if (found.length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) return fail(code);
  return value as RecordValue;
}

function text(value: unknown, max: number, code: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || [...value].length > max || controlCharacters.test(value))
    fail(code);
}

function id(value: unknown, code: string): asserts value is string {
  if (typeof value !== 'string' || value.length > APP_RECORD_LIMITS.id || !identifier.test(value)) fail(code);
}

function count(value: unknown, minimum: number, maximum: number, code: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum)
    fail(code);
}

function validateGroup(value: unknown): void {
  const code = 'INVALID_GROUP';
  const group = record(value, ['id', 'name', 'players'], code);
  id(group.id, code);
  text(group.name, APP_RECORD_LIMITS.groupName, code);
  if (
    !Array.isArray(group.players) ||
    group.players.length < 1 ||
    group.players.length > APP_RECORD_LIMITS.players
  )
    fail(code);
  const identifiers = new Set<string>();
  for (const value of group.players) {
    const player = record(value, ['id', 'name'], code);
    id(player.id, code);
    text(player.name, APP_RECORD_LIMITS.playerName, code);
    if (identifiers.has(player.id)) fail(code);
    identifiers.add(player.id);
  }
  // Duplicate display names are allowed. Identity is never inferred from a name.
}

function validatePreset(value: unknown): void {
  const code = 'INVALID_PRESET';
  const preset = record(
    value,
    ['id', 'name', 'scenarioId', 'scenarioVersion', 'roleCounts', 'playerCount'],
    code,
  );
  id(preset.id, code);
  id(preset.scenarioId, code);
  text(preset.name, APP_RECORD_LIMITS.presetName, code);
  text(preset.scenarioVersion, APP_RECORD_LIMITS.scenarioVersion, code);
  count(preset.playerCount, 1, APP_RECORD_LIMITS.players, code);
  if (!preset.roleCounts || typeof preset.roleCounts !== 'object' || Array.isArray(preset.roleCounts))
    fail(code);
  const entries = Object.entries(preset.roleCounts);
  if (!entries.length || entries.length > APP_RECORD_LIMITS.roleKinds) fail(code);
  let total = 0;
  for (const [roleId, copies] of entries) {
    id(roleId, code);
    count(copies, 0, APP_RECORD_LIMITS.roleCopies, code);
    total += copies;
    if (total > APP_RECORD_LIMITS.players) fail(code);
  }
  if (total !== preset.playerCount) fail(code);
  // Referential/balance checks require the selected scenario version. A portable
  // preset may legitimately arrive before that scenario is locally available.
}

/** Trusted callback for openLocalStore; never generated from an imported file. */
export function validateDocument(collection: Collection | string, value: unknown, recordId: string): void {
  assertJson(value);
  switch (collection) {
    case 'games':
    case 'scenarios':
      validateDomainDocument(collection, value);
      break;
    case 'groups':
      validateGroup(value);
      break;
    case 'presets':
      validatePreset(value);
      break;
    case 'settings':
    case 'history':
      // Drafts can be incomplete while editing. Their feature-specific validators
      // run when opened; this boundary guarantees bounded inert JSON only.
      return;
    default:
      fail('INVALID_COLLECTION');
  }
  const document = value as RecordValue;
  const identity = collection === 'scenarios' ? `${document.id}@${document.version}` : document.id;
  if (identity !== recordId) fail('RECORD_ID_MISMATCH');
}

export function validateStoredEvent(value: unknown): void {
  assertJson(value);
  if (!validateEvent(value).valid) fail('INVALID_EVENT');
}

export function validateStoredHistory(snapshot: unknown, events: readonly unknown[]): void {
  if (!Array.isArray(events)) fail('INVALID_HISTORY');
  assertJson({ snapshot, events }, AGGREGATE_JSON_OPTIONS);
  assertJson(snapshot);
  for (const event of events) assertJson(event);
  // This helper replays from the creation input and performs order-independent
  // structural equality. A valid checksum is not evidence of a truthful history.
  validateHistory(snapshot, events);
}

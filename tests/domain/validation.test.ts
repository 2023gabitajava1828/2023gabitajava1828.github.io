import { describe, expect, it } from 'vitest';
import { validateEvent, validateGameState, validateScenario } from '../../src/domain';
import { validateJsonSafety } from '../../src/domain/safety';
import { clone, run, started, syntheticScenario } from './fixtures';
import type { Predicate, ScenarioDefinition } from '../../src/domain';

describe('fixed schema and semantic import validation', () => {
  it('accepts well-formed unsupported capability data only as non-executable', () => {
    const scenario: ScenarioDefinition = {
      ...syntheticScenario(),
      execution: 'automatic',
      requiredCapabilities: ['arbitrary-future-mechanic.v7'],
    };
    expect(validateScenario(scenario)).toMatchObject({
      valid: true,
      executable: false,
      unsupportedCapabilities: ['arbitrary-future-mechanic.v7'],
    });
  });

  it('never grants automation or officialness from untrusted provenance claims', () => {
    const scenario = syntheticScenario();
    const forged = {
      ...scenario,
      execution: 'automatic',
      provenance: { ...scenario.provenance, kind: 'creator', declaredRulesStatus: 'validated' },
    };
    const result = validateScenario(forged);
    expect(result.valid).toBe(true);
    expect(result.executable).toBe(false);
    expect(result).not.toHaveProperty('official');
  });

  it.each([
    (scenario: any) => {
      scenario.roles[0].teamId = 'missing';
    },
    (scenario: any) => {
      scenario.roles[0].requiresRoleIds = ['missing'];
    },
    (scenario: any) => {
      scenario.roles[0].excludesRoleIds = ['observer'];
    },
    (scenario: any) => {
      scenario.roles[0].abilities[0].phaseIds = ['missing'];
    },
    (scenario: any) => {
      scenario.roles[0].abilities[0].targets.min = 4;
    },
    (scenario: any) => {
      scenario.roles[0].abilities[0].targets.teams = ['missing'];
    },
    (scenario: any) => {
      scenario.phases[0].wakeOrder = ['missing'];
    },
    (scenario: any) => {
      scenario.phases[0].effectOrder = ['missing'];
    },
    (scenario: any) => {
      scenario.phases[0].transitions[0].to = 'missing';
    },
    (scenario: any) => {
      scenario.roles.push(clone(scenario.roles[0]));
    },
    (scenario: any) => {
      scenario.presets[0].playerCount = 6;
    },
    (scenario: any) => {
      scenario.roles[0].maxCopies = 0;
    },
  ])('rejects inconsistent scenario references and constraints %#', (mutate) => {
    const scenario = clone(syntheticScenario());
    mutate(scenario);
    expect(validateScenario(scenario).valid).toBe(false);
  });

  it('rejects imported opcodes and active-code fields rather than evaluating them', () => {
    const scenario: any = clone(syntheticScenario());
    scenario.phases[0].transitions[0].when = { op: 'javascript', value: 'globalThis.compromised=true' };
    expect(validateScenario(scenario).valid).toBe(false);
    scenario.phases[0].transitions[0].when = { op: 'literal', value: true };
    scenario.script = 'globalThis.compromised=true';
    expect(validateScenario(scenario).valid).toBe(false);
    expect(globalThis).not.toHaveProperty('compromised');
  });

  it('rejects hostile structure before recursive schema interpretation', () => {
    expect(validateJsonSafety(JSON.parse('{"__proto__":{"polluted":true}}')).valid).toBe(false);
    expect(validateJsonSafety({ constructor: {} }).valid).toBe(false);
    expect(validateJsonSafety({ prototype: {} }).valid).toBe(false);
    expect(validateJsonSafety({ value: Number.NaN }).valid).toBe(false);
    expect(validateJsonSafety({ value: undefined }).valid).toBe(false);
    expect(validateJsonSafety(new Date()).valid).toBe(false);
    expect(validateJsonSafety(Object.create({ inherited: 'secret' })).valid).toBe(false);
    expect(validateJsonSafety(Array(3)).valid).toBe(false);
    let touched = false;
    const getter = Object.defineProperty({}, 'secret', {
      enumerable: true,
      get: () => {
        touched = true;
        return 'secret';
      },
    });
    expect(validateJsonSafety(getter).valid).toBe(false);
    expect(touched).toBe(false);
    const cycle: { self?: unknown } = {};
    cycle.self = cycle;
    expect(validateJsonSafety(cycle).valid).toBe(false);
    let predicate: Predicate = { op: 'literal', value: true };
    for (let index = 0; index < 100; index += 1) predicate = { op: 'not', arg: predicate };
    const scenario: any = clone(syntheticScenario());
    scenario.phases[0].transitions[0].when = predicate;
    expect(validateScenario(scenario).valid).toBe(false);
  });

  it.each([
    (state: any) => {
      state.schemaVersion = 2;
    },
    (state: any) => {
      state.engineContract = '999.0.0';
    },
    (state: any) => {
      state.players[0].roleId = 'missing';
    },
    (state: any) => {
      state.players[0].initialTeamId = 'opposition';
    },
    (state: any) => {
      state.players[0].teamId = 'missing';
    },
    (state: any) => {
      state.seats[0].playerId = 'missing';
    },
    (state: any) => {
      state.resources[0].uses = 2;
    },
    (state: any) => {
      state.resources[0].abilityId = 'missing';
    },
    (state: any) => {
      state.resources = [];
    },
    (state: any) => {
      state.phase.phaseId = 'missing';
    },
    (state: any) => {
      state.phase.id = 'phase:999';
    },
    (state: any) => {
      state.phase.announced = true;
    },
    (state: any) => {
      state.timer.running = true;
    },
    (state: any) => {
      state.lifecycle = 'finished';
    },
    (state: any) => {
      state.publicState.playerStatuses[0].playerId = 'missing';
    },
    (state: any) => {
      state.updatedAt = '2026-02-30T10:00:00.000Z';
    },
    (state: any) => {
      state.lastSequence = 1;
    },
    (state: any) => {
      state.undoStack[0].before.players[0].roleId = 'missing';
    },
    (state: any) => {
      state.undoStack.at(-1).after.name = 'forged checkpoint';
    },
    (state: any) => {
      state.undoStack[0].disclosureSequence = 99;
    },
    (state: any) => {
      state.unexpectedServerCode = 'script';
    },
  ])('rejects invalid snapshots including nested undo positions %#', (mutate) => {
    const state = clone(started());
    mutate(state);
    expect(validateGameState(state).valid).toBe(false);
  });

  it('validates disclosure audiences and timestamps against the state', () => {
    const state: any = clone(run(started(), { type: 'record-role-disclosure', playerId: 'p1' }).state);
    state.disclosures[0].audience.playerId = 'p2';
    expect(validateGameState(state).valid).toBe(false);
    state.disclosures[0].audience.playerId = 'p1';
    state.disclosures[0].sequence += 100;
    expect(validateGameState(state).valid).toBe(false);
    state.disclosures[0].sequence -= 100;
    state.disclosures[0].at = '2027-01-01T00:00:00.000Z';
    expect(validateGameState(state).valid).toBe(false);
  });

  it('rejects event payloads that are unstructured or marked safe for public transport', () => {
    const event = run(started(), { type: 'rename-game', name: 'Name' }).event;
    expect(validateEvent(event).valid).toBe(true);
    expect(validateEvent({ ...event, payload: { anything: 'goes' } }).valid).toBe(false);
    expect(validateEvent({ ...event, disclosure: { audience: 'public' } }).valid).toBe(false);
  });
});

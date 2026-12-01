// Reproducible local baseline, not a device/browser performance certification.
// Run: node tests/performance/run-domain-baseline.mjs [optional-output.json] [budgeted-v1]
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });

function cost(value) {
  const queue = [value];
  let nodes = 0,
    stringUnits = 0;
  while (queue.length) {
    const current = queue.pop();
    nodes += 1;
    if (typeof current === 'string') stringUnits += current.length;
    else if (current !== null && typeof current === 'object') {
      if (Array.isArray(current)) queue.push(...current);
      else
        for (const [key, item] of Object.entries(current)) {
          stringUnits += key.length;
          queue.push(item);
        }
    }
  }
  return { nodes, stringUnits, bytes: Buffer.byteLength(JSON.stringify(value), 'utf8') };
}

function timings(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    meanMs: Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)),
    p50Ms: Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(2)),
    p95Ms: Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(2)),
    maxMs: Number(sorted.at(-1).toFixed(2)),
  };
}

try {
  const api = await server.ssrLoadModule('/src/domain/index.ts');
  const { LIMITS } = await server.ssrLoadModule('/src/domain/safety.ts');
  const fixtures = await server.ssrLoadModule('/tests/domain/fixtures.ts');
  const historyPolicy = process.argv[3] === 'budgeted-v1' ? 'budgeted-v1' : null;
  const report = {
    observedAt: new Date().toISOString(),
    environment: `Node ${process.versions.node}, Vite SSR, ${process.platform}/${process.arch}`,
    note: 'Single-run shared-sandbox wall-time baseline. Excludes storage, encryption, DOM, browser scheduling and cross-thread transfer; not a device certification.',
    historyPolicy,
    limits: LIMITS,
    profiles: [],
  };
  const profiles = [
    '100-players-100-votes',
    '100-players-5-abilities-100-intents',
    ...(historyPolicy ? ['100-players-100-large-notes'] : []),
  ];
  for (const profile of profiles) {
    let input = { ...fixtures.createInput(100), ...(historyPolicy ? { historyPolicy } : {}) };
    const heavy = profile.includes('5-abilities');
    const longNotes = profile.includes('large-notes');
    if (heavy) {
      const baseRole = input.scenario.roles[0];
      const roles = ['town', 'opposition'].map((teamId, roleIndex) => ({
        ...baseRole,
        id: `stress-role-${roleIndex}`,
        teamId,
        abilities: Array.from({ length: 5 }, (_, abilityIndex) => ({
          ...baseRole.abilities[0],
          id: `stress-${roleIndex}-${abilityIndex}`,
          maxUses: null,
          consumeOn: 'manual',
        })),
      }));
      const phase = {
        ...input.scenario.phases[0],
        wakeOrder: roles.map((role) => role.id),
        collectionOrder: roles.flatMap((role) => role.abilities).map((ability) => ability.id),
        effectOrder: roles.flatMap((role) => role.abilities).map((ability) => ability.id),
        transitions: [{ to: 'night', when: { op: 'literal', value: true }, ruleRefs: [] }],
      };
      input = {
        ...input,
        scenario: {
          ...input.scenario,
          id: 'synthetic-heavy-performance',
          roles,
          phases: [phase],
          presets: [],
        },
      };
    } else input = { ...input, scenario: { ...input.scenario, initialPhaseId: 'day' } };
    const created = api.createGame(input);
    if (created.status !== 'accepted') throw new Error(JSON.stringify(created));
    let state = created.nextState;
    let eventLogBytes = Buffer.byteLength(JSON.stringify(created.events[0]), 'utf8');
    let maxEventBytes = 0,
      historyTrimWarnings = 0;
    const commit = (command, at) => {
      const next = api.executeCommand(state, fixtures.envelope(state, command, '', at));
      if (next.status === 'accepted') {
        state = next.nextState;
        const eventBytes = Buffer.byteLength(JSON.stringify(next.events[0]), 'utf8');
        eventLogBytes += eventBytes;
        maxEventBytes = Math.max(maxEventBytes, eventBytes);
        historyTrimWarnings += next.warnings.filter((warning) => warning.code === 'HISTORY_TRIMMED').length;
      }
      return next;
    };
    const allocation = input.players.map((player, index) => ({
      playerId: player.id,
      roleId: heavy
        ? `stress-role-${index < 80 ? 0 : 1}`
        : index === 0
          ? 'observer'
          : index === 99
            ? 'opponent'
            : 'ordinary',
    }));
    for (const command of [
      { type: 'set-allocation', method: 'manual', allocation },
      { type: 'start-game' },
    ]) {
      const result = commit(command);
      if (result.status !== 'accepted') throw new Error(JSON.stringify(result));
    }
    const duration = [];
    const checkpoints = [];
    let failure = null;
    for (let index = 0; index < 100; index += 1) {
      const at = new Date(Date.parse(state.updatedAt) + 1000).toISOString();
      const actor = input.players[index].id;
      const target = input.players[(index + 1) % 100].id;
      const command = longNotes
        ? {
            type: 'set-note',
            note: { id: `long-note-${index}`, text: String.fromCharCode(65 + (index % 26)).repeat(10_000) },
          }
        : heavy
          ? {
              type: 'record-intent',
              intent: {
                id: `intent-${index + 1}`,
                phaseInstanceId: state.phase.id,
                actorPlayerId: actor,
                abilityId: `stress-${index < 80 ? 0 : 1}-${index % 5}`,
                declaredTargets: [target],
                submittedAt: at,
                ruleRefs: [],
              },
            }
          : { type: 'record-vote', voterId: actor, targetId: target };
      const start = performance.now();
      const result = commit(command, at);
      duration.push(performance.now() - start);
      if (result.status !== 'accepted') {
        failure = { attemptedCommand: index + 1, status: result.status, issues: result.issues };
        break;
      }
      if ([20, 50, 80, 100].includes(index + 1)) {
        const checkStart = performance.now();
        const validation = api.validateGameState(state);
        const validationMs = performance.now() - checkStart;
        checkpoints.push({
          commands: index + 1,
          snapshot: cost(state),
          history: cost({ undoStack: state.undoStack, redoStack: state.redoStack }),
          undoCount: state.undoStack.length,
          redoCount: state.redoStack.length,
          eventLogBytes,
          maxEventBytes,
          historyTrimWarnings,
          validationMs: Number(validationMs.toFixed(2)),
          valid: validation.valid,
          ...timings(duration),
        });
      }
    }
    report.profiles.push({
      profile,
      playerCount: state.players.length,
      resourceCount: state.resources.length,
      acceptedCommands: state.revision - 3,
      failure,
      checkpoints,
      finalSnapshot: cost(state),
      finalUndoCount: state.undoStack.length,
      eventLogBytes,
      maxEventBytes,
      historyTrimWarnings,
      ...timings(duration),
    });
  }
  const output = JSON.stringify(report, null, 2) + '\n';
  if (process.argv[2]) fs.writeFileSync(process.argv[2], output);
  process.stdout.write(output);
} finally {
  await server.close();
}

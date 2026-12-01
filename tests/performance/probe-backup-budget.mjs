// Reproduce a valid-record / aggregate-backup budget boundary without writing storage.
// Run: node tests/performance/probe-backup-budget.mjs [optional-output.json]
import fs from 'node:fs';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const api = await server.ssrLoadModule('/src/domain/index.ts');
  const f = await server.ssrLoadModule('/tests/domain/fixtures.ts');
  const { measureKnownJson } = await server.ssrLoadModule('/src/domain/history.ts');
  const { validateBundle } = await server.ssrLoadModule('/src/storage/backup.ts');
  let input = { ...f.createInput(100), historyPolicy: 'budgeted-v1' };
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
    scenario: { ...input.scenario, id: 'synthetic-heavy-performance', roles, phases: [phase], presets: [] },
  };
  const created = api.createGame(input);
  if (created.status !== 'accepted') throw new Error(JSON.stringify(created));
  let state = created.nextState;
  const events = [...created.events];
  const commit = (command, at) => {
    const result = f.run(state, command, at);
    state = result.state;
    events.push(result.event);
  };
  commit({
    type: 'set-allocation',
    method: 'manual',
    allocation: state.players.map((player, index) => ({
      playerId: player.id,
      roleId: `stress-role-${index < 80 ? 0 : 1}`,
    })),
  });
  commit({ type: 'start-game' });
  for (let index = 0; index < 100; index += 1) {
    const at = new Date(Date.parse(state.updatedAt) + 1000).toISOString();
    commit(
      {
        type: 'record-intent',
        intent: {
          id: `intent-${index + 1}`,
          phaseInstanceId: state.phase.id,
          actorPlayerId: input.players[index].id,
          abilityId: `stress-${index < 80 ? 0 : 1}-${index % 5}`,
          declaredTargets: [input.players[(index + 1) % 100].id],
          submittedAt: at,
          ruleRefs: [],
        },
      },
      at,
    );
  }
  const bundle = {
    version: 1,
    workspaces: [
      {
        sourceId: 'synthetic-probe',
        label: 'Synthetic probe',
        documents: [{ collection: 'games', id: state.id, revision: state.revision, value: state }],
        events,
      },
    ],
  };
  const metrics = (value) => ({
    ...measureKnownJson(value),
    bytes: Buffer.byteLength(JSON.stringify(value), 'utf8'),
  });
  const eventMetrics = events.map(metrics);
  let storageResult;
  try {
    validateBundle(bundle);
    storageResult = { valid: true };
  } catch (error) {
    storageResult = { valid: false, name: error.name, code: error.code, details: error.details };
  }
  const report = {
    observedAt: new Date().toISOString(),
    profile: '100 players, 500 ability resources, 100 accepted intents',
    documentCount: 1,
    eventCount: events.length,
    revision: state.revision,
    snapshot: metrics(state),
    eventLog: metrics(events),
    bundle: metrics(bundle),
    largestEventNodes: Math.max(...eventMetrics.map((value) => value.nodes)),
    largestEventBytes: Math.max(...eventMetrics.map((value) => value.bytes)),
    domainSnapshotValid: api.validateGameState(state).valid,
    everyDomainEventValid: events.every((event) => api.validateEvent(event).valid),
    storageBundleValidation: storageResult,
  };
  const json = JSON.stringify(report, null, 2) + '\n';
  if (process.argv[2]) fs.writeFileSync(process.argv[2], json);
  process.stdout.write(json);
} finally {
  await server.close();
}

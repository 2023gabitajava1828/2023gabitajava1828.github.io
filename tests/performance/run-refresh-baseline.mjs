// Reproduce the old full-workspace refresh and the new conservative two-record
// refresh after one save. Node/fake-indexeddb evidence, not a browser benchmark.
// Run: node tests/performance/run-refresh-baseline.mjs [output.json]
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import 'fake-indexeddb/auto';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
let store;

try {
  const { openLocalStore } = await server.ssrLoadModule('/src/storage/index.ts');
  const { validateDocument, validateStoredEvent } = await server.ssrLoadModule('/src/app/validation.ts');
  const { createGame } = await server.ssrLoadModule('/src/domain/index.ts');
  const { createInput } = await server.ssrLoadModule('/tests/domain/fixtures.ts');
  let checkedDocuments = 0;
  store = await openLocalStore({
    name: 'synthetic-refresh-performance',
    validateDocument: (...args) => {
      checkedDocuments++;
      validateDocument(...args);
    },
    validateEvent: validateStoredEvent,
  });
  const session = await store.createWorkspace({
    label: 'Synthetic performance fixture',
    protection: { mode: 'plain' },
  });
  const samples = [];
  let fixtureBytes = 0;
  for (let index = 0; index < 100; index++) {
    const result = createGame({
      ...createInput(12),
      id: `synthetic-game-${index}`,
      commandId: `create-${index}`,
      historyPolicy: 'budgeted-v1',
    });
    if (result.status !== 'accepted') throw new Error('Synthetic fixture could not be created');
    fixtureBytes += Buffer.byteLength(JSON.stringify(result.nextState));
    await store.commitGame(session, {
      gameId: result.nextState.id,
      expectedRevision: null,
      snapshot: result.nextState,
      events: result.events,
      commitId: `create-${index}`,
    });
  }
  const full = () =>
    Promise.all(['games', 'groups', 'presets', 'scenarios'].map((name) => store.list(session, name)));
  const paths = {
    previous: () => Promise.all([full(), full()]),
    current: async () => {
      // Worst case: a local notification has already started reading when the
      // commit caller requests its confirmation; the queue safely reads again.
      await store.read(session, 'games', 'synthetic-game-0');
      await store.read(session, 'games', 'synthetic-game-0');
    },
  };
  await paths.previous();
  await paths.current();
  for (let round = 0; round < 7; round++) {
    const order = round % 2 ? ['current', 'previous'] : ['previous', 'current'];
    for (const path of order) {
      checkedDocuments = 0;
      const started = performance.now();
      await paths[path]();
      samples.push({
        round,
        path,
        milliseconds: Number((performance.now() - started).toFixed(2)),
        checkedDocuments,
      });
    }
  }
  const report = {
    observedAt: new Date().toISOString(),
    environment: `Node ${process.versions.node}, Vite SSR, fake-indexeddb, ${process.platform}/${process.arch}`,
    limitations:
      'Synthetic 100-game plain workspace, 12 players per game; measures refresh reads/decode/validation only. Excludes command computation, persistence write, real disk, encryption, DOM, browser scheduling and devices. Seven alternating measured rounds after one warmup per path; no user data.',
    fixture: { games: 100, playersPerGame: 12, snapshotBytes: fixtureBytes },
    profiles: Object.keys(paths).map((path) => {
      const values = samples.filter((sample) => sample.path === path);
      return {
        path,
        repositoryListCalls: path === 'previous' ? 8 : 0,
        repositoryReadCalls: path === 'previous' ? 0 : 2,
        validatedDocuments: values[0].checkedDocuments,
        meanMs: Number(
          (values.reduce((sum, value) => sum + value.milliseconds, 0) / values.length).toFixed(2),
        ),
        samples: values,
      };
    }),
  };
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (process.argv[2]) fs.writeFileSync(process.argv[2], json);
  process.stdout.write(json);
} finally {
  store?.close();
  await server.close();
}

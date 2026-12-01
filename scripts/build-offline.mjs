import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const dist = path.resolve('dist');
await readFile(path.join(dist, 'licenses', 'inventory.json'));
const list = async (dir) =>
  (
    await Promise.all(
      (await readdir(dir, { withFileTypes: true })).map(async (f) =>
        f.isDirectory() ? list(path.join(dir, f.name)) : [path.join(dir, f.name)],
      ),
    )
  ).flat();
const files = (await list(dist))
  .filter((f) => !['sw.js', 'offline-manifest.json', '.nojekyll'].includes(path.basename(f)))
  .sort();
const assets = [];
for (const file of files) {
  const data = await readFile(file);
  assets.push({
    url: './' + path.relative(dist, file).split(path.sep).join('/'),
    sha256: createHash('sha256').update(data).digest('hex'),
    size: data.length,
  });
}
const source = await readFile('src/offline/service-worker.template.js', 'utf8');
// A worker-only correction is a distinct cache generation too. Otherwise a
// failed installation could delete the cache still used by the active worker.
const buildId = createHash('sha256')
  .update(JSON.stringify({ assets, workerSource: source }))
  .digest('hex')
  .slice(0, 20);
const manifest = { version: 1, buildId, assets, totalBytes: assets.reduce((n, a) => n + a.size, 0) };
await writeFile(path.join(dist, 'offline-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(path.join(dist, 'sw.js'), source.replace('__BUILD_MANIFEST__', JSON.stringify(manifest)));
console.log(
  `Offline manifest ${buildId}: ${assets.length} essential files, ${manifest.totalBytes} bytes. This build result is not an offline-browser test.`,
);

import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { it, expect } from 'vitest';

it('gives worker-only updates a new cache generation and excludes deployment control files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mafia-offline-build-'));
  const script = fileURLToPath(new URL('../../scripts/build-offline.mjs', import.meta.url));
  try {
    await mkdir(join(directory, 'dist/licenses'), { recursive: true });
    await mkdir(join(directory, 'src/offline'), { recursive: true });
    await writeFile(join(directory, 'dist/index.html'), '<title>fixed shell</title>');
    await writeFile(join(directory, 'dist/.nojekyll'), '');
    await writeFile(join(directory, 'dist/licenses/inventory.json'), '{}');
    const worker = join(directory, 'src/offline/service-worker.template.js');
    await writeFile(worker, 'const data = __BUILD_MANIFEST__; // original worker');
    execFileSync(process.execPath, [script], { cwd: directory, stdio: 'pipe' });
    const first = JSON.parse(await readFile(join(directory, 'dist/offline-manifest.json'), 'utf8'));
    await writeFile(worker, 'const data = __BUILD_MANIFEST__; // corrected worker');
    execFileSync(process.execPath, [script], { cwd: directory, stdio: 'pipe' });
    const second = JSON.parse(await readFile(join(directory, 'dist/offline-manifest.json'), 'utf8'));
    expect(second.assets).toEqual(first.assets);
    expect(second.buildId).not.toBe(first.buildId);
    expect(second.assets.map((asset) => asset.url)).toEqual(['./index.html', './licenses/inventory.json']);
    expect(await readFile(join(directory, 'dist/sw.js'), 'utf8')).toContain(second.buildId);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

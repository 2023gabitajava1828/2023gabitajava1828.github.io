import { readFile, stat, realpath } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';
import { checkReleaseManifest } from '../src/release/gates.ts';
const stage = process.argv.includes('--post-publish') ? 'post-publish' : 'pre-publish';
const manifest = JSON.parse(await readFile('quality/release-manifest.json', 'utf8'));
const check = checkReleaseManifest(manifest, stage),
  missing = [...check.errors],
  root = await realpath('.');
for (const file of check.evidence) {
  try {
    const actual = await realpath(resolve(root, file)),
      path = relative(root, actual),
      details = await stat(actual);
    if (path.startsWith('..') || isAbsolute(path) || !details.isFile() || details.size === 0)
      missing.push(`Invalid evidence file: ${file}`);
  } catch {
    missing.push(`Evidence file not found: ${file}`);
  }
}
if (manifest.catalogCommitmentFinalized === true) {
  try {
    const catalog = JSON.parse(await readFile('research/release-catalog.json', 'utf8'));
    if (catalog.finalized !== true || !Array.isArray(catalog.commitments) || catalog.commitments.length === 0)
      missing.push('Release catalog has no finalized version commitments');
  } catch {
    missing.push('Finalized release catalog could not be read');
  }
}
if (missing.length) {
  console.error(`PUBLIC RELEASE BLOCKED (${stage})\n${missing.join('\n')}`);
  process.exitCode = 1;
} else
  console.log(
    `${stage} evidence gates passed. This command does not publish. Follow the authorized GitHub Pages procedure and verify the real URL after publication.`,
  );

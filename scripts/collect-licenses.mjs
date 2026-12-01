import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// Explicit inventory of code/font packages distributed in the static output.
// AJV emits the validators at build time; Vite emits its preload helper.
const packages = ['react', 'react-dom', 'scheduler', 'idb', '@fontsource/noto-sans-arabic', 'ajv', 'vite'];
const records = [];
const notices = [
  'THIRD-PARTY NOTICES — MAFIA PLATFORM\n\nThese notices apply to the named third-party components. They do not license scenario source material or imply publisher endorsement.\n',
];
await mkdir('public/licenses', { recursive: true });
for (const name of packages) {
  const directory = `node_modules/${name}`;
  const metadata = JSON.parse(await readFile(`${directory}/package.json`, 'utf8'));
  const license = await readFile(`${directory}/${name === 'vite' ? 'LICENSE.md' : 'LICENSE'}`, 'utf8');
  const filename = name.replace(/[^a-z0-9-]/gi, '_') + '.txt';
  await writeFile(`public/licenses/${filename}`, license);
  records.push({
    name,
    version: metadata.version,
    license: metadata.license,
    file: `./licenses/${filename}`,
    sha256: createHash('sha256').update(license).digest('hex'),
  });
  notices.push(`\n\n===== ${name} ${metadata.version} =====\n\n${license}`);
}
await writeFile('public/licenses/THIRD-PARTY-NOTICES.txt', notices.join(''));
await writeFile(
  'public/licenses/inventory.json',
  JSON.stringify({ schemaVersion: 1, components: records }, null, 2) + '\n',
);
console.log(`Bundled license notices for ${records.length} components.`);

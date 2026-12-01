import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const manifest = JSON.parse(await readFile('dist/offline-manifest.json', 'utf8'));
const failures = [];
for (const asset of manifest.assets) {
  const file = 'dist/' + asset.url.replace(/^\.\//, '');
  try {
    const data = await readFile(file);
    if (createHash('sha256').update(data).digest('hex') !== asset.sha256)
      failures.push(`Hash mismatch: ${file}`);
    if (/\.(css|html)$/.test(file)) {
      const text = data.toString();
      if (/(?:src|href)=["']https?:|@import\s+(?:url\()?['"]https?:|url\(['"]?https?:/i.test(text))
        failures.push(`External runtime asset: ${file}`);
    }
  } catch {
    failures.push(`Missing essential file: ${file}`);
  }
}
await stat('dist/sw.js');
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else
  console.log(
    `Verified ${manifest.assets.length} local assets and hashes; no external HTML/CSS asset references.`,
  );

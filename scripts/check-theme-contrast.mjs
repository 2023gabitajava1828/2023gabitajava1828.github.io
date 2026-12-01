import { readFile, writeFile, mkdir } from 'node:fs/promises';
const css = (await readFile('src/ui/styles.css', 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
function declarations(selector) {
  // Match this project's fixed token selectors independently of formatting.
  // Prettier adds quotes to attribute values and spaces after selector commas.
  const normalize = (value) => value.replace(/\s+/g, '').replace(/["']/g, '');
  const block = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(
    (match) => normalize(match[1]) === normalize(selector),
  )?.[2];
  if (!block) throw new Error(`Missing theme selector: ${selector}`);
  return Object.fromEntries(
    [...block.matchAll(/--([a-z0-9-]+)\s*:\s*(#[a-f0-9]{3,8})\s*(?:;|$)/gi)].map((match) => [
      match[1],
      match[2],
    ]),
  );
}
const base = declarations(':root');
function luminance(hex) {
  let digits = hex.slice(1);
  if (digits.length === 3) digits = [...digits].map((value) => value + value).join('');
  if (digits.length !== 6) throw new Error(`Expected opaque color: ${hex}`);
  const rgb = [0, 2, 4]
    .map((index) => parseInt(digits.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const checks = [];
for (const theme of ['light', 'dark', 'amoled', 'contrast-light', 'contrast-dark'])
  for (const accent of ['garnet', 'violet', 'teal', 'amber']) {
    const tokens = { ...base, ...(theme === 'light' ? {} : declarations(`:root[data-theme=${theme}]`)) };
    if (accent !== 'violet' && !theme.startsWith('contrast')) {
      Object.assign(
        tokens,
        declarations(
          ['dark', 'amoled'].includes(theme)
            ? `:root:is([data-theme=dark],[data-theme=amoled])[data-accent=${accent}]`
            : `:root[data-accent=${accent}]:not([data-theme^=contrast])`,
        ),
      );
    }
    const pairs = [
      ['text', 'bg', 4.5],
      ['text', 'surface', 4.5],
      ['text', 'surface-2', 4.5],
      ['text', 'accent-soft', 4.5],
      ['muted', 'bg', 4.5],
      ['muted', 'surface', 4.5],
      ['muted', 'surface-2', 4.5],
      ['accent', 'surface', 4.5],
      ['accent', 'accent-soft', 4.5],
      ['accent-ink', 'accent', 4.5],
      ['good', 'good-bg', 4.5],
      ['warn', 'warn-bg', 4.5],
      ['danger', 'danger-bg', 4.5],
      ['control-border', 'surface', 3],
      ['accent', 'bg', 3],
    ];
    for (const [foreground, background, minimum] of pairs) {
      if (!tokens[foreground] || !tokens[background])
        throw new Error(`Missing color ${foreground}/${background}: ${JSON.stringify(tokens)}`);
      const ratio = contrast(tokens[foreground], tokens[background]);
      checks.push({ theme, accent, foreground, background, minimum, ratio, passed: ratio >= minimum });
    }
  }
const report = {
  recordedAt: new Date().toISOString(),
  scope: 'Computed opaque design-token pairs only; not a WCAG conformance assessment.',
  references: [
    'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html',
    'https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html',
  ],
  checks,
};
await mkdir('quality/test-runs', { recursive: true });
await writeFile('quality/test-runs/theme-contrast.json', JSON.stringify(report, null, 2) + '\n');
const failed = checks.filter((check) => !check.passed);
console.log(`${checks.length - failed.length}/${checks.length} theme-token contrast checks passed.`);
if (failed.length) {
  console.error(failed);
  process.exitCode = 1;
} else
  console.log(
    `Lowest text ratio: ${Math.min(...checks.filter((check) => check.minimum === 4.5).map((check) => check.ratio)).toFixed(3)}:1`,
  );

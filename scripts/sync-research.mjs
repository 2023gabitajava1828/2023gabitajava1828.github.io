import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { applyResearchUpdates, displayPunctuation } from './research-updates.mjs';
import { auditResearch, renderResearchQuestionsMarkdown } from './research-audit.mjs';

const read = async (name) =>
  JSON.parse(await readFile(new URL(`../research/baseline/${name}.json`, import.meta.url), 'utf8'));
const [scenarios, roles, sources] = await Promise.all(['scenarios', 'roles', 'sources'].map(read));
let catalog = {
  version: 1,
  asOf: '2026-11-23',
  scenarios: scenarios
    .slice(5)
    .filter((r) => r[0])
    .map((r) => ({
      id: r[0],
      recordType: r[1],
      name: r[2],
      creator: r[3],
      fields: r.slice(4, 24),
      sourceIds: String(r[24] || '')
        .split(/[,،؛;\s:]+/)
        .filter(Boolean),
      url: r[25],
      support: 'research',
    })),
  roles: roles
    .slice(5)
    .filter((r) => r[0])
    .map((r) => ({
      id: r[0],
      scenarioId: r[1],
      name: r[2],
      english: r[3],
      team: r[4],
      description: r[5],
      fields: r.slice(6, 16),
      sourceIds: String(r[16] || '')
        .split(/[,،؛;\s:]+/)
        .filter(Boolean),
      url: r[17],
      support: 'research',
    })),
  sources: sources
    .slice(5)
    .filter((r) => r[0])
    .map((r) => ({
      id: r[0],
      title: r[1],
      publisher: r[2],
      url: r[3],
      sourceDate: r[4],
      accessedAt: r[5],
      access: r[6],
      relationship: r[7],
      limits: r[8],
    })),
};
// Research supplements extend the visible registry without editing the frozen
// baseline or promoting descriptive records into executable game definitions.
const additionsUrl = new URL('../research/additions/', import.meta.url);
let additionFiles = [];
const addedRecords = [];
try {
  additionFiles = (await readdir(additionsUrl)).filter((name) => name.endsWith('.json')).sort();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
for (const file of additionFiles) {
  const addition = JSON.parse(await readFile(new URL(file, additionsUrl), 'utf8'));
  if (addition.format !== 'mafia-research-addition' || addition.version !== 1)
    throw new Error(`Unsupported research addition: ${file}`);
  for (const kind of ['scenarios', 'roles', 'sources']) {
    if (!Array.isArray(addition[kind])) throw new Error(`Missing ${kind} in ${file}`);
    const ids = new Set(catalog[kind].map((record) => record.id));
    for (const record of addition[kind]) {
      if (typeof record.id !== 'string' || !record.id || ids.has(record.id))
        throw new Error(`Duplicate or invalid ${kind} ID in ${file}`);
      if (kind !== 'sources') {
        const fieldCount = kind === 'scenarios' ? 20 : 10;
        if (
          record.support !== 'research' ||
          !Array.isArray(record.fields) ||
          record.fields.length !== fieldCount ||
          !record.fields.every((field) => typeof field === 'string') ||
          !Array.isArray(record.sourceIds) ||
          record.sourceIds.length === 0
        )
          throw new Error(`Invalid research-only ${kind} record ${record.id}`);
      }
      ids.add(record.id);
      catalog[kind].push(record);
      if (kind !== 'sources') addedRecords.push(record);
    }
  }
}
const updatesUrl = new URL('../research/updates/', import.meta.url);
let updateFiles = [];
try {
  updateFiles = (await readdir(updatesUrl)).filter((name) => name.endsWith('.json')).sort();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const updates = await Promise.all(
  updateFiles.map(async (file) => JSON.parse(await readFile(new URL(file, updatesUrl), 'utf8'))),
);
catalog = displayPunctuation(applyResearchUpdates(catalog, updates));
// Artwork is authored project metadata. Keep it separate from the publishers'
// rules and correct the stale baseline statement that no icons exist yet.
catalog.sources.push({
  id: 'PROJECT-ART-20261123',
  title: 'آیکون‌های اختصاصی نقش‌ها در این پروژه',
  publisher: 'پروژه پلتفرم مافیا',
  url: '',
  sourceDate: '2026-11-23',
  accessedAt: '2026-11-23',
  access: 'بازبینی SVGهای محلی و آزمون پوشش رجیستری؛ docs/icon-system.md',
  relationship: 'شاهد دارایی تألیفی پروژه، مستقل از قواعد بازی',
  limits: 'تصاویر ناشر استفاده نشده‌اند. وجود آیکون، تایید قواعد یا اجرای خودکار نیست.',
});
for (const role of catalog.roles) {
  role.fields[8] =
    'آیکون اختصاصی SVG، همراه برنامه و قابل استفاده آفلاین؛ طرح تألیفی پروژه است و تصویر ناشر نیست. [PROJECT-ART-20261123]';
  role.sourceIds.push('PROJECT-ART-20261123');
}
catalog.researchAudit = auditResearch(catalog);
const sourceIds = new Set(catalog.sources.map((source) => source.id));
const scenarioIds = new Set(catalog.scenarios.map((scenario) => scenario.id));
for (const record of addedRecords) {
  if (record.sourceIds.some((id) => !sourceIds.has(id)))
    throw new Error(`Unresolved source in research record ${record.id}`);
}
for (const record of addedRecords) {
  if (record.scenarioId !== undefined && !scenarioIds.has(record.scenarioId))
    throw new Error(`Unresolved scenario for role ${record.id}`);
}
await mkdir(new URL('../src/data/', import.meta.url), { recursive: true });
await writeFile(
  new URL('../src/data/research.generated.json', import.meta.url),
  JSON.stringify(catalog, null, 2) + '\n',
);
await writeFile(
  new URL('../research/scenario-questions.generated.md', import.meta.url),
  renderResearchQuestionsMarkdown(catalog),
);
console.log(
  `Research copied with unchanged support: ${catalog.scenarios.length} records, ${catalog.roles.length} role versions, ${catalog.sources.length} sources.`,
);

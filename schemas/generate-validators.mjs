// Build-time only. Runtime consumes the generated functions; it never compiles a schema.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const schema = JSON.parse(fs.readFileSync(path.join(root, 'schemas/scenario.schema.json'), 'utf8'));
const common = { ...schema, $id: 'urn:mafia-platform:domain:1' };
delete common.$ref;
const ajv = new Ajv({ strict: true, allErrors: false, inlineRefs: false, code: { source: true, esm: true } });
ajv.addSchema(common);
const refs = {};
for (const [name, key] of [
  ['scenario', 'checkScenario'], ['game', 'checkGame'], ['command', 'checkCommand'],
  ['event', 'checkEvent'], ['create-game', 'checkCreate'], ['setup', 'checkSetup'],
]) {
  const local = JSON.parse(fs.readFileSync(path.join(root, `schemas/${name}.schema.json`), 'utf8'));
  if (JSON.stringify(local.$defs) !== JSON.stringify(schema.$defs)) throw new Error(`Definition mismatch: ${name}`);
  refs[key] = common.$id + local.$ref;
}
let code = standaloneCode(ajv, refs);
code = code.replaceAll('require("ajv/dist/runtime/ucs2length").default', 'unicodeLength');
code = code.replaceAll('require("ajv/dist/runtime/equal").default', 'jsonEqual');
if (/\brequire\s*\(|\beval\s*\(|new Function\s*\(/.test(code)) throw new Error('Unexpected dynamic runtime dependency');
const header = '// Generated from fixed version-1 schemas. Run node schemas/generate-validators.mjs to regenerate.\n';
const helpers = 'import { unicodeLength, jsonEqual } from "./helpers.js";\n';
fs.writeFileSync(path.join(root, 'src/domain/generated/validators.js'), header + helpers + code + '\n');
process.stdout.write(`Generated fixed validators: ${code.length} bytes.\n`);

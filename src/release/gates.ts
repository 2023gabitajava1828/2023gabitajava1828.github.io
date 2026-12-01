/** Closed lists prevent a deleted/empty gate list from accidentally authorizing release. */
export const REQUIRED_FEATURE_IDS = Object.freeze(
  Array.from({ length: 30 }, (_, index) => `F${String(index + 1).padStart(2, '0')}`),
);
export const REQUIRED_VALIDATION_IDS = Object.freeze([
  'unit-domain',
  'unit-storage',
  'security-import',
  'privacy-projection',
  'offline-cold-browser',
  'multi-tab-browser',
  'android-device',
  'ios-device',
  'desktop-matrix',
  'accessibility-manual',
  'performance-100',
  'moderator-study',
  'novice-study',
  'source-rules-review',
  'github-pages-path',
  'github-pages-url',
]);
export interface ReleaseCheck {
  readonly errors: readonly string[];
  readonly evidence: readonly string[];
}
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
export function checkReleaseManifest(
  value: unknown,
  stage: 'pre-publish' | 'post-publish' = 'pre-publish',
): ReleaseCheck {
  const errors: string[] = [],
    evidence: string[] = [];
  if (!record(value)) return { errors: ['Manifest must be an object'], evidence };
  if (value.schemaVersion !== 1) errors.push('Unsupported release manifest version');
  if (!['release-candidate', ...(stage === 'post-publish' ? ['released'] : [])].includes(String(value.phase)))
    errors.push('The build is not a release candidate');
  if (value.publicReleaseAllowed !== true) errors.push('Public release is not allowed');
  if (value.catalogCommitmentFinalized !== true) errors.push('The exact release catalog is not finalized');
  for (const [kind, expected] of [
    ['features', REQUIRED_FEATURE_IDS],
    ['validation', REQUIRED_VALIDATION_IDS],
  ] as const) {
    const list = value[kind];
    if (!Array.isArray(list)) {
      errors.push(`${kind}: missing gate list`);
      continue;
    }
    const seen = new Set<string>();
    for (const gate of list) {
      if (!record(gate) || typeof gate.id !== 'string') {
        errors.push(`${kind}: invalid gate`);
        continue;
      }
      const id = gate.id;
      if (!expected.includes(id)) errors.push(`${kind}: unknown gate ${id}`);
      if (seen.has(id)) errors.push(`${kind}: duplicated gate ${id}`);
      seen.add(id);
      // The real URL is verified after the authorized first publication; base-path is a separate preflight.
      if (id === 'github-pages-url' && stage === 'pre-publish') continue;
      if (gate.status !== 'passed') {
        errors.push(`${id}: ${String(gate.status)}`);
        continue;
      }
      if (
        typeof gate.verifiedAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(gate.verifiedAt) ||
        !Number.isFinite(Date.parse(gate.verifiedAt))
      )
        errors.push(`${id}: missing verification timestamp`);
      if (!Array.isArray(gate.evidence) || gate.evidence.length === 0) {
        errors.push(`${id}: missing evidence`);
        continue;
      }
      for (const path of gate.evidence) {
        if (
          typeof path !== 'string' ||
          !path ||
          path.startsWith('/') ||
          path.includes('\\') ||
          path.split('/').some((part) => part === '..' || part === '.' || !part) ||
          /^[a-z]+:/i.test(path)
        )
          errors.push(`${id}: invalid evidence path`);
        else evidence.push(path);
      }
    }
    for (const id of expected) if (!seen.has(id)) errors.push(`${kind}: missing gate ${id}`);
  }
  return { errors, evidence: [...new Set(evidence)] };
}

import { describe, it, expect } from 'vitest';
import { checkReleaseManifest, REQUIRED_FEATURE_IDS, REQUIRED_VALIDATION_IDS } from '../../src/release/gates';
const passed = (id: string) => ({
  id,
  status: 'passed',
  evidence: ['quality/verified-report.md'],
  verifiedAt: '2026-11-23T10:00:00Z',
});
const valid = () => ({
  schemaVersion: 1,
  phase: 'release-candidate',
  publicReleaseAllowed: true,
  catalogCommitmentFinalized: true,
  features: REQUIRED_FEATURE_IDS.map(passed),
  validation: REQUIRED_VALIDATION_IDS.map(passed),
});
describe('release evidence cannot be bypassed by dropping requirements', () => {
  it('blocks an empty or malformed manifest', () => {
    expect(checkReleaseManifest(null).errors.length).toBeGreaterThan(0);
    const manifest = valid();
    manifest.features = [];
    manifest.validation = [];
    const result = checkReleaseManifest(manifest);
    expect(result.errors).toContain('features: missing gate F01');
    expect(result.errors).toContain('features: missing gate F30');
    expect(result.errors).toContain('validation: missing gate ios-device');
  });
  it('blocks removed, duplicated, unknown and unverified gates', () => {
    const manifest = valid();
    manifest.features[0] = passed('F02');
    manifest.validation.push(passed('unknown'));
    manifest.features[2].evidence = [];
    const result = checkReleaseManifest(manifest);
    expect(result.errors).toContain('features: duplicated gate F02');
    expect(result.errors).toContain('features: missing gate F01');
    expect(result.errors).toContain('validation: unknown gate unknown');
    expect(result.errors).toContain('F03: missing evidence');
  });
  it('does not mistake an internal checkpoint for release authorization', () => {
    const manifest = valid();
    manifest.publicReleaseAllowed = false;
    manifest.catalogCommitmentFinalized = false;
    manifest.phase = 'internal-development';
    expect(checkReleaseManifest(manifest).errors).toHaveLength(3);
  });
  it('requires repository-local evidence and an explicit verification date', () => {
    const manifest = valid();
    manifest.features[0].evidence = ['../private/file', '/tmp/result', 'https://example.com', 'a\\b'];
    manifest.features[0].verifiedAt = 'yesterday';
    expect(checkReleaseManifest(manifest).errors).toHaveLength(5);
  });
  it('separates base-path readiness from verification of the published URL', () => {
    const manifest = valid();
    manifest.validation.find((gate) => gate.id === 'github-pages-url')!.status = 'pending';
    expect(checkReleaseManifest(manifest, 'pre-publish').errors).toEqual([]);
    expect(checkReleaseManifest(manifest, 'post-publish').errors).toContain('github-pages-url: pending');
    manifest.validation.find((gate) => gate.id === 'github-pages-path')!.status = 'pending';
    expect(checkReleaseManifest(manifest).errors).toContain('github-pages-path: pending');
  });
});

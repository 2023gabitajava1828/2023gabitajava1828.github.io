import { describe, expect, it, vi } from 'vitest';
import { parseBackup, serializeBackup, validateBundle, type BackupBundle } from '../../src/storage/backup';
import { LIMITS } from '../../src/storage/json';

function data(count: number) {
  return { values: Array.from({ length: 5 }, () => Array<number>(count).fill(0)) };
}
function bundle(values: unknown[]): unknown {
  return {
    version: 1,
    workspaces: [
      {
        sourceId: 'budget-fixture',
        label: 'Synthetic budget fixture',
        documents: values.map((value, index) => ({
          collection: 'settings',
          id: `record-${index}`,
          revision: 1,
          value,
        })),
        events: [],
      },
    ],
  };
}

describe('backup per-record and aggregate budgets', () => {
  it.each(['plain', 'encrypted'] as const)(
    'round-trips %s data above 500k aggregate nodes when each record is within budget',
    async (mode) => {
      // Two independent ~300k-node records; no single record exceeds 500k.
      const source = validateBundle(bundle([data(60_000), data(60_000)]));
      const passphrase = mode === 'encrypted' ? 'synthetic portable budget phrase' : undefined;
      const file = await serializeBackup(source, passphrase);
      expect(file.size).toBeLessThan(LIMITS.fileBytes);
      const parsed = await parseBackup(file, passphrase);
      expect(parsed.encrypted).toBe(mode === 'encrypted');
      expect(parsed.bundle.workspaces[0].documents).toHaveLength(2);
      expect(
        (parsed.bundle.workspaces[0].documents[1].value as { values: number[][] }).values[4],
      ).toHaveLength(60_000);
    },
  );

  it('keeps the 500k-node limit for a single record instead of granting it the aggregate budget', () => {
    expect(() => validateBundle(bundle([data(100_000)]))).toThrowError(
      expect.objectContaining({ code: 'LIMIT_EXCEEDED', details: { limit: 'nodes' } }),
    );
  });

  it('refuses encrypted base64 expansion before constructing a Blob or deriving a password key', async () => {
    const chunk = 'x'.repeat(1024 * 1024 - 16);
    const source = bundle([{ chunks: Array<string>(50).fill(chunk) }]) as BackupBundle;
    const constructBlob = vi.spyOn(globalThis, 'Blob');
    const derive = vi.spyOn(crypto.subtle, 'deriveKey');
    await expect(serializeBackup(source, 'synthetic oversized phrase')).rejects.toMatchObject({
      code: 'BACKUP_TOO_LARGE',
    });
    expect(constructBlob).not.toHaveBeenCalled();
    expect(derive).not.toHaveBeenCalled();
    constructBlob.mockRestore();
    derive.mockRestore();
  });
});

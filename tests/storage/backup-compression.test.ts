import { afterEach, describe, expect, it, vi } from 'vitest';
import legacy from './fixtures/backup-v1.json';
import { parseBackup, serializeBackup, type BackupBundle } from '../../src/storage/backup';
import { COMPRESSION_LIMITS, decompressGzip } from '../../src/storage/compression';
import { LIMITS } from '../../src/storage/json';
import { gameCommit, makeStore, rawDatabase } from './helpers';

const passphrase = 'synthetic compressed backup phrase';
const encoder = new TextEncoder();

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
    .join(',')}}`;
}

function base64(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

function binary(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

async function rechecksum(envelope: Record<string, unknown>): Promise<string> {
  const { checksum: _checksum, ...header } = envelope;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(canonical(header))));
  return JSON.stringify({ ...header, checksum: { name: 'SHA-256', value: base64(digest) } });
}

function smallBundle(): BackupBundle {
  return structuredClone(legacy.plain.payload) as BackupBundle;
}

async function compressedEnvelope() {
  return JSON.parse(await (await serializeBackup(smallBundle(), undefined, undefined, 'gzip')).text());
}

async function gzipText(text: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(
    await new Response(
      new Blob([encoder.encode(text)]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer(),
  );
}

function concatenate(...members: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(members.reduce((total, member) => total + member.length, 0));
  let offset = 0;
  for (const member of members) {
    output.set(member, offset);
    offset += member.length;
  }
  return output;
}

async function gzipEnvelope(compressed: Uint8Array<ArrayBuffer>, uncompressedBytes: number) {
  return rechecksum({
    format: 'mafia-platform-backup',
    version: 2,
    createdAt: '2026-12-01T10:00:00.000Z',
    mode: 'plain',
    compression: { name: 'gzip', compressedBytes: compressed.length, uncompressedBytes },
    payload: base64(compressed),
  });
}

async function independentGzipEnvelope(payload: unknown) {
  const text = JSON.stringify(payload);
  return gzipEnvelope(await gzipText(text), encoder.encode(text).length);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('versioned compressed backup envelopes', () => {
  it.each(['plain', 'encrypted'] as const)(
    'imports an independently generated fixed v1 %s fixture',
    async (mode) => {
      // The fixture was produced with node:crypto, without storage serialization helpers.
      const parsed = await parseBackup(
        JSON.stringify(legacy[mode]),
        mode === 'encrypted' ? 'synthetic legacy fixture phrase' : undefined,
      );
      expect(parsed.version).toBe(1);
      expect(parsed.compression).toBeUndefined();
      expect(parsed.bundle).toEqual(legacy.plain.payload);
      expect(parsed.encrypted).toBe(mode === 'encrypted');
    },
  );

  it('keeps default export at v1 and requires explicit gzip selection', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(legacy.plain.createdAt));
    const file = await serializeBackup(smallBundle());
    const envelope = JSON.parse(await file.text());
    expect(envelope).toEqual(legacy.plain);
    await expect(serializeBackup(smallBundle(), undefined, undefined, 'zip' as 'gzip')).rejects.toMatchObject(
      { code: 'INVALID_DATA' },
    );
  });

  it('encrypts raw gzip bytes under the published v2 header', async () => {
    const file = await serializeBackup(smallBundle(), passphrase, undefined, 'gzip');
    const envelope = JSON.parse(await file.text());
    const { ciphertext, ...header } = envelope;
    const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, [
      'deriveKey',
    ]);
    const key = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: binary(envelope.kdf.salt),
        iterations: envelope.kdf.iterations,
      },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );
    const clear = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: binary(envelope.cipher.iv),
        tagLength: 128,
        additionalData: encoder.encode(canonical(header)),
      },
      key,
      binary(ciphertext),
    );
    const bytes = new Uint8Array(clear);
    expect([...bytes.slice(0, 2)]).toEqual([0x1f, 0x8b]);
    expect(bytes.length).toBe(envelope.compression.compressedBytes);
    const text = await new Response(
      new Blob([clear]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).text();
    expect(text).toBe(canonical(legacy.plain.payload));
  });

  it.each(['plain', 'encrypted'] as const)(
    'round-trips a 55 MB single-game journal as v2 %s without dropping events',
    async (mode) => {
      const note = 'synthetic journal '.repeat(32_353).slice(0, 550_000);
      const events = Array.from(
        { length: 100 },
        (_, index) => gameCommit({ revision: index + 1, secret: note }).events[0]!,
      );
      const snapshot = gameCommit({ revision: 100 }).snapshot;
      const source: BackupBundle = {
        version: 1,
        workspaces: [
          {
            sourceId: 'large-journal-fixture',
            label: 'Synthetic large journal',
            documents: [
              {
                collection: 'games',
                id: snapshot.id,
                revision: 100,
                value:
                  snapshot as unknown as BackupBundle['workspaces'][number]['documents'][number]['value'],
              },
            ],
            events: events as unknown as BackupBundle['workspaces'][number]['events'],
          },
        ],
      };
      const phrase = mode === 'encrypted' ? passphrase : undefined;
      await expect(serializeBackup(source, passphrase)).rejects.toMatchObject({ code: 'BACKUP_TOO_LARGE' });
      const file = await serializeBackup(source, phrase, undefined, 'gzip');
      const envelope = JSON.parse(await file.text());
      expect(envelope.version).toBe(2);
      expect(envelope.compression.uncompressedBytes).toBeGreaterThan(48 * 1024 * 1024);
      expect(envelope.compression.uncompressedBytes).toBeLessThan(LIMITS.fileBytes);
      expect(file.size).toBeLessThan(LIMITS.fileBytes);
      const parsed = await parseBackup(file, phrase);
      expect(parsed).toMatchObject({ version: 2, compression: 'gzip', encrypted: mode === 'encrypted' });
      const restored = parsed.bundle.workspaces[0]!;
      expect(restored.documents[0]!.value).toEqual(snapshot);
      expect(restored.events).toHaveLength(100);
      for (let index = 0; index < 100; index++) {
        const event = restored.events[index] as {
          sequence: number;
          revision: number;
          payload: { secret: string };
        };
        expect(event.sequence).toBe(index + 1);
        expect(event.revision).toBe(index + 1);
        expect(event.payload.secret).toBe(note);
      }
    },
    30_000,
  );

  it('authenticates compression metadata before opening encrypted data', async () => {
    const file = await serializeBackup(smallBundle(), passphrase, undefined, 'gzip');
    const envelope = JSON.parse(await file.text());
    envelope.compression.uncompressedBytes++;
    const decoder = vi.spyOn(globalThis, 'DecompressionStream');
    await expect(parseBackup(JSON.stringify(envelope), passphrase)).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    expect(decoder).not.toHaveBeenCalled();
    await expect(parseBackup(file, 'synthetic wrong backup phrase')).rejects.toMatchObject({
      code: 'INVALID_PASSPHRASE_OR_CORRUPT',
    });
    expect(decoder).not.toHaveBeenCalled();
  });

  it('checks the plain checksum before opening gzip data', async () => {
    const envelope = await compressedEnvelope();
    envelope.compression.uncompressedBytes++;
    const decoder = vi.spyOn(globalThis, 'DecompressionStream');
    await expect(parseBackup(JSON.stringify(envelope), undefined)).rejects.toMatchObject({
      code: 'CORRUPT_BACKUP',
    });
    expect(decoder).not.toHaveBeenCalled();
  });

  it.each(['truncated', 'crc', 'trailing'] as const)(
    'rejects %s gzip after a valid plain checksum',
    async (damage) => {
      const envelope = await compressedEnvelope();
      let bytes = binary(envelope.payload);
      if (damage === 'truncated') bytes = bytes.slice(0, -8);
      else if (damage === 'crc') bytes[bytes.length - 8] ^= 1;
      else bytes = new Uint8Array([...bytes, 1, 2, 3]);
      envelope.payload = base64(bytes);
      envelope.compression.compressedBytes = bytes.byteLength;
      await expect(parseBackup(await rechecksum(envelope), undefined)).rejects.toMatchObject({
        code: 'CORRUPT_BACKUP',
      });
    },
  );

  it.each(['split-json', 'empty-first'] as const)(
    'bounds %s members according to native gzip support',
    async (shape) => {
      const text = JSON.stringify(legacy.plain.payload);
      const split = shape === 'split-json' ? Math.floor(text.length / 2) : 0;
      const bytes = concatenate(await gzipText(text.slice(0, split)), await gzipText(text.slice(split)));
      const file = await gzipEnvelope(bytes, encoder.encode(text).length);
      let native: ArrayBuffer;
      try {
        native = await new Response(
          new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer();
      } catch {
        await expect(parseBackup(file, undefined)).rejects.toMatchObject({ code: 'CORRUPT_BACKUP' });
        return;
      }
      expect(new TextDecoder().decode(native)).toBe(text);
      expect((await parseBackup(file, undefined)).bundle).toEqual(legacy.plain.payload);
      const wrongSize = JSON.parse(file);
      wrongSize.compression.uncompressedBytes--;
      await expect(parseBackup(await rechecksum(wrongSize), undefined)).rejects.toMatchObject({
        code: 'CORRUPT_BACKUP',
      });
    },
  );

  it('rejects a corrupt later member instead of accepting a valid JSON prefix', async () => {
    const text = JSON.stringify(legacy.plain.payload);
    const later = await gzipText(' ');
    later[later.length - 8] ^= 1;
    const bytes = concatenate(await gzipText(text), later);
    await expect(
      parseBackup(await gzipEnvelope(bytes, encoder.encode(text + ' ').length), undefined),
    ).rejects.toMatchObject({ code: 'CORRUPT_BACKUP' });
  });

  it('never ignores an additional decoded JSON document', async () => {
    const text = JSON.stringify(legacy.plain.payload);
    const bytes = concatenate(await gzipText(text), await gzipText('{}'));
    try {
      await parseBackup(await gzipEnvelope(bytes, encoder.encode(text + '{}').length), undefined);
      expect.fail('An additional JSON document must not be ignored');
    } catch (error) {
      expect(['CORRUPT_BACKUP', 'INVALID_JSON']).toContain((error as { code: string }).code);
    }
  });

  it.each(['size', 'ratio', 'exact', 'compressed-size', 'algorithm', 'extra'] as const)(
    'rejects forged %s metadata and never trusts a declared budget',
    async (damage) => {
      const envelope = await compressedEnvelope();
      if (damage === 'size') envelope.compression.uncompressedBytes = LIMITS.fileBytes + 1;
      else if (damage === 'ratio')
        envelope.compression.uncompressedBytes =
          envelope.compression.compressedBytes * COMPRESSION_LIMITS.maxRatio + 1;
      else if (damage === 'exact') envelope.compression.uncompressedBytes++;
      else if (damage === 'compressed-size') envelope.compression.compressedBytes++;
      else if (damage === 'algorithm') envelope.compression.name = 'zip';
      else envelope.compression.raiseLimit = true;
      const input = await rechecksum(envelope);
      await expect(parseBackup(input, undefined)).rejects.toMatchObject({
        code:
          damage === 'exact'
            ? 'CORRUPT_BACKUP'
            : damage === 'size' || damage === 'ratio'
              ? 'LIMIT_EXCEEDED'
              : 'INVALID_DATA',
      });
    },
  );

  it('rejects an oversized declared expansion before constructing a decoder', async () => {
    const envelope = await compressedEnvelope();
    envelope.compression.uncompressedBytes = LIMITS.fileBytes + 1;
    const decoder = vi.spyOn(globalThis, 'DecompressionStream');
    await expect(parseBackup(await rechecksum(envelope), undefined)).rejects.toMatchObject({
      code: 'LIMIT_EXCEEDED',
      details: { limit: 'decompressedBytes' },
    });
    expect(decoder).not.toHaveBeenCalled();
  });

  it('applies the original string and forbidden-key checks after decompressing', async () => {
    const oversized = smallBundle();
    (oversized.workspaces[0]!.documents[0]! as { value: unknown }).value = {
      text: 'x'.repeat(LIMITS.stringBytes + 1),
    };
    await expect(parseBackup(await independentGzipEnvelope(oversized), undefined)).rejects.toMatchObject({
      code: 'LIMIT_EXCEEDED',
      details: { limit: 'stringBytes' },
    });
    const unsafe = smallBundle();
    (unsafe.workspaces[0]!.documents[0]! as { value: unknown }).value = JSON.parse(
      '{"__proto__":{"polluted":true}}',
    );
    await expect(parseBackup(await independentGzipEnvelope(unsafe), undefined)).rejects.toMatchObject({
      code: 'INVALID_DATA',
    });
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('keeps the per-record node ceiling under the aggregate compressed-file budget', async () => {
    const source = smallBundle();
    (source.workspaces[0]!.documents[0]! as { value: unknown }).value = {
      rows: Array.from({ length: 5 }, () => Array<number>(100_000).fill(0)),
    };
    await expect(parseBackup(await independentGzipEnvelope(source), undefined)).rejects.toMatchObject({
      code: 'LIMIT_EXCEEDED',
      details: { limit: 'nodes' },
    });
  });

  it('fails explicitly when native gzip is unavailable without deriving a key or making a plaintext download', async () => {
    const envelope = await compressedEnvelope();
    vi.stubGlobal('CompressionStream', undefined);
    const derive = vi.spyOn(crypto.subtle, 'deriveKey');
    const blob = vi.spyOn(globalThis, 'Blob');
    await expect(serializeBackup(smallBundle(), passphrase, undefined, 'gzip')).rejects.toMatchObject({
      code: 'COMPRESSION_UNAVAILABLE',
    });
    expect(derive).not.toHaveBeenCalled();
    expect(blob).not.toHaveBeenCalled();
    vi.stubGlobal('DecompressionStream', undefined);
    await expect(parseBackup(JSON.stringify(envelope), undefined)).rejects.toMatchObject({
      code: 'COMPRESSION_UNAVAILABLE',
    });
  });
});

function stalledDecoder(name: 'DecompressionStream' | 'CompressionStream' = 'DecompressionStream') {
  let resume!: (value: ReadableStreamReadResult<Uint8Array>) => void;
  const reader = {
    read: vi.fn(
      () =>
        new Promise<ReadableStreamReadResult<Uint8Array>>((resolve) => {
          resume = resolve;
        }),
    ),
    cancel: vi.fn(async () => undefined),
  };
  const writer = {
    write: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
  };
  const decoder = vi.fn(function () {
    return { readable: { getReader: () => reader }, writable: { getWriter: () => writer } };
  });
  vi.stubGlobal(name, decoder);
  return { reader, writer, decoder, resume: () => resume({ done: true, value: undefined }) };
}

describe('compressed stream cancellation and atomic restore', () => {
  it('aborts compression without deriving a key or returning a Blob', async () => {
    const stalled = stalledDecoder('CompressionStream');
    const abort = new AbortController();
    const blob = vi.spyOn(globalThis, 'Blob');
    const derive = vi.spyOn(crypto.subtle, 'deriveKey');
    const result = serializeBackup(smallBundle(), passphrase, abort.signal, 'gzip');
    const rejected = expect(result).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    await vi.waitFor(() => expect(stalled.reader.read).toHaveBeenCalled());
    abort.abort();
    await rejected;
    expect(stalled.reader.cancel).toHaveBeenCalled();
    expect(stalled.writer.abort).toHaveBeenCalled();
    expect(blob).not.toHaveBeenCalled();
    expect(derive).not.toHaveBeenCalled();
    stalled.resume();
  });

  it('cancels both stream ends at the time budget', async () => {
    const envelope = await compressedEnvelope();
    const stalled = stalledDecoder();
    vi.useFakeTimers();
    const result = decompressGzip(binary(envelope.payload), envelope.compression);
    const rejected = expect(result).rejects.toMatchObject({
      code: 'LIMIT_EXCEEDED',
      details: { limit: 'compressionTime' },
    });
    await vi.advanceTimersByTimeAsync(COMPRESSION_LIMITS.timeMs);
    await rejected;
    expect(stalled.reader.cancel).toHaveBeenCalled();
    expect(stalled.writer.abort).toHaveBeenCalled();
    stalled.resume();
  });

  it('aborts staging during decompression, issues no token and preserves existing data', async () => {
    const envelope = await compressedEnvelope();
    const { store } = await makeStore();
    const existing = await store.createWorkspace({
      label: 'Preserved fixture',
      protection: { mode: 'plain' },
    });
    await store.put(existing, 'settings', 'keep', { unchanged: true }, { expectedRevision: null });
    const stalled = stalledDecoder();
    const abort = new AbortController();
    const result = store.stageImport(JSON.stringify(envelope), { signal: abort.signal });
    const rejected = expect(result).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    await vi.waitFor(() => expect(stalled.reader.read).toHaveBeenCalled());
    abort.abort();
    await rejected;
    expect(stalled.reader.cancel).toHaveBeenCalled();
    expect(stalled.writer.abort).toHaveBeenCalled();
    stalled.resume();
    expect(await store.listWorkspaces()).toHaveLength(1);
    expect((await store.read(existing, 'settings', 'keep'))?.value).toEqual({ unchanged: true });
  });

  it('invalidates a pending compressed stage during reset', async () => {
    const envelope = await compressedEnvelope();
    const { store } = await makeStore();
    const stalled = stalledDecoder();
    const result = store.stageImport(JSON.stringify(envelope));
    const rejected = expect(result).rejects.toMatchObject({ code: 'OPERATION_ABORTED' });
    await vi.waitFor(() => expect(stalled.reader.read).toHaveBeenCalled());
    await store.resetAllData();
    await rejected;
    expect(stalled.reader.cancel).toHaveBeenCalled();
    expect(stalled.writer.abort).toHaveBeenCalled();
    stalled.resume();
    expect(await store.listWorkspaces()).toEqual([]);
  });

  it('rejects corrupted or unauthenticated stages before any data write', async () => {
    const envelope = await compressedEnvelope();
    const encrypted = await serializeBackup(smallBundle(), passphrase, undefined, 'gzip');
    const target = await makeStore();
    const existing = await target.store.createWorkspace({
      label: 'Preserved fixture',
      protection: { mode: 'plain' },
    });
    await target.store.put(existing, 'settings', 'keep', { unchanged: true }, { expectedRevision: null });
    const bytes = binary(envelope.payload).slice(0, -8);
    envelope.payload = base64(bytes);
    envelope.compression.compressedBytes = bytes.length;
    const corrupt = await rechecksum(envelope);
    const write = vi.spyOn(IDBObjectStore.prototype, 'add');
    await expect(target.store.stageImport(corrupt)).rejects.toMatchObject({ code: 'CORRUPT_BACKUP' });
    await expect(
      target.store.stageImport(encrypted, { passphrase: 'synthetic wrong fixture phrase' }),
    ).rejects.toMatchObject({ code: 'INVALID_PASSPHRASE_OR_CORRUPT' });
    expect(write).not.toHaveBeenCalled();
    expect(await target.store.listWorkspaces()).toHaveLength(1);
    expect((await target.store.read(existing, 'settings', 'keep'))?.value).toEqual({ unchanged: true });
  });

  it.each(['plain', 'encrypted'] as const)(
    'stages and restores %s v2 into a fresh workspace, rolling quota failures back',
    async (mode) => {
      const source = await makeStore();
      const session = await source.store.createWorkspace({
        label: 'Source fixture',
        protection: { mode: 'plain' },
      });
      await source.store.commitGame(session, gameCommit());
      await source.store.put(
        session,
        'groups',
        'second',
        { members: ['synthetic'] },
        { expectedRevision: null },
      );
      const file = await source.store.exportBackup(
        { kind: 'workspaces', sessions: [session] },
        { compression: 'gzip', ...(mode === 'encrypted' ? { passphrase } : {}) },
      );
      const target = await makeStore();
      const existing = await target.store.createWorkspace({
        label: 'Keep fixture',
        protection: { mode: 'plain' },
      });
      await target.store.put(existing, 'settings', 'keep', { unchanged: true }, { expectedRevision: null });
      const stage = await target.store.stageImport(file, mode === 'encrypted' ? { passphrase } : {});
      expect(stage.summary).toMatchObject({
        version: 2,
        compression: 'gzip',
        encrypted: mode === 'encrypted',
        gameCount: 1,
        eventCount: 1,
      });
      expect(Object.isFrozen(stage.summary)).toBe(true);
      expect(await target.store.listWorkspaces()).toHaveLength(1);
      const original = IDBObjectStore.prototype.add;
      const fail = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (
        this: IDBObjectStore,
        value: unknown,
        key?: IDBValidKey,
      ) {
        if (this.name === 'documents' && (value as { id?: string }).id === 'second')
          throw new DOMException('synthetic quota', 'QuotaExceededError');
        return original.call(this, value, key);
      });
      await expect(
        target.store.restoreImport(stage, { protection: { mode: 'plain' } }),
      ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
      expect(await target.store.listWorkspaces()).toHaveLength(1);
      const raw = await rawDatabase(target.name);
      expect(await raw.count('documents')).toBe(1);
      expect((await target.store.read(existing, 'settings', 'keep'))?.value).toEqual({ unchanged: true });
      fail.mockRestore();
      const restored = await target.store.restoreImport(stage, { protection: { mode: 'plain' } });
      expect(restored[0]!.id).not.toBe(session.workspaceId);
      const recovered = await target.store.unlockWorkspace(restored[0]!.id);
      expect((await target.store.read(recovered, 'games', 'fixture-game'))?.value).toEqual(
        gameCommit().snapshot,
      );
      expect(await target.store.readGameEvents(recovered, 'fixture-game')).toEqual(gameCommit().events);
      await expect(
        target.store.restoreImport(stage, { protection: { mode: 'plain' } }),
      ).rejects.toMatchObject({ code: 'INVALID_IMPORT_TOKEN' });
    },
  );
});

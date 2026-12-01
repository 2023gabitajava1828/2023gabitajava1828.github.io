import { StorageError } from './errors';
import { exactKeys, integer, LIMITS, object } from './json';
import { awaitAbortable, checkAbort } from './operation';

export const COMPRESSION_LIMITS = Object.freeze({ maxRatio: 2048, timeMs: 30_000, chunkBytes: 64 * 1024 });

export interface GzipMetadata {
  readonly name: 'gzip';
  readonly compressedBytes: number;
  readonly uncompressedBytes: number;
}

export function validateGzipMetadata(value: unknown): GzipMetadata {
  const metadata = object(value);
  exactKeys(metadata, ['name', 'compressedBytes', 'uncompressedBytes']);
  if (metadata.name !== 'gzip') throw new StorageError('INVALID_DATA');
  integer(metadata.compressedBytes, 1);
  integer(metadata.uncompressedBytes, 1);
  if (metadata.compressedBytes > LIMITS.fileBytes)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'compressedBytes' });
  if (metadata.uncompressedBytes > LIMITS.fileBytes)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'decompressedBytes' });
  if (metadata.uncompressedBytes > metadata.compressedBytes * COMPRESSION_LIMITS.maxRatio)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'compressionRatio' });
  return metadata as unknown as GzipMetadata;
}

async function transformBytes(
  input: Uint8Array<ArrayBuffer>,
  mode: 'compress' | 'decompress',
  expectedBytes: number | undefined,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  checkAbort(signal);
  const Stream = mode === 'compress' ? globalThis.CompressionStream : globalThis.DecompressionStream;
  if (typeof Stream !== 'function') throw new StorageError('COMPRESSION_UNAVAILABLE');
  let stream: CompressionStream | DecompressionStream;
  try {
    stream = new Stream('gzip');
  } catch {
    throw new StorageError('COMPRESSION_UNAVAILABLE');
  }
  const reader = stream.readable.getReader();
  const writer = stream.writable.getWriter();
  const controller = new AbortController();
  const deadline = performance.now() + COMPRESSION_LIMITS.timeMs;
  let timedOut = false;
  const checkTime = () => {
    if (performance.now() >= deadline) {
      timedOut = true;
      throw new StorageError('LIMIT_EXCEEDED', { limit: 'compressionTime' });
    }
  };
  const cancel = () => {
    controller.abort();
    void reader.cancel().catch(() => undefined);
    void writer.abort().catch(() => undefined);
  };
  const timeout = setTimeout(() => {
    timedOut = true;
    cancel();
  }, COMPRESSION_LIMITS.timeMs);
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const write = async () => {
    for (let offset = 0; offset < input.length; offset += COMPRESSION_LIMITS.chunkBytes) {
      checkAbort(controller.signal);
      checkTime();
      await writer.write(input.subarray(offset, offset + COMPRESSION_LIMITS.chunkBytes));
    }
    await writer.close();
  };
  const read = async () => {
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      checkAbort(controller.signal);
      checkTime();
      const { done, value } = await reader.read();
      checkAbort(controller.signal);
      checkTime();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw new StorageError('CORRUPT_BACKUP');
      length += value.byteLength;
      if (length > LIMITS.fileBytes)
        throw new StorageError('LIMIT_EXCEEDED', {
          limit: mode === 'compress' ? 'compressedBytes' : 'decompressedBytes',
        });
      if (expectedBytes !== undefined && length > expectedBytes) throw new StorageError('CORRUPT_BACKUP');
      chunks.push(value);
    }
    if (expectedBytes !== undefined && length !== expectedBytes) throw new StorageError('CORRUPT_BACKUP');
    const output = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      checkTime();
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return output;
  };
  try {
    const [, output] = await awaitAbortable(() => Promise.all([write(), read()]), controller.signal);
    checkAbort(signal);
    return output;
  } catch (error) {
    cancel();
    if (signal?.aborted) throw new StorageError('OPERATION_ABORTED');
    if (timedOut) throw new StorageError('LIMIT_EXCEEDED', { limit: 'compressionTime' });
    if (error instanceof StorageError) throw error;
    throw new StorageError('CORRUPT_BACKUP');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function compressGzip(
  input: Uint8Array<ArrayBuffer>,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; metadata: GzipMetadata }> {
  if (!input.byteLength) throw new StorageError('INVALID_DATA');
  if (input.byteLength > LIMITS.fileBytes)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'decompressedBytes' });
  const bytes = await transformBytes(input, 'compress', undefined, signal);
  const metadata = validateGzipMetadata({
    name: 'gzip',
    compressedBytes: bytes.byteLength,
    uncompressedBytes: input.byteLength,
  });
  return { bytes, metadata };
}

/** Native runtimes differ on concatenated members. The full decoded byte total
 * is checked here; the backup boundary parses all output as one JSON document. */
export function decompressGzip(
  input: Uint8Array<ArrayBuffer>,
  metadata: GzipMetadata,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  validateGzipMetadata(metadata);
  if (input.byteLength !== metadata.compressedBytes) throw new StorageError('CORRUPT_BACKUP');
  return transformBytes(input, 'decompress', metadata.uncompressedBytes, signal);
}

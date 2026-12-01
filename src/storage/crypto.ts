import { StorageError } from './errors';
import { canonicalJson, exactKeys, integer, LIMITS, object, parseBoundedJson, type JsonValue } from './json';

export interface KdfParameters {
  readonly name: 'PBKDF2';
  readonly hash: 'SHA-256';
  readonly iterations: number;
  readonly salt: string;
}

export interface CipherBox {
  readonly iv: string;
  readonly ciphertext: string;
}
export type StoredProtection =
  | { readonly mode: 'plain' }
  | {
      readonly mode: 'encrypted';
      readonly keyVersion: 1;
      readonly kdf: KdfParameters;
      readonly wrappedKey: CipherBox;
    };
export type StoredValue =
  | { readonly mode: 'plain'; readonly value: JsonValue }
  | ({ readonly mode: 'encrypted' } & CipherBox);

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function webCrypto(): Crypto {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.getRandomValues)
    throw new StorageError('CRYPTO_UNAVAILABLE');
  return globalThis.crypto;
}

export function randomId(): string {
  const bytes = webCrypto().getRandomValues(new Uint8Array(16));
  return `ws_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function toBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return btoa(chunks.join(''));
}

export function fromBase64(
  value: unknown,
  options: { length?: number; maxBytes?: number } = {},
): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || value.length % 4 !== 0 || !value.length)
    throw new StorageError('INVALID_DATA');
  const maxBytes = options.maxBytes ?? LIMITS.fileBytes;
  if (value.length > Math.ceil(maxBytes / 3) * 4)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'ciphertextBytes' });
  let decoded: string;
  try {
    decoded = atob(value);
  } catch {
    throw new StorageError('INVALID_DATA');
  }
  if (decoded.length > maxBytes || (options.length !== undefined && decoded.length !== options.length))
    throw new StorageError('INVALID_DATA');
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  // Canonical form rejects ignored whitespace and ambiguous padding.
  if (toBase64(bytes) !== value) throw new StorageError('INVALID_DATA');
  return bytes;
}

export function validateKdf(value: unknown): KdfParameters {
  const data = object(value);
  exactKeys(data, ['name', 'hash', 'iterations', 'salt']);
  if (data.name !== 'PBKDF2' || data.hash !== 'SHA-256') throw new StorageError('INVALID_DATA');
  integer(data.iterations, LIMITS.minIterations);
  if (data.iterations > LIMITS.maxIterations)
    throw new StorageError('LIMIT_EXCEEDED', { limit: 'kdfIterations' });
  fromBase64(data.salt, { length: 16, maxBytes: 16 });
  return data as unknown as KdfParameters;
}

export function validateCipher(value: unknown, exactLength?: number): CipherBox {
  const data = object(value);
  exactKeys(data, ['iv', 'ciphertext']);
  fromBase64(data.iv, { length: 12, maxBytes: 12 });
  const bytes = fromBase64(data.ciphertext, { length: exactLength });
  if (bytes.length < 16) throw new StorageError('INVALID_DATA');
  return data as unknown as CipherBox;
}

export function validateProtection(value: unknown): StoredProtection {
  const data = object(value);
  if (data.mode === 'plain') {
    exactKeys(data, ['mode']);
    return { mode: 'plain' };
  }
  exactKeys(data, ['mode', 'keyVersion', 'kdf', 'wrappedKey']);
  if (data.mode !== 'encrypted' || data.keyVersion !== 1) throw new StorageError('UNSUPPORTED_VERSION');
  validateKdf(data.kdf);
  validateCipher(data.wrappedKey, 48); // 32-byte AES key + 128-bit GCM tag.
  return data as unknown as StoredProtection;
}

function checkPassphrase(passphrase: unknown, creating: boolean): asserts passphrase is string {
  if (typeof passphrase !== 'string' || !passphrase.length)
    throw new StorageError('INVALID_PASSPHRASE_OR_CORRUPT');
  if (encoder.encode(passphrase).length > 1024 || (creating && [...passphrase].length < 12)) {
    throw new StorageError('INVALID_DATA', { limit: 'passphraseLength' });
  }
}

function newKdf(): KdfParameters {
  return {
    name: 'PBKDF2',
    hash: 'SHA-256',
    iterations: LIMITS.minIterations,
    salt: toBase64(webCrypto().getRandomValues(new Uint8Array(16))),
  };
}

export async function derivePasswordKey(
  passphrase: string,
  kdf: KdfParameters,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  checkPassphrase(passphrase, false);
  validateKdf(kdf);
  const bytes = encoder.encode(passphrase);
  let material: CryptoKey;
  try {
    material = await webCrypto().subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
  } finally {
    bytes.fill(0);
  }
  return webCrypto().subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: fromBase64(kdf.salt, { length: 16, maxBytes: 16 }),
      iterations: kdf.iterations,
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

export async function newPasswordKey(passphrase: string): Promise<{ key: CryptoKey; kdf: KdfParameters }> {
  checkPassphrase(passphrase, true);
  const kdf = newKdf();
  return { key: await derivePasswordKey(passphrase, kdf, ['encrypt', 'decrypt']), kdf };
}

function wrappingAad(workspaceId: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(
    canonicalJson({
      format: 'mafia-platform-local',
      version: 1,
      purpose: 'wrapped-dek',
      workspaceId,
      keyVersion: 1,
    }),
  );
}

export async function createWorkspaceKey(
  workspaceId: string,
  passphrase: string,
): Promise<{ protection: StoredProtection; key: CryptoKey }> {
  checkPassphrase(passphrase, true);
  const kdf = newKdf();
  const kek = await derivePasswordKey(passphrase, kdf, ['wrapKey', 'unwrapKey']);
  const temporaryKey = await webCrypto().subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const iv = webCrypto().getRandomValues(new Uint8Array(12));
  const wrapped = await webCrypto().subtle.wrapKey('raw', temporaryKey, kek, {
    name: 'AES-GCM',
    iv,
    additionalData: wrappingAad(workspaceId),
    tagLength: 128,
  });
  const wrappedKey = { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(wrapped)) };
  const key = await webCrypto().subtle.unwrapKey(
    'raw',
    wrapped,
    kek,
    { name: 'AES-GCM', iv, additionalData: wrappingAad(workspaceId), tagLength: 128 },
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { protection: { mode: 'encrypted', keyVersion: 1, kdf, wrappedKey }, key };
}

export async function unlockWorkspaceKey(
  workspaceId: string,
  protection: StoredProtection,
  passphrase?: string,
): Promise<CryptoKey | undefined> {
  validateProtection(protection);
  if (protection.mode === 'plain') return undefined;
  checkPassphrase(passphrase, false);
  const kek = await derivePasswordKey(passphrase, protection.kdf, ['wrapKey', 'unwrapKey']);
  try {
    return await webCrypto().subtle.unwrapKey(
      'raw',
      fromBase64(protection.wrappedKey.ciphertext, { length: 48 }),
      kek,
      {
        name: 'AES-GCM',
        iv: fromBase64(protection.wrappedKey.iv, { length: 12 }),
        additionalData: wrappingAad(workspaceId),
        tagLength: 128,
      },
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  } catch {
    throw new StorageError('INVALID_PASSPHRASE_OR_CORRUPT');
  }
}

export async function sha256(text: string): Promise<string> {
  return toBase64(new Uint8Array(await webCrypto().subtle.digest('SHA-256', encoder.encode(text))));
}

export async function sealText(
  text: string,
  key: CryptoKey,
  aad: unknown,
  iv?: Uint8Array<ArrayBuffer>,
): Promise<CipherBox> {
  const nonce = iv ?? webCrypto().getRandomValues(new Uint8Array(12));
  const bytes = encoder.encode(text);
  let encrypted: ArrayBuffer;
  try {
    encrypted = await webCrypto().subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: encoder.encode(canonicalJson(aad)), tagLength: 128 },
      key,
      bytes,
    );
  } finally {
    bytes.fill(0);
  }
  return { iv: toBase64(nonce), ciphertext: toBase64(new Uint8Array(encrypted)) };
}

export async function openText(cipher: CipherBox, key: CryptoKey, aad: unknown): Promise<string> {
  validateCipher(cipher);
  let clear: ArrayBuffer;
  try {
    clear = await webCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(cipher.iv, { length: 12 }),
        additionalData: encoder.encode(canonicalJson(aad)),
        tagLength: 128,
      },
      key,
      fromBase64(cipher.ciphertext),
    );
  } catch {
    throw new StorageError('INVALID_PASSPHRASE_OR_CORRUPT');
  }
  const bytes = new Uint8Array(clear);
  try {
    return decoder.decode(bytes);
  } catch {
    throw new StorageError('INVALID_PASSPHRASE_OR_CORRUPT');
  } finally {
    bytes.fill(0);
  }
}

/** Binary backup payloads use their own versioned authenticated header. */
export async function sealBytes(
  bytes: Uint8Array<ArrayBuffer>,
  key: CryptoKey,
  aad: unknown,
  iv: Uint8Array<ArrayBuffer>,
): Promise<CipherBox> {
  const encrypted = await webCrypto().subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(canonicalJson(aad)), tagLength: 128 },
    key,
    bytes,
  );
  return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(encrypted)) };
}

export async function openBytes(
  cipher: CipherBox,
  key: CryptoKey,
  aad: unknown,
): Promise<Uint8Array<ArrayBuffer>> {
  validateCipher(cipher);
  try {
    return new Uint8Array(
      await webCrypto().subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: fromBase64(cipher.iv, { length: 12 }),
          additionalData: encoder.encode(canonicalJson(aad)),
          tagLength: 128,
        },
        key,
        fromBase64(cipher.ciphertext),
      ),
    );
  } catch {
    throw new StorageError('INVALID_PASSPHRASE_OR_CORRUPT');
  }
}

export async function encodeValue(
  value: unknown,
  key: CryptoKey | undefined,
  aad: unknown,
): Promise<StoredValue> {
  const text = canonicalJson(value);
  if (!key) return { mode: 'plain', value: JSON.parse(text) as JsonValue };
  return { mode: 'encrypted', ...(await sealText(text, key, aad)) };
}

export async function decodeValue(
  value: StoredValue,
  key: CryptoKey | undefined,
  aad: unknown,
): Promise<JsonValue> {
  const data = object(value);
  if (data.mode === 'plain' && !key) {
    exactKeys(data, ['mode', 'value']);
    return parseBoundedJson(canonicalJson(data.value));
  }
  if (data.mode !== 'encrypted' || !key) throw new StorageError('INVALID_DATA');
  exactKeys(data, ['mode', 'iv', 'ciphertext']);
  const cipher = validateCipher({ iv: data.iv, ciphertext: data.ciphertext });
  return parseBoundedJson(await openText(cipher, key, aad));
}

export function randomIv(): Uint8Array<ArrayBuffer> {
  return webCrypto().getRandomValues(new Uint8Array(12));
}

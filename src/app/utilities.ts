export function newId(prefix = 'id'): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** Rejection sampling avoids modulo bias. Injectable source is for deterministic tests. */
export function randomBelow(
  max: number,
  source: (words: Uint32Array<ArrayBuffer>) => Uint32Array<ArrayBuffer> = (words) =>
    crypto.getRandomValues(words),
): number {
  if (!Number.isSafeInteger(max) || max < 1 || max > 0x1_0000_0000)
    throw new RangeError('Invalid random bound');
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const word = new Uint32Array(1);
  for (let tries = 0; tries < 10000; tries++) {
    source(word);
    if (word[0] < limit) return word[0] % max;
  }
  throw new Error('Random source failed to yield an unbiased sample');
}
export function shuffle<T>(items: readonly T[], choose: (max: number) => number = randomBelow): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = choose(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) throw new RangeError('Invalid shuffle source');
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function elapsedTimer(
  timer: { running: boolean; deadline: string | null; remainingMs: number },
  now = Date.now(),
): number {
  return timer.running && timer.deadline
    ? Math.max(0, Date.parse(timer.deadline) - now)
    : Math.max(0, timer.remainingMs);
}
export function plainError(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error ? String(error.code) : 'OPERATION_FAILED';
}

export function boundedJson(text: string, maxBytes = 1024 * 1024): unknown {
  if (new TextEncoder().encode(text).byteLength > maxBytes) throw new Error('FILE_TOO_LARGE');
  const result: unknown = JSON.parse(text);
  let count = 0;
  const visit = (value: unknown, depth: number) => {
    if (depth > 24 || ++count > 25000) throw new Error('JSON_LIMIT_EXCEEDED');
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('INVALID_NUMBER');
    if (Array.isArray(value)) {
      for (const v of value) visit(v, depth + 1);
      return;
    }
    if (value && typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) {
        if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('UNSAFE_KEY');
        visit(v, depth + 1);
      }
    }
  };
  visit(result, 0);
  return result;
}

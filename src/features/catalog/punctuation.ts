/** Normalize editorial display copies, leaving frozen source evidence intact. */
export function researchPunctuation<T>(value: T): T {
  if (typeof value === 'string')
    return value.replace(/\s*\u2014\s*/g, /[\u0600-\u06ff]/.test(value) ? '، ' : ', ') as T;
  if (Array.isArray(value)) return value.map(researchPunctuation) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, researchPunctuation(item)]),
    ) as T;
  return value;
}

// Small local helpers used by the precompiled JSON Schema validators.
export function unicodeLength(value) {
  let length = 0;
  for (const _ of value) length += 1;
  return length;
}

// Inputs have already passed the bounded JSON-safety preflight.
export function jsonEqual(left, right) {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(right, key) || !jsonEqual(left[key], right[key])) return false;
  }
  return true;
}

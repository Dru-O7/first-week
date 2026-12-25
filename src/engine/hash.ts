function fnv(text: string, start: number): number {
  let hash = start;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x2c1b3c6d);
  hash ^= hash >>> 13;
  return hash >>> 0;
}

/** A small, non-cryptographic hash. The same content always gives the same 7 hex characters. */
export function shortHash(text: string): string {
  return fnv(text, 0x811c9dc5).toString(16).padStart(8, '0').slice(0, 7);
}

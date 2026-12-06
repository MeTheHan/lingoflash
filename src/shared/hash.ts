/**
 * Fast, deterministic 64-bit (dual 32-bit FNV-1a) hash for translation cache keys.
 * Zero crypto overhead, sub-microsecond per string.
 */
export function fastHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 8);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(36) + '_' + (h2 >>> 0).toString(36);
}

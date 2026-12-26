const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** Short random id, unique enough for a single project file. */
export function createId(prefix = ''): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % 36];
  return prefix + out;
}

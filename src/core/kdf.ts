import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

export type Pbkdf2 = (
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
) => Promise<Uint8Array>;

const subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle;

/**
 * Work factor for new vaults. Browsers (and Node) run PBKDF2 natively, so they get the OWASP
 * figure for PBKDF2-SHA256. React Native has no WebCrypto and runs the pure-JS fallback, which
 * is several times slower, so it gets a lower count; the count is stored in the vault, so a
 * vault always opens with the count it was created with.
 */
export const defaultIterations = (): number => (subtle ? 600_000 : 300_000);

export const pbkdf2Sha256: Pbkdf2 = async (password, salt, iterations) => {
  if (subtle) {
    const key = await subtle.importKey('raw', password as BufferSource, 'PBKDF2', false, [
      'deriveBits',
    ]);
    const bits = await subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
      key,
      256,
    );
    return new Uint8Array(bits);
  }
  // asyncTick yields to the event loop every few milliseconds so the UI can keep painting.
  return pbkdf2Async(sha256, password, salt, { c: iterations, dkLen: 32, asyncTick: 16 });
};

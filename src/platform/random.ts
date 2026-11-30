import * as ExpoCrypto from 'expo-crypto';

import type { RandomBytes } from '@/core/bytes';

/** expo-crypto caps a single request at 1024 bytes. */
const CHUNK = 1024;

/** Cryptographically secure random bytes from the OS on every platform. */
export const randomBytes: RandomBytes = (length) => {
  const out = new Uint8Array(length);
  for (let offset = 0; offset < length; offset += CHUNK) {
    out.set(ExpoCrypto.getRandomBytes(Math.min(CHUNK, length - offset)), offset);
  }
  return out;
};

export const randomId = (): string => ExpoCrypto.randomUUID();

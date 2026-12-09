import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { base32nopad } from '@scure/base';

export type OtpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export interface TotpParams {
  /** Base32 shared secret, as shown by the service. */
  secret: string;
  algorithm: OtpAlgorithm;
  digits: number;
  /** Time step in seconds. */
  period: number;
}

const HASHES = { SHA1: sha1, SHA256: sha256, SHA512: sha512 } as const;

/** Strips the spaces, dashes and padding people paste in, and upper-cases. */
export function normalizeSecret(secret: string): string {
  return secret.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase();
}

/** Decodes a base32 secret; throws if it is empty or not valid base32. */
export function decodeSecret(secret: string): Uint8Array {
  const normalized = normalizeSecret(secret);
  if (!normalized) throw new Error('Secret is empty');
  let bytes: Uint8Array;
  try {
    bytes = base32nopad.decode(normalized);
  } catch {
    throw new Error('Secret is not valid base32');
  }
  if (bytes.length === 0) throw new Error('Secret is empty');
  return bytes;
}

export function isValidSecret(secret: string): boolean {
  try {
    decodeSecret(secret);
    return true;
  } catch {
    return false;
  }
}

/** RFC 4226 HOTP. */
export function hotp(
  key: Uint8Array,
  counter: number,
  digits = 6,
  algorithm: OtpAlgorithm = 'SHA1',
): string {
  const message = new Uint8Array(8);
  const view = new DataView(message.buffer);
  view.setUint32(0, Math.floor(counter / 0x100000000));
  view.setUint32(4, counter >>> 0);

  const digest = hmac(HASHES[algorithm], key, message);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];
  return (binary % 10 ** digits).toString().padStart(digits, '0');
}

/** RFC 6238 TOTP for the given moment (milliseconds since the epoch). */
export function totp(params: TotpParams, nowMs: number): string {
  const counter = Math.floor(nowMs / 1000 / params.period);
  return hotp(decodeSecret(params.secret), counter, params.digits, params.algorithm);
}

/** The code that takes over when the current time step ends. */
export function nextTotp(params: TotpParams, nowMs: number): string {
  return totp(params, nowMs + params.period * 1000);
}

/** Seconds left before the current code rolls over (1..period). */
export function secondsRemaining(period: number, nowMs: number): number {
  return period - (Math.floor(nowMs / 1000) % period);
}

/** "123456" -> "123 456", "12345678" -> "1234 5678". */
export function formatCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

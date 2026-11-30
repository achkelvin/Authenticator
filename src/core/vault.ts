/**
 * Encrypted vault format.
 *
 * A random 256-bit vault key encrypts the payload (AES-256-GCM). The vault key itself is stored
 * only in wrapped form, once per "slot" - each slot is a different way to unlock:
 *
 *   password  PBKDF2(master password)                      normal unlock
 *   device    secret released by Face ID / fingerprint /   quick unlock, no password
 *             a passkey
 *   twoStep   PBKDF2(master password) + device secret      both are required; replaces the
 *                                                          password and device slots
 *   recovery  a random recovery code shown once            way back in if the device factor
 *                                                          is lost
 *
 * Because two-step unlock mixes both secrets into one key, it is enforced by the cryptography
 * rather than by a check in the UI: the vault cannot be decrypted with only one of them.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { base32nopad } from '@scure/base';

import { concatBytes, fromBase64, fromUtf8, toBase64, utf8, type RandomBytes } from './bytes';
import type { Pbkdf2 } from './kdf';

export type VaultErrorCode = 'wrong-credentials' | 'not-available' | 'corrupt';

export class VaultError extends Error {
  constructor(
    readonly code: VaultErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'VaultError';
  }
}

/** AES-GCM output: nonce and ciphertext, base64. */
interface Sealed {
  n: string;
  c: string;
}

type SlotName = 'password' | 'device' | 'twoStep' | 'recovery';

export interface FactorInfo {
  kind: 'biometric' | 'passkey';
  /** Whatever the platform needs to ask for the secret again (e.g. passkey credential id). */
  meta: Record<string, string>;
}

export interface VaultFile {
  v: 1;
  kdf: { alg: 'pbkdf2-sha256'; iterations: number; salt: string };
  slots: Partial<Record<SlotName, Sealed>>;
  factor?: FactorInfo;
  data: Sealed;
}

export interface VaultEnv {
  randomBytes: RandomBytes;
  pbkdf2: Pbkdf2;
  /** PBKDF2 work factor for newly derived password keys. */
  iterations: number;
}

const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const SALT_BYTES = 16;
const RECOVERY_BYTES = 20;

const aad = (purpose: string) => utf8(`authenticator/v1/${purpose}`);

function seal(key: Uint8Array, plaintext: Uint8Array, purpose: string, rb: RandomBytes): Sealed {
  const nonce = rb(NONCE_BYTES);
  return { n: toBase64(nonce), c: toBase64(gcm(key, nonce, aad(purpose)).encrypt(plaintext)) };
}

function open(key: Uint8Array, sealed: Sealed, purpose: string): Uint8Array {
  let nonce: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    nonce = fromBase64(sealed.n);
    ciphertext = fromBase64(sealed.c);
  } catch {
    throw new VaultError('corrupt', 'The vault file is damaged');
  }
  try {
    return gcm(key, nonce, aad(purpose)).decrypt(ciphertext);
  } catch {
    // GCM authentication failed: the key is wrong (or the data was tampered with).
    throw new VaultError('wrong-credentials', 'That did not unlock the vault');
  }
}

/** Turns unlock material into the key that wraps the vault key for one slot. */
const slotKey = (slot: SlotName, material: Uint8Array) =>
  hkdf(sha256, material, undefined, aad(`slot/${slot}`), KEY_BYTES);

function passwordKey(
  password: string,
  kdf: VaultFile['kdf'],
  pbkdf2: Pbkdf2,
): Promise<Uint8Array> {
  return pbkdf2(utf8(password.normalize('NFKC')), fromBase64(kdf.salt), kdf.iterations);
}

function unwrap(file: VaultFile, slot: SlotName, material: Uint8Array): Uint8Array {
  const sealed = file.slots[slot];
  if (!sealed) throw new VaultError('not-available', 'This unlock method is not set up');
  return open(slotKey(slot, material), sealed, `slot/${slot}`);
}

function withSlot(
  file: VaultFile,
  slot: SlotName,
  material: Uint8Array,
  vaultKey: Uint8Array,
  rb: RandomBytes,
): VaultFile {
  const sealed = seal(slotKey(slot, material), vaultKey, `slot/${slot}`, rb);
  return { ...file, slots: { ...file.slots, [slot]: sealed } };
}

function withoutSlots(file: VaultFile, ...names: SlotName[]): VaultFile {
  const slots = { ...file.slots };
  for (const name of names) delete slots[name];
  return { ...file, slots };
}

export const isTwoStep = (file: VaultFile): boolean => Boolean(file.slots.twoStep);
export const hasRecovery = (file: VaultFile): boolean => Boolean(file.slots.recovery);
export const hasDeviceUnlock = (file: VaultFile): boolean => Boolean(file.slots.device);

// ---- payload -------------------------------------------------------------------------------

export function readPayload<T>(file: VaultFile, vaultKey: Uint8Array): T {
  const json = fromUtf8(open(vaultKey, file.data, 'data'));
  try {
    return JSON.parse(json) as T;
  } catch {
    throw new VaultError('corrupt', 'The vault contents are damaged');
  }
}

export function writePayload<T>(
  file: VaultFile,
  vaultKey: Uint8Array,
  payload: T,
  rb: RandomBytes,
): VaultFile {
  return { ...file, data: seal(vaultKey, utf8(JSON.stringify(payload)), 'data', rb) };
}

// ---- create / unlock -----------------------------------------------------------------------

export async function createVault<T>(
  password: string,
  payload: T,
  env: VaultEnv,
): Promise<{ file: VaultFile; vaultKey: Uint8Array }> {
  const vaultKey = env.randomBytes(KEY_BYTES);
  const kdf: VaultFile['kdf'] = {
    alg: 'pbkdf2-sha256',
    iterations: env.iterations,
    salt: toBase64(env.randomBytes(SALT_BYTES)),
  };
  const base: VaultFile = {
    v: 1,
    kdf,
    slots: {},
    data: seal(vaultKey, utf8(JSON.stringify(payload)), 'data', env.randomBytes),
  };
  const pwKey = await passwordKey(password, kdf, env.pbkdf2);
  return { file: withSlot(base, 'password', pwKey, vaultKey, env.randomBytes), vaultKey };
}

export async function unlockWithPassword(
  file: VaultFile,
  password: string,
  pbkdf2: Pbkdf2,
): Promise<Uint8Array> {
  return unwrap(file, 'password', await passwordKey(password, file.kdf, pbkdf2));
}

export function unlockWithDevice(file: VaultFile, factorSecret: Uint8Array): Uint8Array {
  return unwrap(file, 'device', factorSecret);
}

export async function unlockWithTwoStep(
  file: VaultFile,
  password: string,
  factorSecret: Uint8Array,
  pbkdf2: Pbkdf2,
): Promise<Uint8Array> {
  const pwKey = await passwordKey(password, file.kdf, pbkdf2);
  return unwrap(file, 'twoStep', concatBytes(pwKey, factorSecret));
}

export function unlockWithRecovery(file: VaultFile, code: string): Uint8Array {
  return unwrap(file, 'recovery', parseRecoveryCode(code));
}

// ---- device factor (Face ID / fingerprint / passkey) ---------------------------------------

export function addDeviceFactor(
  file: VaultFile,
  vaultKey: Uint8Array,
  factor: FactorInfo,
  factorSecret: Uint8Array,
  rb: RandomBytes,
): VaultFile {
  if (isTwoStep(file)) {
    throw new VaultError('not-available', 'Turn off two-step unlock before changing the device factor');
  }
  return withSlot({ ...file, factor }, 'device', factorSecret, vaultKey, rb);
}

export function removeDeviceFactor(file: VaultFile): VaultFile {
  if (isTwoStep(file)) {
    throw new VaultError('not-available', 'Turn off two-step unlock first');
  }
  const { factor: _removed, ...rest } = withoutSlots(file, 'device');
  return rest;
}

// ---- two-step unlock -----------------------------------------------------------------------

/**
 * Requires password + device factor from now on. A fresh recovery code is always issued,
 * because losing the device factor (new phone, biometrics reset, deleted passkey) would
 * otherwise lock the vault for good.
 */
export async function enableTwoStep(
  file: VaultFile,
  password: string,
  factorSecret: Uint8Array,
  env: VaultEnv,
): Promise<{ file: VaultFile; recoveryCode: string }> {
  if (!file.factor) throw new VaultError('not-available', 'Set up a device factor first');
  const pwKey = await passwordKey(password, file.kdf, env.pbkdf2);
  const vaultKey = unwrap(file, 'password', pwKey);
  const combined = withSlot(
    withoutSlots(file, 'password', 'device'),
    'twoStep',
    concatBytes(pwKey, factorSecret),
    vaultKey,
    env.randomBytes,
  );
  return createRecoveryCode(combined, vaultKey, env.randomBytes);
}

export async function disableTwoStep(
  file: VaultFile,
  password: string,
  factorSecret: Uint8Array,
  env: VaultEnv,
): Promise<VaultFile> {
  const pwKey = await passwordKey(password, file.kdf, env.pbkdf2);
  const vaultKey = unwrap(file, 'twoStep', concatBytes(pwKey, factorSecret));
  let next = withoutSlots(file, 'twoStep');
  next = withSlot(next, 'password', pwKey, vaultKey, env.randomBytes);
  return withSlot(next, 'device', factorSecret, vaultKey, env.randomBytes);
}

// ---- password & recovery -------------------------------------------------------------------

/**
 * Re-wraps the vault key under a new master password (with a new salt). The caller must
 * already hold the vault key, i.e. the vault is unlocked. In two-step mode the device secret
 * is needed too, since it is part of the same slot.
 */
export async function setPassword(
  file: VaultFile,
  vaultKey: Uint8Array,
  newPassword: string,
  factorSecret: Uint8Array | undefined,
  env: VaultEnv,
): Promise<VaultFile> {
  const kdf: VaultFile['kdf'] = {
    alg: 'pbkdf2-sha256',
    iterations: env.iterations,
    salt: toBase64(env.randomBytes(SALT_BYTES)),
  };
  const pwKey = await passwordKey(newPassword, kdf, env.pbkdf2);
  if (isTwoStep(file)) {
    if (!factorSecret) throw new VaultError('not-available', 'The device factor is required');
    const next = { ...withoutSlots(file, 'twoStep', 'password'), kdf };
    return withSlot(next, 'twoStep', concatBytes(pwKey, factorSecret), vaultKey, env.randomBytes);
  }
  return withSlot({ ...file, kdf }, 'password', pwKey, vaultKey, env.randomBytes);
}

/**
 * After a recovery-code unlock in two-step mode the device factor is presumed lost: drop back
 * to password-only with a new master password, and retire the used recovery code.
 */
export async function resetAfterRecovery(
  file: VaultFile,
  vaultKey: Uint8Array,
  newPassword: string,
  env: VaultEnv,
): Promise<VaultFile> {
  const { factor: _removed, ...rest } = withoutSlots(file, 'twoStep', 'device', 'recovery');
  return setPassword(rest, vaultKey, newPassword, undefined, env);
}

export function createRecoveryCode(
  file: VaultFile,
  vaultKey: Uint8Array,
  rb: RandomBytes,
): { file: VaultFile; recoveryCode: string } {
  const bytes = rb(RECOVERY_BYTES);
  return {
    file: withSlot(file, 'recovery', bytes, vaultKey, rb),
    recoveryCode: formatRecoveryCode(bytes),
  };
}

export function removeRecoveryCode(file: VaultFile): VaultFile {
  if (isTwoStep(file)) {
    throw new VaultError('not-available', 'A recovery code is required while two-step unlock is on');
  }
  return withoutSlots(file, 'recovery');
}

/** 160 random bits as base32 in groups of four: `ABCD-EFGH-...` (8 groups). */
function formatRecoveryCode(bytes: Uint8Array): string {
  return base32nopad.encode(bytes).match(/.{1,4}/g)!.join('-');
}

function parseRecoveryCode(code: string): Uint8Array {
  const cleaned = code.toUpperCase().replace(/[^A-Z2-7]/g, '');
  try {
    const bytes = base32nopad.decode(cleaned);
    if (bytes.length === RECOVERY_BYTES) return bytes;
  } catch {
    // fall through
  }
  throw new VaultError('wrong-credentials', 'That is not a valid recovery code');
}

/** Minimal structural check for data read back from storage. */
export function parseVaultFile(json: string): VaultFile {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new VaultError('corrupt', 'The vault file is damaged');
  }
  const file = value as Partial<VaultFile> | null;
  if (
    !file ||
    file.v !== 1 ||
    file.kdf?.alg !== 'pbkdf2-sha256' ||
    typeof file.kdf.iterations !== 'number' ||
    typeof file.kdf.salt !== 'string' ||
    typeof file.slots !== 'object' ||
    typeof file.data?.n !== 'string' ||
    typeof file.data?.c !== 'string'
  ) {
    throw new VaultError('corrupt', 'The vault file is damaged or from a newer version');
  }
  return file as VaultFile;
}

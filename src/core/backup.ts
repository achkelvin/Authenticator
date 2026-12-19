/**
 * Password-protected backup file.
 *
 * A backup holds the accounts only (no settings or password history) so it can be restored into
 * any vault. It is sealed with its own password, independent of the master password, because the
 * file leaves the device:
 *
 *   key  = PBKDF2-SHA256(backup password, random salt)
 *   data = AES-256-GCM(key, JSON of the accounts)
 *
 * The format name and version are bound into the GCM associated data, so a file cannot be
 * re-labelled as something else without failing authentication.
 */
import { gcm } from '@noble/ciphers/aes.js';

import { fromBase64, fromUtf8, toBase64, utf8, type RandomBytes } from './bytes';
import type { Pbkdf2 } from './kdf';
import { validateDraft, type AccountDraft } from './otpauth';
import type { OtpAlgorithm } from './totp';

export const BACKUP_FORMAT = 'authenticator-backup';
export const BACKUP_MIN_PASSWORD = 8;

/** What is stored for each account: the draft plus the pinned flag. */
export type BackupAccount = AccountDraft & { pinned?: boolean };

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  v: 1;
  kdf: { alg: 'pbkdf2-sha256'; iterations: number; salt: string };
  n: string;
  c: string;
}

export interface BackupContents {
  exportedAt: number;
  accounts: BackupAccount[];
}

export interface BackupEnv {
  randomBytes: RandomBytes;
  pbkdf2: Pbkdf2;
  iterations: number;
}

const NONCE_BYTES = 12;
const SALT_BYTES = 16;
const ALGORITHMS: OtpAlgorithm[] = ['SHA1', 'SHA256', 'SHA512'];
const AAD = utf8(`${BACKUP_FORMAT}/v1`);

const deriveKey = (password: string, kdf: BackupFile['kdf'], pbkdf2: Pbkdf2) =>
  pbkdf2(utf8(password.normalize('NFKC')), fromBase64(kdf.salt), kdf.iterations);

/** Encrypts the given accounts into a backup file, returned as pretty-printed JSON. */
export async function createBackup(
  accounts: BackupAccount[],
  password: string,
  env: BackupEnv,
  now: number = Date.now(),
): Promise<string> {
  if (password.length < BACKUP_MIN_PASSWORD) {
    throw new Error(`Use at least ${BACKUP_MIN_PASSWORD} characters for the backup password`);
  }
  const kdf: BackupFile['kdf'] = {
    alg: 'pbkdf2-sha256',
    iterations: env.iterations,
    salt: toBase64(env.randomBytes(SALT_BYTES)),
  };
  const contents: BackupContents = {
    exportedAt: now,
    accounts: accounts.map(({ issuer, label, secret, algorithm, digits, period, pinned }) => ({
      issuer,
      label,
      secret,
      algorithm,
      digits,
      period,
      ...(pinned ? { pinned } : {}),
    })),
  };
  const key = await deriveKey(password, kdf, env.pbkdf2);
  const nonce = env.randomBytes(NONCE_BYTES);
  const sealed = gcm(key, nonce, AAD).encrypt(utf8(JSON.stringify(contents)));
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    v: 1,
    kdf,
    n: toBase64(nonce),
    c: toBase64(sealed),
  };
  return JSON.stringify(file, null, 2);
}

function parseBackupFile(json: string): BackupFile {
  let value: Partial<BackupFile> | null;
  try {
    value = JSON.parse(json) as Partial<BackupFile> | null;
  } catch {
    throw new Error('This is not a backup file');
  }
  if (value?.format !== BACKUP_FORMAT) throw new Error('This is not a backup file');
  if (
    value.v !== 1 ||
    value.kdf?.alg !== 'pbkdf2-sha256' ||
    typeof value.kdf.iterations !== 'number' ||
    typeof value.kdf.salt !== 'string' ||
    typeof value.n !== 'string' ||
    typeof value.c !== 'string'
  ) {
    throw new Error('This backup is damaged or from a newer version of the app');
  }
  return value as BackupFile;
}

/** Checks one decrypted entry; returns null for anything that is not a usable account. */
function toAccount(entry: unknown): BackupAccount | null {
  const e = entry as Partial<BackupAccount> | null;
  if (
    !e ||
    typeof e.issuer !== 'string' ||
    typeof e.label !== 'string' ||
    typeof e.secret !== 'string' ||
    !ALGORITHMS.includes(e.algorithm as OtpAlgorithm) ||
    ![6, 7, 8].includes(e.digits as number) ||
    !Number.isInteger(e.period) ||
    (e.period as number) <= 0
  ) {
    return null;
  }
  try {
    const draft = validateDraft(e as AccountDraft);
    return e.pinned ? { ...draft, pinned: true } : draft;
  } catch {
    return null;
  }
}

/**
 * Decrypts a backup file. Throws a readable error for a file that is not a backup, a damaged
 * one, or the wrong password. Entries that are not valid accounts are dropped and counted.
 */
export async function readBackup(
  json: string,
  password: string,
  pbkdf2: Pbkdf2,
): Promise<{ exportedAt: number; accounts: BackupAccount[]; invalid: number }> {
  const file = parseBackupFile(json);
  const key = await deriveKey(password, file.kdf, pbkdf2);

  let plaintext: Uint8Array;
  try {
    plaintext = gcm(key, fromBase64(file.n), AAD).decrypt(fromBase64(file.c));
  } catch {
    throw new Error('Wrong password, or the backup has been changed');
  }

  const contents = JSON.parse(fromUtf8(plaintext)) as Partial<BackupContents>;
  const entries = Array.isArray(contents.accounts) ? contents.accounts : [];
  const accounts = entries.map(toAccount).filter((a): a is BackupAccount => a !== null);
  return {
    exportedAt: typeof contents.exportedAt === 'number' ? contents.exportedAt : 0,
    accounts,
    invalid: entries.length - accounts.length,
  };
}

/** Suggested file name for a backup, e.g. "authenticator-backup-2026-12-19.json" (UTC date). */
export const backupFileName = (now: number = Date.now()): string =>
  `${BACKUP_FORMAT}-${new Date(now).toISOString().slice(0, 10)}.json`;

const accountsWord = (n: number) => `${n} account${n === 1 ? '' : 's'}`;

/** One sentence that tells the user what an import did. */
export function importSummary({
  added,
  skipped,
  invalid,
}: {
  added: number;
  skipped: number;
  invalid: number;
}): string {
  const parts = [added ? `Added ${accountsWord(added)}` : 'No new accounts were added'];
  if (skipped) parts.push(`${accountsWord(skipped)} already in your vault`);
  if (invalid) parts.push(`${accountsWord(invalid)} could not be read`);
  return `${parts.join('; ')}.`;
}

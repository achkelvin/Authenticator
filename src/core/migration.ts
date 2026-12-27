/**
 * Reads the QR codes made by Google Authenticator's "Transfer accounts" export.
 *
 * Each code is an `otpauth-migration://offline?data=...` link whose data is a base64
 * protobuf message. An export with many accounts is split over several codes (a "batch").
 * The format is not officially documented; the field numbers below are the widely used ones:
 *
 *   MigrationPayload  1: repeated OtpParameters, 3: batch size, 4: batch index
 *   OtpParameters     1: secret, 2: name, 3: issuer, 4: algorithm, 5: digits, 6: type
 */
import { base32nopad } from '@scure/base';

import { importSummary } from './backup';
import { fromBase64, fromUtf8 } from './bytes';
import type { AccountDraft } from './otpauth';
import { readFields } from './protobuf';
import type { OtpAlgorithm } from './totp';

export interface MigrationBatch {
  /** Position of this code in the export, starting at 0. */
  index: number;
  size: number;
}

export interface Migration {
  accounts: AccountDraft[];
  /** Entries left out because this app cannot generate their codes, e.g. counter-based ones. */
  unsupported: number;
  batch: MigrationBatch;
}

const PAYLOAD = { account: 1, batchSize: 3, batchIndex: 4 } as const;
const ACCOUNT = { secret: 1, name: 2, issuer: 3, algorithm: 4, digits: 5, type: 6 } as const;

// Enum values; 0 means "not specified" and gets the usual default.
const ALGORITHMS = new Map<number, OtpAlgorithm>([
  [0, 'SHA1'],
  [1, 'SHA1'],
  [2, 'SHA256'],
  [3, 'SHA512'],
]);
const DIGITS = new Map([
  [0, 6],
  [1, 6],
  [2, 8],
]);
const TYPE_TOTP = 2;
/** The export has no period field: Google Authenticator always uses 30 seconds. */
const PERIOD = 30;

const MIGRATION_URI = /^otpauth-migration:\/\//i;

export const isMigrationUri = (text: string): boolean => MIGRATION_URI.test(text.trim());

/** Decodes the `data` parameter, tolerating URL-safe base64 and missing padding. */
function decodeData(uri: string): Uint8Array {
  const raw = /[?&]data=([^&#]+)/.exec(uri)?.[1] ?? '';
  const text = decodeURIComponent(raw).replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!text) throw new Error('No data');
  return fromBase64(text.padEnd(Math.ceil(text.length / 4) * 4, '='));
}

/** The name is often "Issuer:account"; the issuer part is dropped where it is repeated. */
function splitName(name: string, issuer: string): Pick<AccountDraft, 'issuer' | 'label'> {
  const colon = name.indexOf(':');
  const prefix = name.slice(0, Math.max(colon, 0)).trim();
  if (!prefix || (issuer && issuer !== prefix)) return { issuer, label: name };
  return { issuer: prefix, label: name.slice(colon + 1).trim() };
}

/** Converts one OtpParameters message; returns null if its codes cannot be generated here. */
function toDraft(message: Uint8Array): AccountDraft | null {
  const values = new Map(readFields(message).map(({ field, value }) => [field, value]));
  const bytes = (field: number) => {
    const value = values.get(field);
    return value instanceof Uint8Array ? value : new Uint8Array();
  };
  const number = (field: number) => Number(values.get(field) ?? 0);

  const secret = base32nopad.encode(bytes(ACCOUNT.secret));
  const algorithm = ALGORITHMS.get(number(ACCOUNT.algorithm));
  const digits = DIGITS.get(number(ACCOUNT.digits));
  if (!secret || !algorithm || !digits || number(ACCOUNT.type) !== TYPE_TOTP) return null;

  const names = splitName(
    fromUtf8(bytes(ACCOUNT.name)).trim(),
    fromUtf8(bytes(ACCOUNT.issuer)).trim(),
  );
  return { ...names, secret, algorithm, digits, period: PERIOD };
}

function readPayload(uri: string): Migration {
  const migration: Migration = { accounts: [], unsupported: 0, batch: { index: 0, size: 1 } };
  for (const { field, value } of readFields(decodeData(uri))) {
    if (field === PAYLOAD.account && value instanceof Uint8Array) {
      const draft = toDraft(value);
      if (draft) migration.accounts.push(draft);
      else migration.unsupported += 1;
    } else if (field === PAYLOAD.batchSize) {
      migration.batch.size = Number(value);
    } else if (field === PAYLOAD.batchIndex) {
      migration.batch.index = Number(value);
    }
  }
  return migration;
}

/** Parses the content of one export QR code. */
export function parseMigrationUri(input: string): Migration {
  if (!isMigrationUri(input)) throw new Error('This is not a Google Authenticator export code');
  let migration: Migration;
  try {
    migration = readPayload(input.trim());
  } catch {
    throw new Error('This export code is damaged or incomplete');
  }
  if (!migration.accounts.length && !migration.unsupported) {
    throw new Error('This export code holds no accounts');
  }
  return migration;
}

/** Tells the user what an import did and whether there are more codes in the export. */
export function migrationSummary({
  added,
  skipped,
  unsupported,
  batch,
}: {
  added: number;
  skipped: number;
  unsupported: number;
  batch: MigrationBatch;
}): string {
  const sentences = [importSummary({ added, skipped, invalid: 0 })];
  if (unsupported) {
    const subject = unsupported === 1 ? '1 account uses' : `${unsupported} accounts use`;
    sentences.push(`${subject} a code type this app does not support.`);
  }
  if (batch.size > 1) {
    sentences.push(
      `This was code ${batch.index + 1} of ${batch.size} - make sure to import them all.`,
    );
  }
  return sentences.join(' ');
}

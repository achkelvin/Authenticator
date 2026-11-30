import { isValidSecret, normalizeSecret, type OtpAlgorithm, type TotpParams } from './totp';

export interface AccountDraft extends TotpParams {
  issuer: string;
  label: string;
}

const ALGORITHMS: OtpAlgorithm[] = ['SHA1', 'SHA256', 'SHA512'];

function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}

/**
 * Parses an `otpauth://totp/...` URI (the content of a 2FA setup QR code).
 * Parsed by hand because `URL` is not fully implemented on every React Native runtime.
 */
export function parseOtpAuthUri(input: string): AccountDraft {
  const uri = input.trim();
  if (/^otpauth-migration:\/\//i.test(uri)) {
    throw new Error(
      'This is a Google Authenticator export code. Add each account from its own setup QR code instead.',
    );
  }
  const match = /^otpauth:\/\/([^/?#]+)\/([^?#]*)(?:\?([^#]*))?/i.exec(uri);
  if (!match) throw new Error('Not a valid otpauth:// link');

  const type = match[1].toLowerCase();
  if (type !== 'totp') {
    throw new Error(`Only time-based (TOTP) codes are supported, not "${type}"`);
  }

  const params = new Map<string, string>();
  for (const pair of (match[3] ?? '').split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = decode(eq === -1 ? pair : pair.slice(0, eq)).toLowerCase();
    params.set(key, eq === -1 ? '' : decode(pair.slice(eq + 1)));
  }

  // The path is "Issuer:account" or just "account".
  const path = decode(match[2]);
  const colon = path.indexOf(':');
  const pathIssuer = colon === -1 ? '' : path.slice(0, colon).trim();
  const label = (colon === -1 ? path : path.slice(colon + 1)).trim();

  const secret = normalizeSecret(params.get('secret') ?? '');
  if (!isValidSecret(secret)) throw new Error('The link has a missing or invalid secret');

  const algorithm = (params.get('algorithm') ?? 'SHA1').toUpperCase() as OtpAlgorithm;
  if (!ALGORITHMS.includes(algorithm)) {
    throw new Error(`Unsupported algorithm "${algorithm}"`);
  }

  const digits = Number(params.get('digits') ?? 6);
  if (!Number.isInteger(digits) || digits < 6 || digits > 8) {
    throw new Error('Digits must be 6, 7 or 8');
  }

  const period = Number(params.get('period') ?? 30);
  if (!Number.isInteger(period) || period < 5 || period > 300) {
    throw new Error('Period must be between 5 and 300 seconds');
  }

  return {
    issuer: (params.get('issuer') ?? pathIssuer).trim(),
    label,
    secret,
    algorithm,
    digits,
    period,
  };
}

/** Validates a manually entered account; returns the cleaned-up draft. */
export function validateDraft(draft: AccountDraft): AccountDraft {
  const secret = normalizeSecret(draft.secret);
  if (!secret) throw new Error('Enter the secret key');
  if (!isValidSecret(secret)) {
    throw new Error('The secret key should only contain letters A-Z and digits 2-7');
  }
  const issuer = draft.issuer.trim();
  const label = draft.label.trim();
  if (!issuer && !label) throw new Error('Enter a service name or an account name');
  return { ...draft, issuer, label, secret };
}

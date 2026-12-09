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
 * Splits the URI path, "Issuer:account" or just "account", into its two decoded parts.
 * The separator may be a literal or an encoded colon. A literal one is unambiguous, so the
 * path is split before decoding and an encoded colon inside a name stays in that name.
 * When only encoded colons appear, the `issuer` query parameter, if any, marks where the
 * issuer ends (e.g. "A%3AB%3Afoo" with issuer "A:B"); otherwise the first one is used.
 */
function splitPath(rawPath: string, queryIssuer: string | undefined): [string, string] {
  const at = (index: number, width: number): [string, string] => [
    decode(rawPath.slice(0, index)).trim(),
    decode(rawPath.slice(index + width)).trim(),
  ];

  const literal = rawPath.indexOf(':');
  if (literal !== -1) return at(literal, 1);

  const decoded = decode(rawPath);
  const issuer = queryIssuer?.trim();
  if (issuer && decoded.startsWith(`${issuer}:`)) {
    return [issuer, decoded.slice(issuer.length + 1).trim()];
  }

  const encoded = rawPath.search(/%3A/i);
  if (encoded !== -1) return at(encoded, 3);
  return ['', decoded.trim()];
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

  const [pathIssuer, label] = splitPath(match[2], params.get('issuer'));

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

/**
 * Builds the `otpauth://totp/...` link for an account - the inverse of `parseOtpAuthUri`.
 * Used to move an account to another authenticator. Defaults are written out in full
 * because some apps ignore missing parameters instead of assuming the standard values.
 */
export function buildOtpAuthUri(account: AccountDraft): string {
  const issuer = account.issuer.trim();
  const label = account.label.trim();
  // A colon in the path separates issuer from account, so it must stay encoded inside either.
  // Without an issuer, a label holding a colon gets an empty issuer and a literal separator
  // (":foo%3Abar"); otherwise readers that accept an encoded separator would split the label.
  const path =
    issuer || label.includes(':')
      ? `${encodeURIComponent(issuer)}:${encodeURIComponent(label)}`
      : encodeURIComponent(label);
  const query = [
    `secret=${normalizeSecret(account.secret)}`,
    issuer ? `issuer=${encodeURIComponent(issuer)}` : '',
    `algorithm=${account.algorithm}`,
    `digits=${account.digits}`,
    `period=${account.period}`,
  ].filter(Boolean);
  return `otpauth://totp/${path}?${query.join('&')}`;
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

import { describe, expect, it } from 'vitest';

import { toBase64, utf8 } from './bytes';
import { isMigrationUri, migrationSummary, parseMigrationUri } from './migration';

// A minimal protobuf writer, enough to build export codes for the tests.
// Every length and number used here is below 128, so each one fits in a single byte.
const num = (field: number, value: number) => [field * 8, value];
const blob = (field: number, value: Iterable<number>) => {
  const content = [...value];
  return [field * 8 + 2, content.length, ...content];
};
const text = (field: number, value: string) => blob(field, utf8(value));

const SECRET = utf8('Hello!\u07ad'); // any bytes will do
const ALGORITHM = { sha1: 1, sha256: 2, sha512: 3, md5: 4 };
const DIGITS = { six: 1, eight: 2 };
const TYPE = { hotp: 1, totp: 2 };

interface Entry {
  secret?: Uint8Array;
  name?: string;
  issuer?: string;
  algorithm?: number;
  digits?: number;
  type?: number;
}

const entry = ({
  secret = SECRET,
  name = 'alice',
  issuer = 'GitHub',
  algorithm = ALGORITHM.sha1,
  digits = DIGITS.six,
  type = TYPE.totp,
}: Entry = {}) =>
  blob(1, [
    ...blob(1, secret),
    ...text(2, name),
    ...text(3, issuer),
    ...num(4, algorithm),
    ...num(5, digits),
    ...num(6, type),
  ]);

const uriFor = (...parts: number[][]) =>
  `otpauth-migration://offline?data=${encodeURIComponent(toBase64(new Uint8Array(parts.flat())))}`;

describe('Google Authenticator export codes', () => {
  // The sample from https://github.com/dim13/otpauth, so the parser is not only checked
  // against the writer above. It leaves the algorithm, digits and batch unspecified.
  const SAMPLE =
    'otpauth-migration://offline?data=CjEKCkhlbGxvId6tvu8SGEV4YW1wbGU6YWxpY2VAZ29vZ2xlLmNvbRoHRXhhbXBsZTAC';

  it('recognises export codes', () => {
    expect(isMigrationUri(` ${SAMPLE}`)).toBe(true);
    expect(isMigrationUri('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP')).toBe(false);
  });

  it('reads a published export code', () => {
    expect(parseMigrationUri(SAMPLE)).toEqual({
      accounts: [
        {
          issuer: 'Example',
          label: 'alice@google.com',
          secret: 'JBSWY3DPEHPK3PXP',
          algorithm: 'SHA1',
          digits: 6,
          period: 30,
        },
      ],
      unsupported: 0,
      batch: { index: 0, size: 1 },
    });
  });

  it('accepts base64 that is not percent-encoded, URL-safe or missing its padding', () => {
    // This secret puts both "+" and "/" in the base64 text.
    const encoded = uriFor(entry({ secret: new Uint8Array(6).fill(0xfb).fill(0xff, 3) }));
    const [prefix, data] = decodeURIComponent(encoded).split(/(?<=data=)/);
    expect(data).toMatch(/\+.*\//);
    const urlSafe = data.replace(/\+/g, '-').replace(/\//g, '_');
    expect(parseMigrationUri(prefix + data)).toEqual(parseMigrationUri(encoded));
    expect(parseMigrationUri(prefix + urlSafe)).toEqual(parseMigrationUri(encoded));

    // Three name lengths in a row cover every possible amount of padding.
    for (const name of ['a', 'ab', 'abc']) {
      const uri = uriFor(entry({ name }));
      expect(parseMigrationUri(uri.replace(/(%3D)+$/, ''))).toEqual(parseMigrationUri(uri));
    }
  });

  it('reads several accounts with their algorithm, code length and batch position', () => {
    const { accounts, batch } = parseMigrationUri(
      uriFor(
        entry({ algorithm: ALGORITHM.sha256, digits: DIGITS.eight }),
        entry({ name: 'bob', algorithm: ALGORITHM.sha512 }),
        num(3, 3),
        num(4, 1),
      ),
    );
    expect(accounts).toMatchObject([
      { label: 'alice', algorithm: 'SHA256', digits: 8 },
      { label: 'bob', algorithm: 'SHA512', digits: 6 },
    ]);
    expect(batch).toEqual({ index: 1, size: 3 });
  });

  it('splits the service from the account name only where it is a prefix', () => {
    const names = (fields: Entry) => {
      const [{ issuer, label }] = parseMigrationUri(uriFor(entry(fields))).accounts;
      return [issuer, label];
    };
    expect(names({ issuer: 'GitHub', name: 'GitHub: alice' })).toEqual(['GitHub', 'alice']);
    expect(names({ issuer: '', name: 'GitHub:alice' })).toEqual(['GitHub', 'alice']);
    expect(names({ issuer: 'GitHub', name: 'work:alice' })).toEqual(['GitHub', 'work:alice']);
    expect(names({ issuer: '', name: 'alice' })).toEqual(['', 'alice']);
  });

  it('counts accounts it cannot generate codes for instead of importing them', () => {
    const { accounts, unsupported } = parseMigrationUri(
      uriFor(
        entry({ type: TYPE.hotp }),
        entry({ algorithm: ALGORITHM.md5 }),
        entry({ digits: 9 }),
        entry({ secret: new Uint8Array() }),
        entry(),
      ),
    );
    expect(accounts).toHaveLength(1);
    expect(unsupported).toBe(4);
  });

  it('rejects codes that are damaged, empty or something else', () => {
    expect(() => parseMigrationUri('https://example.com')).toThrow(/not a Google Authenticator/);
    expect(() => parseMigrationUri('otpauth-migration://offline')).toThrow(/damaged/);
    expect(() => parseMigrationUri('otpauth-migration://offline?data=%%%')).toThrow(/damaged/);
    expect(() => parseMigrationUri(SAMPLE.slice(0, 80))).toThrow(/damaged/);
    expect(() => parseMigrationUri(uriFor(num(2, 1)))).toThrow(/no accounts/);
  });

  it('summarises an import and asks for the remaining codes', () => {
    const single = { index: 0, size: 1 };
    expect(migrationSummary({ added: 2, skipped: 1, unsupported: 0, batch: single })).toBe(
      'Added 2 accounts; 1 account already in your vault.',
    );
    expect(migrationSummary({ added: 1, skipped: 0, unsupported: 1, batch: single })).toBe(
      'Added 1 account. 1 account uses a code type this app does not support.',
    );
    expect(
      migrationSummary({ added: 10, skipped: 0, unsupported: 2, batch: { index: 0, size: 2 } }),
    ).toBe(
      'Added 10 accounts. 2 accounts use a code type this app does not support. This was code 1 of 2 - make sure to import them all.',
    );
  });
});

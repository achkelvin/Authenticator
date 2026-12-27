import { base32nopad } from '@scure/base';
import { describe, expect, it } from 'vitest';

import {
  backupFileName,
  createBackup,
  importSummary,
  readBackup,
  type BackupAccount,
} from './backup';
import { randomInt, utf8, type RandomBytes } from './bytes';
import {
  DEFAULT_GENERATOR_OPTIONS,
  generatePassphrase,
  generatePassword,
  strengthFromBits,
} from './generator';
import { pbkdf2Sha256 } from './kdf';
import {
  emptyVaultData,
  mergeAccounts,
  orderAccounts,
  togglePinned,
  type Account,
} from './model';
import { buildOtpAuthUri, parseOtpAuthUri, validateDraft } from './otpauth';
import { decodeSecret, formatCode, hotp, nextTotp, secondsRemaining, totp } from './totp';
import {
  addDeviceFactor,
  createRecoveryCode,
  createVault,
  disableTwoStep,
  enableTwoStep,
  hasDeviceUnlock,
  isTwoStep,
  parseVaultFile,
  readPayload,
  removeDeviceFactor,
  resetAfterRecovery,
  setPassword,
  unlockWithDevice,
  unlockWithPassword,
  unlockWithRecovery,
  unlockWithTwoStep,
  writePayload,
  type VaultEnv,
} from './vault';

const rb: RandomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
// A tiny work factor keeps the suite fast; the real one is set in src/core/kdf.ts.
const env: VaultEnv = { randomBytes: rb, pbkdf2: pbkdf2Sha256, iterations: 1000 };

describe('HOTP / TOTP', () => {
  const sha1Key = utf8('12345678901234567890');

  it('matches the RFC 4226 HOTP vectors', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676'];
    expected.forEach((code, counter) => expect(hotp(sha1Key, counter)).toBe(code));
  });

  it('matches the RFC 6238 TOTP vectors for SHA1, SHA256 and SHA512', () => {
    const secrets = {
      SHA1: base32nopad.encode(sha1Key),
      SHA256: base32nopad.encode(utf8('12345678901234567890123456789012')),
      SHA512: base32nopad.encode(
        utf8('1234567890123456789012345678901234567890123456789012345678901234'),
      ),
    } as const;
    const vectors: [number, string, string, string][] = [
      [59, '94287082', '46119246', '90693936'],
      [1111111109, '07081804', '68084774', '25091201'],
      [1234567890, '89005924', '91819424', '93441116'],
      [20000000000, '65353130', '77737706', '47863826'],
    ];
    for (const [seconds, s1, s256, s512] of vectors) {
      const at = seconds * 1000;
      const base = { digits: 8, period: 30 };
      expect(totp({ ...base, secret: secrets.SHA1, algorithm: 'SHA1' }, at)).toBe(s1);
      expect(totp({ ...base, secret: secrets.SHA256, algorithm: 'SHA256' }, at)).toBe(s256);
      expect(totp({ ...base, secret: secrets.SHA512, algorithm: 'SHA512' }, at)).toBe(s512);
    }
  });

  it('accepts secrets the way people paste them', () => {
    expect(decodeSecret('jbsw y3dp-ehpk 3pxp')).toEqual(decodeSecret('JBSWY3DPEHPK3PXP'));
    expect(decodeSecret('JBSWY3DPEHPK3PXP====')).toEqual(decodeSecret('JBSWY3DPEHPK3PXP'));
    expect(() => decodeSecret('not base32!')).toThrow();
    expect(() => decodeSecret('  ')).toThrow();
  });

  it('counts down within the period and formats codes', () => {
    expect(secondsRemaining(30, 0)).toBe(30);
    expect(secondsRemaining(30, 29_999)).toBe(1);
    expect(secondsRemaining(30, 30_000)).toBe(30);
    expect(formatCode('123456')).toBe('123 456');
    expect(formatCode('12345678')).toBe('1234 5678');
  });

  it('gives the code of the following time step', () => {
    const secret = base32nopad.encode(sha1Key);
    const params = { secret, algorithm: 'SHA1', digits: 8, period: 30 } as const;
    // RFC 6238 vectors: 1111111109 and 1111111111 sit on either side of a step boundary.
    expect(nextTotp(params, 1111111109 * 1000)).toBe('14050471');
    expect(nextTotp(params, 1111111109 * 1000)).toBe(totp(params, 1111111111 * 1000));
    // Any moment within one step gives the same next code.
    expect(nextTotp(params, 1111111080 * 1000)).toBe(nextTotp(params, 1111111109 * 1000));
  });
});

describe('otpauth URIs', () => {
  it('parses a full URI', () => {
    const draft = parseOtpAuthUri(
      'otpauth://totp/ACME%20Co:john.doe@email.com?secret=HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60',
    );
    expect(draft).toEqual({
      issuer: 'ACME Co',
      label: 'john.doe@email.com',
      secret: 'HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    });
  });

  it('applies defaults and falls back to the issuer in the path', () => {
    const draft = parseOtpAuthUri('otpauth://totp/GitHub:octocat?secret=jbswy3dpehpk3pxp');
    expect(draft).toMatchObject({
      issuer: 'GitHub',
      label: 'octocat',
      secret: 'JBSWY3DPEHPK3PXP',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    });
  });

  it('rejects what it cannot handle', () => {
    expect(() => parseOtpAuthUri('https://example.com')).toThrow(/otpauth/);
    expect(() => parseOtpAuthUri('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP')).toThrow(/TOTP/);
    expect(() => parseOtpAuthUri('otpauth://totp/x')).toThrow(/secret/);
    expect(() => parseOtpAuthUri('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&digits=12')).toThrow();
    // Export codes hold several accounts and are read by parseMigrationUri instead.
    expect(() => parseOtpAuthUri('otpauth-migration://offline?data=abc')).toThrow(/otpauth/);
  });

  it('builds links that parse back to the same account', () => {
    const full = {
      issuer: 'ACME Co',
      label: 'john.doe@email.com',
      secret: 'HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    } as const;
    const uri = buildOtpAuthUri(full);
    expect(uri).toBe(
      'otpauth://totp/ACME%20Co:john.doe%40email.com?secret=HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60',
    );
    expect(parseOtpAuthUri(uri)).toEqual(full);

    // Colons and ampersands inside names survive, and an empty issuer is left out.
    const tricky = { ...full, issuer: 'A:B & Co', label: 'me:you?x=1' };
    expect(parseOtpAuthUri(buildOtpAuthUri(tricky))).toEqual(tricky);
    const noIssuer = { ...full, issuer: '', label: 'octocat' };
    expect(buildOtpAuthUri(noIssuer)).not.toContain('issuer=');
    expect(parseOtpAuthUri(buildOtpAuthUri(noIssuer))).toEqual(noIssuer);
    const noIssuerColon = { ...full, issuer: '', label: 'foo:bar' };
    expect(buildOtpAuthUri(noIssuerColon)).toMatch(/^otpauth:\/\/totp\/:foo%3Abar\?/);
    expect(parseOtpAuthUri(buildOtpAuthUri(noIssuerColon))).toEqual(noIssuerColon);
    // An encoded separator after an issuer that itself holds an encoded colon.
    expect(
      parseOtpAuthUri('otpauth://totp/A%3AB%3Afoo?secret=JBSWY3DPEHPK3PXP&issuer=A%3AB'),
    ).toMatchObject({ issuer: 'A:B', label: 'foo' });
    // Some services encode the separator colon too.
    expect(parseOtpAuthUri('otpauth://totp/GitHub%3Aoctocat?secret=JBSWY3DPEHPK3PXP')).toMatchObject({
      issuer: 'GitHub',
      label: 'octocat',
    });
  });

  it('validates manual entries', () => {
    const ok = { issuer: ' GitHub ', label: '', secret: 'jbsw y3dp ehpk 3pxp' };
    const params = { algorithm: 'SHA1', digits: 6, period: 30 } as const;
    expect(validateDraft({ ...ok, ...params })).toMatchObject({
      issuer: 'GitHub',
      secret: 'JBSWY3DPEHPK3PXP',
    });
    expect(() => validateDraft({ ...ok, ...params, secret: '189' })).toThrow();
    expect(() => validateDraft({ ...ok, ...params, issuer: '' })).toThrow();
  });
});

describe('pinned accounts', () => {
  const account = (id: string, pinned?: boolean): Account => ({
    id,
    issuer: id,
    label: '',
    secret: 'JBSWY3DPEHPK3PXP',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    createdAt: 0,
    pinned,
  });

  it('puts pinned accounts first and keeps the original order within each group', () => {
    const ids = orderAccounts([account('a'), account('b', true), account('c'), account('d', true)])
      .map((a) => a.id);
    expect(ids).toEqual(['b', 'd', 'a', 'c']);
  });

  it('toggles only the chosen account and leaves the input untouched', () => {
    const data = { ...emptyVaultData(), accounts: [account('a'), account('b')] };
    const pinned = togglePinned(data, 'b');
    expect(pinned.accounts.map((a) => !!a.pinned)).toEqual([false, true]);
    expect(togglePinned(pinned, 'b').accounts[1].pinned).toBe(false);
    expect(data.accounts[1].pinned).toBeUndefined();
  });
});

describe('merging imported accounts', () => {
  const existing: Account = {
    id: 'a',
    issuer: 'GitHub',
    label: 'me',
    secret: 'JBSWY3DPEHPK3PXP',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    createdAt: 1,
  };
  const { id: _id, createdAt: _createdAt, ...draft } = existing;
  let next = 0;
  const makeId = () => `new-${++next}`;

  it('adds new accounts and skips ones already in the vault or repeated in the import', () => {
    const data = { ...emptyVaultData(), accounts: [existing] };
    const other = { ...draft, issuer: 'GitLab', pinned: true };
    const result = mergeAccounts(data, [draft, other, other], makeId, 42);

    expect(result.added).toBe(1);
    expect(result.skipped).toBe(2);
    expect(result.data.accounts).toHaveLength(2);
    expect(result.data.accounts[1]).toMatchObject({
      issuer: 'GitLab',
      pinned: true,
      createdAt: 42,
    });
    expect(result.data.accounts[1].id).toMatch(/^new-/);
    expect(data.accounts).toHaveLength(1);
  });
});

describe('password generator', () => {
  it('produces uniform-looking integers within range', () => {
    const counts = new Array(6).fill(0);
    for (let i = 0; i < 6000; i++) counts[randomInt(6, rb)]++;
    for (const count of counts) expect(count).toBeGreaterThan(800);
    expect(() => randomInt(0, rb)).toThrow();
  });

  it('honours length and always includes every selected character type', () => {
    for (let i = 0; i < 200; i++) {
      const { value } = generatePassword(
        { ...DEFAULT_GENERATOR_OPTIONS.password, length: 8 },
        rb,
      );
      expect(value).toHaveLength(8);
      expect(value).toMatch(/[a-z]/);
      expect(value).toMatch(/[A-Z]/);
      expect(value).toMatch(/[0-9]/);
      expect(value).toMatch(/[^a-zA-Z0-9]/);
    }
  });

  it('respects disabled types and the ambiguous-character filter', () => {
    const { value, entropyBits } = generatePassword(
      {
        length: 64,
        lowercase: true,
        uppercase: true,
        digits: true,
        symbols: false,
        excludeAmbiguous: true,
      },
      rb,
    );
    expect(value).toMatch(/^[a-zA-Z0-9]{64}$/);
    expect(value).not.toMatch(/[0Oo1lI]/);
    expect(entropyBits).toBeCloseTo(64 * Math.log2(56), 5);
  });

  it('refuses impossible requests', () => {
    const none = { ...DEFAULT_GENERATOR_OPTIONS.password, lowercase: false, uppercase: false, digits: false, symbols: false };
    expect(() => generatePassword(none, rb)).toThrow();
    expect(() => generatePassword({ ...DEFAULT_GENERATOR_OPTIONS.password, length: 2 }, rb)).toThrow();
  });

  it('builds passphrases', () => {
    const plain = generatePassphrase(
      { words: 5, separator: '-', capitalize: false, includeNumber: false },
      rb,
    );
    expect(plain.value.split('-')).toHaveLength(5);
    expect(plain.value).toMatch(/^[a-z-]+$/);
    expect(plain.entropyBits).toBe(55);

    const fancy = generatePassphrase(
      { words: 4, separator: ' ', capitalize: true, includeNumber: true },
      rb,
    );
    expect(fancy.value.split(' ')).toHaveLength(4);
    expect(fancy.value).toMatch(/^([A-Z][a-z]+\d? ?){4}$/);
    expect(fancy.value.match(/\d/g)).toHaveLength(1);
  });

  it('labels strength by entropy', () => {
    expect(strengthFromBits(30).label).toBe('Weak');
    expect(strengthFromBits(55).label).toBe('Fair');
    expect(strengthFromBits(80).label).toBe('Strong');
    expect(strengthFromBits(128).label).toBe('Very strong');
  });
});

describe('vault', () => {
  const payload = { accounts: [{ id: '1', secret: 'JBSWY3DPEHPK3PXP' }] };
  const factor = { kind: 'biometric', meta: {} } as const;

  it('round-trips through the master password and rejects a wrong one', async () => {
    const { file, vaultKey } = await createVault('correct horse', payload, env);
    const stored = parseVaultFile(JSON.stringify(file));

    expect(JSON.stringify(stored)).not.toContain('JBSWY3DPEHPK3PXP');
    const key = await unlockWithPassword(stored, 'correct horse', env.pbkdf2);
    expect(key).toEqual(vaultKey);
    expect(readPayload(stored, key)).toEqual(payload);
    await expect(unlockWithPassword(stored, 'wrong horse', env.pbkdf2)).rejects.toMatchObject({
      code: 'wrong-credentials',
    });
  });

  it('re-encrypts the payload with a fresh nonce on every save', async () => {
    const { file, vaultKey } = await createVault('pw', payload, env);
    const next = writePayload(file, vaultKey, { accounts: [] }, rb);
    expect(next.data.n).not.toBe(file.data.n);
    expect(readPayload(next, vaultKey)).toEqual({ accounts: [] });
  });

  it('detects tampering', async () => {
    const { file, vaultKey } = await createVault('pw', payload, env);
    const flipped = file.data.c.startsWith('A') ? 'B' : 'A';
    const tampered = { ...file, data: { ...file.data, c: flipped + file.data.c.slice(1) } };
    expect(() => readPayload(tampered, vaultKey)).toThrow();
    expect(() => parseVaultFile('{"v":2}')).toThrow();
    expect(() => parseVaultFile('nope')).toThrow();
  });

  it('unlocks with the device factor alone once enrolled', async () => {
    const { file, vaultKey } = await createVault('pw', payload, env);
    const secret = rb(32);
    const withFactor = addDeviceFactor(file, vaultKey, factor, secret, rb);

    expect(hasDeviceUnlock(withFactor)).toBe(true);
    expect(unlockWithDevice(withFactor, secret)).toEqual(vaultKey);
    expect(() => unlockWithDevice(withFactor, rb(32))).toThrow();

    const removed = removeDeviceFactor(withFactor);
    expect(removed.factor).toBeUndefined();
    expect(() => unlockWithDevice(removed, secret)).toThrow();
  });

  it('two-step unlock needs both the password and the device factor', async () => {
    const { file, vaultKey } = await createVault('pw', payload, env);
    const secret = rb(32);
    const enrolled = addDeviceFactor(file, vaultKey, factor, secret, rb);
    const { file: locked, recoveryCode } = await enableTwoStep(enrolled, 'pw', secret, env);

    expect(isTwoStep(locked)).toBe(true);
    // Neither factor works alone any more.
    await expect(unlockWithPassword(locked, 'pw', env.pbkdf2)).rejects.toMatchObject({
      code: 'not-available',
    });
    expect(() => unlockWithDevice(locked, secret)).toThrow();
    await expect(unlockWithTwoStep(locked, 'pw', rb(32), env.pbkdf2)).rejects.toMatchObject({
      code: 'wrong-credentials',
    });
    await expect(unlockWithTwoStep(locked, 'nope', secret, env.pbkdf2)).rejects.toMatchObject({
      code: 'wrong-credentials',
    });
    expect(await unlockWithTwoStep(locked, 'pw', secret, env.pbkdf2)).toEqual(vaultKey);

    // The recovery code is the way back in.
    expect(recoveryCode).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/);
    expect(unlockWithRecovery(locked, recoveryCode.toLowerCase())).toEqual(vaultKey);
    expect(() => unlockWithRecovery(locked, 'AAAA-BBBB')).toThrow();

    await expect(enableTwoStep(enrolled, 'wrong', secret, env)).rejects.toMatchObject({
      code: 'wrong-credentials',
    });

    const reverted = await disableTwoStep(locked, 'pw', secret, env);
    expect(isTwoStep(reverted)).toBe(false);
    expect(await unlockWithPassword(reverted, 'pw', env.pbkdf2)).toEqual(vaultKey);
    expect(unlockWithDevice(reverted, secret)).toEqual(vaultKey);
  });

  it('changes the master password in both modes', async () => {
    const { file, vaultKey } = await createVault('old', payload, env);
    const changed = await setPassword(file, vaultKey, 'new', undefined, env);
    expect(changed.kdf.salt).not.toBe(file.kdf.salt);
    expect(await unlockWithPassword(changed, 'new', env.pbkdf2)).toEqual(vaultKey);
    await expect(unlockWithPassword(changed, 'old', env.pbkdf2)).rejects.toThrow();

    const secret = rb(32);
    const enrolled = addDeviceFactor(changed, vaultKey, factor, secret, rb);
    const { file: twoStep } = await enableTwoStep(enrolled, 'new', secret, env);
    const rotated = await setPassword(twoStep, vaultKey, 'newer', secret, env);
    expect(await unlockWithTwoStep(rotated, 'newer', secret, env.pbkdf2)).toEqual(vaultKey);
    await expect(setPassword(twoStep, vaultKey, 'x', undefined, env)).rejects.toThrow();
  });

  it('recovers to password-only and retires the used recovery code', async () => {
    const { file, vaultKey } = await createVault('pw', payload, env);
    const secret = rb(32);
    const enrolled = addDeviceFactor(file, vaultKey, factor, secret, rb);
    const { file: twoStep, recoveryCode } = await enableTwoStep(enrolled, 'pw', secret, env);

    const key = unlockWithRecovery(twoStep, recoveryCode);
    const reset = await resetAfterRecovery(twoStep, key, 'fresh start', env);
    expect(isTwoStep(reset)).toBe(false);
    expect(reset.factor).toBeUndefined();
    expect(await unlockWithPassword(reset, 'fresh start', env.pbkdf2)).toEqual(vaultKey);
    expect(() => unlockWithRecovery(reset, recoveryCode)).toThrow();
    expect(readPayload(reset, key)).toEqual(payload);

    const again = createRecoveryCode(reset, key, rb);
    expect(unlockWithRecovery(again.file, again.recoveryCode)).toEqual(vaultKey);
  });
});

describe('backup', () => {
  const github: BackupAccount = {
    issuer: 'GitHub',
    label: 'me@example.com',
    secret: 'JBSWY3DPEHPK3PXP',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    pinned: true,
  };
  const backup = (accounts: BackupAccount[] = [github], password = 'backup password') =>
    createBackup(accounts, password, env, 1_700_000_000_000);

  it('round-trips accounts and keeps secrets out of the file', async () => {
    const json = await backup();
    expect(json).not.toContain('JBSWY3DPEHPK3PXP');
    expect(json).not.toContain('GitHub');
    await expect(readBackup(json, 'backup password', env.pbkdf2)).resolves.toEqual({
      exportedAt: 1_700_000_000_000,
      accounts: [github],
      invalid: 0,
    });
  });

  it('drops vault-only fields such as id and createdAt', async () => {
    const stored = { ...github, id: 'x', createdAt: 5 } as BackupAccount;
    const { accounts } = await readBackup(await backup([stored]), 'backup password', env.pbkdf2);
    expect(accounts[0]).not.toHaveProperty('id');
    expect(accounts[0]).not.toHaveProperty('createdAt');
  });

  it('rejects a short password, a wrong password and files that are not backups', async () => {
    await expect(backup([github], 'short')).rejects.toThrow(/at least 8/);
    const json = await backup();
    await expect(readBackup(json, 'wrong password', env.pbkdf2)).rejects.toThrow(/Wrong password/);
    await expect(readBackup('nope', 'x', env.pbkdf2)).rejects.toThrow(/not a backup/);
    await expect(readBackup('{"v":1}', 'x', env.pbkdf2)).rejects.toThrow(/not a backup/);
    const newer = JSON.stringify({ ...JSON.parse(json), v: 2 });
    await expect(readBackup(newer, 'backup password', env.pbkdf2)).rejects.toThrow(/newer/);
  });

  it('detects tampering', async () => {
    const file = JSON.parse(await backup());
    const flipped = file.c.startsWith('A') ? 'B' : 'A';
    const tampered = JSON.stringify({ ...file, c: flipped + file.c.slice(1) });
    await expect(readBackup(tampered, 'backup password', env.pbkdf2)).rejects.toThrow();
  });

  it('skips entries that are not valid accounts and counts them', async () => {
    const broken = [
      github,
      { ...github, secret: '189' },
      { ...github, digits: 9 },
      { ...github, algorithm: 'MD5' },
    ] as BackupAccount[];
    const result = await readBackup(await backup(broken), 'backup password', env.pbkdf2);
    expect(result.accounts).toEqual([github]);
    expect(result.invalid).toBe(3);
  });

  it('names the file after the export date', () => {
    expect(backupFileName(Date.UTC(2026, 11, 19, 23, 59))).toBe(
      'authenticator-backup-2026-12-19.json',
    );
  });

  it('summarises an import in one sentence', () => {
    expect(importSummary({ added: 1, skipped: 0, invalid: 0 })).toBe('Added 1 account.');
    expect(importSummary({ added: 3, skipped: 2, invalid: 1 })).toBe(
      'Added 3 accounts; 2 accounts already in your vault; 1 account could not be read.',
    );
    expect(importSummary({ added: 0, skipped: 4, invalid: 0 })).toBe(
      'No new accounts were added; 4 accounts already in your vault.',
    );
  });
});

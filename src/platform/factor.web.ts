// Web: passkeys. The WebAuthn PRF extension makes the authenticator (Windows Hello, Touch ID,
// Face ID via iCloud Keychain, an Android phone, a security key...) compute a secret that only
// that passkey can reproduce, after it has verified the user. That secret is what unlocks the
// vault, so there is nothing in browser storage to steal. No server is involved: the challenge
// is a throwaway, because we use the PRF output, not the signature.
import { base64urlnopad } from '@scure/base';

import { fromBase64, toBase64 } from '@/core/bytes';
import type { FactorInfo } from '@/core/vault';

import { FactorError, type Enrollment, type FactorStatus } from './factor.types';
import { randomBytes } from './random';

export * from './factor.types';

const NO_PRF =
  'This passkey provider cannot derive encryption keys (WebAuthn PRF), so it cannot unlock the vault. Try a different passkey provider or browser.';

const buf = (bytes: Uint8Array): BufferSource => bytes as BufferSource;

export async function getFactorStatus(): Promise<FactorStatus> {
  const base = { kind: 'passkey', label: 'Passkey', icon: 'key' } as const;
  const supported =
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials);
  if (!supported) {
    return {
      ...base,
      available: false,
      reason: 'Passkeys need a browser with WebAuthn, on an HTTPS page or localhost.',
    };
  }
  return { ...base, available: true };
}

export async function enrollFactor(): Promise<Enrollment> {
  const prfSalt = randomBytes(32);
  let credential: PublicKeyCredential | null;
  try {
    credential = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Authenticator', id: window.location.hostname },
        user: {
          id: buf(randomBytes(16)),
          name: 'Authenticator vault',
          displayName: 'Authenticator vault',
        },
        challenge: buf(randomBytes(32)),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
        extensions: { prf: { eval: { first: buf(prfSalt) } } },
      },
    })) as PublicKeyCredential | null;
  } catch (error) {
    throw toFactorError(error);
  }
  if (!credential) throw new FactorError('cancelled', 'Cancelled');

  const info: FactorInfo = {
    kind: 'passkey',
    meta: {
      credentialId: toBase64(new Uint8Array(credential.rawId)),
      prfSalt: toBase64(prfSalt),
    },
  };

  const prf = credential.getClientExtensionResults().prf;
  if (!prf?.enabled) {
    await forgetFactor(info);
    throw new FactorError('unsupported', NO_PRF);
  }
  // Some authenticators return the PRF output straight away; others only on sign-in, which
  // means one more prompt.
  const secret = prf.results?.first
    ? toBytes(prf.results.first)
    : await getFactorSecret(info);
  return { info, secret };
}

export async function getFactorSecret(info: FactorInfo): Promise<Uint8Array> {
  const { credentialId, prfSalt } = info.meta;
  if (!credentialId || !prfSalt) {
    throw new FactorError('invalidated', 'The saved passkey details are missing.');
  }
  let assertion: PublicKeyCredential | null;
  try {
    assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: buf(randomBytes(32)),
        rpId: window.location.hostname,
        allowCredentials: [{ type: 'public-key', id: buf(fromBase64(credentialId)) }],
        userVerification: 'required',
        extensions: { prf: { eval: { first: buf(fromBase64(prfSalt)) } } },
      },
    })) as PublicKeyCredential | null;
  } catch (error) {
    throw toFactorError(error);
  }
  const first = assertion?.getClientExtensionResults().prf?.results?.first;
  if (!first) throw new FactorError('unsupported', NO_PRF);
  return toBytes(first);
}

/** Best effort: tells the passkey provider the credential is gone, where the browser can. */
export async function forgetFactor(info: FactorInfo): Promise<void> {
  const signal = (
    window.PublicKeyCredential as unknown as {
      signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void>;
    }
  )?.signalUnknownCredential;
  if (!signal || !info.meta.credentialId) return;
  await signal
    .call(window.PublicKeyCredential, {
      rpId: window.location.hostname,
      credentialId: base64urlnopad.encode(fromBase64(info.meta.credentialId)),
    })
    .catch(() => undefined);
}

function toBytes(source: BufferSource): Uint8Array {
  return source instanceof ArrayBuffer
    ? new Uint8Array(source)
    : new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice();
}

function toFactorError(error: unknown): FactorError {
  if (error instanceof FactorError) return error;
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return new FactorError('cancelled', 'Cancelled');
  }
  return new FactorError(
    'failed',
    error instanceof Error && error.message ? error.message : 'The passkey request failed',
  );
}

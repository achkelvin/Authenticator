import type { FactorInfo } from '@/core/vault';

/**
 * The "device factor" is a 256-bit secret that the platform only releases after verifying the
 * user: Face ID / Touch ID / fingerprint on iOS and Android (Keychain / Keystore), or a passkey
 * on the web (WebAuthn PRF). The vault uses that secret as key material - see core/vault.ts.
 */
export interface FactorStatus {
  kind: FactorInfo['kind'];
  /** What to call it in the UI: "Face ID", "Fingerprint", "Passkey"... */
  label: string;
  icon: 'face' | 'fingerprint' | 'key';
  available: boolean;
  /** Why it is unavailable, in words the user can act on. */
  reason?: string;
}

export interface Enrollment {
  info: FactorInfo;
  secret: Uint8Array;
}

export type FactorErrorCode = 'cancelled' | 'unsupported' | 'invalidated' | 'failed';

export class FactorError extends Error {
  constructor(
    readonly code: FactorErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FactorError';
  }
}

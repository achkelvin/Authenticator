// iOS / Android: biometrics. The secret lives in the Keychain / Keystore behind
// `requireAuthentication`, so the OS itself refuses to hand it over without Face ID, Touch ID
// or a fingerprint - it is not merely a prompt shown before reading ordinary storage.
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { fromBase64, toBase64 } from '@/core/bytes';
import type { FactorInfo } from '@/core/vault';

import { FactorError, type Enrollment, type FactorStatus } from './factor.types';
import { randomBytes } from './random';

export * from './factor.types';

const KEY = 'authenticator.device-factor';

const options = (prompt: string): SecureStore.SecureStoreOptions => ({
  requireAuthentication: true,
  authenticationPrompt: prompt,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
});

export async function getFactorStatus(): Promise<FactorStatus> {
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  const { FACIAL_RECOGNITION, FINGERPRINT } = LocalAuthentication.AuthenticationType;
  const ios = Platform.OS === 'ios';

  let label = 'Biometrics';
  let icon: FactorStatus['icon'] = 'fingerprint';
  if (ios && types.includes(FACIAL_RECOGNITION)) {
    label = 'Face ID';
    icon = 'face';
  } else if (ios && types.includes(FINGERPRINT)) {
    label = 'Touch ID';
  } else if (types.length === 1 && types[0] === FINGERPRINT) {
    label = 'Fingerprint';
  } else if (types.length === 1 && types[0] === FACIAL_RECOGNITION) {
    label = 'Face unlock';
    icon = 'face';
  }

  const base = { kind: 'biometric', label, icon } as const;
  if (!(await LocalAuthentication.hasHardwareAsync())) {
    return { ...base, available: false, reason: 'This device has no biometric sensor.' };
  }
  if (!(await LocalAuthentication.isEnrolledAsync())) {
    return {
      ...base,
      available: false,
      reason: `Set up ${label} in your device settings first.`,
    };
  }
  if (!SecureStore.canUseBiometricAuthentication()) {
    return {
      ...base,
      available: false,
      reason: `${label} is not available to this build of the app (it does not work inside Expo Go on iOS - use a development build).`,
    };
  }
  return { ...base, available: true };
}

export async function enrollFactor(): Promise<Enrollment> {
  const secret = randomBytes(32);
  const info: FactorInfo = { kind: 'biometric', meta: {} };
  try {
    await SecureStore.setItemAsync(KEY, toBase64(secret), options('Confirm to turn on biometric unlock'));
  } catch (error) {
    throw toFactorError(error);
  }
  // Android already asked for biometrics on write. iOS only asks on read, so read the secret
  // back once to make sure the sensor works before the vault starts depending on it.
  if (Platform.OS === 'ios') {
    return { info, secret: await getFactorSecret(info, 'Confirm to turn on biometric unlock') };
  }
  return { info, secret };
}

export async function getFactorSecret(
  _info: FactorInfo,
  prompt = 'Unlock your vault',
): Promise<Uint8Array> {
  let stored: string | null;
  try {
    stored = await SecureStore.getItemAsync(KEY, options(prompt));
  } catch (error) {
    throw toFactorError(error);
  }
  if (!stored) {
    // The OS discards biometric-bound keys when fingerprints or faces are added or removed.
    throw new FactorError(
      'invalidated',
      'Biometrics on this device changed, so biometric unlock was reset.',
    );
  }
  return fromBase64(stored);
}

export async function forgetFactor(_info: FactorInfo): Promise<void> {
  await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}

function toFactorError(error: unknown): FactorError {
  if (error instanceof FactorError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return /cancel/i.test(message)
    ? new FactorError('cancelled', 'Cancelled')
    : new FactorError('failed', message || 'Biometric check failed');
}

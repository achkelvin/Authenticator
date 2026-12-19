import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { createBackup, readBackup } from '@/core/backup';
import { defaultIterations, pbkdf2Sha256 } from '@/core/kdf';
import {
  emptyVaultData,
  mergeAccounts,
  normalizeVaultData,
  type VaultData,
} from '@/core/model';
import * as vault from '@/core/vault';
import type { VaultEnv, VaultFile } from '@/core/vault';
import {
  enrollFactor,
  FactorError,
  forgetFactor,
  getFactorSecret,
  getFactorStatus,
  type FactorStatus,
} from '@/platform/factor';
import { randomBytes, randomId } from '@/platform/random';
import { deleteVaultFile, loadVaultFile, saveVaultFile } from '@/platform/storage';

/**
 * loading     reading storage
 * empty       no vault yet - show setup
 * locked      vault exists, key not in memory
 * recovering  opened with a recovery code - a new master password must be set
 * unlocked    key and decrypted data are in memory
 * damaged     the stored vault could not be read
 */
export type VaultStatus = 'loading' | 'empty' | 'locked' | 'recovering' | 'unlocked' | 'damaged';

export interface SecurityState {
  /** Password and device factor are both required. */
  twoStep: boolean;
  /** The device factor alone can unlock (quick unlock). */
  deviceUnlock: boolean;
  hasRecovery: boolean;
}

interface VaultContextValue {
  status: VaultStatus;
  data: VaultData;
  security: SecurityState;
  /** What the device factor is on this platform and whether it can be used. */
  factor: FactorStatus | null;

  create(password: string): Promise<void>;
  unlock(password: string): Promise<void>;
  unlockWithDevice(): Promise<void>;
  unlockWithRecovery(code: string): Promise<void>;
  finishRecovery(newPassword: string): Promise<void>;
  lock(): void;
  erase(): Promise<void>;

  update(change: (data: VaultData) => VaultData): void;

  enableDeviceUnlock(): Promise<void>;
  disableDeviceUnlock(): Promise<void>;
  enableTwoStep(password: string): Promise<string>;
  disableTwoStep(password: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  newRecoveryCode(): Promise<string>;
  removeRecoveryCode(): Promise<void>;

  /** Encrypts every account with a separate backup password; returns the file as JSON. */
  exportBackup(password: string): Promise<string>;
  /** Decrypts a backup and adds the accounts that are not in the vault yet. */
  importBackup(json: string, password: string): Promise<ImportResult>;
}

export interface ImportResult {
  added: number;
  /** Already in the vault (same service, name and secret). */
  skipped: number;
  /** Entries in the file that were not usable accounts. */
  invalid: number;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function useVault(): VaultContextValue {
  const value = use(VaultContext);
  if (!value) throw new Error('useVault must be used inside <VaultProvider>');
  return value;
}

const env = (): VaultEnv => ({
  randomBytes,
  pbkdf2: pbkdf2Sha256,
  iterations: defaultIterations(),
});

const NO_SECURITY: SecurityState = { twoStep: false, deviceUnlock: false, hasRecovery: false };

export function VaultProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>('loading');
  const [data, setData] = useState<VaultData>(emptyVaultData);
  const [security, setSecurity] = useState<SecurityState>(NO_SECURITY);
  const [factor, setFactor] = useState<FactorStatus | null>(null);

  // The vault key and the latest file live in refs: they must never trigger a render, and
  // actions need the current value rather than the one captured when they were created.
  const keyRef = useRef<Uint8Array | null>(null);
  const fileRef = useRef<VaultFile | null>(null);
  const dataRef = useRef<VaultData>(data);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());

  const requireFile = () => {
    if (!fileRef.current) throw new Error('No vault');
    return fileRef.current;
  };
  const requireKey = () => {
    if (!keyRef.current) throw new Error('The vault is locked');
    return keyRef.current;
  };

  /** Adopts a new version of the vault file and writes it to storage (in order). */
  const commit = useCallback((file: VaultFile): Promise<void> => {
    fileRef.current = file;
    setSecurity({
      twoStep: vault.isTwoStep(file),
      deviceUnlock: vault.hasDeviceUnlock(file),
      hasRecovery: vault.hasRecovery(file),
    });
    writeQueue.current = writeQueue.current.catch(() => undefined).then(() => saveVaultFile(file));
    return writeQueue.current;
  }, []);

  const open = useCallback((key: Uint8Array, next: VaultStatus = 'unlocked') => {
    const payload = normalizeVaultData(vault.readPayload<VaultData>(requireFile(), key));
    keyRef.current = key;
    dataRef.current = payload;
    setData(payload);
    setStatus(next);
  }, []);

  const lock = useCallback(() => {
    if (!fileRef.current) return;
    keyRef.current?.fill(0);
    keyRef.current = null;
    dataRef.current = emptyVaultData();
    setData(dataRef.current);
    setStatus('locked');
  }, []);

  // Load the vault file and find out what the device can do.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [file, factorStatus] = await Promise.allSettled([loadVaultFile(), getFactorStatus()]);
      if (cancelled) return;
      if (factorStatus.status === 'fulfilled') setFactor(factorStatus.value);
      if (file.status === 'rejected') {
        setStatus('damaged');
      } else if (file.value) {
        fileRef.current = file.value;
        setSecurity({
          twoStep: vault.isTwoStep(file.value),
          deviceUnlock: vault.hasDeviceUnlock(file.value),
          hasRecovery: vault.hasRecovery(file.value),
        });
        setStatus('locked');
      } else {
        setStatus('empty');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-lock: when the app comes back after being away longer than the chosen timeout
  // (or as soon as it is left, when the timeout is zero).
  useEffect(() => {
    if (status !== 'unlocked' && status !== 'recovering') return;
    let leftAt: number | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      const timeoutMs = dataRef.current.settings.autoLockSeconds * 1000;
      if (state === 'active') {
        if (leftAt !== null && Date.now() - leftAt >= timeoutMs) lock();
        leftAt = null;
      } else {
        if (timeoutMs === 0) lock();
        else leftAt ??= Date.now();
      }
    });
    return () => subscription.remove();
  }, [status, lock]);

  const value = useMemo<VaultContextValue>(() => {
    /** Asks the platform for the device secret; clears a factor the OS has invalidated. */
    const deviceSecret = async (prompt?: string) => {
      const file = requireFile();
      if (!file.factor) throw new vault.VaultError('not-available', 'No device factor is set up');
      try {
        return await getFactorSecret(file.factor, prompt);
      } catch (error) {
        if (
          error instanceof FactorError &&
          error.code === 'invalidated' &&
          !vault.isTwoStep(file)
        ) {
          await forgetFactor(file.factor);
          await commit(vault.removeDeviceFactor(file));
        }
        throw error;
      }
    };

    return {
      status,
      data,
      security,
      factor,

      async create(password) {
        const created = await vault.createVault(password, emptyVaultData(), env());
        await commit(created.file);
        open(created.vaultKey);
      },

      async unlock(password) {
        const file = requireFile();
        if (vault.isTwoStep(file)) {
          const secret = await deviceSecret('Second step: confirm it is you');
          open(await vault.unlockWithTwoStep(file, password, secret, pbkdf2Sha256));
        } else {
          open(await vault.unlockWithPassword(file, password, pbkdf2Sha256));
        }
      },

      async unlockWithDevice() {
        const secret = await deviceSecret();
        open(vault.unlockWithDevice(requireFile(), secret));
      },

      async unlockWithRecovery(code) {
        open(vault.unlockWithRecovery(requireFile(), code), 'recovering');
      },

      async finishRecovery(newPassword) {
        const file = requireFile();
        if (file.factor) await forgetFactor(file.factor);
        await commit(await vault.resetAfterRecovery(file, requireKey(), newPassword, env()));
        setStatus('unlocked');
      },

      lock,

      async erase() {
        const file = fileRef.current;
        if (file?.factor) await forgetFactor(file.factor);
        await writeQueue.current.catch(() => undefined);
        await deleteVaultFile();
        keyRef.current?.fill(0);
        keyRef.current = null;
        fileRef.current = null;
        dataRef.current = emptyVaultData();
        setData(dataRef.current);
        setSecurity(NO_SECURITY);
        setStatus('empty');
      },

      update(change) {
        const next = change(dataRef.current);
        dataRef.current = next;
        setData(next);
        void commit(vault.writePayload(requireFile(), requireKey(), next, randomBytes));
      },

      async enableDeviceUnlock() {
        const key = requireKey();
        const { info, secret } = await enrollFactor();
        await commit(vault.addDeviceFactor(requireFile(), key, info, secret, randomBytes));
      },

      async disableDeviceUnlock() {
        const file = requireFile();
        const next = vault.removeDeviceFactor(file);
        if (file.factor) await forgetFactor(file.factor);
        await commit(next);
      },

      async enableTwoStep(password) {
        const secret = await deviceSecret('Confirm to turn on two-step unlock');
        const result = await vault.enableTwoStep(requireFile(), password, secret, env());
        await commit(result.file);
        return result.recoveryCode;
      },

      async disableTwoStep(password) {
        const secret = await deviceSecret('Confirm to turn off two-step unlock');
        await commit(await vault.disableTwoStep(requireFile(), password, secret, env()));
      },

      async changePassword(current, next) {
        const file = requireFile();
        let secret: Uint8Array | undefined;
        // Check the current password before accepting a new one.
        if (vault.isTwoStep(file)) {
          secret = await deviceSecret('Confirm to change your password');
          await vault.unlockWithTwoStep(file, current, secret, pbkdf2Sha256);
        } else {
          await vault.unlockWithPassword(file, current, pbkdf2Sha256);
        }
        await commit(await vault.setPassword(file, requireKey(), next, secret, env()));
      },

      async newRecoveryCode() {
        const result = vault.createRecoveryCode(requireFile(), requireKey(), randomBytes);
        await commit(result.file);
        return result.recoveryCode;
      },

      async removeRecoveryCode() {
        await commit(vault.removeRecoveryCode(requireFile()));
      },

      exportBackup(password) {
        requireKey();
        return createBackup(dataRef.current.accounts, password, env());
      },

      async importBackup(json, password) {
        requireKey();
        const { accounts, invalid } = await readBackup(json, password, pbkdf2Sha256);
        // The key derivation is slow; the vault may have auto-locked in the meantime.
        const key = requireKey();
        const merged = mergeAccounts(dataRef.current, accounts, randomId);
        if (merged.added) {
          dataRef.current = merged.data;
          setData(merged.data);
          await commit(vault.writePayload(requireFile(), key, merged.data, randomBytes));
        }
        return { added: merged.added, skipped: merged.skipped, invalid };
      },
    };
  }, [status, data, security, factor, commit, open, lock]);

  return <VaultContext value={value}>{children}</VaultContext>;
}

/**
 * Turns anything thrown by the vault or the device factor into a sentence for the user.
 * `wrongCredentials` replaces the generic "did not unlock" wording on screens where the
 * vault is already open and the password is only being confirmed.
 */
export function describeError(error: unknown, wrongCredentials?: string): string {
  if (error instanceof FactorError && error.code === 'cancelled') return '';
  if (wrongCredentials && error instanceof vault.VaultError && error.code === 'wrong-credentials') {
    return wrongCredentials;
  }
  if (error instanceof vault.VaultError || error instanceof FactorError) return error.message;
  return error instanceof Error ? error.message : 'Something went wrong';
}

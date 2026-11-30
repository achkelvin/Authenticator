import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseVaultFile, type VaultFile } from '@/core/vault';

// Only the encrypted vault file is ever written here, so plain app storage is sufficient:
// the file is useless without the master password or the device factor.
const KEY = 'authenticator.vault.v1';

export async function loadVaultFile(): Promise<VaultFile | null> {
  const json = await AsyncStorage.getItem(KEY);
  return json ? parseVaultFile(json) : null;
}

export const saveVaultFile = (file: VaultFile): Promise<void> =>
  AsyncStorage.setItem(KEY, JSON.stringify(file));

export const deleteVaultFile = (): Promise<void> => AsyncStorage.removeItem(KEY);

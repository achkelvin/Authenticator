import { isSameAccount, type Account, type VaultData } from '@/core/model';
import type { AccountDraft } from '@/core/otpauth';
import { randomId } from '@/platform/random';

/** Adds an account to the vault data; throws if the very same one is already there. */
export function withAccount(data: VaultData, draft: AccountDraft): VaultData {
  if (data.accounts.some((a) => isSameAccount(a, draft))) {
    throw new Error('This account is already in your vault');
  }
  const account: Account = { ...draft, id: randomId(), createdAt: Date.now() };
  return { ...data, accounts: [...data.accounts, account] };
}

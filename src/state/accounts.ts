import { migrationSummary, parseMigrationUri } from '@/core/migration';
import { isSameAccount, mergeAccounts, type Account, type VaultData } from '@/core/model';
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

/**
 * Adds the accounts of a Google Authenticator export code, skipping ones already there.
 * The summary says what happened, including whether the export has more codes to import.
 */
export function withMigration(data: VaultData, uri: string): { data: VaultData; summary: string } {
  const { accounts, unsupported, batch } = parseMigrationUri(uri);
  const { data: merged, added, skipped } = mergeAccounts(data, accounts, randomId);
  return { data: merged, summary: migrationSummary({ added, skipped, unsupported, batch }) };
}

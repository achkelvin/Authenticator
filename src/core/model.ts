import { DEFAULT_GENERATOR_OPTIONS, type GeneratorOptions } from './generator';
import type { TotpParams } from './totp';

export interface Account extends TotpParams {
  id: string;
  issuer: string;
  label: string;
  createdAt: number;
  /** Shown above the other accounts on the codes screen. */
  pinned?: boolean;
}

export interface Settings {
  /** Lock after this many seconds in the background; 0 locks as soon as the app is left. */
  autoLockSeconds: number;
  /** Wipe copied codes and passwords from the clipboard after a short while. */
  clearClipboard: boolean;
  /** The "turn on Face ID / passkey unlock" suggestion on the codes screen was dismissed. */
  factorTipDismissed: boolean;
}

export interface HistoryEntry {
  value: string;
  createdAt: number;
}

/** Everything that lives inside the encrypted vault. */
export interface VaultData {
  accounts: Account[];
  settings: Settings;
  generator: GeneratorOptions;
  /** Recently copied generated passwords, newest first. */
  history: HistoryEntry[];
}

export const HISTORY_LIMIT = 10;
export const CLIPBOARD_CLEAR_SECONDS = 30;

export const AUTO_LOCK_OPTIONS = [
  { seconds: 0, label: 'Immediately' },
  { seconds: 60, label: '1 minute' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
] as const;

export const emptyVaultData = (): VaultData => ({
  accounts: [],
  settings: { autoLockSeconds: 60, clearClipboard: true, factorTipDismissed: false },
  generator: DEFAULT_GENERATOR_OPTIONS,
  history: [],
});

/** Fills in anything missing from a payload written by an older version of the app. */
export function normalizeVaultData(raw: Partial<VaultData> | null | undefined): VaultData {
  const base = emptyVaultData();
  return {
    accounts: raw?.accounts ?? base.accounts,
    settings: { ...base.settings, ...raw?.settings },
    generator: {
      mode: raw?.generator?.mode ?? base.generator.mode,
      password: { ...base.generator.password, ...raw?.generator?.password },
      passphrase: { ...base.generator.passphrase, ...raw?.generator?.passphrase },
    },
    history: raw?.history ?? base.history,
  };
}

/** Case-insensitive match on service or account name. */
export function filterAccounts(accounts: Account[], query: string): Account[] {
  const q = query.trim().toLowerCase();
  if (!q) return accounts;
  return accounts.filter(
    (a) => a.issuer.toLowerCase().includes(q) || a.label.toLowerCase().includes(q),
  );
}

/** Pinned accounts first; otherwise keeps the order the accounts were added in. */
export function orderAccounts(accounts: Account[]): Account[] {
  return [...accounts.filter((a) => a.pinned), ...accounts.filter((a) => !a.pinned)];
}

/** Flips the pinned flag of one account. */
export function togglePinned(data: VaultData, id: string): VaultData {
  return {
    ...data,
    accounts: data.accounts.map((a) => (a.id === id ? { ...a, pinned: !a.pinned } : a)),
  };
}

type AccountIdentity = Pick<Account, 'issuer' | 'label' | 'secret'>;

/** Two entries are the same account when service, account name and secret all match. */
export const isSameAccount = (a: AccountIdentity, b: AccountIdentity): boolean =>
  a.secret === b.secret && a.issuer === b.issuer && a.label === b.label;

/**
 * Appends imported accounts (e.g. from a backup), skipping any that are already in the vault
 * or repeated within the import. `makeId` supplies ids so this stays free of platform code.
 */
export function mergeAccounts(
  data: VaultData,
  incoming: (Omit<Account, 'id' | 'createdAt'> & { pinned?: boolean })[],
  makeId: () => string,
  now: number = Date.now(),
): { data: VaultData; added: number; skipped: number } {
  const accounts = [...data.accounts];
  let added = 0;
  for (const entry of incoming) {
    if (accounts.some((a) => isSameAccount(a, entry))) continue;
    accounts.push({ ...entry, id: makeId(), createdAt: now });
    added += 1;
  }
  return { data: { ...data, accounts }, added, skipped: incoming.length - added };
}

import { wordlist } from '@scure/bip39/wordlists/english.js';

import { randomInt, type RandomBytes } from './bytes';

export interface PasswordOptions {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
  /** Drop characters that are easy to confuse when read or typed: 0 O o 1 l I */
  excludeAmbiguous: boolean;
}

export interface PassphraseOptions {
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export interface GeneratorOptions {
  mode: 'password' | 'passphrase';
  password: PasswordOptions;
  passphrase: PassphraseOptions;
}

export const DEFAULT_GENERATOR_OPTIONS: GeneratorOptions = {
  mode: 'password',
  password: {
    length: 20,
    lowercase: true,
    uppercase: true,
    digits: true,
    symbols: true,
    excludeAmbiguous: false,
  },
  passphrase: { words: 6, separator: '-', capitalize: false, includeNumber: false },
};

export const PASSWORD_LENGTH = { min: 6, max: 64 } as const;
export const PASSPHRASE_WORDS = { min: 3, max: 10 } as const;

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?/';
const AMBIGUOUS = new Set('0Oo1lI'.split(''));

export interface Generated {
  value: string;
  /** Entropy of the generation process, in bits. */
  entropyBits: number;
}

function charsetsFor(options: PasswordOptions): string[] {
  const sets: string[] = [];
  if (options.lowercase) sets.push(LOWER);
  if (options.uppercase) sets.push(UPPER);
  if (options.digits) sets.push(DIGITS);
  if (options.symbols) sets.push(SYMBOLS);
  if (!options.excludeAmbiguous) return sets;
  return sets.map((set) => [...set].filter((ch) => !AMBIGUOUS.has(ch)).join(''));
}

export function generatePassword(options: PasswordOptions, randomBytes: RandomBytes): Generated {
  const sets = charsetsFor(options);
  if (sets.length === 0) throw new Error('Select at least one character type');
  const { length } = options;
  if (!Number.isInteger(length) || length < sets.length) {
    throw new Error('Password is too short for the selected character types');
  }

  const all = sets.join('');
  const chars: string[] = [];
  // One character from every selected type, so the result always satisfies site rules...
  for (const set of sets) chars.push(set[randomInt(set.length, randomBytes)]);
  // ...the rest from the whole pool...
  while (chars.length < length) chars.push(all[randomInt(all.length, randomBytes)]);
  // ...then a Fisher-Yates shuffle so the guaranteed ones are not at fixed positions.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, randomBytes);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return { value: chars.join(''), entropyBits: length * Math.log2(all.length) };
}

export function generatePassphrase(
  options: PassphraseOptions,
  randomBytes: RandomBytes,
): Generated {
  const { words: count } = options;
  if (!Number.isInteger(count) || count < 1) throw new Error('Choose at least one word');

  const words: string[] = [];
  for (let i = 0; i < count; i++) {
    const word = wordlist[randomInt(wordlist.length, randomBytes)];
    words.push(options.capitalize ? word[0].toUpperCase() + word.slice(1) : word);
  }

  let entropyBits = count * Math.log2(wordlist.length);
  if (options.includeNumber) {
    const index = randomInt(count, randomBytes);
    words[index] += randomInt(10, randomBytes).toString();
    entropyBits += Math.log2(10 * count);
  }

  return { value: words.join(options.separator), entropyBits };
}

export function generate(options: GeneratorOptions, randomBytes: RandomBytes): Generated {
  return options.mode === 'password'
    ? generatePassword(options.password, randomBytes)
    : generatePassphrase(options.passphrase, randomBytes);
}

export type StrengthLevel = 0 | 1 | 2 | 3;

export interface Strength {
  level: StrengthLevel;
  label: 'Weak' | 'Fair' | 'Strong' | 'Very strong';
}

export function strengthFromBits(bits: number): Strength {
  if (bits < 45) return { level: 0, label: 'Weak' };
  if (bits < 65) return { level: 1, label: 'Fair' };
  if (bits < 90) return { level: 2, label: 'Strong' };
  return { level: 3, label: 'Very strong' };
}

/**
 * Rough upper bound for a password someone typed themselves: character-pool size times
 * length, discounted for repeated characters. Human-chosen passwords are weaker than this
 * suggests, so it is only used to nudge, never to promise.
 */
export function estimateTypedEntropy(password: string): number {
  if (!password) return 0;
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 32;
  const unique = new Set(password).size;
  const effectiveLength = (password.length + unique) / 2;
  return effectiveLength * Math.log2(Math.max(pool, 2));
}

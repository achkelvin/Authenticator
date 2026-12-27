# Authenticator

A two-factor authentication app built with Expo and React Native. It keeps your TOTP
secrets in an encrypted vault on the device and runs on iOS, Android and the web.

## Features

- **Codes** – live TOTP codes with a countdown, tap to copy, search, and pinned
  favourites at the top of the list.
- **Add accounts** – scan a QR code or type the secret in by hand. SHA1, SHA256 and
  SHA512 with 6 to 8 digits are supported.
- **Import from Google Authenticator** – scan its "Transfer accounts" export codes, or paste
  their `otpauth-migration://` links, to bring every time-based account over at once.
- **Move accounts** – copy an account's `otpauth://` setup link to add it to another app.
- **Backup and restore** – export every account to a file sealed with its own password
  (copy it, or download it in a browser) and restore it on any device; duplicates are skipped.
- **Encrypted vault** – everything is stored encrypted with AES-256-GCM under a master
  password, and the vault locks itself after a chosen time in the background.
- **Quick unlock** – Face ID, fingerprint or a passkey instead of typing the password.
- **Two-step unlock** – require both the password *and* the device factor, enforced by
  the encryption itself, with a one-time recovery code as a way back in.
- **Password generator** – random passwords or word-based passphrases with a strength
  estimate and a short history of recent ones.
- **Clipboard hygiene** – copied codes and passwords can be wiped after 30 seconds.

## How the vault works

A random 256-bit vault key encrypts the vault contents. That key is never stored as is:
it is wrapped once per way of unlocking ("slot"):

| Slot       | Unlocked with                                   |
| ---------- | ----------------------------------------------- |
| `password` | PBKDF2-SHA256 of the master password            |
| `device`   | a secret released by biometrics or a passkey    |
| `twoStep`  | the master password and the device secret mixed |
| `recovery` | a random recovery code shown once               |

See the comment at the top of [`src/core/vault.ts`](src/core/vault.ts) for the details.

## Project layout

```
src/
  app/        screens and navigation (Expo Router)
  core/       pure TypeScript: TOTP, otpauth and export links, vault crypto, generator – unit tested
  platform/   device APIs: storage, clipboard, biometrics / passkeys, randomness
  state/      React context that holds the unlocked vault
  ui/         shared components and theme
```

Keeping the logic in `src/core` free of React Native imports is what lets it be tested
quickly with Vitest.

## Getting started

```bash
npm install
npm start          # then press i, a or w for iOS, Android or web
```

Biometric unlock on iOS and Android needs a development build rather than Expo Go:
`npx expo run:ios` or `npx expo run:android`.

Web passkeys require a browser with WebAuthn PRF support on HTTPS or localhost.

## Checks

```bash
npm test           # unit tests (Vitest)
npm run typecheck  # TypeScript
npm run lint       # ESLint
```

Run all three before opening a pull request.

## Contributing

- Branch from `master` with a descriptive name such as `feat/pin-accounts` or
  `fix/clipboard-timer`.
- Write commits in the [Conventional Commits](https://www.conventionalcommits.org/)
  style with a scope: `feat(core): …`, `fix(account): …`, `docs: …`.
- Keep each commit to one change that builds and passes the checks.

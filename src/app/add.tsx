import { router } from 'expo-router';
import { useState } from 'react';

import { isMigrationUri } from '@/core/migration';
import { parseOtpAuthUri, validateDraft, type AccountDraft } from '@/core/otpauth';
import type { OtpAlgorithm } from '@/core/totp';
import { withAccount, withMigration } from '@/state/accounts';
import { useVault } from '@/state/vault-context';
import {
  Button,
  Card,
  Field,
  Header,
  Notice,
  Row,
  Screen,
  SectionTitle,
  Segmented,
} from '@/ui/kit';

const MODES = [
  { value: 'manual', label: 'Enter key' },
  { value: 'link', label: 'Paste link' },
] as const;

const ALGORITHMS = (['SHA1', 'SHA256', 'SHA512'] as const).map((value) => ({
  value,
  label: value,
}));
const DIGITS = [6, 7, 8].map((value) => ({ value, label: `${value} digits` }));
const PERIODS = [30, 60].map((value) => ({ value, label: `${value} seconds` }));

export default function AddAccount() {
  const { data, update } = useVault();
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>('manual');
  const [issuer, setIssuer] = useState('');
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState('');
  const [link, setLink] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [algorithm, setAlgorithm] = useState<OtpAlgorithm>('SHA1');
  const [digits, setDigits] = useState(6);
  const [period, setPeriod] = useState(30);
  const [error, setError] = useState('');
  const [imported, setImported] = useState('');

  const save = () => {
    setError('');
    setImported('');
    try {
      if (mode === 'link' && isMigrationUri(link)) {
        const { summary } = withMigration(data, link);
        update((d) => withMigration(d, link).data);
        // Stay here: a large export is split over several links.
        setImported(summary);
        setLink('');
        return;
      }
      const draft: AccountDraft =
        mode === 'link'
          ? parseOtpAuthUri(link)
          : validateDraft({ issuer, label, secret, algorithm, digits, period });
      // Validate against the current data first so a duplicate shows up as a form error.
      withAccount(data, draft);
      update((d) => withAccount(d, draft));
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add this account');
    }
  };

  return (
    <Screen>
      <Header title="Add account" back />

      <Button
        title="Scan QR code"
        icon="qr-code-outline"
        variant="secondary"
        onPress={() => router.push('/scan')}
      />

      <SectionTitle>Or add it by hand</SectionTitle>
      <Segmented
        options={MODES}
        value={mode}
        onChange={(next) => {
          setMode(next);
          setError('');
          setImported('');
        }}
      />

      {mode === 'manual' ? (
        <>
          <Field
            label="Service"
            placeholder="e.g. GitHub"
            value={issuer}
            onChangeText={setIssuer}
            autoCapitalize="words"
            returnKeyType="next"
          />
          <Field
            label="Account"
            placeholder="e.g. you@example.com"
            value={label}
            onChangeText={setLabel}
            keyboardType="email-address"
            returnKeyType="next"
          />
          <Field
            label="Secret key"
            placeholder="JBSW Y3DP EHPK 3PXP"
            monospace
            value={secret}
            onChangeText={setSecret}
            autoCapitalize="characters"
            hint="The site shows this next to the QR code, often under “Can't scan?”"
            onSubmitEditing={save}
          />
          <Card>
            <Row
              title="Advanced options"
              detail="Only change these if the service tells you to"
              toggle={{ value: advanced, onChange: setAdvanced }}
            />
          </Card>
          {advanced ? (
            <>
              <Segmented options={ALGORITHMS} value={algorithm} onChange={setAlgorithm} />
              <Segmented options={DIGITS} value={digits} onChange={setDigits} />
              <Segmented options={PERIODS} value={period} onChange={setPeriod} />
            </>
          ) : null}
        </>
      ) : (
        <Field
          label="Setup link"
          placeholder="otpauth://totp/..."
          monospace
          multiline
          value={link}
          onChangeText={setLink}
          hint="The otpauth:// link behind a 2FA setup QR code, or an otpauth-migration:// link from a Google Authenticator export."
        />
      )}

      {imported ? <Notice>{imported}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <Button title="Add account" icon="add" onPress={save} />
    </Screen>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  generate,
  PASSPHRASE_WORDS,
  PASSWORD_LENGTH,
  type Generated,
  type GeneratorOptions,
  type PasswordOptions,
} from '@/core/generator';
import { CLIPBOARD_CLEAR_SECONDS, HISTORY_LIMIT } from '@/core/model';
import { copySecret } from '@/platform/clipboard';
import { randomBytes } from '@/platform/random';
import { useVault } from '@/state/vault-context';
import {
  Body,
  Button,
  Card,
  Divider,
  Header,
  IconButton,
  Row,
  Screen,
  SectionTitle,
  Segmented,
  Stepper,
  StrengthMeter,
} from '@/ui/kit';
import { mono, radius, space, useTheme } from '@/ui/theme';

const MODES = [
  { value: 'password', label: 'Password' },
  { value: 'passphrase', label: 'Passphrase' },
] as const;

const SEPARATORS = [
  { value: '-', label: 'Hyphen' },
  { value: '.', label: 'Dot' },
  { value: '_', label: 'Under' },
  { value: ' ', label: 'Space' },
] as const;

const CHARACTER_TYPES: { key: keyof PasswordOptions; title: string }[] = [
  { key: 'uppercase', title: 'Uppercase (A-Z)' },
  { key: 'lowercase', title: 'Lowercase (a-z)' },
  { key: 'digits', title: 'Digits (0-9)' },
  { key: 'symbols', title: 'Symbols (!@#$)' },
];

export default function Generator() {
  const { data, update } = useVault();
  const t = useTheme();
  const options = data.generator;
  const [generated, setGenerated] = useState<Generated>(() => generate(options, randomBytes));
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const [copiedHistory, setCopiedHistory] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const clearAfter = data.settings.clearClipboard ? CLIPBOARD_CLEAR_SECONDS : undefined;

  const flash = (set: () => void, reset: () => void) => {
    set();
    clearTimeout(timer.current);
    timer.current = setTimeout(reset, 1500);
  };

  /** Saves new options and makes a fresh password with them. */
  const apply = (next: GeneratorOptions) => {
    update((d) => ({ ...d, generator: next }));
    setGenerated(generate(next, randomBytes));
    setCopied(null);
  };

  const setPassword = (patch: Partial<PasswordOptions>) =>
    apply({ ...options, password: { ...options.password, ...patch } });

  const setPassphrase = (patch: Partial<GeneratorOptions['passphrase']>) =>
    apply({ ...options, passphrase: { ...options.passphrase, ...patch } });

  const enabledTypes = CHARACTER_TYPES.filter(({ key }) => options.password[key]).length;

  const copy = async () => {
    const ok = await copySecret(generated.value, clearAfter);
    flash(
      () => setCopied(ok ? 'yes' : 'failed'),
      () => setCopied(null),
    );
    if (!ok) return;
    // Keep what was actually used, so a password is not lost if the paste goes wrong.
    update((d) => ({
      ...d,
      history: [
        { value: generated.value, createdAt: Date.now() },
        ...d.history.filter((entry) => entry.value !== generated.value),
      ].slice(0, HISTORY_LIMIT),
    }));
  };

  return (
    <Screen>
      <Header title="Generator" />

      <Card style={styles.output}>
        <Text
          selectable
          accessibilityLabel="Generated password"
          style={[
            styles.value,
            options.mode === 'password' && styles.valueBreakAnywhere,
            { color: t.text },
          ]}
        >
          {options.mode === 'password'
            ? [...generated.value].map((ch, i) => (
                <Text
                  key={i}
                  style={/[0-9]/.test(ch) ? { color: t.accent } : /[^a-zA-Z]/.test(ch) ? { color: t.warn } : null}
                >
                  {ch}
                </Text>
              ))
            : generated.value}
        </Text>
        <StrengthMeter bits={generated.entropyBits} />
        <View style={styles.actions}>
          <Button
            title="New"
            icon="refresh"
            variant="secondary"
            onPress={() => {
              setGenerated(generate(options, randomBytes));
              setCopied(null);
            }}
            style={styles.fill}
          />
          <Button
            title={copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Could not copy' : 'Copy'}
            icon={copied === 'yes' ? 'checkmark' : 'copy-outline'}
            onPress={copy}
            style={styles.fill}
          />
        </View>
      </Card>

      <Segmented
        options={MODES}
        value={options.mode}
        onChange={(mode) => apply({ ...options, mode })}
      />

      {options.mode === 'password' ? (
        <Card>
          <Stepper
            label="Length"
            value={options.password.length}
            min={PASSWORD_LENGTH.min}
            max={PASSWORD_LENGTH.max}
            onChange={(length) => setPassword({ length })}
          />
          <Divider />
          {CHARACTER_TYPES.map(({ key, title }) => (
            <Row
              key={key}
              title={title}
              // At least one type has to stay on, or there is nothing to build a password from.
              disabled={options.password[key] === true && enabledTypes === 1}
              toggle={{
                value: options.password[key] as boolean,
                onChange: (value) => setPassword({ [key]: value }),
              }}
            />
          ))}
          <Divider />
          <Row
            title="Avoid look-alikes"
            detail="Leaves out 0 O o 1 l I"
            toggle={{
              value: options.password.excludeAmbiguous,
              onChange: (excludeAmbiguous) => setPassword({ excludeAmbiguous }),
            }}
          />
        </Card>
      ) : (
        <Card>
          <Stepper
            label="Words"
            value={options.passphrase.words}
            min={PASSPHRASE_WORDS.min}
            max={PASSPHRASE_WORDS.max}
            onChange={(words) => setPassphrase({ words })}
          />
          <Divider />
          <Body dim style={styles.separatorLabel}>
            Between words
          </Body>
          <Segmented
            options={SEPARATORS}
            value={options.passphrase.separator}
            onChange={(separator) => setPassphrase({ separator })}
          />
          <Divider />
          <Row
            title="Capitalize words"
            toggle={{
              value: options.passphrase.capitalize,
              onChange: (capitalize) => setPassphrase({ capitalize }),
            }}
          />
          <Row
            title="Add a digit"
            toggle={{
              value: options.passphrase.includeNumber,
              onChange: (includeNumber) => setPassphrase({ includeNumber }),
            }}
          />
        </Card>
      )}

      {data.history.length > 0 ? (
        <>
          <SectionTitle>Recently copied</SectionTitle>
          <Card style={styles.history}>
            {data.history.map((entry) => (
              <Pressable
                key={entry.createdAt}
                accessibilityRole="button"
                accessibilityLabel="Copy this password again"
                onPress={async () => {
                  if (!(await copySecret(entry.value, clearAfter))) return;
                  flash(
                    () => setCopiedHistory(entry.createdAt),
                    () => setCopiedHistory(null),
                  );
                }}
                style={({ pressed }) => [styles.historyRow, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Text style={[styles.historyValue, { color: t.text }]} numberOfLines={1}>
                  {entry.value}
                </Text>
                <Text style={[styles.historyMeta, { color: t.textDim }]}>
                  {copiedHistory === entry.createdAt
                    ? 'Copied'
                    : new Date(entry.createdAt).toLocaleDateString()}
                </Text>
              </Pressable>
            ))}
            <Divider />
            <View style={styles.historyFoot}>
              <Body dim style={styles.fill}>
                Stored encrypted in your vault.
              </Body>
              <IconButton
                icon="trash-outline"
                label="Clear history"
                color={t.textDim}
                onPress={() => update((d) => ({ ...d, history: [] }))}
              />
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  output: { gap: space.lg },
  value: {
    fontFamily: mono,
    fontSize: 22,
    lineHeight: 32,
    fontWeight: '600',
    letterSpacing: 0.5,
    textAlign: 'center',
    minHeight: 64,
  },
  // Browsers otherwise wrap random passwords only after "-", leaving ragged, uneven rows.
  // Passphrases keep normal wrapping so words stay whole.
  valueBreakAnywhere: Platform.OS === 'web' ? ({ wordBreak: 'break-all' } as object) : {},
  actions: { flexDirection: 'row', gap: space.md },
  separatorLabel: { marginBottom: space.sm },
  history: { gap: space.xs },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 40,
    borderRadius: radius.sm,
  },
  historyValue: { flex: 1, fontFamily: mono, fontSize: 14 },
  historyMeta: { fontSize: 12 },
  historyFoot: { flexDirection: 'row', alignItems: 'center' },
});

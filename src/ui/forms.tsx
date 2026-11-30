import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { estimateTypedEntropy } from '@/core/generator';
import { copySecret } from '@/platform/clipboard';

import { Button, Card, Field, Notice, StrengthMeter } from './kit';
import { mono, radius, space, useTheme } from './theme';

export const MIN_PASSWORD_LENGTH = 8;

/** Returns what is wrong with a new master password, or '' when it is acceptable. */
export function passwordProblem(password: string, confirm: string): string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (password !== confirm) return 'The two passwords do not match';
  return '';
}

export function NewPasswordFields({
  password,
  confirm,
  onPassword,
  onConfirm,
  onSubmit,
  label = 'Master password',
}: {
  password: string;
  confirm: string;
  onPassword: (value: string) => void;
  onConfirm: (value: string) => void;
  onSubmit: () => void;
  label?: string;
}) {
  return (
    <>
      <Field
        label={label}
        secret
        value={password}
        onChangeText={onPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
      />
      {password ? <StrengthMeter bits={estimateTypedEntropy(password)} exact={false} /> : null}
      <Field
        label="Repeat it"
        secret
        value={confirm}
        onChangeText={onConfirm}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={onSubmit}
      />
    </>
  );
}

/** Shows a freshly issued recovery code - the only time it is ever visible. */
export function RecoveryCodeCard({ code }: { code: string }) {
  const t = useTheme();
  const [copied, setCopied] = useState(false);
  const groups = code.split('-');
  return (
    <Card style={styles.recovery}>
      <View style={styles.recoveryHead}>
        <Ionicons name="key" size={18} color={t.accent} />
        <Text style={[styles.recoveryTitle, { color: t.text }]}>Your recovery code</Text>
      </View>
      <View
        accessible
        accessibilityLabel={`Recovery code: ${groups.join(' ')}`}
        style={[styles.codeGrid, { backgroundColor: t.surfaceAlt }]}
      >
        {groups.map((group, index) => (
          <Text key={index} selectable style={[styles.codeGroup, { color: t.text }]}>
            {group}
          </Text>
        ))}
      </View>
      <Button
        title={copied ? 'Copied' : 'Copy code'}
        icon={copied ? 'checkmark' : 'copy-outline'}
        variant="secondary"
        onPress={async () => {
          // Not auto-cleared: the user is about to paste this somewhere safe.
          if (await copySecret(code)) setCopied(true);
        }}
      />
      <Notice tone="warn">
        Write it down or save it in another password manager now. It is shown only once, and it
        opens the vault on its own - keep it somewhere other than this device.
      </Notice>
    </Card>
  );
}

const styles = StyleSheet.create({
  recovery: { gap: space.md },
  recoveryHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  recoveryTitle: { fontSize: 16, fontWeight: '700' },
  codeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
  },
  codeGroup: { fontFamily: mono, fontSize: 18, fontWeight: '700', letterSpacing: 2 },
});

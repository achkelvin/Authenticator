import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import type { FactorStatus } from '@/platform/factor';
import { describeError, useVault } from '@/state/vault-context';
import { Body, Button, ConfirmDialog, Field, Notice, Screen, type IconName } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

const FACTOR_ICONS: Record<FactorStatus['icon'], IconName> = {
  face: 'scan-outline',
  fingerprint: 'finger-print',
  key: 'key-outline',
};

export default function Unlock() {
  const vault = useVault();
  const { status, security, factor } = vault;
  const t = useTheme();
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [mode, setMode] = useState<'password' | 'recovery'>('password');
  const [busy, setBusy] = useState<'password' | 'device' | 'recovery' | null>(null);
  const [error, setError] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);

  const factorLabel = factor?.label ?? 'device';

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
    if (busy) return;
    setError('');
    setBusy(kind);
    try {
      await action();
    } catch (e) {
      setError(describeError(e));
      setBusy(null);
    }
  };

  const unlockWithDevice = () => run('device', vault.unlockWithDevice);

  // On phones, ask for Face ID / fingerprint straight away. Browsers want a click before
  // showing a passkey prompt, so there the button is left to the user.
  const prompted = useRef(false);
  useEffect(() => {
    if (prompted.current || Platform.OS === 'web' || !security.deviceUnlock) return;
    prompted.current = true;
    void run('device', vault.unlockWithDevice);
    // Runs once, when the lock screen first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [security.deviceUnlock]);

  if (status === 'damaged') {
    return (
      <Screen>
        <View style={styles.hero}>
          <Ionicons name="warning" size={40} color={t.danger} />
          <Text style={[styles.title, { color: t.text }]}>Vault unreadable</Text>
          <Body dim style={styles.center}>
            The saved vault is damaged or was written by a newer version of the app, so it
            cannot be opened.
          </Body>
        </View>
        <Button title="Erase and start over" variant="danger" onPress={() => setConfirmErase(true)} />
        <EraseDialog
          visible={confirmErase}
          onCancel={() => setConfirmErase(false)}
          onConfirm={() => void vault.erase()}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={[styles.badge, { backgroundColor: t.accentSoft }]}>
          <Ionicons name="lock-closed" size={32} color={t.accent} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: t.text }]}>
          Vault locked
        </Text>
        <Body dim style={styles.center}>
          {security.twoStep
            ? `Two-step unlock is on: enter your master password, then confirm with ${factorLabel}.`
            : 'Enter your master password to see your codes.'}
        </Body>
      </View>

      {mode === 'password' ? (
        <>
          <Field
            label="Master password"
            secret
            value={password}
            onChangeText={setPassword}
            autoComplete="current-password"
            textContentType="password"
            autoFocus={Platform.OS === 'web'}
            returnKeyType="go"
            onSubmitEditing={() => run('password', () => vault.unlock(password))}
          />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button
            title={security.twoStep ? `Continue with ${factorLabel}` : 'Unlock'}
            icon={security.twoStep && factor ? FACTOR_ICONS[factor.icon] : 'lock-open-outline'}
            onPress={() => run('password', () => vault.unlock(password))}
            loading={busy === 'password'}
            disabled={!password}
          />
          {security.deviceUnlock ? (
            <Button
              title={`Unlock with ${factorLabel}`}
              icon={factor ? FACTOR_ICONS[factor.icon] : 'key-outline'}
              variant="secondary"
              onPress={unlockWithDevice}
              loading={busy === 'device'}
            />
          ) : null}
        </>
      ) : (
        <>
          <Field
            label="Recovery code"
            monospace
            autoCapitalize="characters"
            placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            value={recoveryCode}
            onChangeText={setRecoveryCode}
            hint="You will be asked to choose a new master password."
            onSubmitEditing={() => run('recovery', () => vault.unlockWithRecovery(recoveryCode))}
          />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button
            title="Unlock with recovery code"
            onPress={() => run('recovery', () => vault.unlockWithRecovery(recoveryCode))}
            loading={busy === 'recovery'}
            disabled={!recoveryCode.trim()}
          />
        </>
      )}

      <View style={styles.links}>
        {security.hasRecovery ? (
          <Button
            title={mode === 'password' ? 'Use a recovery code' : 'Use master password'}
            variant="ghost"
            onPress={() => {
              setError('');
              setMode(mode === 'password' ? 'recovery' : 'password');
            }}
          />
        ) : null}
        <Button title="Erase vault" variant="ghost" onPress={() => setConfirmErase(true)} />
      </View>

      <EraseDialog
        visible={confirmErase}
        onCancel={() => setConfirmErase(false)}
        onConfirm={() => void vault.erase()}
      />
    </Screen>
  );
}

function EraseDialog(props: { visible: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <ConfirmDialog
      {...props}
      title="Erase this vault?"
      message="Every 2FA account stored here is deleted for good. You will be locked out of those services unless you have their backup codes or another authenticator."
      confirmLabel="Erase everything"
      destructive
    />
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.md, marginTop: space.xxl, marginBottom: space.sm },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  center: { textAlign: 'center' },
  links: { marginTop: space.sm },
});

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { describeError, useVault } from '@/state/vault-context';
import { NewPasswordFields, passwordProblem } from '@/ui/forms';
import { Body, Button, Notice, Screen } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

export default function Setup() {
  const { create } = useVault();
  const t = useTheme();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const problem = passwordProblem(password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setBusy(true);
    try {
      await create(password);
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={[styles.badge, { backgroundColor: t.accentSoft }]}>
          <Ionicons name="shield-checkmark" size={36} color={t.accent} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: t.text }]}>
          Create your vault
        </Text>
        <Body dim style={styles.center}>
          Your 2FA codes and generated passwords are encrypted on this device with a master
          password only you know.
        </Body>
      </View>

      <NewPasswordFields
        password={password}
        confirm={confirm}
        onPassword={setPassword}
        onConfirm={setConfirm}
        onSubmit={submit}
      />

      {error ? <Notice tone="error">{error}</Notice> : null}

      <Button title="Create vault" onPress={submit} loading={busy} />

      <Notice>
        There is no account and no server, so nobody can reset this password for you. After
        setup you can add Face ID, fingerprint or passkey unlock and a recovery code in Settings.
      </Notice>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.md, marginTop: space.xl, marginBottom: space.sm },
  badge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  center: { textAlign: 'center' },
});

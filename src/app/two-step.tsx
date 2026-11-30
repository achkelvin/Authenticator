import { router } from 'expo-router';
import { useState } from 'react';

import { describeError, useVault } from '@/state/vault-context';
import { RecoveryCodeCard } from '@/ui/forms';
import { Body, Button, Field, Header, Notice, Screen } from '@/ui/kit';

export default function TwoStep() {
  const vault = useVault();
  const { security, factor } = vault;
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');

  const label = factor?.label ?? 'your device';

  const run = async (action: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(describeError(e, 'That master password is not correct'));
    } finally {
      setBusy(false);
    }
  };

  // Just switched on: the recovery code has to be seen before leaving this screen.
  if (recoveryCode) {
    return (
      <Screen>
        <Header title="Two-step unlock is on" />
        <Body dim>
          From now on the vault needs your master password and {label}. If you ever lose
          access to {label}, this code is the only way back in.
        </Body>
        <RecoveryCodeCard code={recoveryCode} />
        <Button title="I have saved the code" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (security.twoStep) {
    return (
      <Screen>
        <Header title="Two-step unlock" back />
        <Notice>
          On. Unlocking needs your master password and {label}. The two are combined into one
          encryption key, so neither opens the vault alone.
        </Notice>
        <Field
          label="Master password"
          secret
          value={password}
          onChangeText={setPassword}
          autoComplete="current-password"
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button
          title="Turn off two-step unlock"
          variant="danger"
          loading={busy}
          disabled={!password}
          onPress={() =>
            run(async () => {
              await vault.disableTwoStep(password);
              router.back();
            })
          }
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Two-step unlock" back />
      <Body dim>
        Require two things every time the vault is opened: your master password (something you
        know) and {label} (something you have). Both are mixed into the encryption key, so a
        stolen password or a stolen device is not enough on its own.
      </Body>

      {!security.deviceUnlock ? (
        factor?.available ? (
          <>
            <Notice>First set up {label} - it becomes the second step.</Notice>
            {error ? <Notice tone="error">{error}</Notice> : null}
            <Button
              title={`Set up ${label}`}
              loading={busy}
              onPress={() => run(vault.enableDeviceUnlock)}
            />
          </>
        ) : (
          <Notice tone="warn">
            {factor?.reason ?? 'A second factor is not available on this device.'}
          </Notice>
        )
      ) : (
        <>
          <Field
            label="Master password"
            secret
            value={password}
            onChangeText={setPassword}
            autoComplete="current-password"
            hint="Confirm it is you. You will get a recovery code on the next screen."
          />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button
            title="Turn on two-step unlock"
            icon="shield-checkmark-outline"
            loading={busy}
            disabled={!password}
            onPress={() => run(async () => setRecoveryCode(await vault.enableTwoStep(password)))}
          />
        </>
      )}
    </Screen>
  );
}

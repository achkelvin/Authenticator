import { router } from 'expo-router';
import { useState } from 'react';

import { describeError, useVault } from '@/state/vault-context';
import { RecoveryCodeCard } from '@/ui/forms';
import { Body, Button, ConfirmDialog, Header, Notice, Screen } from '@/ui/kit';

export default function RecoveryCode() {
  const vault = useVault();
  const { security } = vault;
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const generate = async () => {
    setError('');
    try {
      setCode(await vault.newRecoveryCode());
    } catch (e) {
      setError(describeError(e));
    }
  };

  if (code) {
    return (
      <Screen>
        <Header title="Recovery code" />
        <RecoveryCodeCard code={code} />
        <Button title="I have saved the code" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Recovery code" back />
      <Body dim>
        A recovery code opens the vault without your master password or device factor, then
        asks you to choose a new password. It is long and random, and only works once.
      </Body>
      <Notice>
        {security.hasRecovery
          ? 'A recovery code is set. Making a new one cancels the old code.'
          : 'No recovery code is set. If you forget your master password, the vault cannot be opened.'}
      </Notice>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button
        title={security.hasRecovery ? 'Replace recovery code' : 'Create recovery code'}
        icon="key-outline"
        onPress={generate}
      />
      {security.hasRecovery && !security.twoStep ? (
        <Button title="Remove recovery code" variant="ghost" onPress={() => setConfirmRemove(true)} />
      ) : null}

      <ConfirmDialog
        visible={confirmRemove}
        title="Remove the recovery code?"
        message="The existing code stops working. Without one, a forgotten master password means the vault cannot be opened."
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          void vault.removeRecoveryCode();
        }}
      />
    </Screen>
  );
}

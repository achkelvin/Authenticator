import { useState } from 'react';

import { describeError, useVault } from '@/state/vault-context';
import { NewPasswordFields, passwordProblem } from '@/ui/forms';
import { Body, Button, Header, Notice, Screen } from '@/ui/kit';

/** Shown after a recovery-code unlock: the vault stays closed until a new password is set. */
export default function Recover() {
  const { finishRecovery, lock, security } = useVault();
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
      await finishRecovery(password);
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Header title="Choose a new password" />
      <Body dim>
        The recovery code worked. Set a new master password to finish getting back in.
      </Body>
      <NewPasswordFields
        label="New master password"
        password={password}
        confirm={confirm}
        onPassword={setPassword}
        onConfirm={setConfirm}
        onSubmit={submit}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Notice tone="warn">
        {security.twoStep || security.deviceUnlock
          ? 'This recovery code stops working once you continue, and two-step and device unlock are switched off. You can set them up again in Settings.'
          : 'This recovery code stops working once you continue. You can create a new one in Settings.'}
      </Notice>
      <Button title="Save and open vault" onPress={submit} loading={busy} />
      <Button title="Cancel and lock" variant="ghost" onPress={lock} />
    </Screen>
  );
}

import { router } from 'expo-router';
import { useState } from 'react';

import { describeError, useVault } from '@/state/vault-context';
import { NewPasswordFields, passwordProblem } from '@/ui/forms';
import { Button, Field, Header, Notice, Screen } from '@/ui/kit';

export default function ChangePassword() {
  const { changePassword } = useVault();
  const [current, setCurrent] = useState('');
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
      await changePassword(current, password);
      router.back();
    } catch (e) {
      setError(describeError(e, 'The current password is not correct') || 'Cancelled');
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Header title="Change master password" back />
      <Field
        label="Current password"
        secret
        value={current}
        onChangeText={setCurrent}
        autoComplete="current-password"
        textContentType="password"
      />
      <NewPasswordFields
        label="New master password"
        password={password}
        confirm={confirm}
        onPassword={setPassword}
        onConfirm={setConfirm}
        onSubmit={submit}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button title="Change password" onPress={submit} loading={busy} disabled={!current} />
    </Screen>
  );
}

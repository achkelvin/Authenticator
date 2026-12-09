import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { togglePinned } from '@/core/model';
import { useVault } from '@/state/vault-context';
import { Body, Button, Card, ConfirmDialog, Field, Header, Notice, Row, Screen } from '@/ui/kit';

export default function EditAccount() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, update } = useVault();
  const account = data.accounts.find((a) => a.id === id);
  const [issuer, setIssuer] = useState(account?.issuer ?? '');
  const [label, setLabel] = useState(account?.label ?? '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!account) {
    return (
      <Screen>
        <Header title="Account" back />
        <Body dim>This account no longer exists.</Body>
      </Screen>
    );
  }

  const name = account.issuer || account.label || 'this account';

  const save = () => {
    if (!issuer.trim() && !label.trim()) {
      setError('Enter a service name or an account name');
      return;
    }
    update((d) => ({
      ...d,
      accounts: d.accounts.map((a) =>
        a.id === account.id ? { ...a, issuer: issuer.trim(), label: label.trim() } : a,
      ),
    }));
    router.back();
  };

  const remove = () => {
    update((d) => ({ ...d, accounts: d.accounts.filter((a) => a.id !== account.id) }));
    router.back();
  };

  return (
    <Screen>
      <Header title="Edit account" back />
      <Field label="Service" value={issuer} onChangeText={setIssuer} autoCapitalize="words" />
      <Field label="Account" value={label} onChangeText={setLabel} onSubmitEditing={save} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button title="Save" onPress={save} />

      <Card>
        <Row
          icon="star-outline"
          title="Pin to top"
          detail="Show this account above the others on the codes screen"
          toggle={{
            value: !!account.pinned,
            onChange: () => update((d) => togglePinned(d, account.id)),
          }}
        />
      </Card>

      <Card>
        <Row title="Algorithm" value={account.algorithm} />
        <Row title="Code length" value={`${account.digits} digits`} />
        <Row title="Refreshes every" value={`${account.period} seconds`} />
      </Card>

      <Button
        title="Delete account"
        icon="trash-outline"
        variant="danger"
        onPress={() => setConfirmDelete(true)}
      />

      <ConfirmDialog
        visible={confirmDelete}
        title={`Delete ${name}?`}
        message="Codes for it can no longer be generated here. Before deleting, make sure 2FA is turned off on that service or set up somewhere else - otherwise you may be locked out."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={remove}
      />
    </Screen>
  );
}

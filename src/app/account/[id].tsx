import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { CLIPBOARD_CLEAR_SECONDS, togglePinned } from '@/core/model';
import { buildOtpAuthUri } from '@/core/otpauth';
import { copySecret } from '@/platform/clipboard';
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
  const [confirmExport, setConfirmExport] = useState(false);
  const [exported, setExported] = useState(false);

  if (!account) {
    return (
      <Screen>
        <Header title="Account" back />
        <Body dim>This account no longer exists.</Body>
      </Screen>
    );
  }

  const name = account.issuer || account.label || 'this account';

  /** The names as currently typed, or null (with an error shown) if both are empty. */
  const editedNames = () => {
    const names = { issuer: issuer.trim(), label: label.trim() };
    if (!names.issuer && !names.label) {
      setError('Enter a service name or an account name');
      return null;
    }
    return names;
  };

  const save = () => {
    const names = editedNames();
    if (!names) return;
    update((d) => ({
      ...d,
      accounts: d.accounts.map((a) => (a.id === account.id ? { ...a, ...names } : a)),
    }));
    router.back();
  };

  // Uses the names in the form, so the link matches what the user sees even before saving.
  const exportLink = async () => {
    setConfirmExport(false);
    const names = editedNames();
    if (!names) {
      setExported(false);
      return;
    }
    const ok = await copySecret(
      buildOtpAuthUri({ ...account, ...names }),
      data.settings.clearClipboard ? CLIPBOARD_CLEAR_SECONDS : undefined,
    );
    // Only the latest attempt's outcome is shown, never a stale one next to it.
    setExported(ok);
    setError(ok ? '' : 'Could not copy to the clipboard');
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
        title="Copy setup link"
        icon="share-outline"
        variant="secondary"
        onPress={() => setConfirmExport(true)}
      />
      {exported ? (
        <Notice>
          Setup link copied. Paste it into the other authenticator app
          {data.settings.clearClipboard
            ? ` - the clipboard is cleared in ${CLIPBOARD_CLEAR_SECONDS} seconds.`
            : '.'}
        </Notice>
      ) : null}

      <Button
        title="Delete account"
        icon="trash-outline"
        variant="danger"
        onPress={() => setConfirmDelete(true)}
      />

      <ConfirmDialog
        visible={confirmExport}
        title="Copy the setup link?"
        message="The link contains the secret key. Anyone who gets it can generate your codes, so only paste it into another authenticator app you trust."
        confirmLabel="Copy link"
        onCancel={() => setConfirmExport(false)}
        onConfirm={() => void exportLink()}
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

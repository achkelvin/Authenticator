import { useState } from 'react';

import { backupFileName, importSummary } from '@/core/backup';
import { copySecret } from '@/platform/clipboard';
import { canDownload, downloadTextFile } from '@/platform/download';
import { describeError, useVault } from '@/state/vault-context';
import { NewPasswordFields, passwordProblem } from '@/ui/forms';
import { Body, Button, Field, Header, Notice, Screen, SectionTitle } from '@/ui/kit';

export default function Backup() {
  return (
    <Screen>
      <Header title="Backup" back />
      <Body dim>
        A backup is a file with all your accounts, encrypted with a password of its own. Keep it
        somewhere safe outside this device and use it to move to a new phone or browser.
      </Body>
      <ExportSection />
      <ImportSection />
    </Screen>
  );
}

function ExportSection() {
  const { data, exportBackup } = useVault();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [backup, setBackup] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const create = async () => {
    const problem = passwordProblem(password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setStatus('');
    setBusy(true);
    try {
      setBackup(await exportBackup(password));
      setPassword('');
      setConfirm('');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    const ok = await copySecret(backup);
    setStatus(ok ? 'Backup copied. Paste it into a note or file you keep safe.' : '');
    setError(ok ? '' : 'Could not copy the backup');
  };

  const download = async () => {
    try {
      await downloadTextFile(backupFileName(), backup);
      setStatus('Backup saved to your downloads.');
      setError('');
    } catch (e) {
      setError(describeError(e));
    }
  };

  const count = data.accounts.length;

  return (
    <>
      <SectionTitle>Create a backup</SectionTitle>
      {backup ? (
        <>
          <Notice>
            {`The backup holds ${count} account${count === 1 ? '' : 's'}. You need its password to restore it.`}
          </Notice>
          {canDownload ? (
            <Button title="Download file" icon="download-outline" onPress={download} />
          ) : null}
          <Button
            title="Copy backup"
            icon="copy-outline"
            variant={canDownload ? 'secondary' : 'primary'}
            onPress={copy}
          />
          <Button title="Done" variant="ghost" onPress={() => setBackup('')} />
        </>
      ) : count === 0 ? (
        <Body dim>Add an account first - there is nothing to back up yet.</Body>
      ) : (
        <>
          <NewPasswordFields
            label="Backup password"
            password={password}
            confirm={confirm}
            onPassword={setPassword}
            onConfirm={setConfirm}
            onSubmit={create}
          />
          <Button title="Create backup" onPress={create} loading={busy} />
        </>
      )}
      {status ? <Notice>{status}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </>
  );
}

function ImportSection() {
  const { importBackup } = useVault();
  const [json, setJson] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  const restore = async () => {
    setError('');
    setResult('');
    setBusy(true);
    try {
      setResult(importSummary(await importBackup(json.trim(), password)));
      setJson('');
      setPassword('');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SectionTitle>Restore from a backup</SectionTitle>
      <Field
        label="Backup file contents"
        placeholder='{ "format": "authenticator-backup", ... }'
        monospace
        multiline
        numberOfLines={4}
        value={json}
        onChangeText={setJson}
        hint="Open the backup file, copy everything in it and paste it here."
      />
      <Field
        label="Backup password"
        secret
        value={password}
        onChangeText={setPassword}
        autoComplete="off"
        returnKeyType="done"
        onSubmitEditing={restore}
      />
      <Button
        title="Restore accounts"
        variant="secondary"
        onPress={restore}
        loading={busy}
        disabled={!json.trim() || !password}
      />
      {result ? <Notice>{result}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </>
  );
}

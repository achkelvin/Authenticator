import { router } from 'expo-router';
import { useState } from 'react';

import { AUTO_LOCK_OPTIONS, CLIPBOARD_CLEAR_SECONDS } from '@/core/model';
import { describeError, useVault } from '@/state/vault-context';
import {
  Body,
  Card,
  ConfirmDialog,
  Divider,
  Header,
  Notice,
  Row,
  Screen,
  SectionTitle,
  Segmented,
  type IconName,
} from '@/ui/kit';

const AUTO_LOCK_CHOICES = AUTO_LOCK_OPTIONS.map((o) => ({
  value: o.seconds,
  label: o.seconds === 0 ? 'At once' : o.label.replace('minutes', 'min').replace('minute', 'min'),
}));

export default function Settings() {
  const vault = useVault();
  const { data, security, factor } = vault;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);

  const label = factor?.label ?? 'Device';
  const factorIcon: IconName =
    factor?.icon === 'key' ? 'key-outline' : factor?.icon === 'face' ? 'scan-outline' : 'finger-print';

  const toggleDeviceUnlock = async (on: boolean) => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await (on ? vault.enableDeviceUnlock() : vault.disableDeviceUnlock());
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const deviceDetail = security.twoStep
    ? 'Required as the second step - turn off two-step unlock to change it'
    : !factor?.available && !security.deviceUnlock
      ? (factor?.reason ?? 'Not available on this device')
      : factor?.kind === 'passkey'
        ? 'Open the vault with a passkey (Windows Hello, Touch ID, Face ID, your phone) instead of your password'
        : `Open the vault with ${label} instead of your password`;

  return (
    <Screen>
      <Header title="Settings" />

      <SectionTitle>Unlocking</SectionTitle>
      <Card>
        <Row
          icon={factorIcon}
          title={`${label} unlock`}
          detail={deviceDetail}
          disabled={security.twoStep || busy || (!factor?.available && !security.deviceUnlock)}
          toggle={{
            value: security.deviceUnlock || security.twoStep,
            onChange: toggleDeviceUnlock,
          }}
        />
        <Divider />
        <Row
          icon="shield-half-outline"
          title="Two-step unlock"
          detail={`Require your master password and ${label} together`}
          value={security.twoStep ? 'On' : 'Off'}
          onPress={() => router.push('/two-step')}
        />
        <Divider />
        <Row
          icon="keypad-outline"
          title="Change master password"
          onPress={() => router.push('/change-password')}
        />
        <Divider />
        <Row
          icon="document-lock-outline"
          title="Recovery code"
          detail="A one-time code that opens the vault if you forget your password"
          value={security.hasRecovery ? 'Set' : 'None'}
          onPress={() => router.push('/recovery-code')}
        />
      </Card>
      {error ? <Notice tone="error">{error}</Notice> : null}

      <SectionTitle>Auto-lock when you leave the app</SectionTitle>
      <Segmented
        options={AUTO_LOCK_CHOICES}
        value={data.settings.autoLockSeconds}
        onChange={(autoLockSeconds) =>
          vault.update((d) => ({ ...d, settings: { ...d.settings, autoLockSeconds } }))
        }
      />

      <SectionTitle>Privacy</SectionTitle>
      <Card>
        <Row
          icon="clipboard-outline"
          title="Clear clipboard"
          detail={`Wipe copied codes and passwords after ${CLIPBOARD_CLEAR_SECONDS} seconds`}
          toggle={{
            value: data.settings.clearClipboard,
            onChange: (clearClipboard) =>
              vault.update((d) => ({ ...d, settings: { ...d.settings, clearClipboard } })),
          }}
        />
      </Card>

      <SectionTitle>Vault</SectionTitle>
      <Card>
        <Row
          icon="cloud-download-outline"
          title="Backup and restore"
          detail="Save your accounts to an encrypted file, or bring them back from one"
          onPress={() => router.push('/backup')}
        />
        <Divider />
        <Row icon="lock-closed-outline" title="Lock now" onPress={vault.lock} />
        <Divider />
        <Row
          icon="trash-outline"
          title="Erase vault"
          detail={`Deletes all ${data.accounts.length} account${data.accounts.length === 1 ? '' : 's'} from this device`}
          danger
          onPress={() => setConfirmErase(true)}
        />
      </Card>

      <Body dim>
        Everything is stored only on this device, encrypted with AES-256. Nothing is uploaded,
        so there is no sync: make a backup and keep the backup codes each service gives you.
      </Body>

      <ConfirmDialog
        visible={confirmErase}
        title="Erase this vault?"
        message="Every 2FA account stored here is deleted for good. You will be locked out of those services unless you have their backup codes or another authenticator."
        confirmLabel="Erase everything"
        destructive
        onCancel={() => setConfirmErase(false)}
        onConfirm={() => void vault.erase()}
      />
    </Screen>
  );
}

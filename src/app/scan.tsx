import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isMigrationUri } from '@/core/migration';
import { parseOtpAuthUri } from '@/core/otpauth';
import { withAccount, withMigration } from '@/state/accounts';
import { useVault } from '@/state/vault-context';
import { Body, Button, Header, Notice, Screen } from '@/ui/kit';
import { radius, useTheme } from '@/ui/theme';

export default function Scan() {
  const { data, update } = useVault();
  const t = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState('');
  /** What the last Google Authenticator export code added; empty while scanning. */
  const [imported, setImported] = useState('');
  // The camera reports the same code many times a second; handle each scan once.
  const handled = useRef(false);

  const onScanned = ({ data: text }: { data: string }) => {
    if (handled.current) return;
    handled.current = true;
    try {
      if (isMigrationUri(text)) {
        const { summary } = withMigration(data, text);
        update((d) => withMigration(d, text).data);
        setImported(summary);
        return;
      }
      const draft = parseOtpAuthUri(text);
      withAccount(data, draft);
      update((d) => withAccount(d, draft));
      router.dismissTo('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That QR code could not be read');
    }
  };

  const scanAgain = () => {
    handled.current = false;
    setError('');
    setImported('');
  };

  return (
    <Screen>
      <Header title="Scan QR code" back />

      {!permission ? null : !permission.granted ? (
        <>
          <Body dim>
            The camera is used only to read the 2FA setup QR code. Nothing is recorded or sent
            anywhere.
          </Body>
          {permission.canAskAgain ? (
            <Button title="Allow camera" icon="camera-outline" onPress={requestPermission} />
          ) : (
            <Notice tone="warn">
              Camera access is turned off for this app. Allow it in your device or browser
              settings, or add the account with its secret key instead.
            </Notice>
          )}
        </>
      ) : (
        <>
          <View style={[styles.frame, { borderColor: error ? t.danger : t.border }]}>
            <CameraView
              style={styles.camera}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={error || imported ? undefined : onScanned}
            />
          </View>
          {error ? (
            <>
              <Notice tone="error">{error}</Notice>
              <Button title="Scan again" icon="refresh" onPress={scanAgain} />
            </>
          ) : imported ? (
            <>
              <Notice>{imported}</Notice>
              <Button title="Done" onPress={() => router.dismissTo('/')} />
              <Button
                title="Scan another code"
                icon="qr-code-outline"
                variant="secondary"
                onPress={scanAgain}
              />
            </>
          ) : (
            <Body dim>
              Point the camera at the QR code shown on the website, or at an export code from
              Google Authenticator.
            </Body>
          )}
        </>
      )}

      <Button title="Enter the key instead" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 1, borderRadius: radius.lg, borderWidth: 2, overflow: 'hidden' },
  camera: { flex: 1 },
});

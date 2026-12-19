import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';

import { useVault, VaultProvider } from '@/state/vault-context';
import { useTheme } from '@/ui/theme';

export default function RootLayout() {
  return (
    <VaultProvider>
      <Navigator />
    </VaultProvider>
  );
}

/**
 * Which screens exist depends on the vault state, so a locked vault has no route to the
 * codes at all - deep links and the back button cannot reach them.
 */
function Navigator() {
  const { status } = useVault();
  const t = useTheme();

  if (status === 'loading') return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Protected guard={status === 'empty'}>
          <Stack.Screen name="setup" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'locked' || status === 'damaged'}>
          <Stack.Screen name="unlock" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'recovering'}>
          <Stack.Screen name="recover" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'unlocked'}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add" />
          <Stack.Screen name="scan" />
          <Stack.Screen name="account/[id]" />
          <Stack.Screen name="two-step" />
          <Stack.Screen name="change-password" />
          <Stack.Screen name="recovery-code" />
          <Stack.Screen name="backup" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

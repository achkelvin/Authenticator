import * as Clipboard from 'expo-clipboard';
import { Platform } from 'react-native';

let clearTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Copies a code or password. On Android it is flagged as sensitive so the system does not
 * preview it; when `clearAfterSeconds` is set the clipboard is wiped again afterwards.
 */
export async function copySecret(text: string, clearAfterSeconds?: number): Promise<boolean> {
  clearTimeout(clearTimer);
  const ok = await Clipboard.setStringAsync(text, { android: { isSensitive: true } }).catch(
    () => false,
  );
  if (ok && clearAfterSeconds) {
    clearTimer = setTimeout(() => void clearIfUnchanged(text), clearAfterSeconds * 1000);
  }
  return ok;
}

async function clearIfUnchanged(text: string): Promise<void> {
  try {
    // Reading the clipboard is silent on Android, but triggers a permission prompt in browsers
    // and a paste banner on iOS - there we overwrite without looking.
    if (Platform.OS === 'android' && (await Clipboard.getStringAsync()) !== text) return;
    await Clipboard.setStringAsync('');
  } catch {
    // The page lost focus or the app is in the background; nothing more we can do.
  }
}

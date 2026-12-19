/**
 * Saving a file needs a share sheet or file picker on iOS and Android, which this app does not
 * ship yet; there the backup is copied to the clipboard instead. See download.web.ts.
 */
export const canDownload = false;

export async function downloadTextFile(_name: string, _text: string): Promise<void> {
  throw new Error('Saving files is not supported on this device');
}

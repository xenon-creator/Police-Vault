import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** Folder on the phone where exported files are saved. */
export const NATIVE_DOWNLOAD_FOLDER_LABEL = 'Documents > Police Vault';

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function safeFileName(fileName: string): string {
  const cleaned = fileName.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || 'police_vault_export.bin';
}

export interface NativeSaveResult {
  ok: boolean;
  destination: string;
}

/**
 * Saves an exported file on the phone.
 * First tries the public Documents/Police Vault folder (visible in the Files app).
 * If that is not writable, it opens the Android share sheet so the user can pick a location.
 */
export async function saveBytesOnDevice(bytes: Uint8Array, fileName: string): Promise<NativeSaveResult> {
  const base64 = bytesToBase64(bytes);
  const cleanName = safeFileName(fileName);

  try {
    const current = await Filesystem.checkPermissions();
    if (current.publicStorage !== 'granted') {
      await Filesystem.requestPermissions();
    }
    await Filesystem.writeFile({
      path: `Police Vault/${cleanName}`,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    return { ok: true, destination: NATIVE_DOWNLOAD_FOLDER_LABEL };
  } catch {
    // Public Documents folder not writable (for example, storage permission denied).
    // Save to the private cache and let the user choose a location in the share sheet.
    const cachePath = `exports/${cleanName}`;
    await Filesystem.writeFile({
      path: cachePath,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    const { uri } = await Filesystem.getUri({
      path: cachePath,
      directory: Directory.Cache,
    });
    await Share.share({
      title: cleanName,
      dialogTitle: 'Save exported file',
      url: uri,
    });
    return { ok: true, destination: 'Android share sheet' };
  }
}

import { Capacitor, registerPlugin } from '@capacitor/core';

export interface IncomingNativeFile {
  name: string;
  mime: string;
  base64: string;
  size: number;
}

interface VaultNativePlugin {
  getPendingFiles(): Promise<{ files: IncomingNativeFile[] }>;
  setSecure(options: { secure: boolean }): Promise<void>;
  addListener(
    eventName: 'incoming',
    listenerFunction: () => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const VaultNative = registerPlugin<VaultNativePlugin>('VaultNative');

export function isNativeShell(): boolean {
  return Capacitor.isNativePlatform();
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function nativeFileToFile(f: IncomingNativeFile): File {
  const bytes = base64ToBytes(f.base64);
  return new File([bytes], f.name || 'shared_file', {
    type: f.mime || 'application/octet-stream',
  });
}

/**
 * Reads files shared to Police Vault from Android "Open with" / Share intents.
 * The native plugin clears its queue after hand-off.
 */
export async function takePendingIncomingFiles(): Promise<File[]> {
  if (!isNativeShell()) return [];
  try {
    const res = await VaultNative.getPendingFiles();
    return (res.files ?? []).map(nativeFileToFile);
  } catch {
    return [];
  }
}

export async function setNativeSecureFlag(secure: boolean): Promise<void> {
  if (!isNativeShell()) return;
  try {
    await VaultNative.setSecure({ secure });
  } catch {
    // Older shell builds without the plugin method: ignore safely.
  }
}

export async function onNativeIncomingFiles(cb: () => void): Promise<() => void> {
  if (!isNativeShell()) return () => undefined;
  try {
    const handle = await VaultNative.addListener('incoming', cb);
    return () => void handle.remove();
  } catch {
    return () => undefined;
  }
}

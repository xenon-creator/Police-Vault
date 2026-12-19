import { Capacitor } from '@capacitor/core';

export type DevicePermissionKind = 'camera' | 'microphone' | 'geolocation';
export type DevicePermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export const DEVICE_PERMISSION_META: Record<
  DevicePermissionKind,
  { label: string; description: string }
> = {
  camera: {
    label: 'Camera',
    description: 'Used for Evidence Camera captures and Scanner page photos.',
  },
  microphone: {
    label: 'Microphone',
    description: 'Used for encrypted voice notes and voice dictation.',
  },
  geolocation: {
    label: 'Location',
    description: 'Used for GPS-stamped evidence captures. Coordinates are never fabricated.',
  },
};

export const PERMISSION_STATE_LABEL: Record<DevicePermissionState, string> = {
  granted: 'Allowed',
  denied: 'Blocked',
  prompt: 'Not asked yet',
  unsupported: 'Not supported',
};

export function isEmbeddedFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const FRAME_HINT =
  ' If this app is running inside a preview frame, open it in its own browser tab so the browser can ask for access.';

export const PERMISSION_REQUEST_TIMEOUT_MS = 15000;
// In the Android app, the native permission dialog stays open until the user answers it.
const NATIVE_PERMISSION_REQUEST_TIMEOUT_MS = 120000;

function permissionRequestTimeoutMs(): number {
  return Capacitor.isNativePlatform() ? NATIVE_PERMISSION_REQUEST_TIMEOUT_MS : PERMISSION_REQUEST_TIMEOUT_MS;
}

// Permissions API can report a stale or wrong state in some browsers. Trust a real successful grant for this session.
const sessionGranted = new Set<DevicePermissionKind>();

export function markDevicePermissionGranted(kind: DevicePermissionKind): void {
  sessionGranted.add(kind);
}

/**
 * Calls getUserMedia, but stops waiting if the browser never answers the
 * permission prompt. A late stream is stopped so the device is not left on.
 */
export function getUserMediaWithTimeout(
  constraints: MediaStreamConstraints,
  kind: 'camera' | 'microphone',
): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      const unsupported = new Error(`${kind} capture is not supported in this browser.`);
      unsupported.name = 'MediaApiUnavailableError';
      reject(unsupported);
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      const timeout = new Error('The browser did not answer the permission request.');
      timeout.name = 'PermissionPromptTimeoutError';
      reject(timeout);
    }, permissionRequestTimeoutMs());
    navigator.mediaDevices.getUserMedia(constraints).then(
      (stream) => {
        if (settled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        resolve(stream);
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function queryDevicePermission(kind: DevicePermissionKind): Promise<DevicePermissionState> {
  if (sessionGranted.has(kind)) return 'granted';
  if (kind === 'geolocation') {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return 'unsupported';
    if (!navigator.permissions?.query) return 'prompt';
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      return status.state as DevicePermissionState;
    } catch {
      return 'prompt';
    }
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'unsupported';
  if (!navigator.permissions?.query) return 'prompt';
  try {
    const status = await navigator.permissions.query({
      name: kind === 'camera' ? 'camera' : 'microphone',
    } as unknown as PermissionDescriptor);
    return status.state as DevicePermissionState;
  } catch {
    return 'prompt';
  }
}

export function describeMediaAccessError(err: unknown, kind: 'camera' | 'microphone'): string {
  const label = kind === 'camera' ? 'Camera' : 'Microphone';
  const name = err instanceof Error ? err.name : '';
  const native = Capacitor.isNativePlatform();
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    if (native) {
      return `${label} permission was denied. Open phone Settings > Apps > Police Vault > Permissions, set ${label} to Allow, then try again.`;
    }
    return `${label} permission was denied or blocked. Select the site icon in the browser address bar, open Site settings, set ${label} to Allow, then try again.${isEmbeddedFrame() ? FRAME_HINT : ''}`;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return `No ${label.toLowerCase()} device was found on this device. Connect one and try again.`;
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return `${label} is already in use by another app. Close the other app and try again.`;
  }
  if (name === 'OverconstrainedError') {
    return `No ${label.toLowerCase()} matches the requested settings on this device.`;
  }
  if (name === 'AbortError') {
    return `${label} access was interrupted. Try again.`;
  }
  if (name === 'PermissionPromptTimeoutError') {
    if (native) {
      return `The ${label.toLowerCase()} permission request was not answered. If a phone permission dialog is open, tap Allow, then try again.`;
    }
    return `The browser did not answer the ${label.toLowerCase()} permission request. Look for a permission prompt in the browser, or select the site icon in the browser address bar, open Site settings, set ${label} to Allow, then try again.${isEmbeddedFrame() ? FRAME_HINT : ''}`;
  }
  if (err instanceof Error && err.message) {
    return `${label} access failed: ${err.message}${isEmbeddedFrame() ? FRAME_HINT : ''}`;
  }
  return `${label} access is not available in this browser.`;
}

export function describeGeolocationError(err: GeolocationPositionError): string {
  if (err.code === 1) {
    if (Capacitor.isNativePlatform()) {
      return 'Location permission was denied. Open phone Settings > Apps > Police Vault > Permissions, set Location to Allow, then tap Check GPS again.';
    }
    return `Location permission was denied. Select the site icon in the browser address bar, open Site settings, set Location to Allow, then tap Check GPS again.${isEmbeddedFrame() ? FRAME_HINT : ''}`;
  }
  if (err.code === 2) {
    return 'Location is unavailable. Turn on device GPS / Location services and try again.';
  }
  if (err.code === 3) {
    return 'Location request timed out. Move to an open area and try again.';
  }
  return err.message ? `GPS unavailable: ${err.message}` : 'GPS unavailable.';
}

/**
 * Triggers the browser permission prompt for the given device capability.
 * The user gesture must still be active, so call this directly from a click handler.
 */
export async function requestDevicePermission(
  kind: DevicePermissionKind,
): Promise<{ ok: boolean; message: string }> {
  try {
    if (kind === 'geolocation') {
      if (!('geolocation' in navigator)) {
        return { ok: false, message: 'Location is not supported in this browser.' };
      }
      return await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => {
            markDevicePermissionGranted('geolocation');
            resolve({ ok: true, message: 'Location access allowed.' });
          },
          (err) => resolve({ ok: false, message: describeGeolocationError(err) }),
          { enableHighAccuracy: true, timeout: Capacitor.isNativePlatform() ? 60000 : 8000 },
        );
      });
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      return {
        ok: false,
        message: `${DEVICE_PERMISSION_META[kind].label} capture is not supported in this browser or context. Use HTTPS or localhost.${isEmbeddedFrame() ? FRAME_HINT : ''}`,
      };
    }
    const stream = await getUserMediaWithTimeout(
      kind === 'camera' ? { video: true } : { audio: true },
      kind,
    );
    stream.getTracks().forEach((t) => t.stop());
    markDevicePermissionGranted(kind);
    return { ok: true, message: `${DEVICE_PERMISSION_META[kind].label} access allowed.` };
  } catch (err) {
    return { ok: false, message: describeMediaAccessError(err, kind === 'geolocation' ? 'camera' : kind) };
  }
}

import type { SecuritySettings } from '../types';
import { base64ToBytes, bytesToBase64, constantTimeEqual } from './crypto';

const SETTINGS_KEY = 'police_vault_security_settings_v1';
const PBKDF2_ITERATIONS = 100_000;

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  isPinConfigured: false,
  pinHashB64: '',
  pinSaltB64: '',
  biometricEnabled: false,
  autoLockTimeoutSeconds: 60,
  failedAttempts: 0,
  lockedUntilElapsedMs: 0,
  highContrastMode: false,
  reducedMotionMode: false,
  flagSecureEnabled: true,
  officerDisplayName: 'Duty Officer',
  officerStation: 'Station Unit-01',
  officerRole: 'L4_OFFICER',
  activeUserId: 'usr_primary_officer',
  fontScale: 'NORMAL',
  uiLanguage: 'EN',
  lowEndPerformanceMode: false,
  autosaveEnabled: false,
  letterheadStation: 'Station Unit-01 · Official Police Correspondence',
  letterheadSignOff: 'Authorized Signatory & Station Seal Placeholder',
};

export function computeBackoffDurationMs(failedAttempts: number): number {
  if (failedAttempts < 3) return 0;
  if (failedAttempts === 3) return 15_000;
  if (failedAttempts === 4) return 30_000;
  if (failedAttempts === 5) return 60_000;
  return 300_000;
}

export async function hashPin(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltCopy.buffer, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    256,
  );
  return new Uint8Array(bits);
}

export function loadSecuritySettings(): SecuritySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SECURITY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<SecuritySettings>;
    return {
      ...DEFAULT_SECURITY_SETTINGS,
      ...parsed,
      isPinConfigured: Boolean(parsed.pinHashB64 && parsed.pinSaltB64),
    };
  } catch {
    return { ...DEFAULT_SECURITY_SETTINGS };
  }
}

export function saveSecuritySettings(next: SecuritySettings): SecuritySettings {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export async function configurePin(
  pin: string,
  enableBiometric: boolean,
  officerName: string,
  station: string,
): Promise<SecuritySettings> {
  if (pin.length < 4 || pin.length > 8 || !/^\d+$/.test(pin)) {
    throw new Error('PIN must be 4 to 8 digits.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const digest = await hashPin(pin, salt);
  const current = loadSecuritySettings();
  const nextName = officerName.trim() || current.officerDisplayName;
  const nextStation = station.trim() || current.officerStation;
  const refreshLetterhead =
    !current.letterheadStation || current.letterheadStation.startsWith('Station Unit-01');
  const updated: SecuritySettings = {
    ...current,
    isPinConfigured: true,
    pinHashB64: bytesToBase64(digest),
    pinSaltB64: bytesToBase64(salt),
    biometricEnabled: enableBiometric,
    failedAttempts: 0,
    lockedUntilElapsedMs: 0,
    officerDisplayName: nextName,
    officerStation: nextStation,
    letterheadStation: refreshLetterhead
      ? `${nextStation} · Official Police Correspondence`
      : current.letterheadStation,
  };
  return saveSecuritySettings(updated);
}

export type PinVerifyOutcome =
  | { kind: 'SUCCESS'; settings: SecuritySettings }
  | { kind: 'FAILED'; attempts: number; lockoutMs: number; settings: SecuritySettings }
  | { kind: 'LOCKED_OUT'; remainingMs: number; settings: SecuritySettings }
  | { kind: 'NOT_CONFIGURED'; settings: SecuritySettings };

export async function verifyPin(pin: string, nowWallMs = Date.now()): Promise<PinVerifyOutcome> {
  const settings = loadSecuritySettings();
  if (!settings.isPinConfigured || !settings.pinHashB64 || !settings.pinSaltB64) {
    return { kind: 'NOT_CONFIGURED', settings };
  }
  if (settings.lockedUntilElapsedMs > nowWallMs) {
    return { kind: 'LOCKED_OUT', remainingMs: settings.lockedUntilElapsedMs - nowWallMs, settings };
  }
  const salt = base64ToBytes(settings.pinSaltB64);
  const expected = base64ToBytes(settings.pinHashB64);
  const actual = await hashPin(pin, salt);
  if (constantTimeEqual(expected, actual)) {
    const next = saveSecuritySettings({ ...settings, failedAttempts: 0, lockedUntilElapsedMs: 0 });
    return { kind: 'SUCCESS', settings: next };
  }
  const nextAttempts = settings.failedAttempts + 1;
  const penalty = computeBackoffDurationMs(nextAttempts);
  const nextUntil = penalty > 0 ? nowWallMs + penalty : 0;
  const next = saveSecuritySettings({
    ...settings,
    failedAttempts: nextAttempts,
    lockedUntilElapsedMs: nextUntil,
  });
  return { kind: 'FAILED', attempts: nextAttempts, lockoutMs: penalty, settings: next };
}

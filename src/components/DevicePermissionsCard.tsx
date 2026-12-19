import React, { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera, CheckCircle2, MapPin, Mic, ShieldAlert } from 'lucide-react';
import {
  DEVICE_PERMISSION_META,
  PERMISSION_STATE_LABEL,
  queryDevicePermission,
  requestDevicePermission,
  type DevicePermissionKind,
  type DevicePermissionState,
} from '../core/device/permissions';
import { DisclaimerBanner, IosGroupedSection } from './VaultUi';

const KINDS: DevicePermissionKind[] = ['camera', 'microphone', 'geolocation'];
const PERMISSIONS_FOOTER = Capacitor.isNativePlatform()
  ? 'Tap Allow here and accept the Android permission dialog. If a permission is blocked, open phone Settings > Apps > Police Vault > Permissions and set it to Allow.'
  : 'Allow access here, or select the site icon in the browser address bar → Site settings. If this app is inside a preview frame, open it in its own tab.';

const KIND_ICON: Record<DevicePermissionKind, React.ReactNode> = {
  camera: <Camera className="h-4 w-4" />,
  microphone: <Mic className="h-4 w-4" />,
  geolocation: <MapPin className="h-4 w-4" />,
};

const INITIAL_STATES: Record<DevicePermissionKind, DevicePermissionState> = {
  camera: 'prompt',
  microphone: 'prompt',
  geolocation: 'prompt',
};

export const DevicePermissionsCard: React.FC = () => {
  const [states, setStates] = useState<Record<DevicePermissionKind, DevicePermissionState>>(INITIAL_STATES);
  const [busyKind, setBusyKind] = useState<DevicePermissionKind | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    const entries = await Promise.all(
      KINDS.map(async (kind) => [kind, await queryDevicePermission(kind)] as const),
    );
    setStates(
      entries.reduce(
        (acc, [kind, state]) => {
          acc[kind] = state;
          return acc;
        },
        { ...INITIAL_STATES },
      ),
    );
  }, []);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const handleAllow = async (kind: DevicePermissionKind) => {
    setBusyKind(kind);
    setFeedback(null);
    const result = await requestDevicePermission(kind);
    await refresh();
    if (result.ok) {
      // Some browsers report a stale state in the Permissions API; trust a real successful request.
      setStates((prev) => ({ ...prev, [kind]: 'granted' }));
    }
    setFeedback({ tone: result.ok ? 'success' : 'warning', text: result.message });
    setBusyKind(null);
  };

  return (
    <div className="space-y-3">
      {feedback && <DisclaimerBanner tone={feedback.tone} text={feedback.text} />}

      <IosGroupedSection
        header="Device Permissions (Camera, Microphone & Location)"
        footer={PERMISSIONS_FOOTER}
      >
        {KINDS.map((kind) => {
          const state = states[kind];
          const meta = DEVICE_PERMISSION_META[kind];
          const granted = state === 'granted';
          const busy = busyKind === kind;
          return (
            <div key={kind} className="flex flex-wrap items-center gap-3 px-4 py-3 text-xs">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
                  granted
                    ? 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]'
                    : 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]'
                }`}
              >
                {KIND_ICON[kind]}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-[var(--pv-text)]">
                  {meta.label}{' '}
                  <span
                    className={`font-mono-tabular ml-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
                      granted
                        ? 'text-[var(--pv-emerald)]'
                        : state === 'denied'
                          ? 'text-[var(--pv-crimson)]'
                          : state === 'unsupported'
                            ? 'text-[var(--pv-text-muted)]'
                            : 'text-[var(--pv-amber)]'
                    }`}
                  >
                    {granted ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : state === 'denied' ? (
                      <ShieldAlert className="h-3 w-3" />
                    ) : null}
                    {PERMISSION_STATE_LABEL[state]}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-[var(--pv-text-muted)]">
                  {meta.description}
                </div>
              </div>
              <button
                type="button"
                disabled={busy || state === 'unsupported'}
                onClick={() => void handleAllow(kind)}
                className="ios-press min-h-[38px] shrink-0 rounded-[10px] bg-[var(--pv-fill)] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)] disabled:opacity-40"
              >
                {busy ? 'Requesting…' : granted ? 'Re-check' : state === 'denied' ? 'Retry' : `Allow ${meta.label}`}
              </button>
            </div>
          );
        })}
      </IosGroupedSection>
    </div>
  );
};

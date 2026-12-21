import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { DisclaimerBanner, IosGroupedSection, IosSwitch } from '../components/VaultUi';

const KEYPAD_DIGITS: Array<{ digit: string; letters: string }> = [
  { digit: '1', letters: '' },
  { digit: '2', letters: 'ABC' },
  { digit: '3', letters: 'DEF' },
  { digit: '4', letters: 'GHI' },
  { digit: '5', letters: 'JKL' },
  { digit: '6', letters: 'MNO' },
  { digit: '7', letters: 'PQRS' },
  { digit: '8', letters: 'TUV' },
  { digit: '9', letters: 'WXYZ' },
];

export const LockScreen: React.FC = () => {
  const { settings, lockError, setupInitialPin, attemptPinUnlock } = useVault();

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [officerName, setOfficerName] = useState(settings.officerDisplayName || 'Duty Officer');
  const [station, setStation] = useState(settings.officerStation || 'Cyber Crime PS');
  const [enableBiometric, setEnableBiometric] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isSetup = !settings.isPinConfigured;

  useEffect(() => {
    if (isSetup) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (busy) return;
      if (e.key >= '0' && e.key <= '9') {
        setPin((prev) => (prev.length < 8 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Enter' && pin.length >= 4) {
        void handleUnlock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSetup, pin, busy]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setLocalError(null);
    if (!/^\d{4,8}$/.test(pin)) {
      setLocalError('Passcode must be 4 to 8 numeric digits.');
      return;
    }
    if (pin !== confirmPin) {
      setLocalError('Passcode and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      await setupInitialPin(pin, enableBiometric, officerName, station);
      setPin('');
      setConfirmPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async () => {
    if (busy) return;
    setLocalError(null);
    if (pin.length < 4) {
      setLocalError('Enter at least 4 digits.');
      return;
    }
    setBusy(true);
    try {
      await attemptPinUnlock(pin);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const activeError = localError || lockError;

  return (
    <div className="pv-ambient flex min-h-screen flex-col items-center justify-center px-5 py-10 text-[var(--pv-text)]">
      <div className="w-full max-w-[390px] space-y-6">
        {/* Editorial lock header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-5 flex h-[72px] w-[72px] items-center justify-center rounded-[24px] border border-[var(--pv-primary)]/25 bg-[var(--pv-surface)] shadow-[0_22px_60px_-28px_rgba(220,184,108,0.55)]">
            <div className="flex h-12 w-12 items-center justify-center rounded-[15px] bg-[var(--pv-primary-fill)] text-[var(--pv-on-primary)]">
              {isSetup ? <ShieldCheck className="h-6 w-6" /> : <Lock className="h-5 w-5" />}
            </div>
          </div>
          <div className="pv-eyebrow text-[var(--pv-primary)]">Police Vault · Secure Field OS</div>
          <h1 className="pv-display mt-3 text-[32px] leading-[1.05] font-extrabold text-[var(--pv-text)]">
            {isSetup ? 'Set Up Police Vault' : 'Enter Passcode'}
          </h1>
          <p className="mt-2 text-[13px] font-medium text-[var(--pv-text-muted)]">
            {isSetup
              ? 'Offline station storage encrypted with PBKDF2 & AES-GCM'
              : `${settings.officerDisplayName} · ${settings.officerStation}`}
          </p>
        </div>

        {activeError && <DisclaimerBanner tone="danger" text={activeError} />}

        {isSetup ? (
          <form onSubmit={handleSetupSubmit} className="space-y-4">
            <IosGroupedSection header="Officer Profile">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-semibold tracking-[0.06em] text-[var(--pv-text-muted)] uppercase">
                  Officer Name
                </label>
                <input
                  type="text"
                  value={officerName}
                  onChange={(e) => setOfficerName(e.target.value)}
                  required
                  className="mt-1 w-full bg-transparent text-[16px] font-medium text-[var(--pv-text)] outline-none"
                  placeholder="Insp. A. Deshmukh"
                />
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-semibold tracking-[0.06em] text-[var(--pv-text-muted)] uppercase">
                  Station / Unit
                </label>
                <input
                  type="text"
                  value={station}
                  onChange={(e) => setStation(e.target.value)}
                  required
                  className="mt-1 w-full bg-transparent text-[16px] font-medium text-[var(--pv-text)] outline-none"
                  placeholder="Cyber Crime PS"
                />
              </div>
            </IosGroupedSection>

            <IosGroupedSection header="Vault Passcode (4–8 Digits)">
              <div className="grid grid-cols-2 divide-x divide-[var(--pv-border)]">
                <div className="px-4 py-2.5">
                  <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                    Passcode
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    required
                    className="font-mono-tabular mt-0.5 w-full bg-transparent text-base tracking-widest text-[var(--pv-text)] outline-none"
                    placeholder="••••"
                  />
                </div>
                <div className="px-4 py-2.5">
                  <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                    Confirm
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                    required
                    className="font-mono-tabular mt-0.5 w-full bg-transparent text-base tracking-widest text-[var(--pv-text)] outline-none"
                    placeholder="••••"
                  />
                </div>
              </div>
              <IosSwitch
                checked={enableBiometric}
                onChange={setEnableBiometric}
                label="Quick Unlock Preference"
                description="Allow fast local unlock prompt when supported"
              />
            </IosGroupedSection>

            <button
              type="submit"
              disabled={busy}
              className="ios-press pv-display flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[18px] bg-[var(--pv-primary-fill)] px-4 py-3 text-[16px] font-bold text-[var(--pv-on-primary)] shadow-[0_16px_34px_-18px_rgba(220,184,108,0.7)] disabled:opacity-50"
            >
              <Fingerprint className="h-5 w-5" />
              <span>{busy ? 'Initializing Encrypted Vault…' : 'Create Encrypted Vault'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-6">
            {/* iOS Passcode Dots */}
            <div className="flex h-10 items-center justify-center gap-4">
              {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => {
                const filled = i < pin.length;
                return (
                  <span
                    key={i}
                    className={`h-3.5 w-3.5 rounded-full border transition-all duration-150 ${
                      filled
                        ? 'scale-110 border-[var(--pv-primary)] bg-[var(--pv-primary-fill)]'
                        : 'border-[var(--pv-text-muted)] bg-transparent'
                    }`}
                  />
                );
              })}
            </div>

            {/* Circular iOS Keypad */}
            <div className="mx-auto grid max-w-[280px] grid-cols-3 justify-items-center gap-4">
              {KEYPAD_DIGITS.map((item) => (
                <button
                  key={item.digit}
                  type="button"
                  onClick={() => setPin((p) => (p.length < 8 ? p + item.digit : p))}
                  className="ios-press flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-surface)]/80 text-[var(--pv-text)] backdrop-blur-xl transition-colors hover:bg-[var(--pv-surface-variant)]"
                >
                  <span className="pv-display text-[28px] leading-none font-semibold tracking-[-0.02em]">
                    {item.digit}
                  </span>
                  {item.letters && (
                    <span className="mt-1 text-[10px] font-semibold tracking-[0.2em] text-[var(--pv-text-muted)]">
                      {item.letters}
                    </span>
                  )}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setPin('')}
                className="ios-press flex h-[74px] w-[74px] items-center justify-center rounded-full text-[13px] font-medium text-[var(--pv-text-muted)] transition-colors hover:text-[var(--pv-text)]"
              >
                Clear
              </button>

              <button
                type="button"
                onClick={() => setPin((p) => (p.length < 8 ? `${p}0` : p))}
                className="ios-press flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-surface)]/80 text-[var(--pv-text)] backdrop-blur-xl transition-colors hover:bg-[var(--pv-surface-variant)]"
              >
                <span className="pv-display text-[28px] leading-none font-semibold tracking-[-0.02em]">0</span>
              </button>

              <button
                type="button"
                onClick={() => setPin((p) => p.slice(0, -1))}
                aria-label="Backspace"
                className="ios-press flex h-[74px] w-[74px] items-center justify-center rounded-full text-[var(--pv-text-secondary)] transition-colors hover:text-[var(--pv-text)]"
              >
                <Delete className="h-[22px] w-[22px]" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleUnlock()}
              disabled={busy || pin.length < 4}
              className="ios-press pv-display min-h-[54px] w-full rounded-[18px] bg-[var(--pv-primary-fill)] px-4 py-3 text-[16px] font-bold text-[var(--pv-on-primary)] shadow-[0_16px_34px_-18px_rgba(220,184,108,0.7)] disabled:opacity-40"
            >
              {busy ? 'Verifying Passcode…' : 'Unlock Vault'}
            </button>
          </div>
        )}

        <p className="pv-eyebrow pt-2 text-center text-[9px] leading-relaxed">
          Police Vault · Developed by Codelancer Cyber Security and Forensics Pvt. Ltd.
        </p>
      </div>
    </div>
  );
};

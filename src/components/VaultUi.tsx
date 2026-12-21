import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Info,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';

export type BannerTone = 'info' | 'warning' | 'danger' | 'success';

export const DisclaimerBanner: React.FC<{
  title?: string;
  text: string;
  tone?: BannerTone;
  className?: string;
}> = ({ title, text, tone = 'info', className = '' }) => {
  const toneStyles: Record<BannerTone, string> = {
    info: 'bg-[var(--pv-surface)] text-[var(--pv-text-secondary)]',
    warning: 'bg-[var(--pv-amber)]/10 text-[var(--pv-text)]',
    danger: 'bg-[var(--pv-crimson)]/10 text-[var(--pv-text)]',
    success: 'bg-[var(--pv-emerald)]/10 text-[var(--pv-text)]',
  };
  const iconColor: Record<BannerTone, string> = {
    info: 'text-[var(--pv-primary)]',
    warning: 'text-[var(--pv-amber)]',
    danger: 'text-[var(--pv-crimson)]',
    success: 'text-[var(--pv-emerald)]',
  };
  const Icon = tone === 'danger' ? ShieldAlert : tone === 'warning' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info;

  return (
    <div className={`flex items-start gap-3 rounded-[18px] border border-[var(--pv-card-border)] px-4 py-3.5 text-[13px] leading-[1.5] ${toneStyles[tone]} ${className}`}>
      <Icon className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${iconColor[tone]}`} />
      <div className="min-w-0 flex-1">
        {title && <div className="mb-0.5 text-[13px] font-semibold tracking-[-0.01em] text-[var(--pv-text)]">{title}</div>}
        <p className="m-0">{text}</p>
      </div>
    </div>
  );
};

export const HashChip: React.FC<{
  sha256: string;
  label?: string;
  length?: number;
}> = ({ sha256, label = 'SHA-256', length = 12 }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!sha256) return;
    void navigator.clipboard?.writeText(sha256).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Tap to copy full hash: ${sha256}`}
      className="font-mono-tabular inline-flex min-h-[28px] items-center gap-1.5 text-[11px] text-[var(--pv-text-muted)] transition-colors hover:text-[var(--pv-primary)]"
    >
      <span>
        {label}: {sha256 ? `${sha256.slice(0, length)}…` : 'n/a'}
      </span>
      {copied ? (
        <Check className="h-3 w-3 text-[var(--pv-emerald)]" />
      ) : (
        <Copy className="h-3 w-3 opacity-70" />
      )}
    </button>
  );
};

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-3 px-1">
    <div className="min-w-0">
      <h2 className="pv-display text-[18px] font-bold tracking-[-0.02em] text-[var(--pv-text)]">{title}</h2>
      {subtitle && <p className="mt-1 text-[12px] text-[var(--pv-text-muted)]">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const IosGroupedSection: React.FC<{
  header?: string;
  footer?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ header, footer, children, className = '' }) => (
  <div className={`space-y-2.5 ${className}`}>
    {header && (
      <div className="flex items-center gap-2.5 px-2">
        <span className="pv-eyebrow">{header}</span>
        <span className="h-px flex-1 bg-[var(--pv-separator)]" />
      </div>
    )}
    <div className="pv-card divide-y divide-[var(--pv-separator)] overflow-hidden">{children}</div>
    {footer && (
      <div className="px-3 text-[12px] leading-snug text-[var(--pv-text-muted)]">{footer}</div>
    )}
  </div>
);

export const IosListRow: React.FC<{
  icon?: React.ReactNode;
  iconBgClass?: string;
  title: string;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  showChevron?: boolean;
  onClick?: () => void;
}> = ({
  icon,
  iconBgClass = 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]',
  title,
  subtitle,
  trailing,
  showChevron,
  onClick,
}) => {
  const Tag = onClick ? 'button' : 'div';
  const shouldShowChevron = showChevron ?? Boolean(onClick);
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`ios-press flex min-h-[60px] w-full items-center gap-3.5 px-4 py-3 text-left ${
        onClick ? 'cursor-pointer transition-colors hover:bg-[var(--pv-surface-variant)]/55' : ''
      }`}
    >
      {icon && (
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${iconBgClass}`}
        >
          {icon}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="pv-display truncate text-[15px] font-semibold tracking-[-0.015em] text-[var(--pv-text)]">{title}</div>
        {subtitle && (
          <div className="mt-0.5 text-[12.5px] leading-snug text-[var(--pv-text-muted)]">{subtitle}</div>
        )}
      </div>
      {trailing && <div className="shrink-0 text-[12.5px] text-[var(--pv-text-muted)]">{trailing}</div>}
      {shouldShowChevron && (
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--pv-text-muted)] opacity-70" />
      )}
    </Tag>
  );
};

export function IosSegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel = 'Segmented Filter',
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (val: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-fill-2)] p-1"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold tracking-[-0.01em] whitespace-nowrap transition-all ${
              active
                ? 'bg-[var(--pv-surface)] text-[var(--pv-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.18),0_4px_10px_rgba(0,0,0,0.1)]'
                : 'text-[var(--pv-text-muted)] hover:text-[var(--pv-text)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export const IosSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, description, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="flex min-h-[54px] w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-[var(--pv-surface-variant)]/40 disabled:cursor-not-allowed disabled:opacity-50"
  >
    <div className="min-w-0 flex-1">
      <div className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--pv-text)]">{label}</div>
      {description && <div className="mt-0.5 text-[12.5px] leading-snug text-[var(--pv-text-muted)]">{description}</div>}
    </div>
    <span
      className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200 ${
        checked ? 'bg-[var(--pv-positive-fill)]' : 'bg-[var(--pv-fill)]'
      }`}
    >
      <span
        className={`h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.18),0_1px_1px_rgba(0,0,0,0.12)] transition-transform duration-200 ${
          checked ? 'translate-x-[20px]' : 'translate-x-0'
        }`}
      />
    </span>
  </button>
);

export const IosSearchBar: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
}> = ({ value, onChange, placeholder = 'Search…' }) => (
  <div className="relative">
    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-[17px] w-[17px] -translate-y-1/2 text-[var(--pv-text-muted)]" />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="min-h-[48px] w-full rounded-[16px] border border-[var(--pv-card-border)] bg-[var(--pv-surface)] py-2 pr-10 pl-10 text-[15px] text-[var(--pv-text)] placeholder-[var(--pv-text-muted)] outline-none transition-all focus:border-[var(--pv-primary)]/50 focus:ring-2 focus:ring-[var(--pv-primary)]/25"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Clear search"
        className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--pv-text-muted)] hover:text-[var(--pv-text)]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);

export const MetricReadout: React.FC<{
  label: string;
  value: string | number;
  accent?: 'default' | 'primary' | 'emerald' | 'amber' | 'crimson';
}> = ({ label, value, accent = 'default' }) => {
  const colorMap = {
    default: 'text-[var(--pv-text)]',
    primary: 'text-[var(--pv-primary)]',
    emerald: 'text-[var(--pv-emerald)]',
    amber: 'text-[var(--pv-amber)]',
    crimson: 'text-[var(--pv-crimson)]',
  };
  return (
    <div className="px-1">
      <div className="pv-eyebrow text-[9.5px] sm:text-[10px]">{label}</div>
      <div className={`pv-display mt-2 text-[28px] leading-none font-extrabold tracking-[-0.04em] sm:text-[34px] ${colorMap[accent]}`}>
        {value}
      </div>
    </div>
  );
};

export const EmptyVaultState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="pv-card flex flex-col items-center justify-center px-6 py-12 text-center">
    <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-[15px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
      {icon}
    </div>
    <h3 className="pv-display text-[17px] font-bold tracking-[-0.02em] text-[var(--pv-text)]">{title}</h3>
    <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-[var(--pv-text-muted)]">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ModalDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidthClass = 'max-w-xl', children, footer }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="pv-fade-in fixed inset-0 z-50 flex items-end justify-center bg-[var(--pv-sheet-scrim)] backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`ios-sheet-enter flex max-h-[90vh] w-full flex-col rounded-t-[32px] border border-[var(--pv-card-border)] bg-[var(--pv-surface)] shadow-[0_-10px_44px_rgba(0,0,0,0.32)] sm:rounded-[28px] ${maxWidthClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Sheet Grab Handle on Mobile */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="h-[5px] w-9 rounded-full bg-[var(--pv-text-muted)]/45" />
        </div>

        <div className="flex items-start justify-between gap-4 border-b border-[var(--pv-separator)] px-5 pt-3 pb-4 sm:pt-4">
          <div className="min-w-0">
            <h3 className="pv-display text-[18px] font-bold tracking-[-0.02em] text-[var(--pv-text)]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-[12.5px] text-[var(--pv-text-muted)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sheet"
            className="ios-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-fill-2)] text-[var(--pv-text-secondary)] hover:text-[var(--pv-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="pb-safe flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--pv-separator)] px-5 pt-3.5 pb-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export const ToastBanner: React.FC<{
  message: string | null;
  onDismiss: () => void;
}> = ({ message, onDismiss }) => {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDismiss, 4800);
    return () => clearTimeout(t);
  }, [message, onDismiss]);

  if (!message) return null;

  return (
    <div className="ios-sheet-enter fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom,0px)+96px)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-[20px] border border-[var(--pv-border)]/70 bg-[var(--pv-glass)] px-4 py-3 text-[13px] text-[var(--pv-text)] shadow-[0_14px_44px_rgba(0,0,0,0.32)] backdrop-blur-2xl backdrop-saturate-150 lg:bottom-6 lg:right-6 lg:left-auto">
      <CheckCircle2 className="h-[18px] w-[18px] shrink-0 text-[var(--pv-primary)]" />
      <span className="flex-1 leading-snug">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--pv-text-muted)] hover:text-[var(--pv-text)]"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

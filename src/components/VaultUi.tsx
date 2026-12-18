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
    info: 'border-[var(--pv-border)] bg-[var(--pv-surface)] text-[var(--pv-text-secondary)]',
    warning: 'border-[var(--pv-amber)]/35 bg-[var(--pv-amber)]/10 text-[var(--pv-text)]',
    danger: 'border-[var(--pv-crimson)]/40 bg-[var(--pv-crimson)]/10 text-[var(--pv-text)]',
    success: 'border-[var(--pv-emerald)]/40 bg-[var(--pv-emerald)]/10 text-[var(--pv-text)]',
  };
  const iconColor: Record<BannerTone, string> = {
    info: 'text-[var(--pv-primary)]',
    warning: 'text-[var(--pv-amber)]',
    danger: 'text-[var(--pv-crimson)]',
    success: 'text-[var(--pv-emerald)]',
  };
  const Icon = tone === 'danger' ? ShieldAlert : tone === 'warning' ? AlertTriangle : tone === 'success' ? CheckCircle2 : Info;

  return (
    <div className={`flex items-start gap-3 rounded-[14px] border px-4 py-3 text-[13px] leading-relaxed ${toneStyles[tone]} ${className}`}>
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor[tone]}`} />
      <div className="min-w-0 flex-1">
        {title && <div className="mb-0.5 font-semibold text-[var(--pv-text)]">{title}</div>}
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
      <h2 className="text-[15px] font-semibold tracking-tight text-[var(--pv-text)]">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-[var(--pv-text-muted)]">{subtitle}</p>}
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
  <div className={`space-y-1.5 ${className}`}>
    {header && (
      <div className="px-4 text-xs font-medium tracking-tight text-[var(--pv-text-muted)]">
        {header}
      </div>
    )}
    <div className="divide-y divide-[var(--pv-border)] overflow-hidden rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)]">
      {children}
    </div>
    {footer && (
      <div className="px-4 text-[11px] leading-snug text-[var(--pv-text-muted)]">
        {footer}
      </div>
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
      className={`ios-press flex min-h-[56px] w-full items-center gap-3.5 px-4 py-3 text-left ${
        onClick ? 'cursor-pointer transition-colors hover:bg-[var(--pv-surface-variant)]/50' : ''
      }`}
    >
      {icon && (
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${iconBgClass}`}
        >
          {icon}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium text-[var(--pv-text)]">{title}</div>
        {subtitle && (
          <div className="mt-0.5 text-xs leading-snug text-[var(--pv-text-muted)]">{subtitle}</div>
        )}
      </div>
      {trailing && <div className="shrink-0 text-xs text-[var(--pv-text-muted)]">{trailing}</div>}
      {shouldShowChevron && (
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--pv-text-muted)]/75" />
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
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-[11px] bg-[var(--pv-fill)] p-1"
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
            className={`min-h-[36px] rounded-[8px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
              active
                ? 'bg-[var(--pv-surface-variant)] text-[var(--pv-text)] shadow-sm'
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
    className="flex min-h-[52px] w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-[var(--pv-surface-variant)]/40 disabled:cursor-not-allowed disabled:opacity-50"
  >
    <div className="min-w-0 flex-1">
      <div className="text-[14px] font-medium text-[var(--pv-text)]">{label}</div>
      {description && <div className="mt-0.5 text-xs text-[var(--pv-text-muted)]">{description}</div>}
    </div>
    <span
      className={`relative inline-flex h-[30px] w-[50px] shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
        checked ? 'bg-[var(--pv-emerald)]' : 'bg-[var(--pv-fill)]'
      }`}
    >
      <span
        className={`h-[26px] w-[26px] rounded-full bg-white shadow-md transition-transform duration-200 ${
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
    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--pv-text-muted)]" />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="min-h-[44px] w-full rounded-[12px] bg-[var(--pv-fill)] py-2 pr-10 pl-10 text-[15px] text-[var(--pv-text)] placeholder-[var(--pv-text-muted)] outline-none ring-1 ring-transparent transition-all focus:ring-[var(--pv-primary)]"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Clear search"
        className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--pv-text-muted)]/30 text-[var(--pv-text)]"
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
      <div className="text-[11px] font-medium text-[var(--pv-text-muted)]">{label}</div>
      <div className={`font-mono-tabular mt-0.5 text-2xl font-bold tracking-tight ${colorMap[accent]}`}>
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
  <div className="flex flex-col items-center justify-center rounded-[18px] border border-[var(--pv-border)]/60 bg-[var(--pv-surface)]/60 px-6 py-10 text-center">
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[14px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
      {icon}
    </div>
    <h3 className="text-[15px] font-semibold text-[var(--pv-text)]">{title}</h3>
    <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--pv-text-muted)]">{description}</p>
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`ios-sheet-enter flex max-h-[90vh] w-full flex-col rounded-t-[26px] border border-[var(--pv-border)] bg-[var(--pv-surface)] shadow-2xl sm:rounded-[22px] ${maxWidthClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Sheet Grab Handle on Mobile */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="h-1 w-9 rounded-full bg-[var(--pv-border)]" />
        </div>

        <div className="flex items-start justify-between gap-4 border-b border-[var(--pv-border)] px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold tracking-tight text-[var(--pv-text)]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--pv-text-muted)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sheet"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--pv-fill)] text-[var(--pv-text-secondary)] hover:text-[var(--pv-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="pb-safe flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--pv-border)] px-5 py-3.5">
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
    <div className="ios-sheet-enter fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-full border border-[var(--pv-border)] bg-[var(--pv-glass)] px-4 py-2.5 text-xs text-[var(--pv-text)] shadow-2xl backdrop-blur-xl md:right-5 md:left-auto md:bottom-5">
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--pv-primary)]" />
      <span className="flex-1 leading-snug">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--pv-text-muted)] hover:text-[var(--pv-text)]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

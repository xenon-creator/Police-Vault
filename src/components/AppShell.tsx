import React from 'react';
import {
  Activity,
  BookOpen,
  CalendarClock,
  Camera,
  ChevronLeft,
  Download,
  FilePlus2,
  FileText,
  FolderLock,
  Globe,
  Home,
  LayoutGrid,
  Lock,
  ScanLine,
  Shield,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { openExportCenter } from '../core/storage/exportHistory';
import type { AppRoute } from '../core/types';

interface NavEntry {
  id: string;
  label: string;
  route: AppRoute;
  icon: React.ReactNode;
  activeNames: AppRoute['name'][];
}

const PRIMARY_NAV: NavEntry[] = [
  { id: 'home', label: 'Home', route: { name: 'home' }, icon: <Home className="h-[19px] w-[19px]" />, activeNames: ['home'] },
  {
    id: 'documents',
    label: 'Documents',
    route: { name: 'documents' },
    icon: <FileText className="h-[19px] w-[19px]" />,
    activeNames: ['documents', 'document_editor'],
  },
  {
    id: 'scan',
    label: 'Scan',
    route: { name: 'scan' },
    icon: <ScanLine className="h-[19px] w-[19px]" />,
    activeNames: ['scan'],
  },
  {
    id: 'templates',
    label: 'Templates',
    route: { name: 'templates' },
    icon: <FilePlus2 className="h-[19px] w-[19px]" />,
    activeNames: ['templates', 'template_fill'],
  },
];

const WORKSPACE_NAV: NavEntry[] = [
  {
    id: 'cases',
    label: 'Case Vault',
    route: { name: 'case_vault' },
    icon: <FolderLock className="h-[17px] w-[17px]" />,
    activeNames: ['case_vault'],
  },
  {
    id: 'evidenceCam',
    label: 'Evidence Cam',
    route: { name: 'evidence_camera' },
    icon: <Camera className="h-[17px] w-[17px]" />,
    activeNames: ['evidence_camera'],
  },
  {
    id: 'forensics',
    label: 'Forensic Suite',
    route: { name: 'forensic_suite' },
    icon: <Activity className="h-[17px] w-[17px]" />,
    activeNames: ['forensic_suite'],
  },
  {
    id: 'registers',
    label: 'Registers',
    route: { name: 'registers' },
    icon: <BookOpen className="h-[17px] w-[17px]" />,
    activeNames: ['registers'],
  },
  {
    id: 'incomingShare',
    label: 'Safe Import',
    route: { name: 'incoming_share' },
    icon: <ShieldCheck className="h-[17px] w-[17px]" />,
    activeNames: ['incoming_share'],
  },
  {
    id: 'pdfUtilities',
    label: 'PDF & Deadlines',
    route: { name: 'pdf_utilities' },
    icon: <CalendarClock className="h-[17px] w-[17px]" />,
    activeNames: ['pdf_utilities'],
  },
  {
    id: 'rbacAdmin',
    label: 'RBAC Admin',
    route: { name: 'rbac_admin' },
    icon: <Users className="h-[17px] w-[17px]" />,
    activeNames: ['rbac_admin'],
  },
  {
    id: 'osint',
    label: 'OSINT Workspace',
    route: { name: 'osint_workspace' },
    icon: <Globe className="h-[17px] w-[17px]" />,
    activeNames: ['osint_workspace'],
  },
  {
    id: 'governance',
    label: 'Governance & Audit',
    route: { name: 'governance', initialTab: 0 },
    icon: <LayoutGrid className="h-[17px] w-[17px]" />,
    activeNames: ['governance', 'more'],
  },
];

function getRouteMeta(route: AppRoute): { title: string; showBack: boolean } {
  switch (route.name) {
    case 'home':
      return { title: 'Police Vault', showBack: false };
    case 'documents':
      return { title: 'Documents', showBack: false };
    case 'document_editor':
      return { title: 'Document Editor', showBack: true };
    case 'scan':
      return { title: 'Scan & OCR', showBack: false };
    case 'templates':
      return { title: 'Templates', showBack: false };
    case 'template_fill':
      return { title: 'Draft Template', showBack: true };
    case 'more':
      return { title: 'Workspaces', showBack: false };
    case 'case_vault':
      return { title: 'Case Vault', showBack: true };
    case 'evidence_camera':
      return { title: 'Evidence Camera', showBack: true };
    case 'incoming_share':
      return { title: 'Safe Import', showBack: true };
    case 'registers':
      return { title: 'Registers', showBack: true };
    case 'forensic_suite':
      return { title: 'Forensic Suite', showBack: true };
    case 'governance':
      return { title: 'Governance & Audit', showBack: true };
    case 'pdf_utilities':
      return { title: 'PDF & Deadlines', showBack: true };
    case 'rbac_admin':
      return { title: 'RBAC Admin Console', showBack: true };
    case 'osint_workspace':
      return { title: 'OSINT Workspace', showBack: true };
  }
}

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { route, navigate, goBack, settings, lockNow, db } = useVault();
  const meta = getRouteMeta(route);

  const sidebarButton = (item: NavEntry, index: number) => {
    const active = item.activeNames.includes(route.name);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => navigate(item.route)}
        aria-current={active ? 'page' : undefined}
        className={`ios-press group relative flex min-h-[42px] w-full items-center gap-3 rounded-[13px] px-3 py-2 text-left text-[13.5px] whitespace-nowrap transition-colors ${
          active
            ? 'border border-[var(--pv-primary)]/20 bg-[var(--pv-primary-container)] font-semibold text-[var(--pv-primary)]'
            : 'border border-transparent font-medium text-[var(--pv-text-secondary)] hover:bg-[var(--pv-fill-2)] hover:text-[var(--pv-text)]'
        }`}
      >
        <span
          className={`font-mono-tabular w-4 shrink-0 text-[9.5px] transition-colors ${
            active ? 'text-[var(--pv-primary)]' : 'text-[var(--pv-text-muted)] opacity-60 group-hover:opacity-100'
          }`}
        >
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className="shrink-0">{item.icon}</span>
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  return (
    <div className="flex min-h-screen bg-[var(--pv-bg)] text-[var(--pv-text)]">
      {/* Desktop — Obsidian sidebar (Columba-style Swiss rail) */}
      <aside className="hidden w-[252px] shrink-0 flex-col border-r border-[var(--pv-separator)] bg-[var(--pv-bg)] lg:flex">
        <div className="flex items-center gap-3 px-5 pt-6 pb-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--pv-primary-fill)] text-[var(--pv-on-primary)] shadow-[0_10px_24px_-12px_rgba(220,184,108,0.65)]">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="pv-display truncate text-[17px] leading-none font-extrabold text-[var(--pv-text)]">
              Police Vault
            </div>
            <div className="pv-eyebrow mt-1.5 truncate text-[9px]">Secure Field OS</div>
          </div>
        </div>

        <nav className="flex-1 space-y-7 overflow-y-auto px-3 py-3" aria-label="Workspace Sidebar">
          <div>
            <div className="pv-eyebrow flex items-center gap-2 px-3 pb-2.5 text-[9.5px]">
              <span>Workspace</span>
              <span className="h-px flex-1 bg-[var(--pv-separator)]" />
            </div>
            <div className="space-y-1">{PRIMARY_NAV.map((item, i) => sidebarButton(item, i))}</div>
          </div>

          <div>
            <div className="pv-eyebrow flex items-center gap-2 px-3 pb-2.5 text-[9.5px]">
              <span>Field &amp; Governance</span>
              <span className="h-px flex-1 bg-[var(--pv-separator)]" />
            </div>
            <div className="space-y-1">{WORKSPACE_NAV.map((item, i) => sidebarButton(item, i + PRIMARY_NAV.length))}</div>
          </div>
        </nav>

        <div className="p-3">
          <div className="rounded-[20px] border border-[var(--pv-card-border)] bg-[var(--pv-surface)] p-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--pv-primary-container)] text-[13px] font-bold text-[var(--pv-primary)]">
                {(settings.officerDisplayName || 'Duty Officer').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-[var(--pv-text)]">
                  {settings.officerDisplayName || 'Duty Officer'}
                </div>
                <div className="font-mono-tabular truncate text-[10.5px] text-[var(--pv-text-muted)]">
                  {db.documents.length} docs · {db.cases.length} cases
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={lockNow}
              className="ios-press mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--pv-card-border)] bg-[var(--pv-fill-2)] px-3 py-2 text-[12.5px] font-semibold whitespace-nowrap text-[var(--pv-text)] transition-colors hover:bg-[var(--pv-fill)]"
            >
              <Lock className="h-4 w-4 text-[var(--pv-primary)]" />
              <span>Lock Vault</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main scroll viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact glass top bar */}
        <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between gap-2 border-b border-[var(--pv-separator)] bg-[var(--pv-glass)] px-3 backdrop-blur-2xl backdrop-saturate-150 sm:px-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            {meta.showBack ? (
              <button
                type="button"
                onClick={goBack}
                aria-label="Back"
                className="ios-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-surface)]/70 text-[var(--pv-text)] transition-colors hover:bg-[var(--pv-surface-variant)]"
              >
                <ChevronLeft className="h-[19px] w-[19px]" />
              </button>
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--pv-primary-fill)] text-[var(--pv-on-primary)] lg:hidden">
                <Shield className="h-[18px] w-[18px]" />
              </div>
            )}
            <div className="min-w-0 pl-0.5">
              <div className="pv-eyebrow hidden text-[9px] sm:block">
                {meta.showBack ? 'Police Vault' : settings.officerStation || 'Station HQ'}
              </div>
              <h1 className="pv-display truncate text-[17px] leading-tight font-bold text-[var(--pv-text)] sm:text-[18px]">
                {meta.title}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={openExportCenter}
              aria-label="Exported files and storage location"
              title="Exported files & storage location"
              className="ios-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-surface)]/70 text-[var(--pv-text-secondary)] transition-colors hover:text-[var(--pv-primary)]"
            >
              <Download className="h-[17px] w-[17px]" />
            </button>
            <button
              type="button"
              onClick={lockNow}
              aria-label="Lock Vault"
              title="Lock Vault"
              className="ios-press flex h-10 items-center justify-center gap-1.5 rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-surface)]/70 px-3 text-[12.5px] font-semibold text-[var(--pv-text-secondary)] transition-colors hover:text-[var(--pv-primary)]"
            >
              <Lock className="h-[16px] w-[16px]" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-32 sm:px-6 lg:px-10 lg:pt-9 lg:pb-16">
          {children}
        </main>

        {/* Floating liquid-glass dock on phones / Android (< lg).
            Scan sits in the center as a raised gold action. */}
        <nav
          aria-label="Mobile Bottom Tab Bar"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(env(safe-area-inset-bottom),14px)] lg:hidden"
        >
          <div className="pointer-events-auto grid h-[68px] w-full max-w-[430px] grid-cols-5 items-center gap-0.5 rounded-[32px] border border-[var(--pv-border)]/80 bg-[var(--pv-glass)] px-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-2xl backdrop-saturate-150">
            {[
              PRIMARY_NAV[0],
              PRIMARY_NAV[1],
              PRIMARY_NAV[2],
              PRIMARY_NAV[3],
              {
                id: 'more',
                label: 'More',
                route: { name: 'more' } as AppRoute,
                icon: <LayoutGrid className="h-[19px] w-[19px]" />,
                activeNames: ['more', 'case_vault', 'evidence_camera', 'incoming_share', 'registers', 'forensic_suite', 'governance', 'pdf_utilities', 'rbac_admin', 'osint_workspace'] as AppRoute['name'][],
              },
            ].map((item) => {
              const active = item.activeNames.includes(route.name);
              if (item.id === 'scan') {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.route)}
                    aria-current={active ? 'page' : undefined}
                    className="ios-press flex h-full min-h-[54px] flex-col items-center justify-center gap-0.5"
                  >
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-full bg-[var(--pv-primary-fill)] text-[var(--pv-on-primary)] shadow-[0_10px_22px_-8px_rgba(220,184,108,0.7)] ${
                        active ? 'ring-2 ring-[var(--pv-primary)]/60 ring-offset-2 ring-offset-[var(--pv-bg)]' : ''
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="text-[9.5px] font-semibold tracking-[0.01em] text-[var(--pv-primary)]">
                      {item.label}
                    </span>
                  </button>
                );
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.route)}
                  aria-current={active ? 'page' : undefined}
                  className={`ios-press flex h-full min-h-[54px] flex-col items-center justify-center gap-1 whitespace-nowrap ${
                    active ? 'text-[var(--pv-primary)]' : 'text-[var(--pv-text-muted)] hover:text-[var(--pv-text)]'
                  }`}
                >
                  <span
                    className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                      active ? 'bg-[var(--pv-primary-container)]' : ''
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="text-[10px] font-semibold tracking-[0.01em]">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
};

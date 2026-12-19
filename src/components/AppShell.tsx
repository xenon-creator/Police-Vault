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
  { id: 'home', label: 'Home', route: { name: 'home' }, icon: <Home className="h-[20px] w-[20px]" />, activeNames: ['home'] },
  {
    id: 'documents',
    label: 'Documents',
    route: { name: 'documents' },
    icon: <FileText className="h-[20px] w-[20px]" />,
    activeNames: ['documents', 'document_editor'],
  },
  {
    id: 'scan',
    label: 'Scan',
    route: { name: 'scan' },
    icon: <ScanLine className="h-[20px] w-[20px]" />,
    activeNames: ['scan'],
  },
  {
    id: 'templates',
    label: 'Templates',
    route: { name: 'templates' },
    icon: <FilePlus2 className="h-[20px] w-[20px]" />,
    activeNames: ['templates', 'template_fill'],
  },
];

const WORKSPACE_NAV: NavEntry[] = [
  {
    id: 'cases',
    label: 'Case Vault',
    route: { name: 'case_vault' },
    icon: <FolderLock className="h-4 w-4" />,
    activeNames: ['case_vault'],
  },
  {
    id: 'evidenceCam',
    label: 'Evidence Cam',
    route: { name: 'evidence_camera' },
    icon: <Camera className="h-4 w-4" />,
    activeNames: ['evidence_camera'],
  },
  {
    id: 'forensics',
    label: 'Forensic Suite',
    route: { name: 'forensic_suite' },
    icon: <Activity className="h-4 w-4" />,
    activeNames: ['forensic_suite'],
  },
  {
    id: 'registers',
    label: 'Registers',
    route: { name: 'registers' },
    icon: <BookOpen className="h-4 w-4" />,
    activeNames: ['registers'],
  },
  {
    id: 'incomingShare',
    label: 'Safe Import',
    route: { name: 'incoming_share' },
    icon: <ShieldCheck className="h-4 w-4" />,
    activeNames: ['incoming_share'],
  },
  {
    id: 'pdfUtilities',
    label: 'PDF & Deadlines',
    route: { name: 'pdf_utilities' },
    icon: <CalendarClock className="h-4 w-4" />,
    activeNames: ['pdf_utilities'],
  },
  {
    id: 'rbacAdmin',
    label: 'RBAC Admin',
    route: { name: 'rbac_admin' },
    icon: <Users className="h-4 w-4" />,
    activeNames: ['rbac_admin'],
  },
  {
    id: 'osint',
    label: 'OSINT Workspace',
    route: { name: 'osint_workspace' },
    icon: <Globe className="h-4 w-4" />,
    activeNames: ['osint_workspace'],
  },
  {
    id: 'governance',
    label: 'Governance & Audit',
    route: { name: 'governance', initialTab: 0 },
    icon: <LayoutGrid className="h-4 w-4" />,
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

  return (
    <div className="flex min-h-screen bg-[var(--pv-bg)] text-[var(--pv-text)]">
      {/* iPadOS / Desktop Frosted Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--pv-border)] bg-[var(--pv-surface)]/80 backdrop-blur-xl lg:flex">
        <div className="flex items-center gap-3 border-b border-[var(--pv-border)] px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold tracking-tight text-[var(--pv-text)]">
              Police Vault
            </div>
            <div className="truncate text-[11px] text-[var(--pv-text-muted)]">
              {settings.officerStation || 'Station HQ'}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Workspace Sidebar">
          <div>
            <div className="px-3 pb-1.5 text-[11px] font-medium text-[var(--pv-text-muted)]">
              Core Tabs
            </div>
            <div className="space-y-0.5">
              {PRIMARY_NAV.map((item) => {
                const active = item.activeNames.includes(route.name);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.route)}
                    className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[var(--pv-primary-container)] font-semibold text-[var(--pv-primary)]'
                        : 'text-[var(--pv-text-secondary)] hover:bg-[var(--pv-fill)] hover:text-[var(--pv-text)]'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="px-3 pb-1.5 text-[11px] font-medium text-[var(--pv-text-muted)]">
              Field & Governance
            </div>
            <div className="space-y-0.5">
              {WORKSPACE_NAV.map((item) => {
                const active = item.activeNames.includes(route.name);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.route)}
                    className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[var(--pv-primary-container)] font-semibold text-[var(--pv-primary)]'
                        : 'text-[var(--pv-text-secondary)] hover:bg-[var(--pv-fill)] hover:text-[var(--pv-text)]'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="border-t border-[var(--pv-border)] p-4">
          <div className="mb-3 px-1">
            <div className="truncate text-xs font-semibold text-[var(--pv-text)]">
              {settings.officerDisplayName || 'Duty Officer'}
            </div>
            <div className="font-mono-tabular truncate text-[11px] text-[var(--pv-text-muted)]">
              {db.documents.length} documents · {db.cases.length} cases
            </div>
          </div>
          <button
            type="button"
            onClick={lockNow}
            className="ios-press flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--pv-fill)] px-3 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] transition-colors hover:bg-[var(--pv-surface-variant)]"
          >
            <Lock className="h-3.5 w-3.5 text-[var(--pv-primary)]" />
            <span>Lock Vault</span>
          </button>
        </div>
      </aside>

      {/* Main Scroll Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Translucent iOS Navigation Bar (Compact 52px) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-[var(--pv-border)] bg-[var(--pv-glass)] px-3 backdrop-blur-xl sm:px-5">
          <div className="flex min-w-[76px] items-center">
            {meta.showBack ? (
              <button
                type="button"
                onClick={goBack}
                className="ios-press inline-flex min-h-[44px] items-center gap-0.5 pr-2 text-[15px] font-medium whitespace-nowrap text-[var(--pv-primary)]"
              >
                <ChevronLeft className="h-5 w-5" />
                <span>Back</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 lg:hidden">
                <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
                  <Shield className="h-4 w-4" />
                </div>
              </div>
            )}
          </div>

          <h1 className="truncate px-2 text-center text-[17px] font-semibold tracking-tight text-[var(--pv-text)]">
            {meta.title}
          </h1>

          <div className="flex min-w-[76px] items-center justify-end gap-1">
            <button
              type="button"
              onClick={openExportCenter}
              aria-label="Exported files and storage location"
              title="Exported files & storage location"
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 px-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Exports</span>
            </button>
            <button
              type="button"
              onClick={lockNow}
              aria-label="Lock Vault"
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 pl-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
            >
              <Lock className="h-4 w-4" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24 lg:px-6 lg:pb-10">
          {children}
        </main>

        {/* Fixed iOS Translucent Tab Bar on Mobile / Android Phones (< lg) */}
        <nav
          aria-label="Mobile Bottom Tab Bar"
          className="pb-safe fixed inset-x-0 bottom-0 z-30 grid h-[60px] grid-cols-5 border-t border-[var(--pv-border)] bg-[var(--pv-glass)] backdrop-blur-xl lg:hidden"
        >
          {[
            ...PRIMARY_NAV,
            {
              id: 'more',
              label: 'More',
              route: { name: 'more' } as AppRoute,
              icon: <LayoutGrid className="h-[20px] w-[20px]" />,
              activeNames: ['more', 'case_vault', 'evidence_camera', 'incoming_share', 'registers', 'forensic_suite', 'governance', 'pdf_utilities', 'rbac_admin', 'osint_workspace'] as AppRoute['name'][],
            },
          ].map((item) => {
            const active = item.activeNames.includes(route.name);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.route)}
                className={`ios-press flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium tracking-tight whitespace-nowrap transition-colors ${
                  active ? 'text-[var(--pv-primary)]' : 'text-[var(--pv-text-muted)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

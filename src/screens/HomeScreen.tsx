import React from 'react';
import {
  Activity,
  Camera,
  FilePlus2,
  FileText,
  FolderLock,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import {
  DisclaimerBanner,
  EmptyVaultState,
  IosGroupedSection,
  IosListRow,
  IosSearchBar,
  MetricReadout,
  SectionHeader,
} from '../components/VaultUi';
import type { AppRoute } from '../core/types';

export const HomeScreen: React.FC = () => {
  const {
    db,
    settings,
    searchQuery,
    setSearchQuery,
    searchResults,
    navigate,
  } = useVault();

  const pendingTasks = db.workflowTasks.filter((t) => t.status !== 'COMPLETED').length;

  const quickActions: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    route: AppRoute;
  }> = [
    {
      title: 'Scan & OCR',
      subtitle: 'Multi-page capture & Devanagari OCR',
      icon: <ScanLine className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]',
      route: { name: 'scan' },
    },
    {
      title: 'Templates',
      subtitle: '15 station forms & custom builder',
      icon: <FilePlus2 className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-blue)]/18 text-[var(--pv-blue)]',
      route: { name: 'templates' },
    },
    {
      title: 'Evidence Cam',
      subtitle: 'Untouched original + stamped copy',
      icon: <Camera className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]',
      route: { name: 'evidence_camera' },
    },
    {
      title: 'Safe Import',
      subtitle: 'Inspect external files for threats',
      icon: <ShieldCheck className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-amber)]/18 text-[var(--pv-amber)]',
      route: { name: 'incoming_share' },
    },
    {
      title: 'Forensic Suite',
      subtitle: 'CDR, IPDR & tower correlation',
      icon: <Activity className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-crimson)]/18 text-[var(--pv-crimson)]',
      route: { name: 'forensic_suite' },
    },
    {
      title: 'Case Vault',
      subtitle: 'CR records, legal holds & hashes',
      icon: <FolderLock className="h-5 w-5" />,
      iconBg: 'bg-purple-500/20 text-purple-300',
      route: { name: 'case_vault' },
    },
  ];

  const visibleDocs = searchQuery.trim() ? searchResults : db.documents.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* iOS Large Title + Search Bar */}
      <div className="space-y-3">
        <div>
          <h2 className="text-[28px] leading-tight font-bold tracking-tight text-[var(--pv-text)]">
            {settings.officerDisplayName || 'Duty Officer'}
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--pv-text-muted)]">
            {settings.officerStation || 'Station HQ'} · English · हिन्दी · मराठी
          </p>
        </div>

        <IosSearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search documents, OCR transcripts, tags…"
        />
      </div>

      {/* Compact iOS Summary Widget Strip */}
      <section className="grid grid-cols-3 divide-x divide-[var(--pv-border)] rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] py-3.5 text-center">
        <MetricReadout label="Documents" value={db.documents.length} accent="primary" />
        <MetricReadout label="Cases" value={db.cases.length} accent="default" />
        <MetricReadout label="Open Tasks" value={pendingTasks} accent="amber" />
      </section>

      {/* Figma iOS App Shortcut Grid (2-col on mobile, 3-col on desktop) */}
      <section className="space-y-2.5">
        <SectionHeader title="Workspaces" subtitle="Touch-ready station tools" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {quickActions.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => navigate(item.route)}
              className="ios-press flex min-h-[96px] flex-col justify-between rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-3.5 text-left transition-colors hover:bg-[var(--pv-surface-variant)]/60"
            >
              <div className={`flex h-10 w-10 items-center justify-center rounded-[11px] ${item.iconBg}`}>
                {item.icon}
              </div>
              <div className="mt-3">
                <div className="text-[14px] font-semibold tracking-tight text-[var(--pv-text)]">
                  {item.title}
                </div>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--pv-text-muted)]">
                  {item.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Vault Documents (Inset Grouped iOS List) */}
      <section className="space-y-2.5">
        <SectionHeader
          title={searchQuery.trim() ? `Matches (${searchResults.length})` : 'Recent Documents'}
          action={
            <button
              type="button"
              onClick={() => navigate({ name: 'documents' })}
              className="min-h-[36px] px-2 text-xs font-semibold text-[var(--pv-primary)]"
            >
              See All ({db.documents.length})
            </button>
          }
        />

        {visibleDocs.length === 0 ? (
          <EmptyVaultState
            icon={<FileText className="h-5 w-5" />}
            title={searchQuery.trim() ? 'No matching documents' : 'No documents saved yet'}
            description={
              searchQuery.trim()
                ? 'Try a different keyword or clear the search bar.'
                : 'Scan a document, complete a station template, or import a file to get started.'
            }
            action={
              !searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => navigate({ name: 'templates' })}
                  className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
                >
                  Browse Templates
                </button>
              )
            }
          />
        ) : (
          <IosGroupedSection>
            {visibleDocs.map((doc) => (
              <IosListRow
                key={doc.docId}
                onClick={() => navigate({ name: 'document_editor', docId: doc.docId })}
                icon={<FileText className="h-4 w-4" />}
                iconBgClass="bg-[var(--pv-primary-container)] text-[var(--pv-primary)]"
                title={doc.title}
                subtitle={
                  <span className="font-mono-tabular">
                    {doc.type} · OCR {doc.ocrStatus} · {formatUtcDisplay(doc.updatedAt)} ·{' '}
                    {doc.originalSha256.slice(0, 8)}…
                  </span>
                }
              />
            ))}
          </IosGroupedSection>
        )}
      </section>

      <DisclaimerBanner
        title="Offline Vault Integrity"
        text="Originals stay immutable once stored. SHA-256 hashes and local audit chains verify integrity after ingestion; GPS coordinates reflect device accuracy uncertainty."
      />
    </div>
  );
};

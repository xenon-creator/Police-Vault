import React from 'react';
import {
  Activity,
  ArrowUpRight,
  Camera,
  ChevronRight,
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
  IosSearchBar,
  MetricReadout,
  SectionHeader,
} from '../components/VaultUi';
import type { AppRoute, UiLanguageMode } from '../core/types';

const UI_LABELS: Record<
  UiLanguageMode,
  {
    workspaces: string;
    recentDocs: string;
    scanTitle: string;
    templatesTitle: string;
    cameraTitle: string;
    openTitle: string;
    casesTitle: string;
    forensicsTitle: string;
  }
> = {
  EN: {
    workspaces: 'Workspaces',
    recentDocs: 'Recent Documents',
    scanTitle: 'Scan Document',
    templatesTitle: 'Create Document',
    cameraTitle: 'Incident Camera',
    openTitle: 'Safe Import',
    casesTitle: 'My Cases',
    forensicsTitle: 'Forensic Tools',
  },
  HI: {
    workspaces: 'कार्यक्षेत्र (Workspaces)',
    recentDocs: 'हाल के दस्तावेज़',
    scanTitle: 'दस्तावेज़ स्कैन (Scan)',
    templatesTitle: 'टेम्पलेट से बनाएं',
    cameraTitle: 'GPS साक्ष्य कैमरा',
    openTitle: 'सुरक्षित आयात (Import)',
    casesTitle: 'मेरे प्रकरण (Cases)',
    forensicsTitle: 'फॉरेंसिक विश्लेषण',
  },
  MR: {
    workspaces: 'कार्यक्षेत्र (Workspaces)',
    recentDocs: 'अलीकडील कागदपत्रे',
    scanTitle: 'दस्तऐवज स्कॅन (Scan)',
    templatesTitle: 'टेम्पलेट मधून तयार करा',
    cameraTitle: 'GPS पुरावा कॅमेरा',
    openTitle: 'सुरक्षित आयात (Import)',
    casesTitle: 'माझे गुन्हे (Cases)',
    forensicsTitle: 'फॉरेन्सिक साधने',
  },
};

export const HomeScreen: React.FC = () => {
  const {
    db,
    settings,
    activeRbacUser,
    can,
    searchQuery,
    setSearchQuery,
    searchResults,
    navigate,
  } = useVault();

  const lang: UiLanguageMode = settings.uiLanguage ?? 'EN';
  const labels = UI_LABELS[lang];
  const pendingTasks = db.workflowTasks.filter((t) => t.status !== 'COMPLETED').length;

  const quickActions: Array<{
    key: string;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    route: AppRoute;
    visible?: boolean;
  }> = [
    {
      key: 'scan',
      title: labels.scanTitle,
      subtitle: 'Multi-page capture & Devanagari OCR',
      icon: <ScanLine className="h-[22px] w-[22px]" />,
      iconBg: 'bg-[var(--pv-primary-fill)] text-[var(--pv-on-primary)] shadow-[0_10px_24px_-10px_rgba(220,184,108,0.65)]',
      route: { name: 'scan' },
      visible: true,
    },
    {
      key: 'templates',
      title: labels.templatesTitle,
      subtitle: '17 station forms & custom builder',
      icon: <FilePlus2 className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-blue)]/18 text-[var(--pv-blue)]',
      route: { name: 'templates' },
      visible: true,
    },
    {
      key: 'camera',
      title: labels.cameraTitle,
      subtitle: 'GPS fix · untouched original + copy',
      icon: <Camera className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]',
      route: { name: 'evidence_camera' },
      visible: true,
    },
    {
      key: 'import',
      title: labels.openTitle,
      subtitle: 'Inspect external files for threats',
      icon: <ShieldCheck className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-amber)]/18 text-[var(--pv-amber)]',
      route: { name: 'incoming_share' },
      visible: true,
    },
    {
      key: 'cases',
      title: labels.casesTitle,
      subtitle: 'CR records, legal holds & hashes',
      icon: <FolderLock className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-purple)]/18 text-[var(--pv-purple)]',
      route: { name: 'case_vault' },
      visible: true,
    },
    {
      key: 'forensics',
      title: labels.forensicsTitle,
      subtitle: 'CDR, IPDR, EXIF & tower correlation',
      icon: <Activity className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-crimson)]/18 text-[var(--pv-crimson)]',
      route: { name: 'forensic_suite' },
      visible: can('FORENSIC_ANALYZER'),
    },
  ];

  const visibleDocs = searchQuery.trim() ? searchResults : db.documents.slice(0, 6);
  const visibleActions = quickActions.filter((item) => item.visible !== false);

  return (
    <div className="pv-rise space-y-8">
      {/* Editorial station header */}
      <div className="space-y-4">
        <div>
          <div className="pv-eyebrow flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-[var(--pv-primary)]">Station Command</span>
            <span className="h-px w-6 bg-[var(--pv-separator)]" />
            <span>{settings.officerStation || 'Station HQ'}</span>
          </div>
          <h2 className="pv-display mt-2.5 text-[32px] leading-[1.05] font-extrabold text-[var(--pv-text)] sm:text-[40px]">
            {activeRbacUser?.name || settings.officerDisplayName || 'Duty Officer'}
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[12px] text-[var(--pv-text-muted)]">
            <span className="font-mono-tabular rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-fill-2)] px-2.5 py-1 text-[10px] font-medium tracking-[0.08em] text-[var(--pv-text-secondary)] uppercase">
              {settings.officerRole.replace(/_/g, ' ')}
            </span>
            <span>English · हिन्दी · मराठी</span>
          </div>
        </div>

        <IosSearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search documents, OCR transcripts, tags…"
        />
      </div>

      {/* Vault status hero (bento head) */}
      <section className="pv-hero p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="pv-eyebrow text-[var(--pv-primary)]">Vault Status</div>
            <div className="pv-display mt-1 text-[18px] font-bold text-[var(--pv-text)]">
              Offline encrypted vault
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-[var(--pv-card-border)] bg-[var(--pv-bg)]/40 px-3 py-1.5 backdrop-blur-xl">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--pv-emerald)] opacity-50" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--pv-emerald)]" />
            </span>
            <span className="font-mono-tabular text-[10px] font-medium tracking-[0.12em] text-[var(--pv-text-secondary)] uppercase">
              Protected
            </span>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-3 sm:gap-5">
          <MetricReadout label="Documents" value={db.documents.length} accent="primary" />
          <div className="border-l border-[var(--pv-separator)] pl-4 sm:pl-6">
            <MetricReadout label="Cases" value={db.cases.length} accent="default" />
          </div>
          <div className="border-l border-[var(--pv-separator)] pl-4 sm:pl-6">
            <MetricReadout label="Open Tasks" value={pendingTasks} accent="amber" />
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pv-separator)] pt-3.5">
          <span className="font-mono-tabular text-[10px] tracking-[0.12em] text-[var(--pv-text-muted)] uppercase">
            AES-GCM · SHA-256 · Local only
          </span>
          <span className="font-mono-tabular flex items-center gap-1.5 text-[10px] tracking-[0.1em] text-[var(--pv-emerald)] uppercase">
            <ShieldCheck className="h-3.5 w-3.5" />
            No cloud sync
          </span>
        </div>
      </section>

      {/* Bento workspaces: one featured capture tile + compact tool tiles */}
      <section className="space-y-3">
        <SectionHeader title={labels.workspaces} subtitle="Touch-ready station tools" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {visibleActions.map((item, index) => {
            const isFeature = item.key === 'scan';
            const indexLabel = String(index + 1).padStart(2, '0');
            if (isFeature) {
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigate(item.route)}
                  className="ios-press group relative col-span-2 flex min-h-[168px] flex-col justify-between overflow-hidden rounded-[26px] border border-[var(--pv-primary)]/25 bg-[var(--pv-surface)] p-5 text-left transition-colors hover:border-[var(--pv-primary)]/45 sm:min-h-[180px]"
                >
                  <span className="pointer-events-none absolute -top-20 -right-14 h-52 w-52 rounded-full bg-[var(--pv-primary-fill)]/20 blur-3xl" />
                  <span className="relative flex items-start justify-between">
                    <span className={`flex h-12 w-12 items-center justify-center rounded-[15px] ${item.iconBg}`}>
                      {item.icon}
                    </span>
                    <span className="font-mono-tabular flex items-center gap-1.5 text-[10px] tracking-[0.14em] text-[var(--pv-text-muted)] uppercase">
                      {indexLabel}
                      <ArrowUpRight className="h-4 w-4 text-[var(--pv-primary)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </span>
                  <span className="relative block">
                    <span className="pv-display block text-[21px] leading-tight font-bold tracking-[-0.02em] text-[var(--pv-text)]">
                      {item.title}
                    </span>
                    <span className="mt-1.5 block text-[12.5px] leading-snug text-[var(--pv-text-muted)]">
                      {item.subtitle}
                    </span>
                  </span>
                </button>
              );
            }
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.route)}
                className="ios-press pv-card group col-span-1 flex min-h-[128px] flex-col justify-between p-4 text-left transition-colors hover:bg-[var(--pv-surface-variant)]/60 lg:col-span-2"
              >
                <span className="flex items-start justify-between">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-[13px] ${item.iconBg}`}>
                    {item.icon}
                  </span>
                  <span className="font-mono-tabular text-[10px] tracking-[0.14em] text-[var(--pv-text-muted)] uppercase">
                    {indexLabel}
                  </span>
                </span>
                <span className="mt-4 block">
                  <span className="pv-display block text-[15px] leading-tight font-semibold text-[var(--pv-text)]">
                    {item.title}
                  </span>
                  <span className="mt-1 line-clamp-1 block text-[12px] text-[var(--pv-text-muted)]">
                    {item.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent vault documents — ledger list */}
      <section className="space-y-3">
        <SectionHeader
          title={searchQuery.trim() ? `Matches (${searchResults.length})` : labels.recentDocs}
          action={
            <button
              type="button"
              onClick={() => navigate({ name: 'documents' })}
              className="font-mono-tabular min-h-[36px] px-2 text-[10.5px] font-medium tracking-[0.1em] text-[var(--pv-primary)] uppercase"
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
                  className="ios-press min-h-[44px] rounded-[14px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
                >
                  Browse Templates
                </button>
              )
            }
          />
        ) : (
          <div className="pv-card overflow-hidden">
            {visibleDocs.map((doc, index) => (
              <button
                key={doc.docId}
                type="button"
                onClick={() => navigate({ name: 'document_editor', docId: doc.docId })}
                className={`ios-press flex min-h-[66px] w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--pv-surface-variant)]/55 sm:gap-4 sm:px-5 ${
                  index > 0 ? 'border-t border-[var(--pv-separator)]' : ''
                }`}
              >
                <span className="font-mono-tabular w-5 shrink-0 text-[10px] text-[var(--pv-text-muted)]">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
                  <FileText className="h-[17px] w-[17px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="pv-display block truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--pv-text)]">
                    {doc.title}
                  </span>
                  <span className="font-mono-tabular mt-0.5 block truncate text-[10.5px] tracking-[0.02em] text-[var(--pv-text-muted)]">
                    {doc.type} · OCR {doc.ocrStatus} · {formatUtcDisplay(doc.updatedAt)} ·{' '}
                    {doc.originalSha256.slice(0, 8)}…
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--pv-text-muted)] opacity-70" />
              </button>
            ))}
          </div>
        )}
      </section>

      <DisclaimerBanner
        title="Offline Vault Integrity"
        text="Originals stay immutable once stored. SHA-256 hashes and local audit chains verify integrity after ingestion; GPS coordinates reflect device accuracy uncertainty."
      />
    </div>
  );
};

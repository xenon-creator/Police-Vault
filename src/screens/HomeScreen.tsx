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
      icon: <ScanLine className="h-5 w-5" />,
      iconBg: 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]',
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
      iconBg: 'bg-purple-500/20 text-purple-300',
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

  return (
    <div className="space-y-6">
      {/* iOS Large Title + Search Bar */}
      <div className="space-y-3">
        <div>
          <h2 className="text-[28px] leading-tight font-bold tracking-tight text-[var(--pv-text)]">
            {activeRbacUser?.name || settings.officerDisplayName || 'Duty Officer'}
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--pv-text-muted)]">
            {settings.officerStation || 'Station HQ'} · {settings.officerRole.replace(/_/g, ' ')} · English · हिन्दी · मराठी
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

      {/* Figma iOS App Shortcut Grid (max 6 primary actions per §45.1) */}
      <section className="space-y-2.5">
        <SectionHeader title={labels.workspaces} subtitle="Touch-ready station tools" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {quickActions
            .filter((item) => item.visible !== false)
            .map((item) => (
              <button
                key={item.key}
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

      {/* Recent Vault Documents */}
      <section className="space-y-2.5">
        <SectionHeader
          title={searchQuery.trim() ? `Matches (${searchResults.length})` : labels.recentDocs}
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

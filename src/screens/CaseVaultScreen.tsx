import React, { useMemo, useRef, useState } from 'react';
import {
  Clock,
  Download,
  FileCheck2,
  FileText,
  FolderLock,
  FolderOpen,
  Link2,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import type { IntegrityCheckResult } from '../core/storage/vaultFileStore';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import { generateDocxBytes } from '../engines/docxEngine';
import { generateTextPdfBytes } from '../engines/pdfEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  HashChip,
  IosGroupedSection,
  IosSearchBar,
  IosSegmentedControl,
  IosSwitch,
  ModalDialog,
} from '../components/VaultUi';

export const CaseVaultScreen: React.FC = () => {
  const {
    db,
    settings,
    can,
    navigate,
    createCase,
    toggleLegalHold,
    linkDocToCase,
    importEvidence,
    verifyIntegrity,
    postStatus,
  } = useVault();

  const [tab, setTab] = useState<'CASES' | 'EVIDENCE'>('CASES');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateCase, setShowCreateCase] = useState(false);
  const [crNo, setCrNo] = useState('');
  const [station, setStation] = useState(settings.officerStation || 'Cyber Crime PS');
  const [caseType, setCaseType] = useState('Cyber Fraud / Financial');
  const [tags, setTags] = useState('priority');
  const [notes, setNotes] = useState('');
  const [legalHold, setLegalHold] = useState(false);

  const [detailCaseId, setDetailCaseId] = useState<string | null>(null);
  const [linkingCaseId, setLinkingCaseId] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [verifyOutcomes, setVerifyOutcomes] = useState<Record<string, IntegrityCheckResult>>({});
  const [evidenceCaseId, setEvidenceCaseId] = useState<string>(db.cases[0]?.caseId ?? 'NONE');
  const evidenceFileRef = useRef<HTMLInputElement | null>(null);

  const canCreate = can('CREATE');
  const canEdit = can('EDIT');
  const canExport = can('EXPORT');

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return db.cases;
    return db.cases.filter((c) =>
      `${c.crNo} ${c.station} ${c.type} ${c.assignedOfficer} ${c.tags} ${c.notes}`.toLowerCase().includes(q),
    );
  }, [db.cases, searchQuery]);

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crNo.trim() || !canCreate) return;
    await createCase({ crNo, station, type: caseType, tags, legalHold, notes });
    setCrNo('');
    setNotes('');
    setLegalHold(false);
    setShowCreateCase(false);
  };

  const handleVerifyEvidence = async (evId: string, path: string, expectedSha: string) => {
    const res = await verifyIntegrity(evId, path, expectedSha);
    setVerifyOutcomes((prev) => ({ ...prev, [evId]: res }));
    postStatus(res.matches ? `Evidence ${evId} SHA-256 verified intact.` : `Evidence ${evId} integrity mismatch!`);
  };

  const detailCase = detailCaseId ? db.cases.find((c) => c.caseId === detailCaseId) ?? null : null;
  const detailDocs = useMemo(
    () => (detailCase ? db.documents.filter((d) => d.caseId === detailCase.caseId) : []),
    [db.documents, detailCase],
  );
  const detailEvidence = useMemo(
    () => (detailCase ? db.evidenceItems.filter((ev) => ev.caseId === detailCase.caseId) : []),
    [db.evidenceItems, detailCase],
  );
  const detailCaptures = useMemo(
    () => (detailCase ? db.evidenceCaptures.filter((cap) => cap.caseId === detailCase.caseId) : []),
    [db.evidenceCaptures, detailCase],
  );

  const detailTimeline = useMemo(() => {
    if (!detailCase) return [];
    const events: Array<{ ts: number; kind: string; title: string; detail: string }> = [
      {
        ts: detailCase.createdAt,
        kind: 'CASE_CREATED',
        title: `Case ${detailCase.crNo} Registered`,
        detail: `${detailCase.station} · Officer: ${detailCase.assignedOfficer} · Type: ${detailCase.type}`,
      },
      ...detailDocs.map((d) => ({
        ts: d.updatedAt,
        kind: `DOC_${d.type}`,
        title: d.title,
        detail: `SHA-256 ${d.originalSha256.slice(0, 14)}… · OCR ${d.ocrStatus}`,
      })),
      ...detailEvidence.map((ev) => ({
        ts: ev.importedAt,
        kind: `EVIDENCE_${ev.kind}`,
        title: ev.title,
        detail: `Immutable original SHA-256 ${ev.sha256.slice(0, 14)}…`,
      })),
      ...detailCaptures.map((cap) => ({
        ts: cap.capturedAt,
        kind: 'GPS_CAPTURE',
        title: `Scene Photo ${cap.captureId}`,
        detail:
          cap.lat !== null && cap.lon !== null
            ? `${cap.lat.toFixed(5)}, ${cap.lon.toFixed(5)} (±${Math.round(cap.accuracyM ?? 0)}m)`
            : 'Location unavailable at capture',
      })),
    ];
    return events.sort((a, b) => b.ts - a.ts);
  }, [detailCase, detailDocs, detailEvidence, detailCaptures]);

  const exportCaseIndex = async (format: 'PDF' | 'DOCX' | 'CSV') => {
    if (!detailCase || !canExport) {
      postStatus('Export disabled by role or department policy.');
      return;
    }
    const cleanName = detailCase.crNo.replace(/[^a-zA-Z0-9._-]/g, '_');
    const summaryLines = [
      `POLICE VAULT — CASE DOCUMENT & EVIDENCE INDEX`,
      `Case / CR No.: ${detailCase.crNo}`,
      `Station: ${detailCase.station}`,
      `Type: ${detailCase.type} | Status: ${detailCase.status} | Legal Hold: ${detailCase.legalHold ? 'ACTIVE' : 'OFF'}`,
      `Assigned Officer: ${detailCase.assignedOfficer}`,
      `Exported UTC: ${formatUtcDisplay(Date.now())}`,
      '',
      `=== LINKED DOCUMENTS (${detailDocs.length}) ===`,
      ...(detailDocs.length > 0
        ? detailDocs.map(
            (d, i) =>
              `${i + 1}. ${d.title} [${d.type}] | Folder: ${d.folder ?? 'General'} | Updated: ${formatUtcDisplay(d.updatedAt)} | SHA-256: ${d.originalSha256}`,
          )
        : ['No linked documents.']),
      '',
      `=== IMMUTABLE EVIDENCE ITEMS (${detailEvidence.length}) ===`,
      ...(detailEvidence.length > 0
        ? detailEvidence.map(
            (ev, i) =>
              `${i + 1}. ${ev.title} [${ev.kind}] | Imported: ${formatUtcDisplay(ev.importedAt)} | SHA-256: ${ev.sha256}`,
          )
        : ['No linked evidence items.']),
      '',
      `=== GPS SCENE CAPTURES (${detailCaptures.length}) ===`,
      ...(detailCaptures.length > 0
        ? detailCaptures.map(
            (cap, i) =>
              `${i + 1}. ${cap.captureId} | GPS: ${cap.lat ?? 'N/A'}, ${cap.lon ?? 'N/A'} (±${cap.accuracyM ?? '?'}m) | SHA-256: ${cap.originalSha256}`,
          )
        : ['No linked GPS captures.']),
    ];

    if (format === 'PDF') {
      const bytes = generateTextPdfBytes(`Case Index ${detailCase.crNo}`, summaryLines);
      triggerBrowserDownload(bytes, `${cleanName}_case_index.pdf`, 'application/pdf');
    } else if (format === 'DOCX') {
      const bytes = await generateDocxBytes({
        title: `Case Index ${detailCase.crNo}`,
        paragraphs: summaryLines.map((text, idx) => ({ text, isHeading: idx === 0 })),
      });
      triggerBrowserDownload(
        bytes,
        `${cleanName}_case_index.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
    } else {
      const rows = [
        'record_kind,id_or_title,type,timestamp_utc,sha256',
        ...detailDocs.map((d) => `"DOCUMENT","${d.title.replace(/"/g, '""')}","${d.type}","${formatUtcDisplay(d.updatedAt)}","${d.originalSha256}"`),
        ...detailEvidence.map((ev) => `"EVIDENCE","${ev.title.replace(/"/g, '""')}","${ev.kind}","${formatUtcDisplay(ev.importedAt)}","${ev.sha256}"`),
        ...detailCaptures.map((cap) => `"GPS_CAPTURE","${cap.captureId}","CAMERA","${formatUtcDisplay(cap.capturedAt)}","${cap.originalSha256}"`),
      ];
      triggerBrowserDownload(new TextEncoder().encode(`\uFEFF${rows.join('\n')}`), `${cleanName}_case_index.csv`, 'text/csv');
    }
    postStatus(`Exported ${cleanName} Case Index (${format}).`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IosSegmentedControl
          options={[
            { value: 'CASES', label: `Cases (${db.cases.length})` },
            { value: 'EVIDENCE', label: `Evidence (${db.evidenceItems.length})` },
          ]}
          value={tab}
          onChange={setTab}
          ariaLabel="Case Vault sections"
        />

        {tab === 'CASES' ? (
          <button
            type="button"
            disabled={!canCreate}
            onClick={() => setShowCreateCase(true)}
            className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)] disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
            <span>New Case</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={!canCreate}
              onClick={() => evidenceFileRef.current?.click()}
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)] disabled:opacity-40"
            >
              <Upload className="h-4 w-4" />
              <span>Import Evidence</span>
            </button>
            <input
              ref={evidenceFileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void importEvidence(file, evidenceCaseId === 'NONE' ? null : evidenceCaseId);
                }
                e.target.value = '';
              }}
            />
          </>
        )}
      </div>

      {tab === 'CASES' ? (
        <div className="space-y-3">
          <IosSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search CR number, station, tags, or notes…"
          />

          {filteredCases.length === 0 ? (
            <EmptyVaultState
              icon={<FolderLock className="h-5 w-5" />}
              title={searchQuery.trim() ? 'No matching cases found' : 'No case files logged'}
              description="Create a Crime Register (CR) case record to group documents, enforce legal holds, and track evidence."
              action={
                !searchQuery.trim() && canCreate && (
                  <button
                    type="button"
                    onClick={() => setShowCreateCase(true)}
                    className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
                  >
                    Create First Case
                  </button>
                )
              }
            />
          ) : (
            <IosGroupedSection header="Active Case Records">
              {filteredCases.map((c) => {
                const linkedDocs = db.documents.filter((d) => d.caseId === c.caseId);
                const linkedEv = db.evidenceItems.filter((ev) => ev.caseId === c.caseId);
                const linkedCaps = db.evidenceCaptures.filter((cap) => cap.caseId === c.caseId);
                return (
                  <div key={c.caseId} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-[15px] font-bold text-[var(--pv-text)]">
                            {c.crNo}
                          </span>
                          <span className="text-xs text-[var(--pv-primary)]">· {c.type}</span>
                          {c.legalHold && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pv-crimson)]">
                              <Lock className="h-3 w-3" /> Legal Hold
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--pv-text-muted)]">
                          {c.station} · {c.assignedOfficer} · {linkedDocs.length} doc(s) · {linkedEv.length} evidence ·{' '}
                          {linkedCaps.length} photo(s) · {formatUtcDisplay(c.createdAt)}
                        </div>
                        {c.notes && (
                          <p className="mt-1.5 text-xs text-[var(--pv-text-secondary)]">{c.notes}</p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailCaseId(c.caseId)}
                          className="ios-press inline-flex min-h-[38px] items-center gap-1 rounded-[10px] bg-[var(--pv-primary-container)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>Workspace & Index</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => {
                            setLinkingCaseId(c.caseId);
                            setSelectedDocId(db.documents[0]?.docId ?? '');
                          }}
                          className="ios-press inline-flex min-h-[38px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>Link Doc</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => void toggleLegalHold(c.caseId)}
                          className={`ios-press inline-flex min-h-[38px] items-center gap-1 rounded-[10px] px-3 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-40 ${
                            c.legalHold
                              ? 'bg-[var(--pv-crimson)]/18 text-[var(--pv-crimson)]'
                              : 'bg-[var(--pv-fill)] text-[var(--pv-text-secondary)]'
                          }`}
                        >
                          {c.legalHold ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                          <span>{c.legalHold ? 'Release Hold' : 'Legal Hold'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </IosGroupedSection>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <IosGroupedSection header="Link Incoming Evidence to Case">
            <div className="px-4 py-3 text-xs">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                Case / CR reference for files imported with the button above
              </label>
              <select
                value={evidenceCaseId}
                onChange={(e) => setEvidenceCaseId(e.target.value)}
                aria-label="Evidence case link"
                className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)]"
              >
                <option value="NONE">Unassigned evidence (no case)</option>
                {db.cases.map((c) => (
                  <option key={c.caseId} value={c.caseId}>
                    {c.crNo} — {c.station}
                  </option>
                ))}
              </select>
            </div>
          </IosGroupedSection>
          <DisclaimerBanner
            tone="warning"
            title="Rule R7 Evidence Integrity Notice"
            text="Imported evidence is encrypted immutably into originals/ with SHA-256 verification. Hashes prove post-ingestion integrity only."
          />

          {db.evidenceItems.length === 0 ? (
            <EmptyVaultState
              icon={<FileCheck2 className="h-5 w-5" />}
              title="No immutable evidence stored"
              description="Import photos, audio, video, or raw exports to encrypt and hash them."
            />
          ) : (
            <IosGroupedSection header="Immutable Evidence Originals">
              {db.evidenceItems.map((ev) => {
                const check = verifyOutcomes[ev.evidenceId];
                return (
                  <div key={ev.evidenceId} className="space-y-2 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-semibold text-[var(--pv-text)]">
                          {ev.title}
                        </div>
                        <div className="font-mono-tabular mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--pv-text-muted)]">
                          <span className="text-[var(--pv-primary)]">{ev.kind}</span>
                          <span>·</span>
                          <span>{formatUtcDisplay(ev.importedAt)}</span>
                          <span>·</span>
                          <HashChip sha256={ev.sha256} />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleVerifyEvidence(ev.evidenceId, ev.originalPath, ev.sha256)}
                        className="ios-press inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-emerald)]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Verify</span>
                      </button>
                    </div>

                    {check && (
                      <div
                        className={`flex items-center gap-2 rounded-[10px] px-3 py-2 text-[11px] ${
                          check.matches
                            ? 'bg-[var(--pv-emerald)]/12 text-[var(--pv-emerald)]'
                            : 'bg-[var(--pv-crimson)]/12 text-[var(--pv-crimson)]'
                        }`}
                      >
                        {check.matches ? (
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{check.message}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </IosGroupedSection>
          )}
        </div>
      )}

      {/* Case Detail, Timeline & Index Export Modal */}
      <ModalDialog
        open={Boolean(detailCase)}
        onClose={() => setDetailCaseId(null)}
        title={detailCase ? `Case Workspace · ${detailCase.crNo}` : 'Case Workspace'}
        subtitle={detailCase ? `${detailCase.station} · ${detailCase.type}` : ''}
        maxWidthClass="max-w-2xl"
      >
        {detailCase && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[var(--pv-bg)] p-3">
              <div>
                <div className="font-semibold text-[var(--pv-text)]">Export Case Document Index</div>
                <div className="text-[11px] text-[var(--pv-text-muted)]">
                  Manifest of linked documents, SHA-256 hashes, evidence items & captures
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={() => void exportCaseIndex('PDF')}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] bg-[var(--pv-primary-fill)] px-3 py-1 font-semibold text-[var(--pv-on-primary)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={() => void exportCaseIndex('DOCX')}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-3 py-1 font-semibold text-[var(--pv-text)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>DOCX</span>
                </button>
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={() => void exportCaseIndex('CSV')}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-3 py-1 font-semibold text-[var(--pv-text)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <IosGroupedSection header={`Linked Documents (${detailDocs.length})`}>
              {detailDocs.length === 0 ? (
                <div className="p-3 text-[var(--pv-text-muted)]">No documents linked yet. Use "Link Doc" on the case row.</div>
              ) : (
                detailDocs.map((d) => (
                  <button
                    key={d.docId}
                    type="button"
                    onClick={() => {
                      setDetailCaseId(null);
                      navigate({ name: 'document_editor', docId: d.docId });
                    }}
                    className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-[var(--pv-surface-variant)]/40"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--pv-primary)]" />
                      <span className="truncate font-semibold text-[var(--pv-text)]">{d.title}</span>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[10px] text-[var(--pv-text-muted)]">
                      {d.type} · {d.originalSha256.slice(0, 8)}…
                    </span>
                  </button>
                ))
              )}
            </IosGroupedSection>

            <IosGroupedSection header={`Chronological Case Timeline (${detailTimeline.length})`}>
              {detailTimeline.map((ev, i) => (
                <div key={i} className="flex items-start gap-2.5 px-4 py-2.5">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--pv-primary)]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--pv-text)]">{ev.title}</span>
                      <span className="font-mono-tabular text-[10px] text-[var(--pv-text-muted)]">
                        {formatUtcDisplay(ev.ts)}
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[var(--pv-text-secondary)]">
                      {ev.kind} · {ev.detail}
                    </div>
                  </div>
                </div>
              ))}
            </IosGroupedSection>
          </div>
        )}
      </ModalDialog>

      {/* Create Case Sheet */}
      <ModalDialog
        open={showCreateCase}
        onClose={() => setShowCreateCase(false)}
        title="New Case Record"
        subtitle="Logs CR metadata and records an audit chain entry"
      >
        <form onSubmit={handleCreateCase} className="space-y-4">
          <IosGroupedSection>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                CR / Case Reference No.
              </label>
              <input
                type="text"
                required
                value={crNo}
                onChange={(e) => setCrNo(e.target.value)}
                placeholder="CR-2026-104"
                className="font-mono-tabular mt-0.5 w-full bg-transparent text-sm text-[var(--pv-text)] outline-none"
              />
            </div>
            <div className="grid grid-cols-2 divide-x divide-[var(--pv-border)]">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Station</label>
                <input
                  type="text"
                  required
                  value={station}
                  onChange={(e) => setStation(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Case Type</label>
                <input
                  type="text"
                  required
                  value={caseType}
                  onChange={(e) => setCaseType(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
            </div>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Tags</label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
            <IosSwitch
              checked={legalHold}
              onChange={setLegalHold}
              label="Legal Hold Flag"
              description="Blocks routine deletion across all linked documents & evidence"
            />
          </IosGroupedSection>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateCase(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              Create Case
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Link Document Sheet */}
      <ModalDialog
        open={Boolean(linkingCaseId)}
        onClose={() => setLinkingCaseId(null)}
        title="Link Document to Case"
        subtitle="Confirm association in audit log"
      >
        {db.documents.length === 0 ? (
          <DisclaimerBanner text="No vault documents available to link yet." />
        ) : (
          <div className="space-y-4">
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="min-h-[44px] w-full rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 py-2 text-xs text-[var(--pv-text)]"
            >
              {db.documents.map((d) => (
                <option key={d.docId} value={d.docId}>
                  {d.title} ({d.type})
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkingCaseId(null)}
                className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedDocId}
                onClick={() => {
                  if (linkingCaseId && selectedDocId) {
                    void linkDocToCase(selectedDocId, linkingCaseId);
                    setLinkingCaseId(null);
                  }
                }}
                className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                Confirm Link
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};

import React, { useRef, useState } from 'react';
import {
  FileCheck2,
  FolderLock,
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
import {
  DisclaimerBanner,
  EmptyVaultState,
  HashChip,
  IosGroupedSection,
  IosSegmentedControl,
  IosSwitch,
  ModalDialog,
} from '../components/VaultUi';

export const CaseVaultScreen: React.FC = () => {
  const {
    db,
    settings,
    createCase,
    toggleLegalHold,
    linkDocToCase,
    importEvidence,
    verifyIntegrity,
    postStatus,
  } = useVault();

  const [tab, setTab] = useState<'CASES' | 'EVIDENCE'>('CASES');
  const [showCreateCase, setShowCreateCase] = useState(false);
  const [crNo, setCrNo] = useState('');
  const [station, setStation] = useState(settings.officerStation || 'Cyber Crime PS');
  const [caseType, setCaseType] = useState('Cyber Fraud / Financial');
  const [tags, setTags] = useState('priority');
  const [notes, setNotes] = useState('');
  const [legalHold, setLegalHold] = useState(false);

  const [linkingCaseId, setLinkingCaseId] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [verifyOutcomes, setVerifyOutcomes] = useState<Record<string, IntegrityCheckResult>>({});
  const evidenceFileRef = useRef<HTMLInputElement | null>(null);

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crNo.trim()) return;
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
            onClick={() => setShowCreateCase(true)}
            className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F]"
          >
            <Plus className="h-4 w-4" />
            <span>New Case</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => evidenceFileRef.current?.click()}
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F]"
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
                if (file) void importEvidence(file, db.cases[0]?.caseId ?? null);
                e.target.value = '';
              }}
            />
          </>
        )}
      </div>

      {tab === 'CASES' ? (
        db.cases.length === 0 ? (
          <EmptyVaultState
            icon={<FolderLock className="h-5 w-5" />}
            title="No case files logged"
            description="Create a Crime Register (CR) case record to group documents, enforce legal holds, and track evidence."
            action={
              <button
                type="button"
                onClick={() => setShowCreateCase(true)}
                className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
              >
                Create First Case
              </button>
            }
          />
        ) : (
          <IosGroupedSection header="Active Case Records">
            {db.cases.map((c) => {
              const linkedDocs = db.documents.filter((d) => d.caseId === c.caseId);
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
                        {c.station} · {c.assignedOfficer} · {linkedDocs.length} doc(s) ·{' '}
                        {formatUtcDisplay(c.createdAt)}
                      </div>
                      {c.notes && (
                        <p className="mt-1.5 text-xs text-[var(--pv-text-secondary)]">{c.notes}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setLinkingCaseId(c.caseId);
                          setSelectedDocId(db.documents[0]?.docId ?? '');
                        }}
                        className="ios-press inline-flex min-h-[38px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        <span>Link Doc</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleLegalHold(c.caseId)}
                        className={`ios-press inline-flex min-h-[38px] items-center gap-1 rounded-[10px] px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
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
        )
      ) : (
        <div className="space-y-4">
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
              description="Mark this case for strict retention lock"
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
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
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
                className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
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

import React, { useState } from 'react';
import { CheckCircle2, Download, Globe, Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { OsintResearchEntity, OsintTargetType } from '../core/types';
import { formatUtcDisplay, newId } from '../core/timeAndId';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import { analyzeUrlDomainIp } from '../engines/forensicAnalyzersEngine';
import { generateDocxBytes } from '../engines/docxEngine';
import { generateTextPdfBytes } from '../engines/pdfEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  IosGroupedSection,
  ModalDialog,
  SectionHeader,
} from '../components/VaultUi';

export const OsintWorkspaceScreen: React.FC = () => {
  const { db, settings, can, saveOsintResearch, postStatus } = useVault();

  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [caseId, setCaseId] = useState(db.cases[0]?.caseId ?? '');
  const [authRef, setAuthRef] = useState('');
  const [purpose, setPurpose] = useState('');
  const [targetType, setTargetType] = useState<OsintTargetType>('DOMAIN_URL');
  const [targetValue, setTargetValue] = useState('');
  const [analystNotes, setAnalystNotes] = useState('');

  const hasOsintAccess = can('OSINT_MODULE');
  const canExport = can('EXPORT');

  const handleSaveResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasOsintAccess) {
      postStatus('OSINT workspace requires explicit OSINT_MODULE permission.');
      return;
    }
    const structural =
      targetType === 'DOMAIN_URL' || targetType === 'IP'
        ? analyzeUrlDomainIp(targetValue)
        : null;

    const entity: OsintResearchEntity = {
      researchId: newId('osint'),
      caseId: caseId || null,
      title: title.trim(),
      purpose: purpose.trim(),
      scope: 'Authorized Case Investigation Only',
      authorizationRef: authRef.trim(),
      targetType,
      targetValue: targetValue.trim(),
      observationsJson: JSON.stringify(
        structural ?? {
          input: targetValue.trim(),
          kind: targetType,
          notes: [
            'External provider API lookup unavailable in offline client mode (no hardcoded client API keys per Blueprint §47.2).',
          ],
        },
      ),
      analystNotes: analystNotes.trim(),
      verifiedByAnalyst: false,
      createdBy: settings.officerDisplayName || 'Duty Officer',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveOsintResearch(entity);
    setTitle('');
    setAuthRef('');
    setPurpose('');
    setTargetValue('');
    setAnalystNotes('');
    setShowModal(false);
  };

  const handleToggleVerified = async (item: OsintResearchEntity) => {
    if (!hasOsintAccess) return;
    await saveOsintResearch({
      ...item,
      verifiedByAnalyst: !item.verifiedByAnalyst,
      updatedAt: Date.now(),
    });
  };

  const exportOsintBrief = async (item: OsintResearchEntity, asPdf: boolean) => {
    if (!canExport) {
      postStatus('Export disabled by role or department policy.');
      return;
    }
    if (!item.verifiedByAnalyst) {
      postStatus('Blueprint §47.3: Analyst must verify findings before exporting to official case report.');
      return;
    }
    const linkedCase = item.caseId ? db.cases.find((c) => c.caseId === item.caseId) : null;
    const lines = [
      'POLICE VAULT — CASE-LINKED OSINT RESEARCH BRIEF',
      `Research ID: ${item.researchId}`,
      `Title: ${item.title}`,
      `Case Reference: ${linkedCase ? `${linkedCase.crNo} (${linkedCase.station})` : 'Unassigned'}`,
      `Authorization Ref: ${item.authorizationRef}`,
      `Lawful Purpose: ${item.purpose}`,
      `Target (${item.targetType}): ${item.targetValue}`,
      `Analyst Verification: CONFIRMED (${item.createdBy})`,
      `Updated UTC: ${formatUtcDisplay(item.updatedAt)}`,
      '',
      '=== STRUCTURAL & OBSERVED DATA ===',
      item.observationsJson,
      '',
      '=== ANALYST NOTES ===',
      item.analystNotes || 'None.',
      '',
      'GUARDRAIL NOTICE: Observations require independent legal/provider corroboration. No guilt score or automated identity attribution.',
    ];
    const clean = item.title.replace(/[^a-zA-Z0-9._-]/g, '_') || 'osint_brief';
    if (asPdf) {
      triggerBrowserDownload(generateTextPdfBytes(item.title, lines), `${clean}_osint.pdf`, 'application/pdf');
    } else {
      const bytes = await generateDocxBytes({
        title: item.title,
        paragraphs: lines.map((text, idx) => ({ text, isHeading: idx === 0 })),
      });
      triggerBrowserDownload(
        bytes,
        `${clean}_osint.docx`,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
    }
    postStatus(`Exported verified OSINT brief (${asPdf ? 'PDF' : 'DOCX'}).`);
  };

  return (
    <div className="space-y-4">
      <DisclaimerBanner
        tone="warning"
        title="OSINT API Boundary & Guardrails (§47)"
        text="External live OSINT provider API keys are never stored in client code. Live external lookups require a server-side authenticated gateway; offline workspace records structural parsing, case authorization, and analyst verification."
      />

      {!hasOsintAccess ? (
        <DisclaimerBanner
          tone="danger"
          title="Permission Required (OSINT_MODULE)"
          text="Your active RBAC role does not include explicit OSINT_MODULE permission. Request delegation via RBAC Admin Console."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionHeader
              title={`Case-Linked OSINT Workspace (${db.osintResearch.length})`}
              subtitle="Requires Case Reference, Authorization Ref & Analyst Verification"
            />
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              <Plus className="h-4 w-4" />
              <span>New OSINT Log</span>
            </button>
          </div>

          {db.osintResearch.length === 0 ? (
            <EmptyVaultState
              icon={<Globe className="h-5 w-5" />}
              title="No OSINT research workspaces recorded"
              description="Log a case-authorized Domain, URL, IP, or identifier check with offline structural parsing and verification."
            />
          ) : (
            <IosGroupedSection>
              {db.osintResearch.map((item) => {
                const linkedCase = item.caseId ? db.cases.find((c) => c.caseId === item.caseId) : null;
                return (
                  <div key={item.researchId} className="space-y-2.5 p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-semibold text-[var(--pv-text)]">{item.title}</span>
                          <span className="font-mono-tabular text-[11px] text-[var(--pv-primary)]">
                            · {item.targetType}
                          </span>
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--pv-text-muted)]">
                          Case: {linkedCase ? linkedCase.crNo : 'Unassigned'} · Auth: {item.authorizationRef} ·{' '}
                          {formatUtcDisplay(item.updatedAt)}
                        </div>
                        <div className="font-mono-tabular mt-1 break-all text-[11px] text-[var(--pv-text-secondary)]">
                          Target: {item.targetValue}
                        </div>
                        {item.analystNotes && (
                          <p className="mt-1 text-[var(--pv-text-secondary)]">{item.analystNotes}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleVerified(item)}
                          className={`ios-press inline-flex min-h-[36px] items-center gap-1 rounded-[10px] px-3 py-1 text-xs font-semibold ${
                            item.verifiedByAnalyst
                              ? 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]'
                              : 'bg-[var(--pv-amber)]/18 text-[var(--pv-amber)]'
                          }`}
                        >
                          {item.verifiedByAnalyst ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <ShieldAlert className="h-3.5 w-3.5" />
                          )}
                          <span>{item.verifiedByAnalyst ? 'Analyst Verified' : 'Mark Verified'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canExport}
                          onClick={() => void exportOsintBrief(item, true)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-2.5 py-1 text-xs font-semibold text-[var(--pv-text)] disabled:opacity-40"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canExport}
                          onClick={() => void exportOsintBrief(item, false)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-2.5 py-1 text-xs font-semibold text-[var(--pv-text)] disabled:opacity-40"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>DOCX</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </IosGroupedSection>
          )}
        </>
      )}

      <ModalDialog
        open={showModal}
        onClose={() => setShowModal(false)}
        title="New Case-Linked OSINT Workspace"
        subtitle="Lawful authority & purpose required before recording target"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveResearch} className="space-y-4">
          <IosGroupedSection>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] text-[var(--pv-text-muted)]">Research Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Phishing Domain Infrastructure Check"
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
            <div className="grid grid-cols-2 divide-x divide-[var(--pv-border)]">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Linked Case</label>
                <select
                  value={caseId}
                  onChange={(e) => setCaseId(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                >
                  <option value="">Unassigned</option>
                  {db.cases.map((c) => (
                    <option key={c.caseId} value={c.caseId}>{c.crNo}</option>
                  ))}
                </select>
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Authorization Ref</label>
                <input
                  type="text"
                  required
                  value={authRef}
                  onChange={(e) => setAuthRef(e.target.value)}
                  placeholder="ACP/CYBER/2026/114"
                  className="font-mono-tabular mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
            </div>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] text-[var(--pv-text-muted)]">Lawful Purpose</label>
              <input
                type="text"
                required
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Trace phishing URL domain syntax & ASN metadata lead"
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
            <div className="grid grid-cols-2 divide-x divide-[var(--pv-border)]">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Target Kind</label>
                <select
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value as OsintTargetType)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                >
                  <option value="DOMAIN_URL">Domain / URL</option>
                  <option value="IP">IPv4 / IPv6 Address</option>
                  <option value="EMAIL_USER">Email / Username</option>
                  <option value="PHONE_ID">Phone / Identifier</option>
                  <option value="PUBLIC_NOTE">Public Source Note</option>
                </select>
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Target Indicator</label>
                <input
                  type="text"
                  required
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  placeholder="https://example.org/..."
                  className="font-mono-tabular mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
            </div>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] text-[var(--pv-text-muted)]">Analyst Notes & Verification Context</label>
              <textarea
                rows={2}
                value={analystNotes}
                onChange={(e) => setAnalystNotes(e.target.value)}
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
          </IosGroupedSection>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="min-h-[42px] rounded-[10px] bg-[var(--pv-fill)] px-4 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-[10px] bg-[var(--pv-primary-fill)] px-4 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
              Save Authorized Log
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  EyeOff,
  FileText,
  GitCompare,
  Languages,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import { readVaultBlobBytes, type IntegrityCheckResult } from '../core/storage/vaultFileStore';
import { readDocxBytes } from '../engines/docxEngine';
import { krutiDevToUnicode, unicodeToKrutiDev } from '../engines/krutidevEngine';
import {
  checkDocumentPreflight,
  computeLineDiff,
  type PreflightFinding,
} from '../engines/builtInTemplates';
import type { WordConfidence } from '../engines/ocrAndSpeechEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  HashChip,
  IosGroupedSection,
  IosListRow,
  IosSegmentedControl,
  ModalDialog,
  SectionHeader,
} from '../components/VaultUi';

const DOC_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'SCAN', label: 'Scan' },
  { value: 'DOCX', label: 'DOCX' },
  { value: 'PDF', label: 'PDF' },
  { value: 'TEMPLATE_OUT', label: 'Templates' },
] as const;

type DocFilterValue = (typeof DOC_FILTER_OPTIONS)[number]['value'];

export const DocumentsScreen: React.FC = () => {
  const { db, navigate, saveDocumentText } = useVault();
  const [filter, setFilter] = useState<DocFilterValue>('ALL');
  const [creating, setCreating] = useState(false);

  const docs = useMemo(() => {
    if (filter === 'ALL') return db.documents;
    return db.documents.filter((d) => d.type === filter);
  }, [db.documents, filter]);

  const handleNewDraft = async () => {
    setCreating(true);
    try {
      const created = await saveDocumentText({
        existingDocId: null,
        title: `Draft Note ${new Date().toISOString().slice(0, 10)}`,
        text: 'DRAFT NOTE\n\nEnter case observations, Hindi/Marathi Devanagari text, or statement draft below.\n',
        type: 'DOCX',
        tags: 'draft',
      });
      navigate({ name: 'document_editor', docId: created.docId });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-full overflow-x-auto pb-1">
          <IosSegmentedControl
            options={[...DOC_FILTER_OPTIONS]}
            value={filter}
            onChange={setFilter}
            ariaLabel="Filter documents by type"
          />
        </div>

        <button
          type="button"
          onClick={() => void handleNewDraft()}
          disabled={creating}
          className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F] disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span>{creating ? 'Creating…' : 'New Draft'}</span>
        </button>
      </div>

      {docs.length === 0 ? (
        <EmptyVaultState
          icon={<FileText className="h-5 w-5" />}
          title="No documents in this view"
          description="Create a new DOCX draft, generate one from built-in templates, or run Scan & OCR."
          action={
            <button
              type="button"
              onClick={() => void handleNewDraft()}
              className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              Create New Draft
            </button>
          }
        />
      ) : (
        <IosGroupedSection header={`${docs.length} Encrypted Document(s)`}>
          {docs.map((doc) => {
            const verCount = db.documentVersions.filter((v) => v.docId === doc.docId).length;
            return (
              <IosListRow
                key={doc.docId}
                onClick={() => navigate({ name: 'document_editor', docId: doc.docId })}
                icon={<FileText className="h-4 w-4" />}
                iconBgClass="bg-[var(--pv-primary-container)] text-[var(--pv-primary)]"
                title={doc.title}
                subtitle={
                  <span className="font-mono-tabular">
                    {doc.type} · {verCount} rev · OCR {doc.ocrStatus} · {formatUtcDisplay(doc.updatedAt)} ·{' '}
                    {doc.originalSha256.slice(0, 8)}…
                  </span>
                }
              />
            );
          })}
        </IosGroupedSection>
      )}
    </div>
  );
};

export const DocumentEditorScreen: React.FC<{ docId: string | null }> = ({ docId }) => {
  const {
    db,
    saveDocumentText,
    saveDocOcrCorrection,
    exportDoc,
    exportRedactedDocPdf,
    verifyIntegrity,
    postStatus,
  } = useVault();

  const doc = docId ? db.documents.find((d) => d.docId === docId) : db.documents[0];
  const versions = useMemo(
    () =>
      doc
        ? db.documentVersions
            .filter((v) => v.docId === doc.docId)
            .sort((a, b) => b.createdAt - a.createdAt)
        : [],
    [db.documentVersions, doc],
  );
  const ocrResults = useMemo(
    () =>
      doc
        ? db.ocrResults
            .filter((o) => o.docId === doc.docId)
            .sort((a, b) => a.pageNo - b.pageNo)
        : [],
    [db.ocrResults, doc],
  );

  const [title, setTitle] = useState(doc?.title ?? '');
  const [bodyText, setBodyText] = useState('');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [showKruti, setShowKruti] = useState(false);
  const [krutiDirection, setKrutiDirection] = useState<'U2K' | 'K2U'>('U2K');
  const [showPreflight, setShowPreflight] = useState(false);
  const [preflightFindings, setPreflightFindings] = useState<PreflightFinding[]>([]);
  const [showDiff, setShowDiff] = useState(false);
  const [diffV1, setDiffV1] = useState<string>('');
  const [diffV2, setDiffV2] = useState<string>('');
  const [diffText1, setDiffText1] = useState('');
  const [diffText2, setDiffText2] = useState('');
  const [showRedact, setShowRedact] = useState(false);
  const [redactTop, setRedactTop] = useState(0.18);
  const [redactBottom, setRedactBottom] = useState(0.3);
  const [integrityResult, setIntegrityResult] = useState<IntegrityCheckResult | null>(null);

  useEffect(() => {
    if (!doc) return;
    setTitle(doc.title);
    let cancelled = false;
    void (async () => {
      let loaded = '';
      const latestDocx = versions.find((v) => v.filePath.includes('.docx'));
      if (latestDocx) {
        try {
          const bytes = await readVaultBlobBytes(latestDocx.filePath);
          const model = await readDocxBytes(bytes, doc.title);
          loaded = model.paragraphs.map((p) => p.text).join('\n');
        } catch {
          loaded = latestDocx.textSnapshot || '';
        }
      }
      if (!loaded && ocrResults.length > 0) {
        loaded = ocrResults.map((o) => o.correctedText || o.rawText).join('\n\n--- Page Break ---\n\n');
      }
      if (!loaded) {
        loaded = versions[0]?.textSnapshot || doc.searchableText || '';
      }
      if (!cancelled) {
        setBodyText(loaded);
        setUndoStack([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, versions, ocrResults]);

  const loadVersionText = async (versionId: string): Promise<string> => {
    const v = versions.find((item) => item.versionId === versionId);
    if (!v) return '';
    if (v.filePath.includes('.docx')) {
      try {
        const bytes = await readVaultBlobBytes(v.filePath);
        const model = await readDocxBytes(bytes, doc?.title ?? 'Document');
        const txt = model.paragraphs.map((p) => p.text).join('\n');
        if (txt.trim()) return txt;
      } catch {
        // fallback to snapshot
      }
    }
    return v.textSnapshot || ocrResults.map((o) => o.correctedText || o.rawText).join('\n');
  };

  useEffect(() => {
    if (!showDiff || versions.length < 2) return;
    const idA = diffV1 || versions[1].versionId;
    const idB = diffV2 || versions[0].versionId;
    void (async () => {
      const [t1, t2] = await Promise.all([loadVersionText(idA), loadVersionText(idB)]);
      setDiffText1(t1);
      setDiffText2(t2);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDiff, diffV1, diffV2]);

  const krutiReport = useMemo(
    () => (krutiDirection === 'U2K' ? unicodeToKrutiDev(bodyText) : krutiDevToUnicode(bodyText)),
    [bodyText, krutiDirection],
  );

  const lowConfWords = useMemo(() => {
    const items: Array<{ pageNo: number; words: WordConfidence[] }> = [];
    for (const ocr of ocrResults) {
      try {
        const parsed = JSON.parse(ocr.wordConfidenceJson) as WordConfidence[];
        const low = parsed.filter((w) => w.confidence >= 0 && w.confidence < 0.75);
        if (low.length > 0) items.push({ pageNo: ocr.pageNo, words: low });
      } catch {
        // ignore
      }
    }
    return items;
  }, [ocrResults]);

  const diffLines = useMemo(() => computeLineDiff(diffText1, diffText2), [diffText1, diffText2]);

  if (!doc) {
    return (
      <DisclaimerBanner
        tone="danger"
        text="Requested document was not found in the vault database."
      />
    );
  }

  const handleTextChange = (next: string) => {
    setUndoStack((prev) => [...prev.slice(-14), bodyText]);
    setBodyText(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setBodyText(prev);
  };

  const handleSaveVersion = async () => {
    setSaving(true);
    try {
      if (doc.type === 'SCAN' && ocrResults.length === 1) {
        await saveDocOcrCorrection(doc.docId, ocrResults[0].pageNo, bodyText);
      } else {
        await saveDocumentText({
          existingDocId: doc.docId,
          title: title.trim() || doc.title,
          text: bodyText,
          type: doc.type === 'TEMPLATE_OUT' ? 'TEMPLATE_OUT' : doc.type === 'SCAN' ? 'SCAN' : 'DOCX',
          caseId: doc.caseId,
          tags: doc.tags,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyHash = async (versionPath?: string, expectedSha?: string) => {
    const latest = versions[0];
    const targetPath = versionPath ?? latest?.filePath ?? doc.originalPath;
    const targetSha = expectedSha ?? latest?.sha256 ?? doc.originalSha256;
    const res = await verifyIntegrity(doc.docId, targetPath, targetSha);
    setIntegrityResult(res);
    postStatus(
      res.matches
        ? `Integrity verified (${res.actualSha256.slice(0, 12)}…)`
        : `Integrity mismatch on ${targetPath}`,
    );
  };

  return (
    <div className="space-y-5">
      <IosGroupedSection>
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
              Document Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-0.5 w-full bg-transparent text-[15px] font-semibold text-[var(--pv-text)] outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[var(--pv-text)] disabled:opacity-35"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
        </div>

        <div className="font-mono-tabular flex flex-wrap items-center gap-x-2.5 gap-y-1 px-4 py-2.5 text-[11px] text-[var(--pv-text-muted)]">
          <span className="text-[var(--pv-primary)]">{doc.type}</span>
          <span>·</span>
          <span>{versions.length} version(s)</span>
          <span>·</span>
          <span>{formatUtcDisplay(doc.updatedAt)}</span>
          <span>·</span>
          <HashChip sha256={doc.originalSha256} label="Original" />
        </div>
      </IosGroupedSection>

      {/* Scrollable Horizontal Action Ribbon */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setShowKruti(true)}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
        >
          <Languages className="h-3.5 w-3.5 text-[var(--pv-primary)]" />
          <span>Kruti Dev</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPreflightFindings(checkDocumentPreflight(title, bodyText));
            setShowPreflight(true);
          }}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-[var(--pv-amber)]" />
          <span>Quality Check</span>
        </button>

        {versions.length >= 2 && (
          <button
            type="button"
            onClick={() => {
              setDiffV1(versions[1].versionId);
              setDiffV2(versions[0].versionId);
              setShowDiff(true);
            }}
            className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
          >
            <GitCompare className="h-3.5 w-3.5 text-[var(--pv-blue)]" />
            <span>Compare</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleVerifyHash()}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--pv-emerald)]" />
          <span>Verify Hash</span>
        </button>

        <button
          type="button"
          onClick={() => setShowRedact(true)}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
        >
          <EyeOff className="h-3.5 w-3.5 text-[var(--pv-crimson)]" />
          <span>Redact PDF</span>
        </button>
      </div>

      {integrityResult && (
        <DisclaimerBanner
          tone={integrityResult.matches ? 'success' : 'danger'}
          title={integrityResult.matches ? 'Cryptographic Integrity Verified' : 'Integrity Verification Failed'}
          text={integrityResult.message}
        />
      )}

      {ocrResults.length > 0 && (
        <IosGroupedSection header="Immutable Raw OCR Inspection">
          {lowConfWords.length > 0 && (
            <div className="bg-[var(--pv-amber)]/10 px-4 py-3 text-xs">
              <div className="font-semibold text-[var(--pv-amber)]">
                Low-Confidence Tokens (&lt; 75% OCR)
              </div>
              <div className="mt-1 space-y-1 text-[var(--pv-text-secondary)]">
                {lowConfWords.map((group) => (
                  <div key={group.pageNo} className="font-mono-tabular">
                    Page {group.pageNo}:{' '}
                    {group.words.map((w) => `${w.word} (${Math.round(w.confidence * 100)}%)`).join(', ')}
                  </div>
                ))}
              </div>
            </div>
          )}
          {ocrResults.map((ocr) => (
            <div key={ocr.ocrId} className="px-4 py-3 text-xs">
              <div className="font-mono-tabular mb-1 flex items-center justify-between text-[11px] text-[var(--pv-text-muted)]">
                <span>Page {ocr.pageNo} · {ocr.lang}</span>
                <span>
                  {ocr.avgConfidence >= 0 ? `${Math.round(ocr.avgConfidence * 100)}% conf` : 'conf n/a'}
                </span>
              </div>
              <pre className="font-devanagari max-h-32 overflow-y-auto whitespace-pre-wrap text-[var(--pv-text-secondary)]">
                {ocr.rawText || '(no OCR text extracted)'}
              </pre>
            </div>
          ))}
        </IosGroupedSection>
      )}

      {/* Main Editor */}
      <section className="space-y-3">
        <textarea
          value={bodyText}
          onChange={(e) => handleTextChange(e.target.value)}
          rows={14}
          spellCheck={false}
          placeholder="Document text (Unicode Devanagari / English / Kruti Dev 010)…"
          className="font-devanagari w-full rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 text-[15px] leading-relaxed text-[var(--pv-text)] outline-none focus:border-[var(--pv-primary)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono-tabular text-xs text-[var(--pv-text-muted)]">
            {bodyText.length} chars · {bodyText.split('\n').length} lines
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void exportDoc(doc.docId, false)}
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>DOCX</span>
            </button>

            <button
              type="button"
              onClick={() => void exportDoc(doc.docId, true)}
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSaveVersion()}
              disabled={saving}
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving…' : 'Save Version'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Immutable Version History */}
      <section className="space-y-2.5">
        <SectionHeader
          title={`Version History (${versions.length})`}
          subtitle="Immutable encrypted versions"
        />
        <IosGroupedSection>
          {versions.map((ver, idx) => (
            <IosListRow
              key={ver.versionId}
              title={`Rev #${versions.length - idx} · ${ver.action}${ver.versionId === doc.currentVersionId ? ' (Current)' : ''}`}
              subtitle={
                <span className="font-mono-tabular flex flex-wrap items-center gap-x-2">
                  <span>{formatUtcDisplay(ver.createdAt)}</span>
                  <span>·</span>
                  <HashChip sha256={ver.sha256} length={10} />
                </span>
              }
              trailing={
                <button
                  type="button"
                  onClick={() => void handleVerifyHash(ver.filePath, ver.sha256)}
                  className="min-h-[36px] rounded-[8px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-medium text-[var(--pv-primary)]"
                >
                  Verify
                </button>
              }
            />
          ))}
        </IosGroupedSection>
      </section>

      {/* Kruti Dev Sheet */}
      <ModalDialog
        open={showKruti}
        onClose={() => setShowKruti(false)}
        title="Kruti Dev 010 ↔ Unicode"
        subtitle="Preview Devanagari conversion before applying"
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowKruti(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                handleTextChange(krutiReport.output);
                setShowKruti(false);
              }}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              Apply Text
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <IosSegmentedControl
            options={[
              { value: 'U2K', label: 'Unicode → Kruti Dev' },
              { value: 'K2U', label: 'Kruti Dev → Unicode' },
            ]}
            value={krutiDirection}
            onChange={setKrutiDirection}
            ariaLabel="Kruti Dev conversion direction"
          />
          {krutiReport.warning && <DisclaimerBanner tone="warning" text={krutiReport.warning} />}
          <pre className="font-devanagari max-h-64 overflow-y-auto rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3.5 text-xs whitespace-pre-wrap text-[var(--pv-text)]">
            {krutiReport.output}
          </pre>
        </div>
      </ModalDialog>

      {/* Preflight Sheet */}
      <ModalDialog
        open={showPreflight}
        onClose={() => setShowPreflight(false)}
        title="Document Quality Check"
        subtitle="Assistive draft verification prior to export"
      >
        <div className="space-y-2.5">
          {preflightFindings.map((f, idx) => (
            <div
              key={idx}
              className={`rounded-[12px] border p-3.5 text-xs ${
                f.severity === 'WARNING'
                  ? 'border-[var(--pv-amber)]/40 bg-[var(--pv-amber)]/10'
                  : 'border-[var(--pv-border)] bg-[var(--pv-bg)]'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[var(--pv-text)]">
                {f.severity === 'WARNING' ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-[var(--pv-amber)]" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--pv-emerald)]" />
                )}
                <span>{f.title}</span>
              </div>
              <p className="mt-1 text-[var(--pv-text-secondary)]">{f.detail}</p>
            </div>
          ))}
        </div>
      </ModalDialog>

      {/* Compare Versions Sheet */}
      <ModalDialog
        open={showDiff}
        onClose={() => setShowDiff(false)}
        title="Compare Versions"
        subtitle="Line-by-line diff across stored encrypted revisions"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-[var(--pv-text-muted)]">
              Base Version
              <select
                value={diffV1}
                onChange={(e) => setDiffV1(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 py-1.5 text-xs text-[var(--pv-text)]"
              >
                {versions.map((v, idx) => (
                  <option key={v.versionId} value={v.versionId}>
                    Rev #{versions.length - idx} · {v.action}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-[var(--pv-text-muted)]">
              Target Version
              <select
                value={diffV2}
                onChange={(e) => setDiffV2(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 py-1.5 text-xs text-[var(--pv-text)]"
              >
                {versions.map((v, idx) => (
                  <option key={v.versionId} value={v.versionId}>
                    Rev #{versions.length - idx} · {v.action}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="font-mono-tabular max-h-80 overflow-y-auto rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3 text-xs">
            {diffLines.map((line, i) => (
              <div
                key={i}
                className={
                  line.kind === 'ADDED'
                    ? 'bg-[var(--pv-emerald)]/15 px-1.5 text-[var(--pv-emerald)]'
                    : line.kind === 'REMOVED'
                      ? 'bg-[var(--pv-crimson)]/15 px-1.5 text-[var(--pv-crimson)]'
                      : 'px-1.5 text-[var(--pv-text-muted)]'
                }
              >
                {line.kind === 'ADDED' ? '+ ' : line.kind === 'REMOVED' ? '- ' : '  '}
                {line.text || ' '}
              </div>
            ))}
          </div>
        </div>
      </ModalDialog>

      {/* Redacted PDF Sheet */}
      <ModalDialog
        open={showRedact}
        onClose={() => setShowRedact(false)}
        title="Export Redacted PDF"
        subtitle="Flattens masked band into rasterized pixels"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowRedact(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const top = Math.min(redactTop, redactBottom - 0.03);
                const bottom = Math.max(redactBottom, top + 0.03);
                void exportRedactedDocPdf(doc.docId, title || doc.title, bodyText, [
                  { pageIndex: 0, left: 0.05, top, right: 0.95, bottom },
                ]);
                setShowRedact(false);
              }}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-crimson)] px-4 py-2 text-xs font-semibold text-white"
            >
              Export Redacted PDF
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <DisclaimerBanner
            tone="warning"
            text="Redacted band is flattened into image pixels so redacted text cannot be copied."
          />
          <div className="grid grid-cols-2 gap-4 text-xs">
            <label className="block">
              Top ({Math.round(redactTop * 100)}%)
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.01}
                value={redactTop}
                onChange={(e) => setRedactTop(Number(e.target.value))}
                className="mt-1.5 w-full accent-[var(--pv-primary)]"
              />
            </label>
            <label className="block">
              Bottom ({Math.round(redactBottom * 100)}%)
              <input
                type="range"
                min={0.1}
                max={0.95}
                step={0.01}
                value={redactBottom}
                onChange={(e) => setRedactBottom(Number(e.target.value))}
                className="mt-1.5 w-full accent-[var(--pv-primary)]"
              />
            </label>
          </div>
          <div className="relative h-44 w-full overflow-hidden rounded-[12px] border border-[var(--pv-border)] bg-white p-3 text-[10px] text-slate-700">
            <div className="font-bold">{title}</div>
            <div className="mt-1 line-clamp-6 whitespace-pre-wrap opacity-70">{bodyText}</div>
            <div
              className="absolute right-[5%] left-[5%] flex items-center justify-center bg-black text-[10px] font-bold tracking-widest text-white"
              style={{
                top: `${Math.min(redactTop, redactBottom - 0.03) * 100}%`,
                height: `${Math.max(0.03, redactBottom - redactTop) * 100}%`,
              }}
            >
              REDACTED
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};

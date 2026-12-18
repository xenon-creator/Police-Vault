import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  EyeOff,
  FileText,
  Folder,
  GitCompare,
  Languages,
  ListPlus,
  Mic,
  MicOff,
  Plus,
  QrCode,
  Redo2,
  Replace,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Stamp,
  Star,
  Trash2,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import { readVaultBlobBytes, triggerBrowserDownload, type IntegrityCheckResult } from '../core/storage/vaultFileStore';
import { readDocxBytes } from '../engines/docxEngine';
import { krutiDevToUnicode, unicodeToKrutiDev } from '../engines/krutidevEngine';
import {
  checkDocumentPreflight,
  computeLineDiff,
  extractDocumentIntelligence,
  type PreflightFinding,
} from '../engines/builtInTemplates';
import { isSpeechRecognitionAvailable, type WordConfidence } from '../engines/ocrAndSpeechEngine';
import { buildDocumentVerificationQr } from '../engines/pdfUtilitiesEngine';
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
  { value: 'STARRED', label: 'Starred' },
  { value: 'SCAN', label: 'Scan' },
  { value: 'DOCX', label: 'DOCX' },
  { value: 'PDF', label: 'PDF' },
  { value: 'TEMPLATE_OUT', label: 'Templates' },
] as const;

type DocFilterValue = (typeof DOC_FILTER_OPTIONS)[number]['value'];

export const DocumentsScreen: React.FC = () => {
  const { db, navigate, saveDocumentText, toggleDocFavorite, can } = useVault();
  const [filter, setFilter] = useState<DocFilterValue>('ALL');
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [creating, setCreating] = useState(false);

  const folders = useMemo(() => {
    const set = new Set<string>(['General']);
    db.documents.forEach((d) => {
      if (d.folder) set.add(d.folder);
    });
    return ['ALL', ...Array.from(set)];
  }, [db.documents]);

  const docs = useMemo(() => {
    return db.documents.filter((d) => {
      if (filter === 'STARRED' && !d.isFavorite) return false;
      if (filter !== 'ALL' && filter !== 'STARRED' && d.type !== filter) return false;
      if (folderFilter !== 'ALL' && (d.folder || 'General') !== folderFilter) return false;
      return true;
    });
  }, [db.documents, filter, folderFilter]);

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
        <div className="flex max-w-full flex-wrap items-center gap-2 overflow-x-auto pb-1">
          <IosSegmentedControl
            options={[...DOC_FILTER_OPTIONS]}
            value={filter}
            onChange={setFilter}
            ariaLabel="Filter documents by type"
          />
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            aria-label="Filter by folder"
            className="min-h-[38px] rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-2.5 text-xs text-[var(--pv-text)]"
          >
            {folders.map((f) => (
              <option key={f} value={f}>{f === 'ALL' ? 'All Folders' : `Folder: ${f}`}</option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => void handleNewDraft()}
          disabled={creating || !can('CREATE')}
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
              disabled={!can('CREATE')}
              onClick={() => void handleNewDraft()}
              className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F] disabled:opacity-40"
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
              <div key={doc.docId} className="flex items-center">
                <button
                  type="button"
                  onClick={() => navigate({ name: 'document_editor', docId: doc.docId })}
                  className="ios-press flex min-h-[56px] min-w-0 flex-1 items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-[var(--pv-surface-variant)]/50"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-medium text-[var(--pv-text)]">{doc.title}</div>
                    <div className="font-mono-tabular mt-0.5 truncate text-xs text-[var(--pv-text-muted)]">
                      {doc.type} · {doc.folder || 'General'} · {verCount} rev · OCR {doc.ocrStatus} ·{' '}
                      {formatUtcDisplay(doc.updatedAt)}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={doc.isFavorite ? 'Unstar document' : 'Star document'}
                  onClick={() => void toggleDocFavorite(doc.docId)}
                  className="mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-[var(--pv-fill)]"
                >
                  <Star
                    className={`h-4 w-4 ${
                      doc.isFavorite
                        ? 'fill-[var(--pv-primary)] text-[var(--pv-primary)]'
                        : 'text-[var(--pv-text-muted)]'
                    }`}
                  />
                </button>
              </div>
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
    settings,
    can,
    goBack,
    saveDocumentText,
    saveDocOcrCorrection,
    exportDoc,
    exportRedactedDocPdf,
    verifyIntegrity,
    toggleDocFavorite,
    moveDocFolder,
    deleteDocumentSecure,
    setExtendedPreferences,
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
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [editorFont, setEditorFont] = useState<'DEVANAGARI' | 'MONO' | 'KRUTI'>('DEVANAGARI');
  const [folderInput, setFolderInput] = useState(doc?.folder ?? 'General');

  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceWith, setReplaceWith] = useState('');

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

  const [showQrModal, setShowQrModal] = useState(false);
  const [qrData, setQrData] = useState<{ dataUrl: string; checksum: string; payload: string } | null>(null);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteReason, setDeleteReason] = useState('');

  const [dictating, setDictating] = useState(false);
  const speechSupported = isSpeechRecognitionAvailable();

  useEffect(() => {
    if (!doc) return;
    setTitle(doc.title);
    setFolderInput(doc.folder ?? 'General');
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
        setRedoStack([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, versions, ocrResults]);

  // Autosave support when enabled
  useEffect(() => {
    if (!settings.autosaveEnabled || !doc || !can('EDIT')) return;
    if (undoStack.length === 0) return;
    const timer = setTimeout(() => {
      void saveDocumentText({
        existingDocId: doc.docId,
        title: title.trim() || doc.title,
        text: bodyText,
        type: doc.type === 'TEMPLATE_OUT' ? 'TEMPLATE_OUT' : doc.type === 'SCAN' ? 'SCAN' : 'DOCX',
        caseId: doc.caseId,
        tags: doc.tags,
      });
    }, 3500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyText, settings.autosaveEnabled]);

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

  const intelligence = useMemo(() => extractDocumentIntelligence(bodyText), [bodyText]);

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
    setUndoStack((prev) => [...prev.slice(-19), bodyText]);
    setRedoStack([]);
    setBodyText(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r.slice(-19), bodyText]);
    setBodyText(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s.slice(-19), bodyText]);
    setBodyText(next);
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

  const handleOpenQr = async () => {
    const qr = await buildDocumentVerificationQr({
      docId: doc.docId,
      title: title || doc.title,
      sha256: doc.originalSha256,
      station: settings.officerStation,
      updatedAt: doc.updatedAt,
    });
    setQrData(qr);
    setShowQrModal(true);
  };

  const handleVoiceTyping = () => {
    if (!speechSupported) {
      postStatus('Voice typing unsupported in this browser / offline context.');
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };
      webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = 'en-IN';
    setDictating(true);
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript ?? '';
      if (spoken) handleTextChange(bodyText ? `${bodyText}\n${spoken}` : spoken);
    };
    rec.onend = () => setDictating(false);
    rec.start();
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const updated = bodyText.split(findQuery).join(replaceWith);
    handleTextChange(updated);
    postStatus(`Replaced occurrences of "${findQuery}".`);
  };

  return (
    <div className="space-y-5">
      <IosGroupedSection>
        <div className="flex flex-wrap items-center gap-2.5 px-4 py-3">
          <div className="min-w-[200px] flex-1">
            <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
              Document Title
            </label>
            <input
              type="text"
              value={title}
              disabled={!can('EDIT')}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-0.5 w-full bg-transparent text-[15px] font-semibold text-[var(--pv-text)] outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void toggleDocFavorite(doc.docId)}
            title="Star document"
            className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--pv-fill)]"
          >
            <Star className={`h-4 w-4 ${doc.isFavorite ? 'fill-[var(--pv-primary)] text-[var(--pv-primary)]' : 'text-[var(--pv-text-muted)]'}`} />
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="ios-press inline-flex min-h-[40px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-medium text-[var(--pv-text)] disabled:opacity-35"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="ios-press inline-flex min-h-[40px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-medium text-[var(--pv-text)] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
            <span>Redo</span>
          </button>
        </div>

        <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-[var(--pv-text-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--pv-primary)]">{doc.type}</span>
            <span>·</span>
            <span>{versions.length} version(s)</span>
            <span>·</span>
            <span>{formatUtcDisplay(doc.updatedAt)}</span>
            <span>·</span>
            <HashChip sha256={doc.originalSha256} label="Original" />
          </div>
          <div className="flex items-center gap-2">
            <Folder className="h-3.5 w-3.5 text-[var(--pv-primary)]" />
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              onBlur={() => {
                if (folderInput.trim() && folderInput !== (doc.folder ?? 'General')) {
                  void moveDocFolder(doc.docId, folderInput);
                }
              }}
              aria-label="Document folder"
              className="w-28 rounded bg-[var(--pv-bg)] px-2 py-0.5 text-[11px] text-[var(--pv-text)] outline-none"
            />
          </div>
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
          onClick={() => setShowFindReplace((v) => !v)}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
        >
          <Replace className="h-3.5 w-3.5 text-[var(--pv-blue)]" />
          <span>Find / Replace</span>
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
          onClick={() => void handleOpenQr()}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)]"
        >
          <QrCode className="h-3.5 w-3.5 text-[var(--pv-primary)]" />
          <span>QR Ref</span>
        </button>

        <button
          type="button"
          disabled={!can('EXPORT')}
          onClick={() => setShowRedact(true)}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
        >
          <EyeOff className="h-3.5 w-3.5 text-[var(--pv-crimson)]" />
          <span>Redact PDF</span>
        </button>

        <button
          type="button"
          disabled={!can('DELETE_REQUEST')}
          onClick={() => {
            setDeleteConfirmText('');
            setDeleteReason('');
            setShowDeleteModal(true);
          }}
          className="ios-press inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--pv-crimson)]/40 bg-[var(--pv-crimson)]/10 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[var(--pv-crimson)] disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Secure Delete</span>
        </button>
      </div>

      {/* Document Intelligence Suggestion Strip (§4) */}
      {(intelligence.suggestedCrNos.length > 0 || intelligence.suggestedDocType || intelligence.suggestedDates.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-3.5 py-2.5 text-xs">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--pv-primary)]" />
          <span className="font-semibold text-[var(--pv-text)]">Document Intelligence:</span>
          {intelligence.suggestedDocType && (
            <span className="rounded bg-[var(--pv-fill)] px-2 py-0.5 text-[11px] text-[var(--pv-primary)]">
              Type: {intelligence.suggestedDocType}
            </span>
          )}
          {intelligence.suggestedCrNos.map((cr) => (
            <span key={cr} className="font-mono-tabular rounded bg-[var(--pv-fill)] px-2 py-0.5 text-[11px] text-[var(--pv-text-secondary)]">
              Ref: {cr}
            </span>
          ))}
          {intelligence.suggestedDates.slice(0, 2).map((dt) => (
            <span key={dt} className="font-mono-tabular rounded bg-[var(--pv-fill)] px-2 py-0.5 text-[11px] text-[var(--pv-text-muted)]">
              Date: {dt}
            </span>
          ))}
        </div>
      )}

      {/* Find & Replace Drawer */}
      {showFindReplace && (
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-[var(--pv-border)] bg-[var(--pv-surface)] p-3">
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find text…"
            className="min-h-[38px] flex-1 rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)] outline-none"
          />
          <input
            type="text"
            value={replaceWith}
            onChange={(e) => setReplaceWith(e.target.value)}
            placeholder="Replace with…"
            className="min-h-[38px] flex-1 rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)] outline-none"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            className="min-h-[38px] rounded-[10px] bg-[var(--pv-primary)] px-3.5 text-xs font-semibold text-[#090B0F]"
          >
            Replace All
          </button>
        </div>
      )}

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

      {/* Formatting & Font Controls Bar */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={editorFont}
              onChange={(e) => setEditorFont(e.target.value as 'DEVANAGARI' | 'MONO' | 'KRUTI')}
              aria-label="Input & font mode"
              className="min-h-[34px] rounded-[8px] bg-[var(--pv-bg)] px-2.5 text-xs font-medium text-[var(--pv-primary)]"
            >
              <option value="DEVANAGARI">Mode: Unicode EN/HI/MR</option>
              <option value="KRUTI">Mode: Kruti Dev 010</option>
              <option value="MONO">Mode: Monospace Register</option>
            </select>

            <button
              type="button"
              onClick={() =>
                handleTextChange(
                  `${settings.letterheadStation || settings.officerStation}\nRef: ________ | Date: ${new Date().toISOString().slice(0, 10)}\n\n${bodyText}`,
                )
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 text-[11px] font-medium text-[var(--pv-text)]"
            >
              <Stamp className="h-3 w-3 text-[var(--pv-primary)]" />
              <span>Letterhead</span>
            </button>

            <button
              type="button"
              onClick={() =>
                handleTextChange(
                  `${bodyText}\n\n${settings.letterheadSignOff || 'Authorized Signatory & Station Seal Placeholder'}\n(${settings.officerDisplayName})`,
                )
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 text-[11px] font-medium text-[var(--pv-text)]"
            >
              <span>+ Seal / Sign</span>
            </button>

            <button
              type="button"
              onClick={() => handleTextChange(`${bodyText}\n• `)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 text-[11px] font-medium text-[var(--pv-text)]"
            >
              <ListPlus className="h-3 w-3" />
              <span>Bullet</span>
            </button>

            <button
              type="button"
              onClick={() => handleTextChange(`${bodyText}\n---PAGE_BREAK---\n`)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 text-[11px] font-medium text-[var(--pv-text)]"
            >
              <span>Page Break</span>
            </button>

            <button
              type="button"
              onClick={handleVoiceTyping}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 text-[11px] font-medium text-[var(--pv-text)]"
            >
              {dictating ? <MicOff className="h-3 w-3 text-[var(--pv-crimson)]" /> : <Mic className="h-3 w-3 text-[var(--pv-emerald)]" />}
              <span>{dictating ? 'Listening…' : 'Voice Type'}</span>
            </button>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-[var(--pv-text-muted)]">
            <input
              type="checkbox"
              checked={Boolean(settings.autosaveEnabled)}
              onChange={(e) => setExtendedPreferences({ autosaveEnabled: e.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--pv-primary)]"
            />
            <span>Autosave</span>
          </label>
        </div>

        <textarea
          value={bodyText}
          disabled={!can('EDIT')}
          onChange={(e) => handleTextChange(e.target.value)}
          rows={14}
          spellCheck={false}
          placeholder="Document text (Unicode Devanagari / English / Kruti Dev 010)…"
          className={`${editorFont === 'MONO' ? 'font-mono-tabular' : 'font-devanagari'} w-full rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 text-[15px] leading-relaxed text-[var(--pv-text)] outline-none focus:border-[var(--pv-primary)]`}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono-tabular text-xs text-[var(--pv-text-muted)]">
            {bodyText.length} chars · {bodyText.split('\n').length} lines · {editorFont}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!can('EXPORT')}
              onClick={() => void exportDoc(doc.docId, false)}
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>DOCX</span>
            </button>

            <button
              type="button"
              disabled={!can('EXPORT')}
              onClick={() => void exportDoc(doc.docId, true)}
              className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSaveVersion()}
              disabled={saving || !can('EDIT')}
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

      {/* QR Verification Modal */}
      <ModalDialog
        open={showQrModal}
        onClose={() => setShowQrModal(false)}
        title="QR Document Verification Badge"
        subtitle="Embed or download QR code linking to local SHA-256 fingerprint"
      >
        {qrData && (
          <div className="space-y-4 text-center">
            <img
              src={qrData.dataUrl}
              alt="Document QR Badge"
              className="mx-auto h-48 w-48 rounded-[12px] border border-[var(--pv-border)] bg-white p-2"
            />
            <div className="font-mono-tabular text-xs text-[var(--pv-text-secondary)]">
              Ref Checksum: <span className="text-[var(--pv-primary)]">{qrData.checksum}</span>
            </div>
            <pre className="font-mono-tabular max-h-28 overflow-y-auto rounded-[10px] bg-[var(--pv-bg)] p-2.5 text-left text-[10px] text-[var(--pv-text-muted)]">
              {qrData.payload}
            </pre>
            <button
              type="button"
              onClick={async () => {
                const res = await fetch(qrData.dataUrl);
                const ab = await res.arrayBuffer();
                triggerBrowserDownload(new Uint8Array(ab), `${doc.docId}_qr.png`, 'image/png');
              }}
              className="min-h-[42px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              Download QR PNG
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Secure Delete Modal */}
      <ModalDialog
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Secure Deletion Workflow"
        subtitle="Blocked automatically if linked case has Legal Hold enabled"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowDeleteModal(false)}
              className="min-h-[42px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
              onClick={async () => {
                const res = await deleteDocumentSecure(doc.docId, deleteReason);
                setShowDeleteModal(false);
                if (res.deleted) goBack();
              }}
              className="min-h-[42px] rounded-[12px] bg-[var(--pv-crimson)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              Confirm Secure Delete
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <DisclaimerBanner
            tone="warning"
            text="Deletes encrypted vault blobs from browser IndexedDB and logs an immutable DELETE audit event. Note: underlying OS flash storage or external backups may retain historical copies."
          />
          <div>
            <label className="block text-[11px] text-[var(--pv-text-muted)]">Reason for deletion</label>
            <input
              type="text"
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Duplicate draft / Retention schedule expiry"
              className="mt-1 min-h-[38px] w-full rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--pv-text-muted)]">
              Type <span className="font-bold text-[var(--pv-crimson)]">DELETE</span> to confirm
            </label>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="mt-1 min-h-[38px] w-full rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)]"
            />
          </div>
        </div>
      </ModalDialog>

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

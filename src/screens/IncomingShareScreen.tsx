import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  FileWarning,
  FolderInput,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import {
  DisclaimerBanner,
  EmptyVaultState,
  HashChip,
  IosGroupedSection,
  SectionHeader,
} from '../components/VaultUi';

export const IncomingShareScreen: React.FC = () => {
  const {
    db,
    pendingImports,
    lastImportOutcomes,
    enqueueImportFiles,
    processPendingImports,
    clearPendingImports,
    navigate,
  } = useVault();

  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleRunSanitizer = async () => {
    setBusy(true);
    try {
      await processPendingImports();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <DisclaimerBanner
        tone="warning"
        title="Rule R3 Safe External Import"
        text="Files pass magic-byte checks, extension spoofing checks, OOXML zip-bomb/macro scanning, and PDF script checks before entering vault storage."
      />

      {/* Drop Zone */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = Array.from(e.dataTransfer.files);
          if (dropped.length > 0) enqueueImportFiles(dropped, 'DragDrop');
        }}
        className={`flex flex-col items-center justify-center rounded-[18px] border border-dashed p-7 text-center transition-colors ${
          dragging
            ? 'border-[var(--pv-primary)] bg-[var(--pv-primary-container)]'
            : 'border-[var(--pv-border)] bg-[var(--pv-surface)]'
        }`}
      >
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[14px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
          <Upload className="h-6 w-6" />
        </div>
        <h2 className="text-[15px] font-semibold text-[var(--pv-text)]">
          Stage External Files for Inspection
        </h2>
        <p className="mt-1 max-w-md text-xs text-[var(--pv-text-muted)]">
          PDF, DOCX, JPEG, PNG, WEBP, CSV, JSON, and UTF-8 TXT. Macro .docm, encrypted PDFs, and executable files are blocked.
        </p>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="ios-press mt-4 min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-5 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
        >
          Select File(s)
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length > 0) enqueueImportFiles(picked, 'FilePicker');
            e.target.value = '';
          }}
        />
      </section>

      {/* Pending Queue */}
      {pendingImports.length > 0 && (
        <section className="space-y-3">
          <SectionHeader
            title={`Staged Queue (${pendingImports.length})`}
            action={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearPendingImports}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs text-[var(--pv-text-muted)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRunSanitizer()}
                  className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-positive-fill)] px-4 py-1.5 text-xs font-semibold text-[var(--pv-on-positive)] disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{busy ? 'Inspecting…' : 'Sanitize & Import'}</span>
                </button>
              </div>
            }
          />
          <IosGroupedSection>
            {pendingImports.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <span className="truncate font-medium text-[var(--pv-text)]">{p.file.name}</span>
                <span className="font-mono-tabular shrink-0 text-[var(--pv-text-muted)]">
                  {(p.file.size / 1024).toFixed(1)} KB · {p.source}
                </span>
              </div>
            ))}
          </IosGroupedSection>
        </section>
      )}

      {/* Latest Outcomes */}
      {lastImportOutcomes.length > 0 && (
        <section className="space-y-2.5">
          <SectionHeader title="Latest Inspection Results" />
          <div className="space-y-2.5">
            {lastImportOutcomes.map((out) => {
              const rec = out.importRecord;
              const isRej = rec.status === 'REJECTED';
              const isDup = rec.status === 'DUPLICATE';
              return (
                <div
                  key={rec.importId}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-[16px] border p-4 text-xs ${
                    isRej
                      ? 'border-[var(--pv-crimson)]/45 bg-[var(--pv-crimson)]/10'
                      : isDup
                        ? 'border-[var(--pv-amber)]/45 bg-[var(--pv-amber)]/10'
                        : 'border-[var(--pv-emerald)]/45 bg-[var(--pv-emerald)]/10'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-semibold text-[var(--pv-text)]">
                      {isRej ? (
                        <ShieldAlert className="h-4 w-4 text-[var(--pv-crimson)]" />
                      ) : isDup ? (
                        <FileWarning className="h-4 w-4 text-[var(--pv-amber)]" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-[var(--pv-emerald)]" />
                      )}
                      <span className="truncate">{rec.originalFileName}</span>
                      <span className="font-mono-tabular text-[11px]">· {rec.status}</span>
                    </div>
                    <p className="mt-1 text-[var(--pv-text-secondary)]">{rec.reason}</p>
                  </div>

                  {rec.routedDocId && (
                    <button
                      type="button"
                      onClick={() => navigate({ name: 'document_editor', docId: rec.routedDocId })}
                      className="min-h-[38px] rounded-[10px] bg-[var(--pv-surface)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
                    >
                      Open Doc
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Import History */}
      <section className="space-y-2.5">
        <SectionHeader title={`Import History (${db.importRecords.length})`} />
        {db.importRecords.length === 0 ? (
          <EmptyVaultState
            icon={<FolderInput className="h-5 w-5" />}
            title="No external files inspected yet"
            description="Select external files above to run Rule R3 security checks."
          />
        ) : (
          <IosGroupedSection>
            {db.importRecords.map((rec) => (
              <div key={rec.importId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-[var(--pv-text)]">{rec.originalFileName}</div>
                  <div className="font-mono-tabular mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--pv-text-muted)]">
                    <span
                      className={
                        rec.status === 'REJECTED'
                          ? 'text-[var(--pv-crimson)]'
                          : rec.status === 'DUPLICATE'
                            ? 'text-[var(--pv-amber)]'
                            : 'text-[var(--pv-emerald)]'
                      }
                    >
                      {rec.status}
                    </span>
                    <span>·</span>
                    <span>{rec.detectedType}</span>
                    <span>·</span>
                    <span>{formatUtcDisplay(rec.importedAt)}</span>
                    <span>·</span>
                    <HashChip sha256={rec.sha256} length={10} />
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--pv-text-secondary)]">{rec.reason}</p>
                </div>

                {rec.routedDocId && (
                  <button
                    type="button"
                    onClick={() => navigate({ name: 'document_editor', docId: rec.routedDocId })}
                    className="min-h-[38px] rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
                  >
                    Open
                  </button>
                )}
              </div>
            ))}
          </IosGroupedSection>
        )}
      </section>
    </div>
  );
};

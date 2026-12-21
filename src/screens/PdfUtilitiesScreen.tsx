import React, { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { CalendarClock, Files, Layers, QrCode, RotateCw, Scissors, Upload } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import {
  calculatePoliceDeadlines,
  compressPdfLossless,
  extractPdfPages,
  getPdfPageCount,
  mergePdfFiles,
  rotatePdfPages,
  splitPdfIntoRanges,
  verifyDocumentQrPayload,
} from '../engines/pdfUtilitiesEngine';
import { DisclaimerBanner, IosGroupedSection, IosSegmentedControl } from '../components/VaultUi';

type UtilityTab = 'PDF_TOOLS' | 'DEADLINES' | 'QR_VERIFY';

export const PdfUtilitiesScreen: React.FC = () => {
  const { db, can, postStatus } = useVault();
  const [tab, setTab] = useState<UtilityTab>('PDF_TOOLS');

  // PDF Merge state
  const [mergeQueue, setMergeQueue] = useState<Array<{ name: string; bytes: Uint8Array; pages: number }>>([]);
  const [singlePdf, setSinglePdf] = useState<{ name: string; bytes: Uint8Array; pages: number } | null>(null);
  const [rangeSpec, setRangeSpec] = useState('1-1');
  const [splitSpec, setSplitSpec] = useState('1-1; 2-2');
  const [rotateDeg, setRotateDeg] = useState<90 | 180 | 270>(90);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Deadline calculator state
  const [baseDate, setBaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [daysOffset, setDaysOffset] = useState(15);

  // QR Verification state
  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState<{
    validFormat: boolean;
    matchedDocTitle: string | null;
    message: string;
  } | null>(null);

  const mergeInputRef = useRef<HTMLInputElement | null>(null);
  const singleInputRef = useRef<HTMLInputElement | null>(null);

  const canExport = can('EXPORT');

  const deadlineResult = useMemo(
    () => calculatePoliceDeadlines(baseDate, Number.isFinite(daysOffset) ? daysOffset : 0),
    [baseDate, daysOffset],
  );

  const handleAddMergeFiles = async (files: FileList | null) => {
    if (!files) return;
    const loaded: Array<{ name: string; bytes: Uint8Array; pages: number }> = [];
    for (const f of Array.from(files)) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const pages = await getPdfPageCount(bytes);
        loaded.push({ name: f.name, bytes, pages });
      } catch {
        postStatus(`Skipped '${f.name}': unreadable or password-protected PDF.`);
      }
    }
    setMergeQueue((prev) => [...prev, ...loaded]);
  };

  const handleRunMerge = async () => {
    if (!canExport) {
      postStatus('PDF export disabled by RBAC role or policy.');
      return;
    }
    setPdfBusy(true);
    try {
      const res = await mergePdfFiles(mergeQueue.map((q) => q.bytes));
      triggerBrowserDownload(res.bytes, 'merged_police_vault.pdf', 'application/pdf');
      postStatus(`Merged ${mergeQueue.length} files (${res.pageCount} total pages).`);
    } catch (err) {
      postStatus(err instanceof Error ? err.message : 'PDF merge failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleSelectSinglePdf = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pages = await getPdfPageCount(bytes);
      setSinglePdf({ name: file.name, bytes, pages });
      setRangeSpec(`1-${pages}`);
      setSplitSpec(pages >= 2 ? `1-1; 2-${pages}` : '1-1');
      postStatus(`Loaded ${file.name} (${pages} pages).`);
    } catch {
      postStatus('Could not parse PDF (corrupted or encrypted).');
    }
  };

  const handleSplit = async () => {
    if (!singlePdf || !canExport) return;
    setPdfBusy(true);
    try {
      const parts = await splitPdfIntoRanges(singlePdf.bytes, splitSpec);
      const zip = new JSZip();
      const base = singlePdf.name.replace(/\.pdf$/i, '');
      for (const p of parts) {
        zip.file(`${base}_${p.label}.pdf`, p.bytes);
      }
      const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
      triggerBrowserDownload(zipBytes, `${base}_split_pdfs.zip`, 'application/zip');
      postStatus(`Split into ${parts.length} PDFs inside ZIP.`);
    } catch (err) {
      postStatus(err instanceof Error ? err.message : 'Split failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleRotate = async () => {
    if (!singlePdf || !canExport) return;
    setPdfBusy(true);
    try {
      const res = await rotatePdfPages(singlePdf.bytes, rotateDeg, rangeSpec);
      const base = singlePdf.name.replace(/\.pdf$/i, '');
      triggerBrowserDownload(res.bytes, `${base}_rot${rotateDeg}.pdf`, 'application/pdf');
      postStatus(`Rotated ${res.rotatedCount} page(s) by ${rotateDeg}°.`);
    } catch (err) {
      postStatus(err instanceof Error ? err.message : 'Rotate failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleExtract = async () => {
    if (!singlePdf || !canExport) return;
    setPdfBusy(true);
    try {
      const res = await extractPdfPages(singlePdf.bytes, rangeSpec);
      const base = singlePdf.name.replace(/\.pdf$/i, '');
      triggerBrowserDownload(res.bytes, `${base}_extracted.pdf`, 'application/pdf');
      postStatus(`Extracted ${res.pageCount} page(s).`);
    } catch (err) {
      postStatus(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleCompress = async () => {
    if (!singlePdf || !canExport) return;
    setPdfBusy(true);
    try {
      const res = await compressPdfLossless(singlePdf.bytes);
      const base = singlePdf.name.replace(/\.pdf$/i, '');
      const saved = res.originalBytes - res.compressedBytes;
      triggerBrowserDownload(res.bytes, `${base}_compressed.pdf`, 'application/pdf');
      postStatus(
        saved > 0
          ? `Compressed PDF: ${(res.originalBytes / 1024).toFixed(1)} KB → ${(res.compressedBytes / 1024).toFixed(1)} KB (${(saved / 1024).toFixed(1)} KB saved).`
          : 'PDF is already optimized; original size kept.',
      );
    } catch (err) {
      postStatus(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleVerifyQr = async () => {
    const res = await verifyDocumentQrPayload(qrInput, db.documents);
    setQrResult(res);
  };

  return (
    <div className="space-y-4">
      <IosSegmentedControl
        options={[
          { value: 'PDF_TOOLS', label: 'PDF Merge & Edit' },
          { value: 'DEADLINES', label: 'Deadline Calc' },
          { value: 'QR_VERIFY', label: 'Verify Doc QR' },
        ]}
        value={tab}
        onChange={setTab}
        ariaLabel="Police utilities tabs"
      />

      {tab === 'PDF_TOOLS' && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Merge PDFs */}
          <section className="space-y-3 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[var(--pv-primary)]" />
                <span className="text-sm font-semibold text-[var(--pv-text)]">Merge Multiple PDFs Offline</span>
              </div>
              <button
                type="button"
                onClick={() => mergeInputRef.current?.click()}
                className="ios-press inline-flex min-h-[38px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 text-xs font-semibold text-[var(--pv-primary)]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Add PDFs</span>
              </button>
              <input
                ref={mergeInputRef}
                type="file"
                multiple
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  void handleAddMergeFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {mergeQueue.length === 0 ? (
              <p className="text-xs text-[var(--pv-text-muted)]">
                Add two or more PDFs to combine them locally without uploading to any server.
              </p>
            ) : (
              <IosGroupedSection>
                {mergeQueue.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                    <span className="truncate font-medium text-[var(--pv-text)]">
                      {idx + 1}. {item.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono-tabular text-[var(--pv-text-muted)]">{item.pages}p</span>
                      <button
                        type="button"
                        onClick={() => setMergeQueue((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[var(--pv-crimson)]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </IosGroupedSection>
            )}

            <button
              type="button"
              disabled={mergeQueue.length < 1 || pdfBusy || !canExport}
              onClick={() => void handleRunMerge()}
              className="ios-press min-h-[44px] w-full rounded-[12px] bg-[var(--pv-primary-fill)] px-4 text-xs font-semibold text-[var(--pv-on-primary)] disabled:opacity-40"
            >
              Merge & Download PDF ({mergeQueue.reduce((s, q) => s + q.pages, 0)} pages)
            </button>
          </section>

          {/* Split / Rotate / Extract PDF */}
          <section className="space-y-3 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Files className="h-4 w-4 text-[var(--pv-primary)]" />
                <span className="text-sm font-semibold text-[var(--pv-text)]">Split, Rotate & Extract Pages</span>
              </div>
              <button
                type="button"
                onClick={() => singleInputRef.current?.click()}
                className="ios-press inline-flex min-h-[38px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 text-xs font-semibold text-[var(--pv-primary)]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Load PDF</span>
              </button>
              <input
                ref={singleInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSelectSinglePdf(f);
                  e.target.value = '';
                }}
              />
            </div>

            {singlePdf ? (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--pv-bg)] px-3 py-2 text-[var(--pv-text)]">
                  <span className="font-mono-tabular">
                    Loaded: <strong>{singlePdf.name}</strong> ({singlePdf.pages} pages · {(singlePdf.bytes.byteLength / 1024).toFixed(1)} KB)
                  </span>
                  <button
                    type="button"
                    disabled={pdfBusy || !canExport}
                    onClick={() => void handleCompress()}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-3 font-semibold text-[var(--pv-primary)] disabled:opacity-40"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Compress PDF</span>
                  </button>
                </div>

                <div className="space-y-2 rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3">
                  <label className="block text-[11px] text-[var(--pv-text-muted)]">
                    Split Ranges (semicolon-separated, e.g. 1-2; 3-4)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={splitSpec}
                      onChange={(e) => setSplitSpec(e.target.value)}
                      className="font-mono-tabular min-h-[38px] flex-1 rounded-[8px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-2.5 text-xs text-[var(--pv-text)]"
                    />
                    <button
                      type="button"
                      disabled={pdfBusy || !canExport}
                      onClick={() => void handleSplit()}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-3 font-semibold text-[var(--pv-text)] disabled:opacity-40"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      <span>Split ZIP</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3">
                  <label className="block text-[11px] text-[var(--pv-text-muted)]">
                    Target Page Range for Extract / Rotate (e.g. 1, 3-5)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={rangeSpec}
                      onChange={(e) => setRangeSpec(e.target.value)}
                      className="font-mono-tabular min-h-[38px] min-w-[110px] flex-1 rounded-[8px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-2.5 text-xs text-[var(--pv-text)]"
                    />
                    <select
                      value={rotateDeg}
                      onChange={(e) => setRotateDeg(Number(e.target.value) as 90 | 180 | 270)}
                      className="min-h-[38px] rounded-[8px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-2 text-xs text-[var(--pv-text)]"
                    >
                      <option value={90}>90° CW</option>
                      <option value={180}>180°</option>
                      <option value={270}>270°</option>
                    </select>
                    <button
                      type="button"
                      disabled={pdfBusy || !canExport}
                      onClick={() => void handleRotate()}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-3 font-semibold text-[var(--pv-text)] disabled:opacity-40"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Rotate</span>
                    </button>
                    <button
                      type="button"
                      disabled={pdfBusy || !canExport}
                      onClick={() => void handleExtract()}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-[8px] bg-[var(--pv-primary-fill)] px-3 font-semibold text-[var(--pv-on-primary)] disabled:opacity-40"
                    >
                      <span>Extract Pages</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--pv-text-muted)]">
                Load any single PDF to split page ranges into a ZIP, rotate orientation, or extract clean subsets.
              </p>
            )}
          </section>
        </div>
      )}

      {tab === 'DEADLINES' && (
        <section className="space-y-4 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[var(--pv-primary)]" />
            <span className="text-sm font-semibold text-[var(--pv-text)]">
              Police Statutory & Notice Deadline Calculator
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--pv-text-muted)]">
                Base Event / Custody / Notice Date (UTC)
              </label>
              <input
                type="date"
                value={baseDate}
                onChange={(e) => setBaseDate(e.target.value)}
                className="font-mono-tabular min-h-[42px] w-full rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--pv-text-muted)]">
                Custom Window (Days)
              </label>
              <input
                type="number"
                min={0}
                max={3650}
                value={daysOffset}
                onChange={(e) => setDaysOffset(Number(e.target.value))}
                className="font-mono-tabular min-h-[42px] w-full rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)]"
              />
            </div>
          </div>

          {deadlineResult.valid && (
            <IosGroupedSection header="Computed UTC Milestones">
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <span className="text-[var(--pv-text-secondary)]">Target Deadline (+{daysOffset} days)</span>
                <span className="font-mono-tabular font-bold text-[var(--pv-primary)]">{deadlineResult.targetIsoDate}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <span className="text-[var(--pv-text-secondary)]">60-Day Statutory Filing Window</span>
                <span className="font-mono-tabular font-semibold text-[var(--pv-text)]">{deadlineResult.statutory60Iso}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <span className="text-[var(--pv-text-secondary)]">90-Day Statutory Filing Window</span>
                <span className="font-mono-tabular font-semibold text-[var(--pv-text)]">{deadlineResult.statutory90Iso}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 text-xs">
                <span className="text-[var(--pv-text-secondary)]">Days Elapsed Since Base Date</span>
                <span className="font-mono-tabular font-semibold text-[var(--pv-emerald)]">{deadlineResult.daysElapsedFromToday} day(s)</span>
              </div>
            </IosGroupedSection>
          )}
          <DisclaimerBanner
            text="Deadline calculations are administrative reference aids. Always verify exact court holidays and statutory exclusions per BNSS/CrPC."
          />
        </section>
      )}

      {tab === 'QR_VERIFY' && (
        <section className="space-y-4 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[var(--pv-primary)]" />
            <span className="text-sm font-semibold text-[var(--pv-text)]">
              Verify App-Generated Document Reference QR Payload
            </span>
          </div>
          <p className="text-xs text-[var(--pv-text-muted)]">
            Paste the decoded JSON string from any Police Vault Reference QR badge to validate format and match against local vault SHA-256 prefixes.
          </p>
          <textarea
            rows={4}
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder='{"app":"POLICE_VAULT","docId":"doc_...","sha16":"..."}'
            className="font-mono-tabular w-full rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3 text-xs text-[var(--pv-text)]"
          />
          <button
            type="button"
            onClick={() => void handleVerifyQr()}
            className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-5 text-xs font-semibold text-[var(--pv-on-primary)]"
          >
            Verify QR Reference
          </button>

          {qrResult && (
            <DisclaimerBanner
              tone={qrResult.matchedDocTitle ? 'success' : qrResult.validFormat ? 'warning' : 'danger'}
              title={qrResult.matchedDocTitle ? 'Verified Local Vault Match' : qrResult.validFormat ? 'Valid Format · External Doc' : 'Invalid Payload'}
              text={qrResult.message}
            />
          )}
        </section>
      )}
    </div>
  );
};

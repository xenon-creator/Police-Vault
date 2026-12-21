import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  Contrast,
  Crop,
  FileImage,
  FileOutput,
  PlusSquare,
  RotateCw,
  Save,
  ScanText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { OCR_LANGUAGE_OPTIONS, type OcrLanguageMode } from '../engines/ocrAndSpeechEngine';
import { renderPdfToImages } from '../engines/pdfRenderEngine';
import { describeMediaAccessError, getUserMediaWithTimeout } from '../core/device/permissions';
import {
  DisclaimerBanner,
  EmptyVaultState,
  IosGroupedSection,
  IosSegmentedControl,
  SectionHeader,
} from '../components/VaultUi';

export const ScannerScreen: React.FC = () => {
  const {
    scanPages,
    ocrBusy,
    addScanDataUrl,
    addScanFile,
    addSyntheticScanPage,
    rotateScanPage,
    cropScanPage,
    denoiseScanPage,
    enhanceScanPage,
    moveScanPageUp,
    removeScanPage,
    runOfflineOcr,
    exportSearchableScanPdf,
    saveScanSession,
    navigate,
    can,
  } = useVault();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ocrMode, setOcrMode] = useState<OcrLanguageMode>('AUTO');
  const [docTitle, setDocTitle] = useState(`Scanned Record ${new Date().toISOString().slice(0, 10)}`);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pdfImporting, setPdfImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedPage =
    scanPages.find((p) => p.pageId === selectedId) ?? scanPages[0] ?? null;

  const stopCameraStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const closeCamera = () => {
    stopCameraStream();
    setCameraOpen(false);
    setCameraError(null);
  };

  const openCamera = async () => {
    // Call getUserMedia directly from the click handler so the browser shows its permission prompt.
    setCameraError(null);
    setCameraOpen(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(describeMediaAccessError(new Error('Camera API unavailable'), 'camera'));
      return;
    }
    try {
      stopCameraStream();
      const stream = await getUserMediaWithTimeout(
        { video: { facingMode: { ideal: 'environment' } } },
        'camera',
      );
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      setCameraError(describeMediaAccessError(err, 'camera'));
    }
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const snapFromWebcam = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    addScanDataUrl(canvas.toDataURL('image/jpeg', 0.92));
    closeCamera();
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const langLabel =
        ocrMode === 'ENGLISH'
          ? 'English'
          : ocrMode === 'HINDI'
            ? 'Hindi'
            : ocrMode === 'MARATHI'
              ? 'Marathi'
              : 'Auto EN/HI/MR';
      const newDocId = await saveScanSession(docTitle.trim() || 'Scanned Document', langLabel);
      if (newDocId) {
        navigate({ name: 'document_editor', docId: newDocId });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => (cameraOpen ? closeCamera() : void openCamera())}
            className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)]"
          >
            <Camera className="h-4 w-4" />
            <span>{cameraOpen ? 'Close Camera' : 'Camera Scan'}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
          >
            <FileImage className="h-4 w-4 text-[var(--pv-primary)]" />
            <span>Add Photos / PDF</span>
          </button>

          <button
            type="button"
            onClick={addSyntheticScanPage}
            className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
          >
            <PlusSquare className="h-4 w-4 text-[var(--pv-amber)]" />
            <span>Sample Page</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
              const images = files.filter((f) => !pdfs.includes(f));
              images.forEach((f) => void addScanFile(f));
              if (pdfs.length > 0) {
                setPdfImporting(true);
                void (async () => {
                  let added = 0;
                  for (const pdf of pdfs) {
                    try {
                      const bytes = new Uint8Array(await pdf.arrayBuffer());
                      const pages = await renderPdfToImages(bytes, { maxPages: 20, scale: 1.6, quality: 0.85 });
                      pages.forEach((p) => {
                        addScanDataUrl(p.dataUrl);
                        added += 1;
                      });
                    } catch (err) {
                      setCameraError(
                        `Could not render '${pdf.name}': ${err instanceof Error ? err.message : 'unreadable PDF'}`,
                      );
                    }
                  }
                  setPdfImporting(false);
                  if (added > 0) {
                    setDocTitle((prev) => (prev.startsWith('Scanned Record') ? pdfs[0].name.replace(/\.pdf$/i, '') : prev));
                  }
                })();
              }
              e.target.value = '';
            }}
          />
        </div>

        <span className="font-mono-tabular text-xs text-[var(--pv-text-muted)]">
          {pdfImporting ? 'Importing PDF pages…' : `${scanPages.length} page(s)`}
        </span>
      </section>

      {cameraOpen && (
        <section className="space-y-3 rounded-[18px] border border-[var(--pv-primary)]/45 bg-[var(--pv-surface)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--pv-text)]">Camera Viewfinder</span>
            <button
              type="button"
              onClick={closeCamera}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--pv-fill)] text-[var(--pv-text-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {cameraError ? (
            <div className="space-y-2">
              <DisclaimerBanner
                tone="warning"
                text={`${cameraError} You can also use "Add Photos / PDF" or "Sample Page" instead.`}
              />
              <button
                type="button"
                onClick={() => void openCamera()}
                className="ios-press min-h-[46px] w-full rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                Allow Camera Access / Retry
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <video
                ref={(el) => {
                  videoRef.current = el;
                  if (el && streamRef.current) el.srcObject = streamRef.current;
                }}
                autoPlay
                playsInline
                muted
                className="max-h-80 w-full rounded-[14px] bg-black object-contain"
              />
              <button
                type="button"
                onClick={snapFromWebcam}
                className="ios-press min-h-[46px] w-full rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                Capture Page Frame
              </button>
            </div>
          )}
        </section>
      )}

      {scanPages.length === 0 ? (
        <EmptyVaultState
          icon={<ScanText className="h-5 w-5" />}
          title="Scan queue is empty"
          description="Capture pages via camera, pick images or PDFs, or insert the sample verification page to run EN/HI/MR OCR and export DOCX/Searchable PDF."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-4">
            <SectionHeader title="Pages" subtitle="Rotate, crop, denoise, contrast & reorder" />
            <div className="space-y-2">
              {scanPages.map((pg, idx) => {
                const isSelected = selectedPage?.pageId === pg.pageId;
                return (
                  <div
                    key={pg.pageId}
                    onClick={() => setSelectedId(pg.pageId)}
                    className={`flex cursor-pointer items-center gap-3 rounded-[14px] border p-2.5 transition-colors ${
                      isSelected
                        ? 'border-[var(--pv-primary)] bg-[var(--pv-primary-container)]'
                        : 'border-[var(--pv-border)]/70 bg-[var(--pv-surface)]'
                    }`}
                  >
                    <img
                      src={pg.displayDataUrl}
                      alt={`Page ${idx + 1}`}
                      className="h-16 w-12 shrink-0 rounded-[8px] border border-[var(--pv-border)] bg-white object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono-tabular text-xs font-semibold text-[var(--pv-text)]">
                        Page {idx + 1}
                      </div>
                      <div className="text-[11px] text-[var(--pv-text-muted)]">
                        {pg.rotationDeg}° {pg.enhanced ? '· Enhanced' : ''}
                        {pg.ocrOutput ? ` · ${pg.ocrOutput.rawText.length} chars` : ''}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          title="Rotate 90°"
                          onClick={(e) => {
                            e.stopPropagation();
                            void rotateScanPage(pg.pageId);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--pv-fill)] text-[var(--pv-text-secondary)] hover:text-[var(--pv-primary)]"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Auto Crop Page Edges"
                          onClick={(e) => {
                            e.stopPropagation();
                            void cropScanPage(pg.pageId);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--pv-fill)] text-[var(--pv-text-secondary)] hover:text-[var(--pv-primary)]"
                        >
                          <Crop className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Denoise & Deskew"
                          onClick={(e) => {
                            e.stopPropagation();
                            void denoiseScanPage(pg.pageId, 0);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--pv-fill)] text-[var(--pv-text-secondary)] hover:text-[var(--pv-primary)]"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Enhance Contrast"
                          onClick={(e) => {
                            e.stopPropagation();
                            void enhanceScanPage(pg.pageId);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--pv-fill)] text-[var(--pv-text-secondary)] hover:text-[var(--pv-primary)]"
                        >
                          <Contrast className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Move Up"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveScanPageUp(pg.pageId);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--pv-fill)] text-[var(--pv-text-secondary)] hover:text-[var(--pv-primary)] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Remove Page"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeScanPage(pg.pageId);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--pv-crimson)]/15 text-[var(--pv-crimson)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-8">
            {selectedPage && (
              <div className="overflow-hidden rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
                <img
                  src={selectedPage.displayDataUrl}
                  alt="Selected scan preview"
                  className="mx-auto max-h-96 rounded-[10px] bg-white object-contain"
                />
              </div>
            )}

            <div className="space-y-3.5 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="max-w-full overflow-x-auto pb-1">
                  <IosSegmentedControl
                    options={OCR_LANGUAGE_OPTIONS.map((o) => ({ value: o.mode, label: o.label }))}
                    value={ocrMode}
                    onChange={setOcrMode}
                    ariaLabel="OCR language mode"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void runOfflineOcr(ocrMode)}
                  disabled={ocrBusy}
                  className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)] disabled:opacity-50"
                >
                  <ScanText className="h-4 w-4" />
                  <span>{ocrBusy ? 'Running OCR…' : 'Run Offline OCR'}</span>
                </button>
              </div>

              {selectedPage?.ocrOutput && (
                <div className="rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3.5 text-xs">
                  <div className="font-mono-tabular mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--pv-text-muted)]">
                    <span>Engine: {selectedPage.ocrOutput.engineUsed}</span>
                    <span>
                      {selectedPage.ocrOutput.scriptStyle === 'HANDWRITTEN_EXPERIMENTAL'
                        ? 'Script: Handwritten (Experimental)'
                        : 'Script: Printed Text Likely'}
                    </span>
                    <span>
                      Confidence:{' '}
                      {selectedPage.ocrOutput.avgConfidence >= 0
                        ? `${Math.round(selectedPage.ocrOutput.avgConfidence * 100)}%`
                        : 'n/a'}
                    </span>
                  </div>
                  <pre className="font-devanagari max-h-44 overflow-y-auto whitespace-pre-wrap text-[var(--pv-text)]">
                    {selectedPage.ocrOutput.rawText || '(No text detected or OCR language pack unavailable offline.)'}
                  </pre>
                </div>
              )}

              <IosGroupedSection>
                <div className="px-4 py-2.5">
                  <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                    Document Title
                  </label>
                  <input
                    type="text"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    className="mt-0.5 w-full bg-transparent text-sm text-[var(--pv-text)] outline-none"
                  />
                </div>
              </IosGroupedSection>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void exportSearchableScanPdf(docTitle)}
                  disabled={!can('EXPORT')}
                  className="ios-press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-[var(--pv-fill)] px-4 py-2.5 text-xs font-semibold text-[var(--pv-text)] disabled:opacity-40"
                >
                  <FileOutput className="h-4 w-4 text-[var(--pv-primary)]" />
                  <span>Export Searchable PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving || !can('CREATE')}
                  className="ios-press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-[var(--pv-positive-fill)] px-4 py-2.5 text-xs font-semibold text-[var(--pv-on-positive)] disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Encrypting…' : 'Save Originals + OCR to Vault'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

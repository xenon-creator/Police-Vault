import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FolderDown, Trash2 } from 'lucide-react';
import {
  EXPORT_DESTINATION_LABEL,
  EXPORT_DESTINATION_NOTE,
  EXPORT_HISTORY_EVENT,
  OPEN_EXPORTS_EVENT,
  clearExportHistory,
  getExportBytes,
  getExportHistory,
  type ExportRecord,
} from '../core/storage/exportHistory';
import { saveBytesToDownloads } from '../core/storage/vaultFileStore';
import { DisclaimerBanner, ModalDialog } from './VaultUi';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatWhen(ts: number): string {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return new Date(ts).toISOString();
  }
}

export const ExportCenter: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<ExportRecord[]>(() => getExportHistory());
  const [latestId, setLatestId] = useState<string | null>(null);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      setHistory(getExportHistory());
      const detail = (ev as CustomEvent<{ record?: ExportRecord }>).detail;
      if (detail?.record) {
        setLatestId(detail.record.id);
        setOpen(true);
      }
    };
    const onOpen = () => {
      setHistory(getExportHistory());
      setOpen(true);
    };
    window.addEventListener(EXPORT_HISTORY_EVENT, onUpdated);
    window.addEventListener(OPEN_EXPORTS_EVENT, onOpen);
    return () => {
      window.removeEventListener(EXPORT_HISTORY_EVENT, onUpdated);
      window.removeEventListener(OPEN_EXPORTS_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setHistory(getExportHistory());
  }, [open]);

  const latest = latestId ? history.find((r) => r.id === latestId) ?? null : null;

  const handleRedownload = (record: ExportRecord) => {
    const stored = getExportBytes(record.id);
    if (!stored) return;
    // Reuse the raw download helper so it does not create a duplicate history entry.
    saveBytesToDownloads(stored.bytes, stored.fileName, stored.mime);
  };

  const handleClear = () => {
    clearExportHistory();
    setHistory([]);
    setLatestId(null);
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => setOpen(false)}
      title="Exported Files & Storage Location"
      subtitle={`Saved to: ${EXPORT_DESTINATION_LABEL}`}
      footer={
        <>
          {history.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-crimson)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear History</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
          >
            Close
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {latest && (
          <DisclaimerBanner
            tone="success"
            title={`Exported: ${latest.fileName}`}
            text={`${formatBytes(latest.sizeBytes)} · Saved to: ${latest.destination}. ${EXPORT_DESTINATION_NOTE}`}
          />
        )}

        {!latest && (
          <DisclaimerBanner
            tone="info"
            title="Where exports are stored"
            text={EXPORT_DESTINATION_NOTE}
          />
        )}

        {history.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[16px] border border-[var(--pv-border)]/60 bg-[var(--pv-bg)] px-6 py-8 text-center">
            <FolderDown className="mb-2 h-6 w-6 text-[var(--pv-primary)]" />
            <div className="text-sm font-semibold text-[var(--pv-text)]">No exports yet</div>
            <p className="mt-1 max-w-xs text-xs text-[var(--pv-text-muted)]">
              PDFs, DOCX files, CSVs, images and backups you export will appear here with their saved location.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="px-1 text-xs font-medium text-[var(--pv-text-muted)]">
              Recent Exports ({history.length})
            </div>
            <div className="divide-y divide-[var(--pv-border)] overflow-hidden rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-bg)]">
              {history.map((rec) => {
                const stored = getExportBytes(rec.id);
                return (
                  <div key={rec.id} className="flex items-start gap-2.5 px-3.5 py-3 text-xs">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pv-emerald)]" />
                    <div className="min-w-0 flex-1">
                      <div className="break-all font-mono-tabular font-semibold text-[var(--pv-text)]">
                        {rec.fileName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--pv-text-muted)]">
                        {formatBytes(rec.sizeBytes)} · {formatWhen(rec.exportedAt)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--pv-text-secondary)]">
                        Location: {rec.destination}
                      </div>
                    </div>
                    {stored && (
                      <button
                        type="button"
                        onClick={() => handleRedownload(rec)}
                        className="ios-press inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pv-primary)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Save Again</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="px-1 text-[11px] leading-snug text-[var(--pv-text-muted)]">
              "Save Again" works during the current session. Older files stay where you saved them.
            </p>
          </div>
        )}
      </div>
    </ModalDialog>
  );
};

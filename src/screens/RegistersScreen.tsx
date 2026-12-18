import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { BookOpen, Download, FileSpreadsheet, Layers, Plus } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import { generateDocxBytes } from '../engines/docxEngine';
import { generateTextPdfBytes } from '../engines/pdfEngine';
import { detectDelimiter, splitCsvLine } from '../engines/forensicEngine';
import {
  EmptyVaultState,
  IosGroupedSection,
  IosSegmentedControl,
  ModalDialog,
} from '../components/VaultUi';

export const RegistersScreen: React.FC = () => {
  const { db, addRegisterEntry, postStatus } = useVault();

  const [selectedRegId, setSelectedRegId] = useState<string>(db.registers[0]?.registerId ?? '');
  const [showAddModal, setShowAddModal] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchTitlePrefix, setBatchTitlePrefix] = useState('Station Notice');
  const [batchCsv, setBatchCsv] = useState(
    'name,cr_no,date,remarks\nSample Citizen A,CR-2026-01,2026-12-18,Routine notice\nSample Citizen B,CR-2026-02,2026-12-18,Follow-up verification',
  );
  const [batchBusy, setBatchBusy] = useState(false);

  const activeReg =
    db.registers.find((r) => r.registerId === selectedRegId) ?? db.registers[0] ?? null;

  const columns = useMemo(() => {
    if (!activeReg) return [] as string[];
    try {
      return JSON.parse(activeReg.columnsJson) as string[];
    } catch {
      return [];
    }
  }, [activeReg]);

  const rows = useMemo(
    () =>
      activeReg
        ? db.registerRows
            .filter((r) => r.registerId === activeReg.registerId)
            .sort((a, b) => b.serialNo - a.serialNo)
        : [],
    [db.registerRows, activeReg],
  );

  const openAddModal = () => {
    const init: Record<string, string> = {};
    for (const col of columns) init[col] = '';
    setFormValues(init);
    setShowAddModal(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReg) return;
    await addRegisterEntry(activeReg.registerId, formValues);
    setShowAddModal(false);
  };

  const handleExportCsv = () => {
    if (!activeReg) return;
    const header = ['Serial No', ...columns, 'Edited At UTC'].join(',');
    const body = rows.map((r) => {
      let parsed: Record<string, string> = {};
      try {
        parsed = JSON.parse(r.valuesJson) as Record<string, string>;
      } catch {
        // ignore
      }
      const cells = [
        String(r.serialNo),
        ...columns.map((c) => `"${(parsed[c] ?? '').replace(/"/g, '""')}"`),
        `"${formatUtcDisplay(r.editedAt)}"`,
      ];
      return cells.join(',');
    });
    const csv = [header, ...body].join('\n');
    triggerBrowserDownload(
      new TextEncoder().encode(csv),
      `${activeReg.type.toLowerCase()}_register.csv`,
      'text/csv',
    );
    postStatus(`Exported ${activeReg.name} CSV.`);
  };

  const handleExportPdf = () => {
    if (!activeReg) return;
    const lines = rows.map((r) => {
      let parsed: Record<string, string> = {};
      try {
        parsed = JSON.parse(r.valuesJson) as Record<string, string>;
      } catch {
        // ignore
      }
      const summary = columns.map((c) => `${c}: ${parsed[c] || '-'}`).join(' | ');
      return `#${r.serialNo} (${formatUtcDisplay(r.editedAt)}): ${summary}`;
    });
    const bytes = generateTextPdfBytes(
      activeReg.name,
      lines.length > 0 ? lines : ['No entries logged in this register yet.'],
    );
    triggerBrowserDownload(bytes, `${activeReg.type.toLowerCase()}_register.pdf`, 'application/pdf');
    postStatus(`Exported ${activeReg.name} PDF.`);
  };

  const handleBatchGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = batchCsv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      postStatus('Provide a CSV header row and at least one data row.');
      return;
    }
    setBatchBusy(true);
    try {
      const delim = detectDelimiter(lines[0]);
      const headers = splitCsvLine(lines[0], delim);
      const zip = new JSZip();
      for (let i = 1; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i], delim);
        const bodyLines = headers.map((h, idx) => `${h}: ${cols[idx] ?? ''}`);
        const docx = await generateDocxBytes({
          title: `${batchTitlePrefix} #${i}`,
          paragraphs: [
            { text: `${batchTitlePrefix.toUpperCase()} — BATCH ENTRY #${i}`, isHeading: true },
            ...bodyLines.map((l) => ({ text: l })),
          ],
        });
        zip.file(`${batchTitlePrefix.replace(/\s+/g, '_')}_${i}.docx`, docx);
      }
      const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
      triggerBrowserDownload(zipBytes, `${batchTitlePrefix.replace(/\s+/g, '_')}_batch_docx.zip`, 'application/zip');
      postStatus(`Generated ${lines.length - 1} DOCX files in batch ZIP.`);
      setShowBatchModal(false);
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="max-w-full overflow-x-auto pb-1">
        <IosSegmentedControl
          options={db.registers.map((r) => ({ value: r.registerId, label: r.name }))}
          value={activeReg?.registerId ?? ''}
          onChange={setSelectedRegId}
          ariaLabel="Station registers"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-3.5">
        <div className="text-xs">
          <span className="font-semibold text-[var(--pv-text)]">{activeReg?.name}</span>
          <span className="font-mono-tabular ml-2 text-[var(--pv-text-muted)]">· {rows.length} entries</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddModal}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-primary)] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-[#090B0F]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Entry</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBatchModal(true)}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--pv-primary)]" />
            <span>Batch DOCX</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyVaultState
          icon={<BookOpen className="h-5 w-5" />}
          title={`No entries in ${activeReg?.name ?? 'register'}`}
          description="Add a serial-numbered register entry or export CSV/PDF logs."
          action={
            <button
              type="button"
              onClick={openAddModal}
              className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              Log First Entry
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--pv-border)] bg-[var(--pv-bg)]/40 text-[11px] font-semibold text-[var(--pv-text-muted)]">
                <th className="px-3.5 py-2.5">#</th>
                {columns.map((c) => (
                  <th key={c} className="px-3.5 py-2.5 whitespace-nowrap">
                    {c}
                  </th>
                ))}
                <th className="px-3.5 py-2.5 whitespace-nowrap">Logged UTC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pv-border)]">
              {rows.map((r) => {
                let parsed: Record<string, string> = {};
                try {
                  parsed = JSON.parse(r.valuesJson) as Record<string, string>;
                } catch {
                  // ignore
                }
                return (
                  <tr key={r.rowId} className="hover:bg-[var(--pv-surface-variant)]/40">
                    <td className="font-mono-tabular px-3.5 py-3 font-semibold text-[var(--pv-primary)]">
                      {r.serialNo}
                    </td>
                    {columns.map((c) => (
                      <td key={c} className="font-devanagari px-3.5 py-3 text-[var(--pv-text)]">
                        {parsed[c] || '—'}
                      </td>
                    ))}
                    <td className="font-mono-tabular px-3.5 py-3 whitespace-nowrap text-[var(--pv-text-muted)]">
                      {formatUtcDisplay(r.editedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Entry Sheet */}
      <ModalDialog
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={`New Entry · ${activeReg?.name ?? ''}`}
        subtitle="Assigns next serial number & logs to audit chain"
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          <IosGroupedSection>
            {columns.map((col) => (
              <div key={col} className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">{col}</label>
                <input
                  type="text"
                  value={formValues[col] ?? ''}
                  onChange={(e) => setFormValues((prev) => ({ ...prev, [col]: e.target.value }))}
                  className="font-devanagari mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
            ))}
          </IosGroupedSection>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              Save Serial Entry
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Batch DOCX Sheet */}
      <ModalDialog
        open={showBatchModal}
        onClose={() => setShowBatchModal(false)}
        title="Batch DOCX Generator"
        subtitle="Converts CSV rows into individual .docx files inside a ZIP archive"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleBatchGenerate} className="space-y-3.5">
          <IosGroupedSection>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                Document Title Prefix
              </label>
              <input
                type="text"
                required
                value={batchTitlePrefix}
                onChange={(e) => setBatchTitlePrefix(e.target.value)}
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
          </IosGroupedSection>
          <div>
            <label className="mb-1 block px-1 text-xs font-medium text-[var(--pv-text-muted)]">
              CSV Rows (Header + Data)
            </label>
            <textarea
              rows={7}
              required
              value={batchCsv}
              onChange={(e) => setBatchCsv(e.target.value)}
              className="font-mono-tabular w-full rounded-[14px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3 text-xs text-[var(--pv-text)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBatchModal(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={batchBusy}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              {batchBusy ? 'Generating ZIP…' : 'Generate Batch ZIP'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { BookOpen, Columns3, Download, Edit3, FileSpreadsheet, Layers, Plus } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import { generateDocxBytes } from '../engines/docxEngine';
import { generateTextPdfBytes } from '../engines/pdfEngine';
import { detectDelimiter, splitCsvLine } from '../engines/forensicEngine';
import { buildSpreadsheetXmlBytes } from '../engines/pdfUtilitiesEngine';
import type { RegisterRowEntity } from '../core/types';
import {
  EmptyVaultState,
  IosGroupedSection,
  IosSearchBar,
  IosSegmentedControl,
  ModalDialog,
} from '../components/VaultUi';

type RowHistoryItem =
  | string
  | {
      editedAt: number;
      actor: string;
      previous: Record<string, string>;
    };

export const RegistersScreen: React.FC = () => {
  const { db, can, addRegisterEntry, addCustomRegisterColumn, updateRegisterRow, postStatus } = useVault();

  const [selectedRegId, setSelectedRegId] = useState<string>(db.registers[0]?.registerId ?? '');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'SERIAL_DESC' | 'SERIAL_ASC' | 'EDITED_DESC' | 'EDITED_ASC'>('SERIAL_DESC');
  const [showAddModal, setShowAddModal] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [editingRow, setEditingRow] = useState<RegisterRowEntity | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [showColModal, setShowColModal] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchTitlePrefix, setBatchTitlePrefix] = useState('Station Notice');
  const [batchCsv, setBatchCsv] = useState(
    'name,cr_no,date,remarks\nSample Citizen A,CR-2026-01,2026-12-18,Routine notice\nSample Citizen B,CR-2026-02,2026-12-18,Follow-up verification',
  );
  const [batchBusy, setBatchBusy] = useState(false);

  const canCreate = can('CREATE');
  const canEdit = can('EDIT');
  const canExport = can('EXPORT');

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

  const rows = useMemo(() => {
    if (!activeReg) return [] as RegisterRowEntity[];
    const q = searchQuery.trim().toLowerCase();
    return db.registerRows
      .filter((r) => r.registerId === activeReg.registerId)
      .filter((r) => {
        if (!q) return true;
        return `${r.serialNo} ${r.valuesJson}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sortBy === 'SERIAL_ASC') return a.serialNo - b.serialNo;
        if (sortBy === 'EDITED_DESC') return b.editedAt - a.editedAt;
        if (sortBy === 'EDITED_ASC') return a.editedAt - b.editedAt;
        return b.serialNo - a.serialNo;
      });
  }, [db.registerRows, activeReg, searchQuery, sortBy]);

  const openAddModal = () => {
    const init: Record<string, string> = {};
    for (const col of columns) init[col] = '';
    setFormValues(init);
    setShowAddModal(true);
  };

  const openEditModal = (row: RegisterRowEntity) => {
    let parsed: Record<string, string> = {};
    try {
      parsed = JSON.parse(row.valuesJson) as Record<string, string>;
    } catch {
      parsed = {};
    }
    const init: Record<string, string> = {};
    for (const col of columns) init[col] = parsed[col] ?? '';
    setEditValues(init);
    setEditingRow(row);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReg || !canCreate) return;
    await addRegisterEntry(activeReg.registerId, formValues);
    setShowAddModal(false);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow || !canEdit) return;
    await updateRegisterRow(editingRow.rowId, editValues);
    setEditingRow(null);
  };

  const handleAddColumnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReg || !newColumnName.trim() || !canEdit) return;
    await addCustomRegisterColumn(activeReg.registerId, newColumnName.trim());
    setNewColumnName('');
    setShowColModal(false);
  };

  const handleExportCsv = () => {
    if (!activeReg || !canExport) {
      postStatus('Export disabled by role or department policy.');
      return;
    }
    const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const header = ['Serial No', ...columns, 'Edited At UTC'].map(csvCell).join(',');
    const body = rows.map((r) => {
      let parsed: Record<string, string> = {};
      try {
        parsed = JSON.parse(r.valuesJson) as Record<string, string>;
      } catch {
        // ignore
      }
      const cells = [
        String(r.serialNo),
        ...columns.map((c) => csvCell(parsed[c] ?? '')),
        csvCell(formatUtcDisplay(r.editedAt)),
      ];
      return cells.join(',');
    });
    const csv = `\uFEFF${[header, ...body].join('\n')}`;
    triggerBrowserDownload(
      new TextEncoder().encode(csv),
      `${activeReg.type.toLowerCase()}_register.csv`,
      'text/csv',
    );
    postStatus(`Exported ${activeReg.name} CSV.`);
  };

  const handleExportExcel = () => {
    if (!activeReg || !canExport) {
      postStatus('Export disabled by role or department policy.');
      return;
    }
    const headers = ['Serial No', ...columns, 'Edited At UTC'];
    const matrix = rows.map((r) => {
      let parsed: Record<string, string> = {};
      try {
        parsed = JSON.parse(r.valuesJson) as Record<string, string>;
      } catch {
        // ignore
      }
      return [
        String(r.serialNo),
        ...columns.map((c) => parsed[c] ?? ''),
        formatUtcDisplay(r.editedAt),
      ];
    });
    const xlsBytes = buildSpreadsheetXmlBytes(activeReg.name, headers, matrix);
    triggerBrowserDownload(
      xlsBytes,
      `${activeReg.type.toLowerCase()}_register.xls`,
      'application/vnd.ms-excel',
    );
    postStatus(`Exported ${activeReg.name} Excel (.xls).`);
  };

  const handleExportPdf = () => {
    if (!activeReg || !canExport) {
      postStatus('Export disabled by role or department policy.');
      return;
    }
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
    if (!canCreate || !canExport) {
      postStatus('Batch DOCX generation requires CREATE & EXPORT permission.');
      return;
    }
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

  const editingHistory: RowHistoryItem[] = useMemo(() => {
    if (!editingRow) return [];
    try {
      return JSON.parse(editingRow.historyJson) as RowHistoryItem[];
    } catch {
      return [];
    }
  }, [editingRow]);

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

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[200px] flex-1">
          <IosSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={`Filter ${activeReg?.name ?? 'register'} rows by serial no or any column…`}
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          aria-label="Sort register rows"
          className="min-h-[44px] rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-3 text-xs text-[var(--pv-text)]"
        >
          <option value="SERIAL_DESC">Serial: Newest first</option>
          <option value="SERIAL_ASC">Serial: Oldest first</option>
          <option value="EDITED_DESC">Edited: Latest first</option>
          <option value="EDITED_ASC">Edited: Earliest first</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-3.5">
        <div className="text-xs">
          <span className="font-semibold text-[var(--pv-text)]">{activeReg?.name}</span>
          <span className="font-mono-tabular ml-2 text-[var(--pv-text-muted)]">· {rows.length} entries</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canCreate}
            onClick={openAddModal}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-primary-fill)] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Entry</span>
          </button>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => setShowColModal(true)}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
          >
            <Columns3 className="h-3.5 w-3.5 text-[var(--pv-primary)]" />
            <span>+ Column</span>
          </button>
          <button
            type="button"
            disabled={!canCreate}
            onClick={() => setShowBatchModal(true)}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--pv-primary)]" />
            <span>Batch DOCX</span>
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={handleExportCsv}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={handleExportExcel}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--pv-emerald)]" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={handleExportPdf}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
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
          description="Add a serial-numbered register entry or adjust the search filter."
          action={
            canCreate && (
              <button
                type="button"
                onClick={openAddModal}
                className="ios-press min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                Log First Entry
              </button>
            )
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
                <th className="px-3.5 py-2.5 whitespace-nowrap">Edit / History</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pv-border)]">
              {rows.map((r) => {
                let parsed: Record<string, string> = {};
                let histCount = 0;
                try {
                  parsed = JSON.parse(r.valuesJson) as Record<string, string>;
                  histCount = (JSON.parse(r.historyJson) as unknown[]).length;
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
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 py-1 text-[11px] font-medium text-[var(--pv-text)]"
                      >
                        <Edit3 className="h-3 w-3 text-[var(--pv-primary)]" />
                        <span>{histCount > 0 ? `History (${histCount})` : 'Edit'}</span>
                      </button>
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
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              Save Serial Entry
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Row & Immutable History Modal */}
      <ModalDialog
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={editingRow ? `Edit Serial #${editingRow.serialNo}` : 'Edit Row'}
        subtitle="Updates preserve an immutable edit-history trail"
        maxWidthClass="max-w-xl"
      >
        {editingRow && (
          <div className="space-y-4">
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <IosGroupedSection>
                {columns.map((col) => (
                  <div key={col} className="px-4 py-2.5">
                    <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">{col}</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={editValues[col] ?? ''}
                      onChange={(e) => setEditValues((prev) => ({ ...prev, [col]: e.target.value }))}
                      className="font-devanagari mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none disabled:opacity-60"
                    />
                  </div>
                ))}
              </IosGroupedSection>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
                >
                  Close
                </button>
                {canEdit && (
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
                  >
                    Save Correction
                  </button>
                )}
              </div>
            </form>

            {editingHistory.length > 0 && (
              <IosGroupedSection header={`Prior Revisions (${editingHistory.length})`}>
                {editingHistory.map((h, i) => (
                  <div key={i} className="space-y-1 px-4 py-2.5 text-xs">
                    {typeof h === 'string' ? (
                      <div className="font-mono-tabular text-[11px] text-[var(--pv-text-secondary)]">
                        {h}
                      </div>
                    ) : (
                      <>
                        <div className="font-mono-tabular text-[11px] text-[var(--pv-primary)]">
                          {formatUtcDisplay(h.editedAt)} · {h.actor}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[var(--pv-text-secondary)]">
                          {JSON.stringify(h.previous)}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </IosGroupedSection>
            )}
          </div>
        )}
      </ModalDialog>

      {/* Add Custom Column Modal */}
      <ModalDialog
        open={showColModal}
        onClose={() => setShowColModal(false)}
        title={`Add Column · ${activeReg?.name ?? ''}`}
        subtitle="Extends register schema offline without overwriting prior rows"
      >
        <form onSubmit={handleAddColumnSubmit} className="space-y-4">
          <IosGroupedSection>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                Column Label
              </label>
              <input
                type="text"
                required
                value={newColumnName}
                onChange={(e) => setNewColumnName(e.target.value)}
                placeholder="e.g. Magistrate Ref / Court Date"
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
          </IosGroupedSection>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowColModal(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              Add Column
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
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              {batchBusy ? 'Generating ZIP…' : 'Generate Batch ZIP'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

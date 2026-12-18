import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FlaskConical,
  Network,
  RadioTower,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { ForensicDatasetEntity } from '../core/types';
import { formatDurationSeconds, formatUtcDisplay } from '../core/timeAndId';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import { generateDocxBytes } from '../engines/docxEngine';
import { generateTextPdfBytes } from '../engines/pdfEngine';
import { CAUTION_LIBRARY, type DataQualityReport } from '../engines/forensicEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  IosGroupedSection,
  IosSegmentedControl,
  MetricReadout,
  SectionHeader,
} from '../components/VaultUi';

type ForensicTab = 'DATA' | 'CDR_IPDR' | 'TOWERS_TIME' | 'GRAPH';

function maskIdentifier(val: string, masked: boolean): string {
  if (!masked || val.length <= 4) return val;
  return `${val.slice(0, 3)}••••${val.slice(-3)}`;
}

export const ForensicSuiteScreen: React.FC = () => {
  const {
    db,
    forensicState,
    importForensicCsv,
    loadSyntheticForensics,
    analyzeForensicDataset,
    postStatus,
  } = useVault();

  const [tab, setTab] = useState<ForensicTab>('DATA');
  const [importKind, setImportKind] = useState<ForensicDatasetEntity['kind']>('CDR');
  const [masked, setMasked] = useState(true);
  const [selectedContactRows, setSelectedContactRows] = useState<{ label: string; rows: string[] } | null>(null);
  const [selectedGraphNode, setSelectedGraphNode] = useState<string | null>(null);
  const [graphZoom, setGraphZoom] = useState(1);
  const [busy, setBusy] = useState(false);

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadCsv = async (file: File) => {
    setBusy(true);
    try {
      const csvText = await file.text();
      await importForensicCsv(file.name, importKind, csvText);
      setTab('CDR_IPDR');
    } finally {
      setBusy(false);
    }
  };

  const buildReportLines = (): string[] => {
    const lines: string[] = [
      'POLICE VAULT — FORENSIC ANALYSIS SUMMARY REPORT',
      `Generated UTC: ${formatUtcDisplay(Date.now())}`,
      'NOTICE: Derived analytics only. Corroboration and subscriber verification required.',
      '',
    ];
    if (forensicState.cdrResult) {
      lines.push(`CDR Records: ${forensicState.cdrResult.totalRecords}`);
      lines.push(`Total Duration: ${formatDurationSeconds(forensicState.cdrResult.totalDurationSec)}`);
      lines.push(`Missed / Zero-sec Calls: ${forensicState.cdrResult.missedCount}`);
      lines.push('--- Contact Summaries ---');
      for (const c of forensicState.cdrResult.contactSummaries) {
        lines.push(
          `${maskIdentifier(c.number, masked)}: ${c.totalCalls} calls (IN:${c.incomingCount}, OUT:${c.outgoingCount}, MISSED:${c.missedCount}, ${formatDurationSeconds(c.totalDurationSec)}) [${c.sourceRows.join(', ')}]`,
        );
      }
      lines.push('--- Rule-Based Anomaly Flags ---');
      for (const f of forensicState.cdrResult.anomalyFlags) {
        lines.push(`${f.ruleName}: ${f.observedValue} — CAUTION: ${CAUTION_LIBRARY[f.cautionKey]}`);
      }
    }
    if (forensicState.ipdrResult) {
      lines.push('');
      lines.push(`IPDR Sessions: ${forensicState.ipdrResult.totalSessions}`);
      lines.push(`Missing CGNAT Translated Port: ${forensicState.ipdrResult.missingPortCount}`);
      for (const lim of forensicState.ipdrResult.limitations) {
        lines.push(`LIMITATION: ${lim}`);
      }
    }
    return lines;
  };

  const handleExportPdfReport = () => {
    const bytes = generateTextPdfBytes('Forensic Analysis Summary', buildReportLines());
    triggerBrowserDownload(bytes, 'forensic_analysis_report.pdf', 'application/pdf');
    postStatus('Exported forensic_analysis_report.pdf');
  };

  const handleExportDocxReport = async () => {
    const bytes = await generateDocxBytes({
      title: 'Forensic Analysis Summary',
      paragraphs: buildReportLines().map((line, i) => ({ text: line, isHeading: i === 0 })),
    });
    triggerBrowserDownload(
      bytes,
      'forensic_analysis_report.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    postStatus('Exported forensic_analysis_report.docx');
  };

  const graphData = useMemo(() => {
    const nodeSet = new Set<string>();
    const edgeMap = new Map<string, { a: string; b: string; count: number; refs: string[] }>();
    for (const r of forensicState.cdrRows) {
      nodeSet.add(r.callingNumber);
      nodeSet.add(r.calledNumber);
      const key = `${r.callingNumber}=>${r.calledNumber}`;
      const existing = edgeMap.get(key) ?? {
        a: r.callingNumber,
        b: r.calledNumber,
        count: 0,
        refs: [],
      };
      existing.count += 1;
      existing.refs.push(`${r.sourceFile}:${r.rowNo} (${r.callType}, ${r.durationSec}s, ${r.tsOriginal})`);
      edgeMap.set(key, existing);
    }
    const nodes = Array.from(nodeSet);
    const radius = 120;
    const cx = 240;
    const cy = 165;
    const coords = new Map<string, { x: number; y: number }>();
    nodes.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, nodes.length) - Math.PI / 2;
      coords.set(n, {
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      });
    });
    return { nodes, edges: Array.from(edgeMap.values()), coords };
  }, [forensicState.cdrRows]);

  const maxHourly = Math.max(1, ...(forensicState.cdrResult?.hourlyDistribution ?? [1]));

  return (
    <div className="space-y-4">
      <DisclaimerBanner
        tone="warning"
        title="Forensic Interpretation Safeguards"
        text="Derived analytics from imported CSVs only. Anomaly flags, tower sectors, and IP logs are investigative aids and never establish guilt."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-full overflow-x-auto pb-1">
          <IosSegmentedControl
            options={[
              { value: 'DATA', label: 'Data' },
              { value: 'CDR_IPDR', label: 'CDR / IPDR' },
              { value: 'TOWERS_TIME', label: 'Towers & Time' },
              { value: 'GRAPH', label: 'Comm Graph' },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel="Forensic workspace tabs"
          />
        </div>

        {(forensicState.cdrResult || forensicState.ipdrResult) && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMasked((m) => !m)}
              className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
            >
              {masked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span>{masked ? 'Unmask' : 'Mask IDs'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdfReport}
              className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportDocxReport()}
              className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>DOCX</span>
            </button>
          </div>
        )}
      </div>

      {tab === 'DATA' && (
        <div className="space-y-4">
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <IosSegmentedControl
                options={[
                  { value: 'CDR', label: 'CDR' },
                  { value: 'IPDR', label: 'IPDR' },
                  { value: 'TOWER_REF', label: 'Tower Ref' },
                ]}
                value={importKind}
                onChange={(k) => setImportKind(k as ForensicDatasetEntity['kind'])}
                ariaLabel="CSV dataset type"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => csvInputRef.current?.click()}
                className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F]"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>{busy ? 'Importing…' : `Import ${importKind}`}</span>
              </button>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv,text/plain"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadCsv(file);
                  e.target.value = '';
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => void loadSyntheticForensics().then(() => setTab('CDR_IPDR'))}
              className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
            >
              <FlaskConical className="h-4 w-4" />
              <span>Load Sample (R12)</span>
            </button>
          </section>

          {db.forensicDatasets.length === 0 ? (
            <EmptyVaultState
              icon={<Database className="h-5 w-5" />}
              title="No forensic CSV datasets imported"
              description="Upload CDR, IPDR, or Tower Reference CSV files or load the synthetic training fixtures."
            />
          ) : (
            <IosGroupedSection header="Imported Datasets">
              {db.forensicDatasets.map((ds) => {
                let qr: DataQualityReport | null = null;
                try {
                  qr = JSON.parse(ds.qualityReportJson) as DataQualityReport;
                } catch {
                  qr = null;
                }
                return (
                  <div key={ds.datasetId} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-semibold text-[var(--pv-text)]">{ds.title}</span>
                          <span className="font-mono-tabular text-xs text-[var(--pv-primary)]">· {ds.kind}</span>
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--pv-text-muted)]">
                          {ds.provider} · {formatUtcDisplay(ds.importedAt)} · {ds.sha256.slice(0, 10)}…
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          analyzeForensicDataset(ds.datasetId);
                          setTab('CDR_IPDR');
                        }}
                        className="ios-press min-h-[38px] rounded-[10px] bg-[var(--pv-primary-container)] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
                      >
                        Analyze
                      </button>
                    </div>

                    {qr && (
                      <div className="font-mono-tabular grid grid-cols-2 gap-2 text-[11px] text-[var(--pv-text-secondary)] sm:grid-cols-5">
                        <div>Total: {qr.totalRows}</div>
                        <div className="text-[var(--pv-emerald)]">Parsed: {qr.parsedRows}</div>
                        <div className={qr.rejectedRows > 0 ? 'text-[var(--pv-crimson)]' : ''}>
                          Rejected: {qr.rejectedRows}
                        </div>
                        <div>Duplicates: {qr.duplicateRows}</div>
                        <div className={qr.timezoneAmbiguityCount > 0 ? 'text-[var(--pv-amber)]' : ''}>
                          TZ Ambig: {qr.timezoneAmbiguityCount}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </IosGroupedSection>
          )}
        </div>
      )}

      {tab === 'CDR_IPDR' && (
        !forensicState.cdrResult && !forensicState.ipdrResult ? (
          <EmptyVaultState
            icon={<Activity className="h-5 w-5" />}
            title="No derived analysis active"
            description="Import a CDR/IPDR dataset or tap Analyze on the Data tab."
          />
        ) : (
          <div className="space-y-5">
            {forensicState.cdrResult && (
              <>
                <section className="grid grid-cols-2 gap-4 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 sm:grid-cols-4">
                  <MetricReadout label="CDR Rows" value={forensicState.cdrResult.totalRecords} accent="primary" />
                  <MetricReadout
                    label="Call Duration"
                    value={formatDurationSeconds(forensicState.cdrResult.totalDurationSec)}
                  />
                  <MetricReadout label="Missed / 0s" value={forensicState.cdrResult.missedCount} accent="amber" />
                  <MetricReadout
                    label="Flags"
                    value={forensicState.cdrResult.anomalyFlags.length}
                    accent={forensicState.cdrResult.anomalyFlags.length > 0 ? 'crimson' : 'default'}
                  />
                </section>

                <section className="space-y-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
                  <SectionHeader title="24-Hour Call Volume (UTC)" />
                  <div className="flex h-36 items-end gap-1 pt-2">
                    {forensicState.cdrResult.hourlyDistribution.map((cnt, hr) => (
                      <div key={hr} className="flex flex-1 flex-col items-center gap-1">
                        <div className="flex h-28 w-full items-end">
                          <div
                            title={`Hour ${hr}:00 UTC — ${cnt} call(s)`}
                            className="w-full rounded-t bg-[var(--pv-primary)]/90 transition-all"
                            style={{ height: `${Math.max(cnt > 0 ? 10 : 2, (cnt / maxHourly) * 100)}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-[9px] text-[var(--pv-text-muted)]">
                          {hr % 3 === 0 ? String(hr).padStart(2, '0') : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-2.5">
                  <SectionHeader
                    title="Counterparty Summary"
                    subtitle="Tap any row to inspect exact CSV line references"
                  />
                  <div className="overflow-x-auto rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--pv-border)] bg-[var(--pv-bg)]/40 text-[11px] font-semibold text-[var(--pv-text-muted)]">
                          <th className="px-4 py-2.5">Counterparty</th>
                          <th className="px-4 py-2.5">Total</th>
                          <th className="px-4 py-2.5">In / Out / Missed</th>
                          <th className="px-4 py-2.5">Duration</th>
                          <th className="px-4 py-2.5">Refs</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pv-border)]">
                        {forensicState.cdrResult.contactSummaries.map((c) => (
                          <tr
                            key={c.number}
                            onClick={() => setSelectedContactRows({ label: maskIdentifier(c.number, masked), rows: c.sourceRows })}
                            className="cursor-pointer hover:bg-[var(--pv-surface-variant)]/40"
                          >
                            <td className="font-mono-tabular px-4 py-3 font-semibold text-[var(--pv-text)]">
                              {maskIdentifier(c.number, masked)}
                            </td>
                            <td className="font-mono-tabular px-4 py-3 text-[var(--pv-primary)]">
                              {c.totalCalls}
                            </td>
                            <td className="font-mono-tabular px-4 py-3 text-[var(--pv-text-secondary)]">
                              {c.incomingCount} / {c.outgoingCount} / {c.missedCount}
                            </td>
                            <td className="font-mono-tabular px-4 py-3 text-[var(--pv-text-secondary)]">
                              {formatDurationSeconds(c.totalDurationSec)}
                            </td>
                            <td className="font-mono-tabular px-4 py-3 text-[var(--pv-text-muted)]">
                              {c.sourceRows.length} row(s)
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {selectedContactRows && (
                    <div className="rounded-[14px] border border-[var(--pv-primary)]/40 bg-[var(--pv-surface)] p-3.5 text-xs">
                      <div className="font-semibold text-[var(--pv-primary)]">
                        Source Row Drill-Down: {selectedContactRows.label}
                      </div>
                      <div className="font-mono-tabular mt-1 text-[var(--pv-text-secondary)]">
                        {selectedContactRows.rows.join(' · ')}
                      </div>
                    </div>
                  )}
                </section>

                {forensicState.cdrResult.anomalyFlags.length > 0 && (
                  <section className="space-y-2.5">
                    <SectionHeader title="Rule-Based Anomaly Flags" />
                    {forensicState.cdrResult.anomalyFlags.map((flag, i) => (
                      <div
                        key={i}
                        className="rounded-[16px] border border-[var(--pv-amber)]/40 bg-[var(--pv-amber)]/10 p-4 text-xs"
                      >
                        <div className="flex items-center gap-2 font-semibold text-[var(--pv-amber)]">
                          <AlertTriangle className="h-4 w-4" />
                          <span>
                            {flag.ruleName} ({flag.threshold}): {flag.observedValue}
                          </span>
                        </div>
                        <p className="mt-1 text-[var(--pv-text)]">
                          Caution: {CAUTION_LIBRARY[flag.cautionKey] ?? CAUTION_LIBRARY.ANOMALY_FLAG}
                        </p>
                        <div className="font-mono-tabular mt-1 text-[11px] text-[var(--pv-text-muted)]">
                          Sources: {flag.sourceRows.join(', ')}
                        </div>
                      </div>
                    ))}
                  </section>
                )}
              </>
            )}

            {forensicState.ipdrResult && (
              <section className="space-y-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
                <SectionHeader title="IPDR Session Summary & Attribution Limits" />
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <MetricReadout label="Sessions" value={forensicState.ipdrResult.totalSessions} accent="primary" />
                  <MetricReadout
                    label="Volume"
                    value={`${(forensicState.ipdrResult.totalBytes / 1024).toFixed(1)} KB`}
                  />
                  <MetricReadout
                    label="Missing CGNAT Port"
                    value={forensicState.ipdrResult.missingPortCount}
                    accent="crimson"
                  />
                </div>
                {forensicState.ipdrResult.limitations.map((lim, idx) => (
                  <DisclaimerBanner key={idx} tone="warning" text={lim} />
                ))}
              </section>
            )}
          </div>
        )
      )}

      {tab === 'TOWERS_TIME' && (
        <div className="space-y-5">
          <section className="space-y-2.5">
            <SectionHeader
              title="Cell-Site Tower Mapping"
              subtitle="Unmapped Cell IDs are flagged UNMAPPED and never guessed"
            />
            {forensicState.cellEvents.length === 0 ? (
              <EmptyVaultState
                icon={<RadioTower className="h-5 w-5" />}
                title="No cell-site events loaded"
                description="Run CDR analysis first to correlate Cell IDs against Tower Reference tables."
              />
            ) : (
              <IosGroupedSection>
                {forensicState.cellEvents.map((ev, i) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div>
                      <div className="font-mono-tabular font-semibold text-[var(--pv-text)]">
                        {maskIdentifier(ev.identifier, masked)} · Cell {ev.cellId}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                        {ev.tsOriginal} · {ev.sourceFile}:{ev.rowNo}
                      </div>
                    </div>
                    <div className="text-right">
                      {ev.mappedTower ? (
                        <>
                          <div className="font-medium text-[var(--pv-emerald)]">
                            {ev.mappedTower.areaLabel} (~{ev.mappedTower.approxRadiusM}m)
                          </div>
                          <div className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                            {ev.mappedTower.provider} · {ev.mappedTower.lacOrTac}
                          </div>
                        </>
                      ) : (
                        <span className="font-mono-tabular font-semibold text-[var(--pv-amber)]">
                          UNMAPPED CELL ID
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </IosGroupedSection>
            )}
          </section>

          <section className="space-y-2.5">
            <SectionHeader
              title="Unified Correlation Timeline"
              subtitle="Chronological UTC ordering across CDR & IPDR"
            />
            {forensicState.timeline.length === 0 ? (
              <DisclaimerBanner text="No timeline events parsed yet." />
            ) : (
              <IosGroupedSection>
                {forensicState.timeline.map((item, idx) => (
                  <div key={idx} className="space-y-1 px-4 py-3 text-xs">
                    <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--pv-text-muted)]">
                      <span className="text-[var(--pv-primary)]">
                        {item.sourceKind} · {item.tsDisplay}
                      </span>
                      <span>{item.sourceRef}</span>
                    </div>
                    <div className="font-mono-tabular text-[var(--pv-text)]">{item.summary}</div>
                    {item.clockOrTzWarning && (
                      <div className="text-[11px] text-[var(--pv-amber)]">
                        Caution: {item.clockOrTzWarning}
                      </div>
                    )}
                  </div>
                ))}
              </IosGroupedSection>
            )}
          </section>
        </div>
      )}

      {tab === 'GRAPH' && (
        graphData.nodes.length === 0 ? (
          <EmptyVaultState
            icon={<Network className="h-5 w-5" />}
            title="No communication graph edges"
            description="Import or analyze a CDR dataset first to visualize counterparty links."
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionHeader
                title="Communication Graph"
                subtitle="Tap any node to inspect source CSV rows"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setGraphZoom((z) => Math.max(0.7, z - 0.15))}
                  aria-label="Zoom out graph"
                  className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--pv-fill)] text-[var(--pv-text)]"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="font-mono-tabular px-2 text-xs text-[var(--pv-text-muted)]">
                  {Math.round(graphZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setGraphZoom((z) => Math.min(1.6, z + 0.15))}
                  aria-label="Zoom in graph"
                  className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--pv-fill)] text-[var(--pv-text)]"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-3">
              <svg viewBox="0 0 480 330" className="w-full rounded-[12px] bg-[var(--pv-bg)]">
                <g transform={`translate(240 165) scale(${graphZoom}) translate(-240 -165)`}>
                  {graphData.edges.map((e, idx) => {
                    const p1 = graphData.coords.get(e.a);
                    const p2 = graphData.coords.get(e.b);
                    if (!p1 || !p2) return null;
                    const active = selectedGraphNode === e.a || selectedGraphNode === e.b;
                    return (
                      <g key={idx}>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke={active ? '#D4AF63' : '#38383A'}
                          strokeWidth={Math.min(5, 1 + e.count * 0.7)}
                        />
                        <text
                          x={(p1.x + p2.x) / 2}
                          y={(p1.y + p2.y) / 2 - 4}
                          fill="#8E8E93"
                          fontSize="9"
                          textAnchor="middle"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {e.count}
                        </text>
                      </g>
                    );
                  })}

                  {graphData.nodes.map((node) => {
                    const pos = graphData.coords.get(node);
                    if (!pos) return null;
                    const isSelected = selectedGraphNode === node;
                    return (
                      <g
                        key={node}
                        onClick={() => setSelectedGraphNode(node)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={isSelected ? 19 : 15}
                          fill={isSelected ? 'rgba(212,175,99,0.22)' : '#1C1C1E'}
                          stroke={isSelected ? '#D4AF63' : '#30D158'}
                          strokeWidth={2}
                        />
                        <text
                          x={pos.x}
                          y={pos.y + 28}
                          fill="#F5F5F7"
                          fontSize="9"
                          textAnchor="middle"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {maskIdentifier(node, masked)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>

            {selectedGraphNode && (
              <IosGroupedSection header={`Source Rows · ${maskIdentifier(selectedGraphNode, masked)}`}>
                {forensicState.cdrRows
                  .filter((r) => r.callingNumber === selectedGraphNode || r.calledNumber === selectedGraphNode)
                  .map((r, i) => (
                    <div key={i} className="font-mono-tabular px-4 py-2.5 text-xs text-[var(--pv-text-secondary)]">
                      {r.sourceFile}:{r.rowNo} · {maskIdentifier(r.callingNumber, masked)} →{' '}
                      {maskIdentifier(r.calledNumber, masked)} ({r.callType}, {r.durationSec}s) @ {r.tsOriginal}
                    </div>
                  ))}
              </IosGroupedSection>
            )}
          </div>
        )
      )}
    </div>
  );
};

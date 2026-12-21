import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSearch,
  FileSpreadsheet,
  FlaskConical,
  Globe,
  Mail,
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
import { CAUTION_LIBRARY, convertJsonRecordsToCsv, type DataQualityReport } from '../engines/forensicEngine';
import {
  analyzeEmailHeaders,
  analyzeUrlDomainIp,
  inspectFileMetadata,
  type EmailHeaderAnalysis,
  type FileMetadataInspection,
  type UrlDomainIpAnalysis,
} from '../engines/forensicAnalyzersEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  IosGroupedSection,
  IosSegmentedControl,
  MetricReadout,
  SectionHeader,
} from '../components/VaultUi';

type ForensicTab = 'DATA' | 'CDR_IPDR' | 'TOWERS_TIME' | 'GRAPH' | 'ANALYZERS';

function maskIdentifier(val: string, masked: boolean): string {
  if (!masked || val.length <= 4) return val;
  return `${val.slice(0, 3)}••••${val.slice(-3)}`;
}

const SAMPLE_EMAIL_HEADER = `Return-Path: <billing@promo-notice.example>
Received: from mail-relay.example (198.51.100.24) by mx.policevault.local; Fri, 18 Dec 2026 09:14:22 +0530
Received: from client-node (203.0.113.77) by mail-relay.example; Fri, 18 Dec 2026 09:13:59 +0530
Authentication-Results: mx.policevault.local; spf=fail (sender IP 198.51.100.24); dkim=pass; dmarc=fail
From: "Urgent Bank Verification" <support@bank-portal.example>
To: duty.officer@station.gov.in
Subject: Urgent Account Verification Notice
Date: Fri, 18 Dec 2026 09:13:50 +0530
Message-ID: <20261218034350.9912@mail-relay.example>`;

export const ForensicSuiteScreen: React.FC = () => {
  const {
    db,
    can,
    forensicState,
    importForensicCsv,
    loadSyntheticForensics,
    analyzeForensicDataset,
    postStatus,
  } = useVault();

  const [tab, setTab] = useState<ForensicTab>('DATA');
  const [importKind, setImportKind] = useState<ForensicDatasetEntity['kind']>('CDR');
  const [masked, setMasked] = useState(true);
  const [reportCaseRef, setReportCaseRef] = useState(db.cases[0]?.crNo ?? 'Unassigned Case');
  const [cdrNumberFilter, setCdrNumberFilter] = useState('');
  const [cdrDirectionFilter, setCdrDirectionFilter] = useState<'ALL' | 'INCOMING' | 'OUTGOING' | 'MISSED'>('ALL');
  const [cdrMinDuration, setCdrMinDuration] = useState(0);
  const [graphSliceFilter, setGraphSliceFilter] = useState('');

  const [selectedContactRows, setSelectedContactRows] = useState<{ label: string; rows: string[] } | null>(null);
  const [selectedGraphNode, setSelectedGraphNode] = useState<string | null>(null);
  const [graphZoom, setGraphZoom] = useState(1);
  const [busy, setBusy] = useState(false);

  // §32 Digital Forensics Analyzers state
  const [metaResult, setMetaResult] = useState<FileMetadataInspection | null>(null);
  const [rawEmailHeaders, setRawEmailHeaders] = useState(SAMPLE_EMAIL_HEADER);
  const [emailResult, setEmailResult] = useState<EmailHeaderAnalysis | null>(null);
  const [urlOrIpInput, setUrlOrIpInput] = useState('https://xn--pypal-4ve.example/login?ref=case104&id=9');
  const [urlResult, setUrlResult] = useState<UrlDomainIpAnalysis | null>(null);

  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const metaInputRef = useRef<HTMLInputElement | null>(null);
  const graphSvgRef = useRef<SVGSVGElement | null>(null);

  const canExport = can('EXPORT');

  const handleUploadCsv = async (file: File) => {
    setBusy(true);
    try {
      const rawText = await file.text();
      const isJson = /\.json$/i.test(file.name) || /^\s*[[{]/.test(rawText);
      let csvText = rawText;
      if (isJson) {
        const converted = convertJsonRecordsToCsv(rawText);
        if (!converted) {
          postStatus(`Could not parse '${file.name}' as a JSON record array.`);
          return;
        }
        csvText = converted;
      }
      await importForensicCsv(file.name, importKind, csvText);
      setTab('CDR_IPDR');
      postStatus(`Imported ${file.name}${isJson ? ' (JSON converted to normalized rows)' : ''}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleInspectMetadataFile = async (file: File) => {
    const ab = await file.arrayBuffer();
    const res = await inspectFileMetadata(file.name, new Uint8Array(ab));
    setMetaResult(res);
    postStatus(`Inspected ${file.name} (${res.detectedFormat}).`);
  };

  const filteredContacts = useMemo(() => {
    if (!forensicState.cdrResult) return [];
    const q = cdrNumberFilter.trim().toLowerCase();
    return forensicState.cdrResult.contactSummaries.filter((c) => {
      if (q && !c.number.toLowerCase().includes(q)) return false;
      if (cdrDirectionFilter === 'INCOMING' && c.incomingCount === 0) return false;
      if (cdrDirectionFilter === 'OUTGOING' && c.outgoingCount === 0) return false;
      if (cdrDirectionFilter === 'MISSED' && c.missedCount === 0) return false;
      if (c.totalDurationSec < cdrMinDuration) return false;
      return true;
    });
  }, [forensicState.cdrResult, cdrNumberFilter, cdrDirectionFilter, cdrMinDuration]);

  const buildReportLines = (): string[] => {
    const lines: string[] = [
      'POLICE VAULT — FORENSIC ANALYSIS SUMMARY REPORT',
      `Case Reference: ${reportCaseRef}`,
      'Analyzer Version: Police Vault Forensic Workbench v1.5 (Offline)',
      `Generated UTC: ${formatUtcDisplay(Date.now())}`,
      'METHODOLOGY & NOTICE: Derived analytics from lawfully imported datasets only. Observations are investigative leads and never prove guilt or identity attribution.',
      '',
      '=== SOURCE INDEX (IMMUTABLE SHA-256) ===',
      ...(db.forensicDatasets.length > 0
        ? db.forensicDatasets.map(
            (ds, i) =>
              `${i + 1}. ${ds.title} [${ds.kind}] | Provider: ${ds.provider} | Authority: ${ds.requestingAuthority} | SHA-256: ${ds.sha256} | Imported: ${formatUtcDisplay(ds.importedAt)}`,
          )
        : ['No datasets logged.']),
      '',
    ];
    if (forensicState.cdrResult) {
      lines.push(`=== OBSERVED CDR FACTS ===`);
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
      lines.push(`=== IPDR SESSION OBSERVATIONS ===`);
      lines.push(`IPDR Sessions: ${forensicState.ipdrResult.totalSessions}`);
      lines.push(`Missing CGNAT Translated Port: ${forensicState.ipdrResult.missingPortCount}`);
      for (const lim of forensicState.ipdrResult.limitations) {
        lines.push(`LIMITATION: ${lim}`);
      }
    }
    if (metaResult) {
      lines.push('');
      lines.push(`=== FILE METADATA INSPECTION ===`);
      lines.push(`File: ${metaResult.fileName} (${metaResult.detectedFormat})`);
      lines.push(`SHA-256: ${metaResult.sha256}`);
      lines.push(`SHA-512: ${metaResult.sha512}`);
    }
    if (emailResult) {
      lines.push('');
      lines.push(`=== EMAIL HEADER ANALYSIS ===`);
      lines.push(`From: ${emailResult.from} | Return-Path: ${emailResult.returnPath}`);
      lines.push(`SPF: ${emailResult.spfStatus} | DKIM: ${emailResult.dkimStatus} | DMARC: ${emailResult.dmarcStatus}`);
      lines.push(`Received Hops: ${emailResult.receivedHops.length}`);
    }
    lines.push('');
    lines.push('=== REVIEWER SIGN-OFF PLACEHOLDER ===');
    lines.push('Investigating Officer: ____________________  Date: __________');
    lines.push('Supervisory Reviewer:  ____________________  Seal / Unit: ___');
    return lines;
  };

  const handleExportPdfReport = () => {
    if (!canExport) {
      postStatus('Export disabled by role or department policy.');
      return;
    }
    const bytes = generateTextPdfBytes('Forensic Analysis Summary', buildReportLines());
    triggerBrowserDownload(bytes, 'forensic_analysis_report.pdf', 'application/pdf');
    postStatus('Exported forensic_analysis_report.pdf');
  };

  const handleExportDocxReport = async () => {
    if (!canExport) {
      postStatus('Export disabled by role or department policy.');
      return;
    }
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

  const handleExportGraphSvg = () => {
    if (!graphSvgRef.current || !canExport) {
      postStatus('Graph export unavailable or blocked by policy.');
      return;
    }
    const xml = new XMLSerializer().serializeToString(graphSvgRef.current);
    triggerBrowserDownload(new TextEncoder().encode(xml), 'communication_graph.svg', 'image/svg+xml');
    postStatus('Exported communication_graph.svg');
  };

  const graphData = useMemo(() => {
    const slice = graphSliceFilter.trim().toLowerCase();
    const filteredRows = slice
      ? forensicState.cdrRows.filter((r) => r.tsOriginal.toLowerCase().includes(slice))
      : forensicState.cdrRows;
    const nodeSet = new Set<string>();
    const edgeMap = new Map<string, { a: string; b: string; count: number; refs: string[] }>();
    for (const r of filteredRows) {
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
    return { nodes, edges: Array.from(edgeMap.values()), coords, filteredRows };
  }, [forensicState.cdrRows, graphSliceFilter]);

  const imeiAssociations = useMemo(() => {
    const map = new Map<string, { imei: string; numbers: Set<string>; calls: number; first: number | null; last: number | null; rows: string[] }>();
    for (const r of forensicState.cdrRows) {
      if (!r.imei.trim()) continue;
      const entry = map.get(r.imei) ?? {
        imei: r.imei,
        numbers: new Set<string>(),
        calls: 0,
        first: null,
        last: null,
        rows: [],
      };
      entry.numbers.add(r.callingNumber);
      entry.numbers.add(r.calledNumber);
      entry.calls += 1;
      entry.rows.push(`${r.sourceFile}:${r.rowNo}`);
      if (r.tsUtcMillis !== null) {
        entry.first = entry.first === null ? r.tsUtcMillis : Math.min(entry.first, r.tsUtcMillis);
        entry.last = entry.last === null ? r.tsUtcMillis : Math.max(entry.last, r.tsUtcMillis);
      }
      map.set(r.imei, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.calls - a.calls);
  }, [forensicState.cdrRows]);

  const maxHourly = Math.max(1, ...(forensicState.cdrResult?.hourlyDistribution ?? [1]));

  return (
    <div className="space-y-4">
      <DisclaimerBanner
        tone="warning"
        title="Forensic Interpretation Safeguards (§36)"
        text="Derived analytics from imported CSVs and local metadata parsers only. Anomaly flags, tower sectors, and IP logs are investigative aids and never establish guilt."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-full overflow-x-auto pb-1">
          <IosSegmentedControl
            options={[
              { value: 'DATA', label: 'Data' },
              { value: 'CDR_IPDR', label: 'CDR / IPDR' },
              { value: 'TOWERS_TIME', label: 'Towers & Time' },
              { value: 'GRAPH', label: 'Comm Graph' },
              { value: 'ANALYZERS', label: 'Digital Analyzers' },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel="Forensic workspace tabs"
          />
        </div>

        {(forensicState.cdrResult || forensicState.ipdrResult || metaResult || emailResult) && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportCaseRef}
              onChange={(e) => setReportCaseRef(e.target.value)}
              aria-label="Report Case Reference"
              className="min-h-[40px] rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-2.5 text-xs text-[var(--pv-text)]"
            >
              <option value="Unassigned Case">Case: Unassigned</option>
              {db.cases.map((c) => (
                <option key={c.caseId} value={c.crNo}>{c.crNo}</option>
              ))}
            </select>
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
              disabled={!canExport}
              onClick={handleExportPdfReport}
              className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              disabled={!canExport}
              onClick={() => void handleExportDocxReport()}
              className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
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
                className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)]"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>{busy ? 'Importing…' : `Import ${importKind}`}</span>
              </button>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.json,text/csv,application/json,text/plain"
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

                <section className="grid gap-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-3.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={cdrNumberFilter}
                    onChange={(e) => setCdrNumberFilter(e.target.value)}
                    placeholder="Filter number…"
                    className="min-h-[38px] rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)]"
                  />
                  <select
                    value={cdrDirectionFilter}
                    onChange={(e) => setCdrDirectionFilter(e.target.value as 'ALL' | 'INCOMING' | 'OUTGOING' | 'MISSED')}
                    aria-label="Filter direction"
                    className="min-h-[38px] rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 text-xs text-[var(--pv-text)]"
                  >
                    <option value="ALL">All Directions</option>
                    <option value="INCOMING">Has Incoming</option>
                    <option value="OUTGOING">Has Outgoing</option>
                    <option value="MISSED">Has Missed</option>
                  </select>
                  <select
                    value={cdrMinDuration}
                    onChange={(e) => setCdrMinDuration(Number(e.target.value))}
                    aria-label="Minimum total duration"
                    className="min-h-[38px] rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 text-xs text-[var(--pv-text)]"
                  >
                    <option value={0}>Any Duration</option>
                    <option value={60}>Min 1 min</option>
                    <option value={300}>Min 5 min</option>
                  </select>
                </section>

                <section className="space-y-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
                  <SectionHeader title="24-Hour Call Volume (UTC)" />
                  <div className="flex h-36 items-end gap-1 pt-2">
                    {forensicState.cdrResult.hourlyDistribution.map((cnt, hr) => (
                      <div key={hr} className="flex flex-1 flex-col items-center gap-1">
                        <div className="flex h-28 w-full items-end">
                          <div
                            title={`Hour ${hr}:00 UTC — ${cnt} call(s)`}
                            className="w-full rounded-t bg-[var(--pv-primary-fill)]/90 transition-all"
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
                    title={`Counterparty Summary (${filteredContacts.length})`}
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
                        {filteredContacts.map((c) => (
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
            description="Import or analyze a CDR dataset first (or clear the time-slice filter) to visualize counterparty links."
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionHeader
                title="Time-Sliced Communication Graph"
                subtitle="Tap any node to inspect source CSV rows"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={graphSliceFilter}
                  onChange={(e) => setGraphSliceFilter(e.target.value)}
                  placeholder="Time slice e.g. 2026-12"
                  className="min-h-[38px] rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-surface)] px-2.5 text-xs text-[var(--pv-text)]"
                />
                <button
                  type="button"
                  disabled={!canExport}
                  onClick={handleExportGraphSvg}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-semibold text-[var(--pv-text)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>SVG</span>
                </button>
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
              <svg ref={graphSvgRef} viewBox="0 0 480 330" className="w-full rounded-[12px] bg-[var(--pv-bg)]">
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
                {graphData.filteredRows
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

      {tab === 'ANALYZERS' && (
        <div className="space-y-5">
          {/* 1. File Metadata, EXIF & Hash Integrity Analyzer */}
          <section className="space-y-3 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileSearch className="h-4 w-4 text-[var(--pv-primary)]" />
                <span className="text-sm font-semibold text-[var(--pv-text)]">
                  File Metadata, EXIF & SHA-256 / SHA-512 Analyzer
                </span>
              </div>
              <button
                type="button"
                onClick={() => metaInputRef.current?.click()}
                className="ios-press min-h-[40px] rounded-[10px] bg-[var(--pv-primary-fill)] px-3.5 py-1.5 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                Select File to Inspect
              </button>
              <input
                ref={metaInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleInspectMetadataFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            {metaResult ? (
              <div className="space-y-2.5 text-xs">
                <div className="font-mono-tabular rounded-[12px] bg-[var(--pv-bg)] p-3 text-[11px] text-[var(--pv-text-secondary)]">
                  <div>Format: <strong className="text-[var(--pv-primary)]">{metaResult.detectedFormat}</strong></div>
                  <div className="break-all">SHA-256: {metaResult.sha256}</div>
                  <div className="break-all">SHA-512: {metaResult.sha512}</div>
                </div>
                {metaResult.warnings.map((w, i) => (
                  <DisclaimerBanner key={i} tone="warning" text={w} />
                ))}
                <IosGroupedSection header="Parsed Structural & EXIF Properties">
                  {metaResult.properties.map((p, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 px-4 py-2 text-xs">
                      <span className="text-[var(--pv-text-muted)]">{p.key}</span>
                      <span className="font-mono-tabular text-right text-[var(--pv-text)]">{p.value}</span>
                    </div>
                  ))}
                </IosGroupedSection>
              </div>
            ) : (
              <p className="text-xs text-[var(--pv-text-muted)]">
                Inspects JPEG EXIF camera/GPS headers, PNG dimensions, PDF dictionary tags & /JavaScript tokens, DOCX core properties & vbaProject.bin, plus SHA-256/SHA-512 locally.
              </p>
            )}
          </section>

          {/* IMEI / IMSI Association Analyzer (§32) */}
          <section className="space-y-3 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RadioTower className="h-4 w-4 text-[var(--pv-primary)]" />
                <span className="text-sm font-semibold text-[var(--pv-text)]">
                  IMEI / IMSI Association Analyzer (from imported CDR)
                </span>
              </div>
              <span className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                {imeiAssociations.length} device identifier(s)
              </span>
            </div>
            {imeiAssociations.length === 0 ? (
              <p className="text-xs text-[var(--pv-text-muted)]">
                Import a CDR file that includes an IMEI column to review device/SIM association appearances and time ranges.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                <DisclaimerBanner
                  tone="warning"
                  text="IMEI/IMSI association reflects CDR rows only. Records may be incomplete, duplicated, mistyped, or affected by dual-SIM/device changes; it does not prove identity."
                />
                <IosGroupedSection>
                  {imeiAssociations.map((g) => (
                    <div key={g.imei} className="space-y-1 px-4 py-2.5">
                      <div className="font-mono-tabular font-semibold text-[var(--pv-text)]">
                        IMEI {masked ? `${g.imei.slice(0, 4)}••••${g.imei.slice(-4)}` : g.imei} · {g.calls} call(s)
                      </div>
                      <div className="font-mono-tabular text-[11px] text-[var(--pv-text-secondary)]">
                        Numbers: {Array.from(g.numbers).map((n) => maskIdentifier(n, masked)).join(', ')}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-[var(--pv-text-muted)]">
                        {g.first !== null ? `First: ${formatUtcDisplay(g.first)} · Last: ${formatUtcDisplay(g.last!)} · ` : ''}
                        Sources: {g.rows.slice(0, 6).join(', ')}{g.rows.length > 6 ? ` +${g.rows.length - 6} more` : ''}
                      </div>
                    </div>
                  ))}
                </IosGroupedSection>
              </div>
            )}
          </section>

          {/* 2. Email Header Analyzer */}
          <section className="space-y-3 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[var(--pv-primary)]" />
                <span className="text-sm font-semibold text-[var(--pv-text)]">
                  Email Header & Authentication Analyzer
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEmailResult(analyzeEmailHeaders(rawEmailHeaders))}
                className="ios-press min-h-[40px] rounded-[10px] bg-[var(--pv-primary-fill)] px-3.5 py-1.5 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                Parse RFC-5322 Headers
              </button>
            </div>
            <textarea
              rows={5}
              value={rawEmailHeaders}
              onChange={(e) => setRawEmailHeaders(e.target.value)}
              className="font-mono-tabular w-full rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3 text-xs text-[var(--pv-text)]"
            />
            {emailResult && (
              <div className="space-y-2.5 text-xs">
                {emailResult.warnings.map((w, i) => (
                  <DisclaimerBanner key={i} tone="warning" text={w} />
                ))}
                <div className="grid gap-2 rounded-[12px] bg-[var(--pv-bg)] p-3 font-mono-tabular text-[11px] sm:grid-cols-3">
                  <div>SPF: <strong>{emailResult.spfStatus}</strong></div>
                  <div>DKIM: <strong>{emailResult.dkimStatus}</strong></div>
                  <div>DMARC: <strong>{emailResult.dmarcStatus}</strong></div>
                </div>
                <IosGroupedSection header={`Received Hop Chain (${emailResult.receivedHops.length})`}>
                  {emailResult.receivedHops.map((h) => (
                    <div key={h.hopIndex} className="space-y-1 px-4 py-2.5">
                      <div className="font-mono-tabular text-[11px] font-semibold text-[var(--pv-primary)]">
                        Hop #{h.hopIndex} · IPs: {h.ips.length > 0 ? h.ips.join(', ') : 'None extracted'}
                      </div>
                      <div className="font-mono-tabular break-all text-[11px] text-[var(--pv-text-secondary)]">
                        {h.rawLine}
                      </div>
                    </div>
                  ))}
                </IosGroupedSection>
              </div>
            )}
          </section>

          {/* 3. URL / Domain / IP Parser */}
          <section className="space-y-3 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[var(--pv-primary)]" />
              <span className="text-sm font-semibold text-[var(--pv-text)]">
                URL / Domain / IP Structural Parser
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={urlOrIpInput}
                onChange={(e) => setUrlOrIpInput(e.target.value)}
                placeholder="Enter URL, domain, IPv4, or IPv6…"
                className="font-mono-tabular min-h-[42px] flex-1 rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-3 text-xs text-[var(--pv-text)]"
              />
              <button
                type="button"
                onClick={() => setUrlResult(analyzeUrlDomainIp(urlOrIpInput))}
                className="ios-press min-h-[42px] rounded-[10px] bg-[var(--pv-primary-fill)] px-4 text-xs font-semibold text-[var(--pv-on-primary)]"
              >
                Analyze Offline
              </button>
            </div>
            {urlResult && (
              <div className="space-y-2 rounded-[12px] bg-[var(--pv-bg)] p-3 font-mono-tabular text-xs">
                <div>Type: <strong className="text-[var(--pv-primary)]">{urlResult.kind}</strong> · Host: {urlResult.host ?? '—'} · Port: {urlResult.port ?? '—'}</div>
                {urlResult.ipClassification && <div>IP Classification: {urlResult.ipClassification}</div>}
                {urlResult.queryKeys.length > 0 && <div>Query Params: {urlResult.queryKeys.join(', ')}</div>}
                {urlResult.notes.map((n, i) => (
                  <div key={i} className="font-sans text-[11px] text-[var(--pv-amber)]">• {n}</div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

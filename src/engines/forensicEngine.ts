export const CAUTION_LIBRARY: Record<string, string> = {
  HIGH_CALL_FREQUENCY:
    'High call frequency shows communication volume only; it does not establish intent, conspiracy, or guilt.',
  COMMON_CELL_SITE:
    'Common cell-site association shows overlapping radio coverage sectors, not exact handset co-location.',
  IP_MATCH:
    'An IP address does not by itself identify an individual; CGNAT/NAT port mapping and subscriber verification are required.',
  IMEI_IMSI:
    'IMEI/IMSI association reflects network signalling logs only; dual-SIM or cloned/repaired hardware must be evaluated.',
  TIMESTAMP_OVERLAP:
    'Timestamp overlap may reflect timezone offsets, clock drift, or network buffering rather than simultaneous action.',
  ANOMALY_FLAG:
    'Rule-based anomaly flags highlight statistical patterns for human analyst review; they are never automated guilt scores.',
};

export interface DataQualityReport {
  totalRows: number;
  parsedRows: number;
  rejectedRows: number;
  duplicateRows: number;
  missingTimestampRows: number;
  invalidNumberRows: number;
  timezoneAmbiguityCount: number;
  rowErrors: string[];
}

export interface CdrNormalizedRow {
  sourceFile: string;
  rowNo: number;
  callingNumber: string;
  calledNumber: string;
  callType: string;
  durationSec: number;
  tsUtcMillis: number | null;
  tsOriginal: string;
  tzOffset: string;
  cellId: string;
  imei: string;
}

export interface IpdrNormalizedRow {
  sourceFile: string;
  rowNo: number;
  subscriberId: string;
  sourceIp: string;
  translatedPort: number | null;
  destIp: string;
  destPort: number | null;
  protocol: string;
  bytesTransferred: number;
  tsUtcMillis: number | null;
  tsOriginal: string;
  tzOffset: string;
  attributionLimitation: string | null;
}

export interface TowerReference {
  cellId: string;
  lacOrTac: string;
  sector: string;
  areaLabel: string;
  lat: number | null;
  lon: number | null;
  approxRadiusM: number;
  provider: string;
}

export interface CdrContactSummary {
  number: string;
  totalCalls: number;
  incomingCount: number;
  outgoingCount: number;
  missedCount: number;
  totalDurationSec: number;
  firstInteractionMs: number | null;
  lastInteractionMs: number | null;
  sourceRows: string[];
}

export interface AnomalyFlag {
  ruleName: string;
  threshold: string;
  observedValue: string;
  cautionKey: string;
  sourceRows: string[];
}

export interface CdrAnalysisResult {
  totalRecords: number;
  totalDurationSec: number;
  missedCount: number;
  contactSummaries: CdrContactSummary[];
  hourlyDistribution: number[];
  commonContactsBetweenTargets: string[];
  anomalyFlags: AnomalyFlag[];
}

export interface IpdrAnalysisResult {
  totalSessions: number;
  totalBytes: number;
  missingPortCount: number;
  ambiguousTzCount: number;
  topDestinations: Array<[string, number]>;
  protocolCounts: Record<string, number>;
  limitations: string[];
}

export interface CellSiteEvent {
  sourceFile: string;
  rowNo: number;
  identifier: string;
  cellId: string;
  tsUtcMillis: number | null;
  tsOriginal: string;
  mappedTower: TowerReference | null;
}

export interface CorrelationTimelineItem {
  tsUtcMillis: number;
  tsDisplay: string;
  sourceKind: 'CDR' | 'IPDR' | 'CELL_SITE' | 'EVIDENCE_CAPTURE';
  summary: string;
  sourceRef: string;
  clockOrTzWarning: string | null;
}

export function splitCsvLine(line: string, delimiter = ','): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i += 1;
        continue;
      }
      inQuotes = !inQuotes;
    } else if (c === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += c;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Converts a JSON array (or {records|data|rows: []}) of flat objects to CSV text
 * so the same CDR/IPDR/tower normalization pipeline can process it.
 */
export function convertJsonRecordsToCsv(jsonText: string): string | null {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    let rows: unknown = parsed;
    if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      rows = obj.records ?? obj.data ?? obj.rows ?? obj.items ?? null;
    }
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const first = rows[0];
    if (!first || typeof first !== 'object' || Array.isArray(first)) return null;
    const headers: string[] = [];
    const seen = new Set<string>();
    for (const row of rows as Array<Record<string, unknown>>) {
      if (!row || typeof row !== 'object') continue;
      for (const key of Object.keys(row)) {
        if (!seen.has(key)) {
          seen.add(key);
          headers.push(key);
        }
      }
    }
    if (headers.length === 0) return null;
    const esc = (v: unknown): string => {
      if (v === null || v === undefined) return '';
      const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [headers.map(esc).join(',')];
    for (const row of rows as Array<Record<string, unknown>>) {
      if (!row || typeof row !== 'object') continue;
      lines.push(headers.map((h) => esc(row[h])).join(','));
    }
    return lines.join('\n');
  } catch {
    return null;
  }
}

export function detectDelimiter(headerLine: string): string {
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = -1;
  for (const ch of candidates) {
    const count = headerLine.split(ch).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = ch;
    }
  }
  return best;
}

export function parseTimestamp(
  raw: string,
  defaultTzOffset = '+05:30',
): { utcMs: number | null; tzOffset: string; tzAmbiguous: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { utcMs: null, tzOffset: 'MISSING', tzAmbiguous: true };

  const explicitMatch = trimmed.match(/([+-]\d{2}:?\d{2}|Z)$/);
  const hasExplicitTz = Boolean(explicitMatch);
  let normalized = trimmed;

  const dmyMatch = trimmed.match(/^(\d{2})[-/](\d{2})[-/](\d{4})\s+(\d{2}:\d{2}:\d{2})(.*)$/);
  if (dmyMatch) {
    normalized = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}T${dmyMatch[4]}${dmyMatch[5].trim()}`;
  } else if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/.test(trimmed)) {
    normalized = trimmed.replace(' ', 'T');
  }

  if (!hasExplicitTz) {
    normalized = `${normalized}${defaultTzOffset}`;
  }

  const parsed = Date.parse(normalized);
  if (!Number.isNaN(parsed)) {
    const offset = hasExplicitTz ? explicitMatch![1] : `${defaultTzOffset} (assumed)`;
    return { utcMs: parsed, tzOffset: offset, tzAmbiguous: !hasExplicitTz };
  }
  return { utcMs: null, tzOffset: 'UNPARSEABLE', tzAmbiguous: true };
}

export function normalizePhone(raw: string): string {
  return Array.from(raw)
    .filter((c) => /\d/.test(c) || c === '+')
    .join('');
}

export function isValidPhone(raw: string): boolean {
  const digitsOnly = raw.replace(/\D/g, '');
  return digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

export function isValidIpv6(raw: string): boolean {
  const s = raw.trim();
  if (!s || !s.includes(':') || !/^[0-9a-fA-F:]+$/.test(s)) return false;
  const firstDouble = s.indexOf('::');
  if (firstDouble >= 0 && firstDouble !== s.lastIndexOf('::')) return false;
  const parts = s.split(':');
  if (firstDouble >= 0) {
    if (s.startsWith(':') && !s.startsWith('::')) return false;
    if (s.endsWith(':') && !s.endsWith('::')) return false;
    const groups = parts.filter((p) => p.length > 0);
    return groups.length <= 7 && groups.every((g) => g.length <= 4);
  }
  if (parts.length !== 8) return false;
  return parts.every((g) => g.length >= 1 && g.length <= 4);
}

export function isValidIp(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  const v4 = /^((25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(25[0-5]|2[0-4]\d|[01]?\d\d?)$/;
  return v4.test(s) || isValidIpv6(s);
}

export function parseCdrCsv(
  sourceFile: string,
  csvText: string,
): { rows: CdrNormalizedRow[]; qualityReport: DataQualityReport } {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      rows: [],
      qualityReport: {
        totalRows: 0,
        parsedRows: 0,
        rejectedRows: 0,
        duplicateRows: 0,
        missingTimestampRows: 0,
        invalidNumberRows: 0,
        timezoneAmbiguityCount: 0,
        rowErrors: ['CSV has no data rows.'],
      },
    };
  }
  const delim = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delim).map((h) => h.toLowerCase());
  const findIdx = (pred: (h: string) => boolean, fallback: number) => {
    const idx = headers.findIndex(pred);
    return idx >= 0 ? idx : fallback;
  };
  const idxA = findIdx((h) => h.includes('calling') || h === 'a_party' || h === 'from', 0);
  const idxB = findIdx((h) => h.includes('called') || h === 'b_party' || h === 'to', 1);
  const idxType = findIdx((h) => h.includes('type') || h.includes('dir'), 2);
  const idxDur = findIdx((h) => h.includes('dur'), 3);
  const idxTs = findIdx((h) => h.includes('time') || h.includes('date') || h === 'ts', 4);
  const idxCell = findIdx((h) => h.includes('cell') || h.includes('tower'), 5);
  const idxImei = headers.findIndex((h) => h.includes('imei'));

  const parsed: CdrNormalizedRow[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  let duplicates = 0;
  let missingTs = 0;
  let invalidNumbers = 0;
  let tzAmbiguous = 0;
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rowNo = i + 1;
    const cols = splitCsvLine(lines[i], delim);
    if (cols.length <= Math.max(idxA, idxB, idxTs)) {
      rejected += 1;
      errors.push(`${sourceFile}:${rowNo} - Too few columns (${cols.length}).`);
      continue;
    }
    const a = normalizePhone(cols[idxA]);
    const b = normalizePhone(cols[idxB]);
    if (!isValidPhone(a) || !isValidPhone(b)) {
      invalidNumbers += 1;
      rejected += 1;
      errors.push(`${sourceFile}:${rowNo} - Invalid phone number(s): '${cols[idxA]}' -> '${cols[idxB]}'.`);
      continue;
    }
    const rawType = (cols[idxType] || 'UNKNOWN').toUpperCase();
    const dur = Math.max(0, Number.parseInt(cols[idxDur] || '0', 10) || 0);
    const rawTs = cols[idxTs];
    const { utcMs, tzOffset, tzAmbiguous: isAmb } = parseTimestamp(rawTs);
    if (utcMs === null) missingTs += 1;
    if (isAmb) tzAmbiguous += 1;

    const fp = `${a}|${b}|${rawType}|${dur}|${rawTs}`;
    if (seen.has(fp)) duplicates += 1;
    else seen.add(fp);

    parsed.push({
      sourceFile,
      rowNo,
      callingNumber: a,
      calledNumber: b,
      callType: rawType,
      durationSec: dur,
      tsUtcMillis: utcMs,
      tsOriginal: rawTs,
      tzOffset,
      cellId: cols[idxCell] || 'UNSPECIFIED',
      imei: idxImei >= 0 ? cols[idxImei] || '' : '',
    });
  }

  return {
    rows: parsed,
    qualityReport: {
      totalRows: lines.length - 1,
      parsedRows: parsed.length,
      rejectedRows: rejected,
      duplicateRows: duplicates,
      missingTimestampRows: missingTs,
      invalidNumberRows: invalidNumbers,
      timezoneAmbiguityCount: tzAmbiguous,
      rowErrors: errors,
    },
  };
}

export function parseIpdrCsv(
  sourceFile: string,
  csvText: string,
): { rows: IpdrNormalizedRow[]; qualityReport: DataQualityReport } {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      rows: [],
      qualityReport: {
        totalRows: 0,
        parsedRows: 0,
        rejectedRows: 0,
        duplicateRows: 0,
        missingTimestampRows: 0,
        invalidNumberRows: 0,
        timezoneAmbiguityCount: 0,
        rowErrors: ['CSV has no data rows.'],
      },
    };
  }
  const delim = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delim).map((h) => h.toLowerCase());
  const findIdx = (pred: (h: string) => boolean, fallback: number) => {
    const idx = headers.findIndex(pred);
    return idx >= 0 ? idx : fallback;
  };
  const idxSub = findIdx((h) => h.includes('sub') || h.includes('user') || h.includes('msisdn'), 0);
  const idxSrcIp = findIdx((h) => h.includes('src_ip') || h.includes('public_ip') || h.includes('source_ip'), 1);
  const idxSrcPort = findIdx((h) => h.includes('src_port') || h.includes('translated_port'), 2);
  const idxDstIp = findIdx((h) => h.includes('dst_ip') || h.includes('dest_ip'), 3);
  const idxDstPort = findIdx((h) => h.includes('dst_port') || h.includes('dest_port'), 4);
  const idxProto = findIdx((h) => h.includes('proto'), 5);
  const idxBytes = findIdx((h) => h.includes('byte') || h.includes('vol'), 6);
  const idxTs = findIdx((h) => h.includes('time') || h.includes('start') || h === 'ts', 7);

  const parsed: IpdrNormalizedRow[] = [];
  let rejected = 0;
  let missingTs = 0;
  let tzAmbiguous = 0;
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rowNo = i + 1;
    const cols = splitCsvLine(lines[i], delim);
    if (cols.length <= Math.max(idxSub, idxSrcIp, idxDstIp, idxTs)) {
      rejected += 1;
      errors.push(`${sourceFile}:${rowNo} - Too few columns.`);
      continue;
    }
    const srcIp = cols[idxSrcIp].trim();
    const dstIp = cols[idxDstIp].trim();
    if (!isValidIp(srcIp) || !isValidIp(dstIp)) {
      rejected += 1;
      errors.push(`${sourceFile}:${rowNo} - Invalid IP format (${srcIp} -> ${dstIp}).`);
      continue;
    }
    const rawSrcPort = (cols[idxSrcPort] || '').trim();
    const rawDstPort = (cols[idxDstPort] || '').trim();
    const srcPort = rawSrcPort ? Number.parseInt(rawSrcPort, 10) : null;
    const dstPort = rawDstPort ? Number.parseInt(rawDstPort, 10) : null;
    const { utcMs, tzOffset, tzAmbiguous: isAmb } = parseTimestamp(cols[idxTs]);
    if (utcMs === null) missingTs += 1;
    if (isAmb) tzAmbiguous += 1;

    const limits: string[] = [];
    if (srcPort === null || Number.isNaN(srcPort)) {
      limits.push('Missing translated source port (CGNAT attribution ambiguous)');
    }
    if (isAmb) limits.push('Timezone offset assumed');

    parsed.push({
      sourceFile,
      rowNo,
      subscriberId: cols[idxSub],
      sourceIp: srcIp,
      translatedPort: srcPort !== null && !Number.isNaN(srcPort) ? srcPort : null,
      destIp: dstIp,
      destPort: dstPort !== null && !Number.isNaN(dstPort) ? dstPort : null,
      protocol: (cols[idxProto] || 'TCP').toUpperCase(),
      bytesTransferred: Number.parseInt(cols[idxBytes] || '0', 10) || 0,
      tsUtcMillis: utcMs,
      tsOriginal: cols[idxTs],
      tzOffset,
      attributionLimitation: limits.length > 0 ? limits.join('; ') : null,
    });
  }

  return {
    rows: parsed,
    qualityReport: {
      totalRows: lines.length - 1,
      parsedRows: parsed.length,
      rejectedRows: rejected,
      duplicateRows: 0,
      missingTimestampRows: missingTs,
      invalidNumberRows: 0,
      timezoneAmbiguityCount: tzAmbiguous,
      rowErrors: errors,
    },
  };
}

export function parseTowerReferenceCsv(csvText: string): Record<string, TowerReference> {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return {};
  const delim = detectDelimiter(lines[0]);
  const map: Record<string, TowerReference> = {};
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delim);
    if (cols.length < 4) continue;
    const cellId = cols[0].trim();
    const latVal = cols[4] ? Number.parseFloat(cols[4]) : NaN;
    const lonVal = cols[5] ? Number.parseFloat(cols[5]) : NaN;
    const radVal = cols[6] ? Number.parseInt(cols[6], 10) : 1500;
    map[cellId] = {
      cellId,
      lacOrTac: cols[1] || '',
      sector: cols[2] || '',
      areaLabel: cols[3] || 'Mapped Sector',
      lat: Number.isFinite(latVal) ? latVal : null,
      lon: Number.isFinite(lonVal) ? lonVal : null,
      approxRadiusM: Number.isFinite(radVal) ? radVal : 1500,
      provider: cols[7] || 'Provider Ref',
    };
  }
  return map;
}

export function analyzeCdr(rows: CdrNormalizedRow[], highFreqThreshold = 5): CdrAnalysisResult {
  const hourly = new Array(24).fill(0);
  const byCounterparty = new Map<string, CdrNormalizedRow[]>();
  const contactsPerCalling = new Map<string, Set<string>>();
  let totalDur = 0;
  let missed = 0;

  for (const r of rows) {
    totalDur += r.durationSec;
    if (r.callType.includes('MISSED') || r.durationSec === 0) missed += 1;
    const list = byCounterparty.get(r.calledNumber) ?? [];
    list.push(r);
    byCounterparty.set(r.calledNumber, list);

    const set = contactsPerCalling.get(r.callingNumber) ?? new Set<string>();
    set.add(r.calledNumber);
    contactsPerCalling.set(r.callingNumber, set);

    if (r.tsUtcMillis !== null) {
      const hr = new Date(r.tsUtcMillis).getUTCHours();
      hourly[hr] += 1;
    }
  }

  const summaries: CdrContactSummary[] = Array.from(byCounterparty.entries())
    .map(([num, list]) => {
      const times = list.map((x) => x.tsUtcMillis).filter((t): t is number => t !== null);
      return {
        number: num,
        totalCalls: list.length,
        incomingCount: list.filter((x) => x.callType.startsWith('IN')).length,
        outgoingCount: list.filter((x) => x.callType.startsWith('OUT')).length,
        missedCount: list.filter(
          (x) =>
            x.callType.includes('MISS') ||
            x.callType.includes('MTC') ||
            x.durationSec === 0,
        ).length,
        totalDurationSec: list.reduce((acc, x) => acc + x.durationSec, 0),
        firstInteractionMs: times.length > 0 ? Math.min(...times) : null,
        lastInteractionMs: times.length > 0 ? Math.max(...times) : null,
        sourceRows: list.map((x) => `${x.sourceFile}:${x.rowNo}`),
      };
    })
    .sort((a, b) => b.totalCalls - a.totalCalls);

  const callingSets = Array.from(contactsPerCalling.values());
  let common: string[] = [];
  if (callingSets.length >= 2) {
    common = Array.from(callingSets[0]).filter((n) => callingSets.every((s) => s.has(n)));
  }

  const flags: AnomalyFlag[] = summaries
    .filter((s) => s.totalCalls >= highFreqThreshold)
    .map((s) => ({
      ruleName: 'HIGH_FREQUENCY_CONTACT',
      threshold: `>= ${highFreqThreshold} interactions`,
      observedValue: `${s.totalCalls} calls with ${s.number}`,
      cautionKey: 'HIGH_CALL_FREQUENCY',
      sourceRows: s.sourceRows,
    }));

  return {
    totalRecords: rows.length,
    totalDurationSec: totalDur,
    missedCount: missed,
    contactSummaries: summaries,
    hourlyDistribution: hourly,
    commonContactsBetweenTargets: common,
    anomalyFlags: flags,
  };
}

export function analyzeIpdr(rows: IpdrNormalizedRow[]): IpdrAnalysisResult {
  const missingPorts = rows.filter((r) => r.translatedPort === null).length;
  const ambTz = rows.filter(
    (r) => r.tzOffset.includes('assumed') || r.tzOffset === 'MISSING' || r.tzOffset === 'UNPARSEABLE',
  ).length;
  const destMap = new Map<string, number>();
  const protos: Record<string, number> = {};
  for (const r of rows) {
    destMap.set(r.destIp, (destMap.get(r.destIp) ?? 0) + 1);
    protos[r.protocol] = (protos[r.protocol] ?? 0) + 1;
  }
  const topDestinations = Array.from(destMap.entries()).sort((a, b) => b[1] - a[1]);
  const limitations: string[] = [];
  if (missingPorts > 0) {
    limitations.push(
      `${missingPorts} session(s) lack translated CGNAT source port — individual subscriber attribution cannot be established from IP alone.`,
    );
  }
  if (ambTz > 0) {
    limitations.push(`${ambTz} session(s) have assumed or missing timezone offset.`);
  }
  limitations.push(CAUTION_LIBRARY.IP_MATCH);

  return {
    totalSessions: rows.length,
    totalBytes: rows.reduce((acc, r) => acc + r.bytesTransferred, 0),
    missingPortCount: missingPorts,
    ambiguousTzCount: ambTz,
    topDestinations,
    protocolCounts: protos,
    limitations,
  };
}

export function mapCellSites(
  cdrRows: CdrNormalizedRow[],
  towerRef: Record<string, TowerReference>,
): CellSiteEvent[] {
  return cdrRows.map((r) => ({
    sourceFile: r.sourceFile,
    rowNo: r.rowNo,
    identifier: r.callingNumber,
    cellId: r.cellId,
    tsUtcMillis: r.tsUtcMillis,
    tsOriginal: r.tsOriginal,
    mappedTower: towerRef[r.cellId] ?? null,
  }));
}

export function buildCorrelationTimeline(
  cdrRows: CdrNormalizedRow[],
  ipdrRows: IpdrNormalizedRow[],
  towerRef: Record<string, TowerReference>,
): CorrelationTimelineItem[] {
  const items: CorrelationTimelineItem[] = [];
  for (const r of cdrRows) {
    if (r.tsUtcMillis === null) continue;
    const tower = towerRef[r.cellId]?.areaLabel ?? `UNMAPPED (${r.cellId})`;
    items.push({
      tsUtcMillis: r.tsUtcMillis,
      tsDisplay: r.tsOriginal,
      sourceKind: 'CDR',
      summary: `${r.callingNumber} -> ${r.calledNumber} (${r.callType}, ${r.durationSec}s) @ ${tower}`,
      sourceRef: `${r.sourceFile}:${r.rowNo}`,
      clockOrTzWarning: r.tzOffset.includes('assumed') ? `TZ assumed (${r.tzOffset})` : null,
    });
  }
  for (const r of ipdrRows) {
    if (r.tsUtcMillis === null) continue;
    items.push({
      tsUtcMillis: r.tsUtcMillis,
      tsDisplay: r.tsOriginal,
      sourceKind: 'IPDR',
      summary: `${r.subscriberId} (${r.sourceIp}:${r.translatedPort ?? '?'}) -> ${r.destIp}:${r.destPort ?? '?'} [${r.protocol}, ${r.bytesTransferred} B]`,
      sourceRef: `${r.sourceFile}:${r.rowNo}`,
      clockOrTzWarning: r.attributionLimitation,
    });
  }
  return items.sort((a, b) => a.tsUtcMillis - b.tsUtcMillis);
}

export const SYNTHETIC_FORENSIC_FIXTURES = {
  sampleCdrCsv: `calling_number,called_number,call_type,duration_sec,timestamp,cell_id,imei
+919000000101,+919000000202,OUTGOING,145,2026-12-10T09:15:00+05:30,CELL_SYN_01,350000000000101
+919000000101,+919000000202,INCOMING,62,2026-12-10T09:42:10+05:30,CELL_SYN_01,350000000000101
+919000000101,+919000000303,MISSED,0,2026-12-10T11:05:30+05:30,CELL_SYN_02,350000000000101
+919000000101,+919000000202,OUTGOING,310,2026-12-10T14:20:00+05:30,CELL_SYN_02,350000000000101
+919000000101,+919000000202,OUTGOING,90,2026-12-10T18:45:00+05:30,CELL_SYN_99,350000000000101
+919000000101,+919000000202,INCOMING,180,2026-12-10T21:10:00+05:30,CELL_SYN_01,350000000000101
+919000000404,+919000000202,OUTGOING,55,2026-12-10T21:12:00+05:30,CELL_SYN_01,350000000000404`,

  sampleIpdrCsv: `subscriber_id,src_ip,src_port,dst_ip,dst_port,protocol,bytes,timestamp
SYN_SUB_01,198.51.100.14,44102,203.0.113.50,443,TCP,128400,2026-12-10T09:16:00+05:30
SYN_SUB_01,198.51.100.14,,203.0.113.77,80,TCP,42000,2026-12-10T14:22:00
SYN_SUB_01,198.51.100.14,44890,203.0.113.50,443,UDP,95200,2026-12-10T18:50:00+05:30`,

  sampleTowerRefCsv: `cell_id,lac_tac,sector,area_label,lat,lon,radius_m,provider
CELL_SYN_01,LAC_401,S1,Synthetic Sector North,19.0760,72.8777,1500,SynthTel
CELL_SYN_02,LAC_401,S2,Synthetic Sector Market,19.0820,72.8850,1800,SynthTel`,
};

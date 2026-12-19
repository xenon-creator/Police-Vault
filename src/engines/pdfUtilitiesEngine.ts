import { PDFDocument, degrees } from 'pdf-lib';
import QRCode from 'qrcode';
import { sha256Text } from '../core/security/crypto';

export function parsePageRangeSpec(spec: string, totalPages: number): number[] {
  const trimmed = spec.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const indices = new Set<number>();
  for (const part of trimmed.split(',')) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes('-')) {
      const [aRaw, bRaw] = seg.split('-').map((s) => Number.parseInt(s.trim(), 10));
      if (!Number.isFinite(aRaw) || !Number.isFinite(bRaw)) continue;
      const start = Math.max(1, Math.min(aRaw, bRaw));
      const end = Math.min(totalPages, Math.max(aRaw, bRaw));
      for (let p = start; p <= end; p++) indices.add(p);
    } else {
      const p = Number.parseInt(seg, 10);
      if (Number.isFinite(p) && p >= 1 && p <= totalPages) indices.add(p);
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

export async function getPdfPageCount(bytes: Uint8Array): Promise<number> {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return pdf.getPageCount();
}

/**
 * Re-saves a PDF with object streams and without unused objects.
 * This is a lossless optimization; text and vectors stay editable.
 */
export async function compressPdfLossless(
  bytes: Uint8Array,
): Promise<{ bytes: Uint8Array; originalBytes: number; compressedBytes: number }> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const out = await pdf.save({ useObjectStreams: true, addDefaultPage: false, objectsPerTick: 100 });
  const result = new Uint8Array(out);
  // Never return a larger file than the original.
  const finalBytes = result.byteLength < bytes.byteLength ? result : bytes;
  return { bytes: finalBytes, originalBytes: bytes.byteLength, compressedBytes: finalBytes.byteLength };
}

export async function mergePdfFiles(inputs: Uint8Array[]): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (inputs.length === 0) throw new Error('Select at least one PDF file to merge.');
  const merged = await PDFDocument.create();
  for (const buf of inputs) {
    const src = await PDFDocument.load(buf);
    const copied = await merged.copyPages(src, src.getPageIndices());
    for (const page of copied) merged.addPage(page);
  }
  const out = await merged.save();
  return { bytes: new Uint8Array(out), pageCount: merged.getPageCount() };
}

export async function splitPdfIntoRanges(
  bytes: Uint8Array,
  rangeSpec: string,
): Promise<Array<{ label: string; bytes: Uint8Array; pageCount: number }>> {
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const segments = rangeSpec
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    const out: Array<{ label: string; bytes: Uint8Array; pageCount: number }> = [];
    for (let i = 0; i < total; i++) {
      const child = await PDFDocument.create();
      const [page] = await child.copyPages(src, [i]);
      child.addPage(page);
      out.push({
        label: `page_${i + 1}`,
        bytes: new Uint8Array(await child.save()),
        pageCount: 1,
      });
    }
    return out;
  }

  const results: Array<{ label: string; bytes: Uint8Array; pageCount: number }> = [];
  for (let idx = 0; idx < segments.length; idx++) {
    const pages1Based = parsePageRangeSpec(segments[idx], total);
    if (pages1Based.length === 0) continue;
    const child = await PDFDocument.create();
    const copied = await child.copyPages(
      src,
      pages1Based.map((p) => p - 1),
    );
    for (const p of copied) child.addPage(p);
    results.push({
      label: `part_${idx + 1}_p${pages1Based[0]}-${pages1Based[pages1Based.length - 1]}`,
      bytes: new Uint8Array(await child.save()),
      pageCount: copied.length,
    });
  }
  if (results.length === 0) {
    throw new Error('No valid pages matched the split specification.');
  }
  return results;
}

export async function rotatePdfPages(
  bytes: Uint8Array,
  angleDeg: 90 | 180 | 270,
  pageSpec = '',
): Promise<{ bytes: Uint8Array; rotatedCount: number }> {
  const pdf = await PDFDocument.load(bytes);
  const total = pdf.getPageCount();
  const targetPages = parsePageRangeSpec(pageSpec, total);
  for (const p1 of targetPages) {
    const page = pdf.getPage(p1 - 1);
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angleDeg) % 360));
  }
  return {
    bytes: new Uint8Array(await pdf.save()),
    rotatedCount: targetPages.length,
  };
}

export async function extractPdfPages(
  bytes: Uint8Array,
  pageSpec: string,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const pages1Based = parsePageRangeSpec(pageSpec, total);
  if (pages1Based.length === 0) {
    throw new Error(`No valid pages in range 1-${total}.`);
  }
  const dest = await PDFDocument.create();
  const copied = await dest.copyPages(
    src,
    pages1Based.map((p) => p - 1),
  );
  for (const p of copied) dest.addPage(p);
  return {
    bytes: new Uint8Array(await dest.save()),
    pageCount: copied.length,
  };
}

export async function buildDocumentVerificationQr(params: {
  docId: string;
  title: string;
  sha256: string;
  station: string;
  updatedAt: number;
}): Promise<{ payload: string; checksum: string; dataUrl: string }> {
  const canonical = `PV|${params.docId}|${params.sha256.slice(0, 16)}|${params.station}|${new Date(params.updatedAt).toISOString()}`;
  const checksum = (await sha256Text(canonical)).slice(0, 10);
  const payload = JSON.stringify({
    app: 'POLICE_VAULT',
    docId: params.docId,
    title: params.title.slice(0, 48),
    sha16: params.sha256.slice(0, 16),
    station: params.station,
    ts: new Date(params.updatedAt).toISOString(),
    sig: checksum,
  });
  const dataUrl = await QRCode.toDataURL(payload, {
    width: 220,
    margin: 2,
    color: { dark: '#090B0F', light: '#FFFFFF' },
  });
  return { payload, checksum, dataUrl };
}

export async function verifyDocumentQrPayload(
  rawPayload: string,
  documents: Array<{ docId: string; title: string; originalSha256: string }>,
): Promise<{ validFormat: boolean; matchedDocTitle: string | null; sha16: string | null; message: string }> {
  try {
    const parsed = JSON.parse(rawPayload) as {
      app?: string;
      docId?: string;
      title?: string;
      sha16?: string;
      station?: string;
      ts?: string;
      sig?: string;
    };
    if (parsed.app !== 'POLICE_VAULT' || !parsed.docId || !parsed.sha16) {
      return { validFormat: false, matchedDocTitle: null, sha16: null, message: 'Not a Police Vault reference QR payload.' };
    }
    const matched = documents.find(
      (d) => d.docId === parsed.docId && d.originalSha256.slice(0, 16) === parsed.sha16,
    );
    if (matched) {
      return {
        validFormat: true,
        matchedDocTitle: matched.title,
        sha16: parsed.sha16,
        message: `Matched local vault document "${matched.title}" (SHA-256 prefix ${parsed.sha16}).`,
      };
    }
    return {
      validFormat: true,
      matchedDocTitle: null,
      sha16: parsed.sha16,
      message: `Valid Police Vault QR format for docId ${parsed.docId}, not present in this local device vault.`,
    };
  } catch {
    return { validFormat: false, matchedDocTitle: null, sha16: null, message: 'Invalid JSON QR payload.' };
  }
}

export function calculatePoliceDeadlines(startIsoDate: string, daysToAdd: number): {
  valid: boolean;
  targetIsoDate: string;
  statutory60Iso: string;
  statutory90Iso: string;
  daysElapsedFromToday: number;
} {
  const baseMs = Date.parse(`${startIsoDate}T00:00:00Z`);
  if (Number.isNaN(baseMs)) {
    return { valid: false, targetIsoDate: '', statutory60Iso: '', statutory90Iso: '', daysElapsedFromToday: 0 };
  }
  const addDays = (d: number) => new Date(baseMs + d * 86_400_000).toISOString().slice(0, 10);
  const todayUtc = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const elapsed = Math.floor((todayUtc - baseMs) / 86_400_000);
  return {
    valid: true,
    targetIsoDate: addDays(daysToAdd),
    statutory60Iso: addDays(60),
    statutory90Iso: addDays(90),
    daysElapsedFromToday: elapsed,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSpreadsheetXmlBytes(sheetName: string, headers: string[], rows: string[][]): Uint8Array {
  const safeSheet = escapeXml(sheetName.slice(0, 30) || 'Register');
  const rowXml = (cells: string[]) =>
    `<Row>${cells.map((c) => `<Cell><Data ss:Type="String">${escapeXml(c)}</Data></Cell>`).join('')}</Row>`;
  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${safeSheet}">
  <Table>
   ${rowXml(headers)}
   ${rows.map(rowXml).join('\n   ')}
  </Table>
 </Worksheet>
</Workbook>`;
  return new TextEncoder().encode(xml);
}

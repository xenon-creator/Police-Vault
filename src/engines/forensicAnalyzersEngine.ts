import JSZip from 'jszip';
import { isValidIpv6 } from './forensicEngine';

export interface FileMetadataInspection {
  fileName: string;
  sizeBytes: number;
  sha256: string;
  sha512: string;
  detectedFormat: 'JPEG_IMAGE' | 'PNG_IMAGE' | 'PDF_DOC' | 'DOCX_ARCHIVE' | 'TEXT_OR_OTHER';
  properties: Array<{ key: string; value: string }>;
  warnings: string[];
}

export interface EmailHop {
  hopIndex: number;
  rawLine: string;
  ips: string[];
  timestampHint: string | null;
}

export interface EmailHeaderAnalysis {
  from: string;
  to: string;
  subject: string;
  date: string;
  messageId: string;
  returnPath: string;
  spfStatus: string;
  dkimStatus: string;
  dmarcStatus: string;
  receivedHops: EmailHop[];
  warnings: string[];
}

export interface UrlDomainIpAnalysis {
  input: string;
  kind: 'URL' | 'IPV4' | 'IPV6' | 'DOMAIN' | 'UNKNOWN';
  scheme: string | null;
  host: string | null;
  port: string | null;
  path: string | null;
  queryKeys: string[];
  isPunycode: boolean;
  ipClassification: string | null;
  notes: string[];
}

async function digestHex(algo: 'SHA-256' | 'SHA-512', bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const buf = await crypto.subtle.digest(algo, copy.buffer);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeSha256AndSha512(bytes: Uint8Array): Promise<{ sha256: string; sha512: string }> {
  const [sha256, sha512] = await Promise.all([digestHex('SHA-256', bytes), digestHex('SHA-512', bytes)]);
  return { sha256, sha512 };
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    const c = bytes[i];
    if (c === 0) break;
    out += c >= 32 && c <= 126 ? String.fromCharCode(c) : ' ';
  }
  return out.trim();
}

function parseJpegExifAndSof(bytes: Uint8Array): { props: Array<{ key: string; value: string }>; warnings: string[] } {
  const props: Array<{ key: string; value: string }> = [];
  const warnings: string[] = [];
  let offset = 2;
  let hasExif = false;

  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segLen < 2) break;

    if ((marker === 0xc0 || marker === 0xc2) && offset + 9 < bytes.length) {
      const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
      props.push({ key: 'Image Dimensions', value: `${width} × ${height} px` });
    }

    if (marker === 0xe1 && offset + 10 < bytes.length) {
      const header = readAscii(bytes, offset + 4, 6);
      if (header.startsWith('Exif')) {
        hasExif = true;
        const tiffStart = offset + 10;
        const endianMark = readAscii(bytes, tiffStart, 2);
        const littleEndian = endianMark === 'II';
        props.push({ key: 'EXIF Byte Order', value: littleEndian ? 'Little-Endian (II)' : 'Big-Endian (MM)' });

        const u16 = (pos: number) =>
          pos + 2 <= bytes.length
            ? littleEndian
              ? bytes[pos] | (bytes[pos + 1] << 8)
              : (bytes[pos] << 8) | bytes[pos + 1]
            : 0;
        const u32 = (pos: number) =>
          pos + 4 <= bytes.length
            ? littleEndian
              ? (bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16) | (bytes[pos + 3] << 24)) >>> 0
              : ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0
            : 0;

        const firstIfdOffset = u32(tiffStart + 4);
        const ifd0 = tiffStart + firstIfdOffset;
        if (ifd0 + 2 < bytes.length) {
          const entryCount = Math.min(80, u16(ifd0));
          const TAG_NAMES: Record<number, string> = {
            0x010f: 'Camera Make',
            0x0110: 'Camera Model',
            0x0112: 'Orientation',
            0x0131: 'Software / Editor',
            0x0132: 'File DateTime',
            0x8769: 'ExifIFD Pointer',
            0x8825: 'GPSIFD Pointer',
          };
          for (let i = 0; i < entryCount; i++) {
            const ePos = ifd0 + 2 + i * 12;
            if (ePos + 12 > bytes.length) break;
            const tag = u16(ePos);
            const type = u16(ePos + 2);
            const count = u32(ePos + 4);
            const valOffset = u32(ePos + 8);
            const label = TAG_NAMES[tag];
            if (!label) continue;
            if (tag === 0x8825) {
              props.push({ key: 'GPS EXIF IFD', value: `Present at TIFF offset ${valOffset}` });
            } else if (type === 2 && count > 0 && count < 128) {
              const strPos = count <= 4 ? ePos + 8 : tiffStart + valOffset;
              const strVal = readAscii(bytes, strPos, count);
              if (strVal) props.push({ key: label, value: strVal });
            } else if (type === 3) {
              props.push({ key: label, value: String(u16(ePos + 8)) });
            }
          }
        }
      }
    }
    offset += 2 + segLen;
  }

  if (!hasExif) {
    warnings.push('No EXIF APP1 header found (often stripped by messaging apps, screenshots, or re-exports).');
  }
  warnings.push('EXIF metadata is user/editor modifiable and does not independently prove capture authenticity.');
  return { props, warnings };
}

export async function inspectFileMetadata(fileName: string, bytes: Uint8Array): Promise<FileMetadataInspection> {
  const { sha256, sha512 } = await computeSha256AndSha512(bytes);
  const properties: Array<{ key: string; value: string }> = [
    { key: 'File Name', value: fileName },
    { key: 'Size', value: `${bytes.byteLength} bytes` },
  ];
  const warnings: string[] = [];
  let detectedFormat: FileMetadataInspection['detectedFormat'] = 'TEXT_OR_OTHER';

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedFormat = 'JPEG_IMAGE';
    const exif = parseJpegExifAndSof(bytes);
    properties.push(...exif.props);
    warnings.push(...exif.warnings);
  } else if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    detectedFormat = 'PNG_IMAGE';
    if (bytes.length >= 24) {
      const w = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
      const h = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
      properties.push({ key: 'PNG Dimensions', value: `${w} × ${h} px` });
    }
    warnings.push('PNG screenshots/exports typically lack camera EXIF provenance.');
  } else if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    detectedFormat = 'PDF_DOC';
    const text = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 250_000)));
    const verMatch = text.match(/%PDF-(\d\.\d)/);
    if (verMatch) properties.push({ key: 'PDF Version', value: verMatch[1] });
    for (const tag of ['Title', 'Author', 'Creator', 'Producer', 'CreationDate', 'ModDate']) {
      const m = text.match(new RegExp(`/${tag}\\s*\\(([^)]*)\\)`));
      if (m?.[1]) properties.push({ key: `PDF /${tag}`, value: m[1] });
    }
    if (/\/JavaScript|\/JS/i.test(text)) {
      warnings.push('Active script token (/JavaScript or /JS) present in PDF dictionary.');
    }
  } else if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    detectedFormat = 'DOCX_ARCHIVE';
    try {
      const zip = await JSZip.loadAsync(bytes);
      properties.push({ key: 'ZIP Entries', value: String(Object.keys(zip.files).length) });
      const coreXml = await zip.file('docProps/core.xml')?.async('string');
      if (coreXml) {
        const grab = (tag: string) => {
          const m = coreXml.match(new RegExp(`<(?:[a-zA-Z0-9]+:)?${tag}[^>]*>([^<]+)</`, 'i'));
          return m?.[1]?.trim() ?? null;
        };
        const creator = grab('creator');
        const modifiedBy = grab('lastModifiedBy');
        const created = grab('created');
        const modified = grab('modified');
        if (creator) properties.push({ key: 'DOCX Creator', value: creator });
        if (modifiedBy) properties.push({ key: 'Last Modified By', value: modifiedBy });
        if (created) properties.push({ key: 'Created Timestamp', value: created });
        if (modified) properties.push({ key: 'Modified Timestamp', value: modified });
      }
      if (Object.keys(zip.files).some((n) => /vbaproject\.bin/i.test(n))) {
        warnings.push('Embedded macro project (vbaProject.bin) detected inside OOXML archive.');
      }
    } catch {
      warnings.push('ZIP/OOXML metadata could not be parsed cleanly.');
    }
  }

  return { fileName, sizeBytes: bytes.byteLength, sha256, sha512, detectedFormat, properties, warnings };
}

export function analyzeEmailHeaders(rawHeaders: string): EmailHeaderAnalysis {
  const unfolded = rawHeaders.replace(/\r?\n[ \t]+/g, ' ');
  const lines = unfolded.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const findHeader = (name: string): string => {
    const prefix = `${name.toLowerCase()}:`;
    const found = lines.find((l) => l.toLowerCase().startsWith(prefix));
    return found ? found.slice(prefix.length).trim() : '(Not present)';
  };

  const from = findHeader('From');
  const to = findHeader('To');
  const subject = findHeader('Subject');
  const date = findHeader('Date');
  const messageId = findHeader('Message-ID');
  const returnPath = findHeader('Return-Path');
  const authResults = lines
    .filter((l) => l.toLowerCase().startsWith('authentication-results:') || l.toLowerCase().startsWith('received-spf:'))
    .join(' ; ');

  const extractAuth = (mech: string) => {
    const m = authResults.match(new RegExp(`${mech}=([a-zA-Z0-9_-]+)`, 'i'));
    return m ? m[1].toUpperCase() : 'NOT_REPORTED';
  };
  const spfStatus = extractAuth('spf');
  const dkimStatus = extractAuth('dkim');
  const dmarcStatus = extractAuth('dmarc');

  const receivedLines = lines.filter((l) => l.toLowerCase().startsWith('received:'));
  const receivedHops: EmailHop[] = [...receivedLines].reverse().map((line, idx) => {
    const ips = Array.from(
      line.matchAll(/\b((?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g),
    ).map((m) => m[0]);
    const datePart = line.includes(';') ? line.split(';').pop()?.trim() ?? null : null;
    return {
      hopIndex: idx + 1,
      rawLine: line.slice('Received:'.length).trim(),
      ips: Array.from(new Set(ips)),
      timestampHint: datePart,
    };
  });

  const warnings: string[] = [];
  if (from !== '(Not present)' && returnPath !== '(Not present)') {
    const fromDomain = from.match(/@([a-zA-Z0-9.-]+)/)?.[1]?.toLowerCase();
    const rpDomain = returnPath.match(/@([a-zA-Z0-9.-]+)/)?.[1]?.toLowerCase();
    if (fromDomain && rpDomain && fromDomain !== rpDomain) {
      warnings.push(`From domain (${fromDomain}) differs from Return-Path domain (${rpDomain}) — review forwarding/spoofing context.`);
    }
  }
  if (spfStatus === 'FAIL' || dkimStatus === 'FAIL' || dmarcStatus === 'FAIL') {
    warnings.push('One or more email authentication checks (SPF/DKIM/DMARC) reported FAIL.');
  }
  if (receivedHops.length === 0) {
    warnings.push('No Received headers found; paste full raw RFC-5322 headers for hop chain analysis.');
  }

  return {
    from,
    to,
    subject,
    date,
    messageId,
    returnPath,
    spfStatus,
    dkimStatus,
    dmarcStatus,
    receivedHops,
    warnings,
  };
}

function classifyIpv4(ip: string): string {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return 'Invalid IPv4';
  const [a, b] = parts;
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'Private RFC-1918';
  if (a === 100 && b >= 64 && b <= 127) return 'Carrier-Grade NAT (RFC-6598 100.64.0.0/10)';
  if (a === 127) return 'Loopback (127.0.0.0/8)';
  if (a === 198 && b === 51 && parts[2] === 100) return 'Documentation / Test-Net-2 (RFC-5737)';
  if (a === 203 && b === 0 && parts[2] === 113) return 'Documentation / Test-Net-3 (RFC-5737)';
  return 'Public Routable IPv4 (requires ISP/CGNAT logs for attribution)';
}

export function analyzeUrlDomainIp(rawInput: string): UrlDomainIpAnalysis {
  const input = rawInput.trim();
  const notes: string[] = [
    'Offline structural analysis only. Live WHOIS/DNS/reputation lookups require authorized online OSINT backend.',
  ];
  const ipv4Regex = /^((25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(25[0-5]|2[0-4]\d|[01]?\d\d?)$/;

  if (ipv4Regex.test(input)) {
    return {
      input,
      kind: 'IPV4',
      scheme: null,
      host: input,
      port: null,
      path: null,
      queryKeys: [],
      isPunycode: false,
      ipClassification: classifyIpv4(input),
      notes,
    };
  }

  if (isValidIpv6(input)) {
    return {
      input,
      kind: 'IPV6',
      scheme: null,
      host: input,
      port: null,
      path: null,
      queryKeys: [],
      isPunycode: false,
      ipClassification: input.startsWith('fe80') ? 'Link-Local IPv6' : input === '::1' ? 'Loopback IPv6' : 'IPv6 Address',
      notes,
    };
  }

  try {
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(input);
    const url = new URL(hasScheme ? input : `https://${input}`);
    const isPunycode = url.hostname.split('.').some((lbl) => lbl.startsWith('xn--'));
    if (isPunycode) {
      notes.push('Punycode (IDN xn-- label) detected — inspect visually for lookalike/homograph domain abuse.');
    }
    const queryKeys = Array.from(url.searchParams.keys());
    const hostIsIp = ipv4Regex.test(url.hostname);
    return {
      input,
      kind: hasScheme ? 'URL' : 'DOMAIN',
      scheme: hasScheme ? url.protocol.replace(':', '') : null,
      host: url.hostname,
      port: url.port || null,
      path: url.pathname || '/',
      queryKeys,
      isPunycode,
      ipClassification: hostIsIp ? classifyIpv4(url.hostname) : null,
      notes,
    };
  } catch {
    return {
      input,
      kind: 'UNKNOWN',
      scheme: null,
      host: null,
      port: null,
      path: null,
      queryKeys: [],
      isPunycode: false,
      ipClassification: null,
      notes: ['Could not parse as valid URL, domain, IPv4, or IPv6.', ...notes],
    };
  }
}

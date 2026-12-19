import JSZip from 'jszip';
import { sha256Bytes } from './crypto';

export type DetectedFileKind =
  | 'DOCX'
  | 'PDF'
  | 'JPEG'
  | 'PNG'
  | 'WEBP'
  | 'CSV'
  | 'JSON'
  | 'TEXT'
  | 'UNKNOWN';

export interface SanitizedImportReport {
  accepted: boolean;
  detectedKind: DetectedFileKind;
  sanitizedFileName: string;
  sizeBytes: number;
  sha256: string;
  warnings: string[];
  rejectionReason?: string;
}

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_DOC_BYTES = 50 * 1024 * 1024;
export const MAX_FORENSIC_BYTES = 100 * 1024 * 1024;

const MAX_ZIP_ENTRIES = 1000;
const MAX_ZIP_UNCOMPRESSED = 100 * 1024 * 1024;
const MAX_ZIP_RATIO = 100.0;

export function sanitizeFileName(raw: string): string {
  const base = raw.split('/').pop()?.split('\\').pop()?.trim() ?? '';
  const cleaned = base.replace(/[^A-Za-z0-9._\- ]/g, '_');
  return cleaned || 'imported_file';
}

export function sniffKind(magic: Uint8Array, ext: string, mime?: string): DetectedFileKind {
  // PDF: %PDF-
  if (
    magic.length >= 5 &&
    magic[0] === 0x25 &&
    magic[1] === 0x50 &&
    magic[2] === 0x44 &&
    magic[3] === 0x46 &&
    magic[4] === 0x2d
  ) {
    return 'PDF';
  }
  // ZIP / DOCX: PK\x03\x04
  if (magic.length >= 4 && magic[0] === 0x50 && magic[1] === 0x4b && magic[2] === 0x03 && magic[3] === 0x04) {
    return 'DOCX';
  }
  // JPEG: FF D8 FF
  if (magic.length >= 3 && magic[0] === 0xff && magic[1] === 0xd8 && magic[2] === 0xff) {
    return 'JPEG';
  }
  // PNG: 89 50 4E 47
  if (magic.length >= 8 && magic[0] === 0x89 && magic[1] === 0x50 && magic[2] === 0x4e && magic[3] === 0x47) {
    return 'PNG';
  }
  // WEBP: RIFF....WEBP
  if (
    magic.length >= 12 &&
    magic[0] === 0x52 &&
    magic[1] === 0x49 &&
    magic[2] === 0x46 &&
    magic[3] === 0x46 &&
    magic[8] === 0x57 &&
    magic[9] === 0x45 &&
    magic[10] === 0x42 &&
    magic[11] === 0x50
  ) {
    return 'WEBP';
  }
  const looksBinary = Array.from(magic).some((b) => b === 0);
  if (!looksBinary) {
    const mimeL = (mime ?? '').toLowerCase();
    if (ext === 'csv' || ext === 'tsv' || mimeL.includes('csv')) return 'CSV';
    if (ext === 'json' || mimeL.includes('json')) return 'JSON';
    if (['txt', 'md', 'log', 'xml'].includes(ext) || mimeL.startsWith('text/')) return 'TEXT';
  }
  return 'UNKNOWN';
}

export async function validateSafeOoxmlZip(bytes: Uint8Array, compressedSize: number): Promise<string | null> {
  try {
    const zip = await JSZip.loadAsync(bytes);
    const entries = Object.values(zip.files);
    if (entries.length > MAX_ZIP_ENTRIES) {
      return `Archive exceeds maximum entry count (${MAX_ZIP_ENTRIES}).`;
    }
    let totalUncompressed = 0;
    let hasDocumentXml = false;
    for (const entry of entries) {
      const name = entry.name;
      if (name.startsWith('/') || name.includes('..') || name.includes('\\')) {
        return `Unsafe path traversal entry detected in archive: ${name}`;
      }
      const lower = name.toLowerCase();
      if (lower.endsWith('vbaproject.bin') || lower.endsWith('.docm')) {
        return `Macro-enabled OOXML (${name}) is rejected for security.`;
      }
      if (lower === 'word/document.xml') {
        hasDocumentXml = true;
      }
      if (!entry.dir) {
        const content = await entry.async('uint8array');
        totalUncompressed += content.byteLength;
        if (totalUncompressed > MAX_ZIP_UNCOMPRESSED) {
          return 'Archive uncompressed size exceeds 100 MB safety cap (possible zip bomb).';
        }
        if (lower.endsWith('.rels')) {
          const relText = new TextDecoder('utf-8').decode(content.subarray(0, 65536));
          if (/TargetMode\s*=\s*["']External["']/i.test(relText)) {
            return `OOXML contains external network relationship in ${name}; rejected offline safety policy.`;
          }
        }
      }
    }
    if (compressedSize > 0 && totalUncompressed / compressedSize > MAX_ZIP_RATIO) {
      return 'Suspicious compression ratio detected (possible zip bomb).';
    }
    if (!hasDocumentXml) {
      return 'Archive is not a valid Word (.docx) document (missing word/document.xml).';
    }
    return null;
  } catch (err) {
    return `Corrupt or unreadable OOXML archive: ${err instanceof Error ? err.message : 'invalid ZIP'}`;
  }
}

export function inspectPdfSafety(bytes: Uint8Array): { isEncrypted: boolean; hasJavaScriptOrLaunch: boolean } {
  const maxScan = Math.min(bytes.length, 2 * 1024 * 1024);
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, maxScan));
  return {
    isEncrypted: text.includes('/Encrypt'),
    hasJavaScriptOrLaunch: text.includes('/JavaScript') || text.includes('/JS ') || text.includes('/Launch'),
  };
}

export async function inspectIncomingFile(
  bytes: Uint8Array,
  originalName: string,
  declaredMime?: string,
  maxAllowedBytes = MAX_DOC_BYTES,
): Promise<SanitizedImportReport> {
  const cleanName = sanitizeFileName(originalName);
  if (bytes.byteLength === 0) {
    return {
      accepted: false,
      detectedKind: 'UNKNOWN',
      sanitizedFileName: cleanName,
      sizeBytes: 0,
      sha256: '',
      warnings: [],
      rejectionReason: 'File is empty or unreadable. Choose another file.',
    };
  }
  const size = bytes.byteLength;
  if (size > maxAllowedBytes) {
    return {
      accepted: false,
      detectedKind: 'UNKNOWN',
      sanitizedFileName: cleanName,
      sizeBytes: size,
      sha256: '',
      warnings: [],
      rejectionReason: `File exceeds ${Math.round(maxAllowedBytes / (1024 * 1024))} MB safety cap. Split or compress before importing.`,
    };
  }
  const magic = bytes.subarray(0, Math.min(16, bytes.length));
  const dotIdx = cleanName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? cleanName.slice(dotIdx + 1).toLowerCase() : '';
  const sha256 = await sha256Bytes(bytes);
  const warnings: string[] = [];

  const kind = sniffKind(magic, ext, declaredMime);
  if (kind === 'UNKNOWN') {
    return {
      accepted: false,
      detectedKind: 'UNKNOWN',
      sanitizedFileName: cleanName,
      sizeBytes: size,
      sha256,
      warnings,
      rejectionReason: `Unrecognized or unsupported file signature (extension .${ext || 'none'}, MIME ${declaredMime || 'unknown'}).`,
    };
  }

  if (kind === 'PDF' && ext && ext !== 'pdf') {
    return {
      accepted: false,
      detectedKind: 'UNKNOWN',
      sanitizedFileName: cleanName,
      sizeBytes: size,
      sha256,
      warnings,
      rejectionReason: `File signature is PDF but extension is .${ext} (spoofed extension rejected).`,
    };
  }
  if (kind === 'DOCX' && ext && !['docx', 'zip'].includes(ext)) {
    return {
      accepted: false,
      detectedKind: 'UNKNOWN',
      sanitizedFileName: cleanName,
      sizeBytes: size,
      sha256,
      warnings,
      rejectionReason: `OOXML archive does not match extension .${ext}.`,
    };
  }
  const imageExtensions: Partial<Record<DetectedFileKind, string[]>> = {
    JPEG: ['jpg', 'jpeg'],
    PNG: ['png'],
    WEBP: ['webp'],
  };
  const allowedImageExts = imageExtensions[kind];
  if (allowedImageExts && ext && !allowedImageExts.includes(ext)) {
    return {
      accepted: false,
      detectedKind: 'UNKNOWN',
      sanitizedFileName: cleanName,
      sizeBytes: size,
      sha256,
      warnings,
      rejectionReason: `Image signature (${kind}) disagrees with extension .${ext}.`,
    };
  }

  if (kind === 'DOCX') {
    const zipIssue = await validateSafeOoxmlZip(bytes, size);
    if (zipIssue) {
      return {
        accepted: false,
        detectedKind: 'UNKNOWN',
        sanitizedFileName: cleanName,
        sizeBytes: size,
        sha256,
        warnings,
        rejectionReason: zipIssue,
      };
    }
  } else if (kind === 'PDF') {
    const pdfCheck = inspectPdfSafety(bytes);
    if (pdfCheck.isEncrypted) {
      return {
        accepted: false,
        detectedKind: 'UNKNOWN',
        sanitizedFileName: cleanName,
        sizeBytes: size,
        sha256,
        warnings,
        rejectionReason: 'Password-protected PDF rejected. Unlock or print to standard PDF before importing.',
      };
    }
    if (pdfCheck.hasJavaScriptOrLaunch) {
      warnings.push('PDF contains /JS or /Launch actions. Interactive scripts are disabled in viewer.');
    }
  }

  return {
    accepted: true,
    detectedKind: kind,
    sanitizedFileName: cleanName,
    sizeBytes: size,
    sha256,
    warnings,
  };
}

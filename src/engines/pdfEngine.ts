import { jsPDF } from 'jspdf';

export interface NormalizedRedactionRect {
  pageIndex: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const A4_PX_W = 1190;
const A4_PX_H = 1684;
const MARGIN_PX = 88;

function renderTextPagesToCanvases(
  title: string,
  bodyLines: string[],
  footerDisclaimer: string,
  redactions: NormalizedRedactionRect[] = [],
): HTMLCanvasElement[] {
  const canvases: HTMLCanvasElement[] = [];
  const tempCanvas = document.createElement('canvas');
  const ctx = tempCanvas.getContext('2d')!;
  const maxContentW = A4_PX_W - MARGIN_PX * 2;
  const bodyFont = '22px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  const titleFont = 'bold 30px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
  const footerFont = '16px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';

  ctx.font = bodyFont;
  const wrappedLines: string[] = [];
  for (const rawLine of bodyLines) {
    if (!rawLine) {
      wrappedLines.push('');
      continue;
    }
    const words = rawLine.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxContentW && current) {
        wrappedLines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) wrappedLines.push(current);
  }

  let lineIdx = 0;
  let pageNum = 1;
  while (lineIdx < wrappedLines.length || pageNum === 1) {
    const canvas = document.createElement('canvas');
    canvas.width = A4_PX_W;
    canvas.height = A4_PX_H;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#FFFFFF';
    c.fillRect(0, 0, A4_PX_W, A4_PX_H);

    let y = MARGIN_PX + 28;
    if (pageNum === 1 && title.trim()) {
      c.font = titleFont;
      c.fillStyle = '#090B0F';
      c.fillText(title, MARGIN_PX, y, maxContentW);
      y += 52;
    }

    c.font = bodyFont;
    c.fillStyle = '#1F2937';
    const maxY = A4_PX_H - MARGIN_PX - 44;
    while (lineIdx < wrappedLines.length && y <= maxY) {
      c.fillText(wrappedLines[lineIdx], MARGIN_PX, y, maxContentW);
      y += 32;
      lineIdx += 1;
    }

    c.font = footerFont;
    c.fillStyle = '#6B7280';
    c.fillText(`${footerDisclaimer}  |  Page ${pageNum}`, MARGIN_PX, A4_PX_H - 42);

    const pageRedactions = redactions.filter((r) => r.pageIndex === pageNum - 1);
    if (pageRedactions.length > 0) {
      c.fillStyle = '#000000';
      for (const r of pageRedactions) {
        const x = r.left * A4_PX_W;
        const ry = r.top * A4_PX_H;
        const w = Math.max(4, (r.right - r.left) * A4_PX_W);
        const h = Math.max(4, (r.bottom - r.top) * A4_PX_H);
        c.fillRect(x, ry, w, h);
      }
    }

    canvases.push(canvas);
    pageNum += 1;
    if (lineIdx >= wrappedLines.length) break;
  }

  return canvases;
}

export function generateTextPdfBytes(
  title: string,
  bodyLines: string[],
  footerDisclaimer = 'Generated offline by Police Vault. Assistive document only.',
): Uint8Array {
  const canvases = renderTextPagesToCanvases(title, bodyLines, footerDisclaimer);
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  canvases.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    doc.addImage(imgData, 'JPEG', 0, 0, 595.28, 841.89);
  });
  const ab = doc.output('arraybuffer');
  return new Uint8Array(ab);
}

export function generateRasterizedRedactedPdfBytes(
  title: string,
  bodyLines: string[],
  redactions: NormalizedRedactionRect[],
): Uint8Array {
  const canvases = renderTextPagesToCanvases(
    title,
    bodyLines,
    'Rasterized Redacted Derivative — Underlying text removed.',
    redactions,
  );
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  canvases.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    doc.addImage(imgData, 'JPEG', 0, 0, 595.28, 841.89);
  });
  const ab = doc.output('arraybuffer');
  return new Uint8Array(ab);
}

export function generateSearchablePdfFromImages(pages: Array<{ dataUrl: string; ocrText: string }>): Uint8Array {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  pages.forEach((p, idx) => {
    if (idx > 0) doc.addPage();
    doc.addImage(p.dataUrl, 'JPEG', 20, 20, 555, 800, undefined, 'FAST');
    if (p.ocrText.trim()) {
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text(p.ocrText.slice(0, 1500), 24, 24, { maxWidth: 540 });
    }
  });
  return new Uint8Array(doc.output('arraybuffer'));
}

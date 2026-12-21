import { jsPDF } from 'jspdf';
import type { DocxBlock, DocxDocumentModel, DocxParagraph, DocxRun, DocxTable } from './docxEngine';
import { normalizePrintColor } from './docxEngine';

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

/* ------------------------------------------------------------------
 * Rich PDF export: keeps headings, bold / italic / underline, colours,
 * highlights, fonts, font sizes, alignment, lists, indents, page breaks
 * and tables the same as the edited document.
 * ------------------------------------------------------------------ */

interface RichTextStyle {
  font: string;
  px: number;
  color: string;
  highlight?: string;
  underline?: boolean;
}

interface RichToken {
  text: string;
  width: number;
  style: RichTextStyle;
}

interface RichBuildStyle {
  bold: boolean;
  italic: boolean;
  fontSizePt: number;
  color: string;
}

const RICH_BODY_PT = 11.5;
const RICH_HEADING_PT = 16;
const RICH_LINE_FACTOR = 1.5;

function normalizeCssHex(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const clean = value.replace('#', '').trim().toLowerCase();
  return /^[0-9a-f]{6}$/.test(clean) ? clean : undefined;
}

function richStyleFor(run: DocxRun, base: RichBuildStyle): RichTextStyle {
  const bold = Boolean(run.bold) || base.bold;
  const italic = Boolean(run.italic) || base.italic;
  const pt = run.fontSizePt && Number.isFinite(run.fontSizePt) ? run.fontSizePt : base.fontSizePt;
  const px = Math.max(8, Math.round(pt * 2 * 10) / 10);
  const family = `${run.fontFamily || 'Plus Jakarta Sans'}, 'Noto Sans Devanagari', sans-serif`;
  const printColor = normalizePrintColor(run.color);
  const highlight = normalizeCssHex(run.highlight);
  return {
    font: `${italic ? 'italic ' : ''}${bold ? '700' : '400'} ${px}px ${family}`,
    px,
    color: printColor ? `#${printColor}` : base.color,
    highlight: highlight && highlight !== '1a1a1a' ? `#${highlight}` : undefined,
    underline: Boolean(run.underline),
  };
}

function renderRichDocToCanvases(
  title: string,
  model: DocxDocumentModel,
  footerDisclaimer: string,
  redactions: NormalizedRedactionRect[],
): HTMLCanvasElement[] {
  const contentW = A4_PX_W - MARGIN_PX * 2;
  const maxY = A4_PX_H - MARGIN_PX - 44;
  const pages: HTMLCanvasElement[] = [];
  let c: CanvasRenderingContext2D;
  let y = MARGIN_PX;
  let pageHasContent = false;

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d')!;
  const measure = (text: string, style: RichTextStyle): number => {
    measureCtx.font = style.font;
    return measureCtx.measureText(text).width;
  };

  const startPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = A4_PX_W;
    canvas.height = A4_PX_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, A4_PX_W, A4_PX_H);
    const pageNum = pages.length + 1;
    ctx.font = '16px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.fillStyle = '#6B7280';
    ctx.fillText(`${footerDisclaimer}  |  Page ${pageNum}`, MARGIN_PX, A4_PX_H - 42);
    if (pageNum === 1 && title.trim()) {
      ctx.font = '700 30px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
      ctx.fillStyle = '#090B0F';
      ctx.fillText(title, MARGIN_PX, MARGIN_PX + 26, contentW);
      y = MARGIN_PX + 56;
    } else {
      y = MARGIN_PX + 10;
    }
    pages.push(canvas);
    c = ctx;
    pageHasContent = false;
  };

  const ensureSpace = (height: number) => {
    if (y + height > maxY) startPage();
  };

  startPage();

  let orderedCount = 0;

  const drawWrappedCell = (text: string, width: number, style: RichTextStyle): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && measure(candidate, style) > width) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current || lines.length === 0) lines.push(current || ' ');
    return lines;
  };

  const drawTable = (table: DocxTable) => {
    if (table.rows.length === 0) return;
    const cols = Math.max(...table.rows.map((r) => r.length));
    if (cols === 0) return;
    const colW = contentW / cols;
    const cellPad = 8;
    const headerStyle: RichTextStyle = {
      font: '700 22px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif',
      px: 22,
      color: '#111827',
    };
    const cellStyle: RichTextStyle = {
      font: '400 22px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif',
      px: 22,
      color: '#1F2937',
    };
    ensureSpace(60);
    table.rows.forEach((row, rowIdx) => {
      const isHeader = Boolean(table.headerRow) && rowIdx === 0;
      const style = isHeader ? headerStyle : cellStyle;
      const lineH = Math.round(style.px * 1.4);
      const wrapped = Array.from({ length: cols }, (_, i) =>
        drawWrappedCell(row[i] ?? '', colW - cellPad * 2, style),
      );
      const rowLines = Math.max(1, ...wrapped.map((l) => l.length));
      const rowH = rowLines * lineH + cellPad * 2;
      if (y + rowH > maxY) startPage();
      for (let col = 0; col < cols; col++) {
        const x = MARGIN_PX + col * colW;
        c.fillStyle = isHeader ? '#F1F5F9' : '#FFFFFF';
        c.fillRect(x, y, colW, rowH);
        c.strokeStyle = '#64748B';
        c.lineWidth = 1.5;
        c.strokeRect(x, y, colW, rowH);
        c.font = style.font;
        c.fillStyle = style.color;
        wrapped[col].forEach((line, li) => {
          c.fillText(line, x + cellPad, y + cellPad + style.px + li * lineH - 4);
        });
      }
      y += rowH;
      pageHasContent = true;
    });
    y += 12;
  };

  const drawParagraph = (p: DocxParagraph) => {
    const isBreak = p.text === '---PAGE_BREAK---';
    if (isBreak) {
      if (pageHasContent) startPage();
      return;
    }
    const base: RichBuildStyle = {
      bold: Boolean(p.bold || p.isHeading),
      italic: Boolean(p.italic),
      fontSizePt: p.isHeading ? RICH_HEADING_PT : RICH_BODY_PT,
      color: p.isHeading ? '#0F172A' : '#1F2937',
    };
    const runs: DocxRun[] =
      p.runs && p.runs.length > 0
        ? p.runs
        : [{ text: p.text, bold: p.bold, italic: p.italic }];
    const bodyStyle = richStyleFor({ text: '', fontFamily: undefined }, base);
    const indentPx = Math.min(3, Math.max(0, p.indentLevel ?? 0)) * 44;
    let isOrdered = false;
    let listPrefix = '';
    if (p.listType === 'BULLET') {
      listPrefix = '• ';
      orderedCount = 0;
    } else if (p.listType === 'NUMBER') {
      orderedCount += 1;
      listPrefix = `${orderedCount}. `;
      isOrdered = true;
    } else {
      orderedCount = 0;
    }
    const prefixIndent = listPrefix ? measure(listPrefix, bodyStyle) + 6 : 0;
    const avail = Math.max(60, contentW - indentPx - prefixIndent);

    const rawTokens: Array<{ text: string; style: RichTextStyle; isSpace: boolean; isBreak: boolean }> = [];
    for (const run of runs) {
      const style = richStyleFor(run, base);
      const parts = (run.text ?? '').split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          const chunks = part.split('\n');
          chunks.forEach((chunk, i) => {
            if (i > 0) rawTokens.push({ text: '', style, isSpace: false, isBreak: true });
            if (chunk) rawTokens.push({ text: chunk.replace(/\t/g, '    '), style, isSpace: true, isBreak: false });
          });
        } else {
          rawTokens.push({ text: part, style, isSpace: false, isBreak: false });
        }
      }
    }

    interface Line { tokens: RichToken[]; width: number; }
    const lines: Line[] = [];
    let current: Line = { tokens: [], width: 0 };
    let pendingSpace: RichToken | null = null;
    const flush = () => {
      pendingSpace = null;
      lines.push(current);
      current = { tokens: [], width: 0 };
    };

    for (const token of rawTokens) {
      if (token.isBreak) {
        flush();
        continue;
      }
      const width = measure(token.text, token.style);
      if (token.isSpace) {
        if (current.tokens.length > 0) pendingSpace = { text: token.text, width, style: token.style };
        continue;
      }
      const spaceW = pendingSpace && current.tokens.length > 0 ? pendingSpace.width : 0;
      if (current.tokens.length > 0 && current.width + spaceW + width > avail) {
        flush();
      }
      if (pendingSpace && current.tokens.length > 0) {
        current.tokens.push(pendingSpace);
        current.width += pendingSpace.width;
      }
      pendingSpace = null;
      if (width > avail) {
        let chunk = '';
        for (const ch of token.text) {
          const candidate = chunk + ch;
          if (chunk && measure(candidate, token.style) > avail) {
            const cw = measure(chunk, token.style);
            current.tokens.push({ text: chunk, width: cw, style: token.style });
            current.width += cw;
            flush();
            chunk = ch;
          } else {
            chunk = candidate;
          }
        }
        if (chunk) {
          const cw = measure(chunk, token.style);
          current.tokens.push({ text: chunk, width: cw, style: token.style });
          current.width += cw;
        }
      } else {
        current.tokens.push({ text: token.text, width, style: token.style });
        current.width += width;
      }
    }
    lines.push(current);
    void isOrdered;

    if (p.pageBreakBefore) {
      if (pageHasContent) startPage();
    }

    lines.forEach((line, lineIdx) => {
      const maxPx = line.tokens.reduce((m, t) => Math.max(m, t.style.px), bodyStyle.px);
      const lineH = Math.round(maxPx * RICH_LINE_FACTOR);
      ensureSpace(lineH + 2);
      if (line.tokens.length === 0) {
        y += lineH;
        return;
      }
      const startX = MARGIN_PX + indentPx + prefixIndent;
      let x = startX;
      if (!listPrefix && p.align === 'CENTER') x = startX + Math.max(0, (avail - line.width) / 2);
      else if (!listPrefix && p.align === 'RIGHT') x = startX + Math.max(0, avail - line.width);
      const baseline = y + maxPx;
      if (lineIdx === 0 && listPrefix) {
        c.font = bodyStyle.font;
        c.fillStyle = bodyStyle.color;
        c.fillText(listPrefix, MARGIN_PX + indentPx, baseline);
      }
      for (const token of line.tokens) {
        if (token.style.highlight) {
          c.fillStyle = token.style.highlight;
          c.fillRect(x - 1, baseline - token.style.px * 0.86, token.width + 2, token.style.px * 1.12);
        }
        c.font = token.style.font;
        c.fillStyle = token.style.color;
        c.fillText(token.text, x, baseline);
        if (token.style.underline) {
          c.fillRect(x, baseline + 3, token.width, Math.max(1, token.style.px * 0.06));
        }
        x += token.width;
      }
      y += lineH;
      pageHasContent = true;
    });
    y += p.isHeading ? 8 : 4;
  };

  const blocks: DocxBlock[] =
    model.blocks && model.blocks.length > 0
      ? model.blocks
      : [
          ...model.paragraphs.map((paragraph) => ({ kind: 'paragraph' as const, paragraph })),
          ...(model.tables ?? []).map((table) => ({ kind: 'table' as const, table })),
        ];
  for (const block of blocks) {
    if (block.kind === 'table') drawTable(block.table);
    else drawParagraph(block.paragraph);
  }

  pages.forEach((canvas, pageIndex) => {
    const ctx = canvas.getContext('2d')!;
    for (const r of redactions.filter((item) => item.pageIndex === pageIndex)) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(
        r.left * A4_PX_W,
        r.top * A4_PX_H,
        Math.max(4, (r.right - r.left) * A4_PX_W),
        Math.max(4, (r.bottom - r.top) * A4_PX_H),
      );
    }
  });

  return pages;
}

export interface RichPdfOptions {
  footerDisclaimer?: string;
  redactions?: NormalizedRedactionRect[];
}

export function generateRichPdfBytes(title: string, model: DocxDocumentModel, options: RichPdfOptions = {}): Uint8Array {
  const canvases = renderRichDocToCanvases(
    title,
    model,
    options.footerDisclaimer ?? 'Generated offline by Police Vault. Assistive document only.',
    options.redactions ?? [],
  );
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  canvases.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage();
    doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 595.28, 841.89);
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

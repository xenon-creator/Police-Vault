import type {
  DocxBlock,
  DocxDocumentModel,
  DocxParagraph,
  DocxRun,
  DocxTable,
  ListType,
  ParagraphAlign,
} from './docxEngine';

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'BLOCKQUOTE', 'PRE', 'HR', 'SECTION', 'ARTICLE']);

const EXEC_SIZE_PT: Record<string, number> = {
  '1': 8,
  '2': 10,
  '3': 12,
  '4': 14,
  '5': 18,
  '6': 24,
  '7': 36,
};

function normalizeHex(color: string): string | undefined {
  const c = color.trim().toLowerCase();
  if (!c || c === 'transparent' || c === 'inherit' || c === 'initial' || c === 'none') return undefined;
  const rgb = c.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)$/);
  if (rgb) {
    if (rgb[4] !== undefined && Number(rgb[4]) === 0) return undefined;
    const hex = [rgb[1], rgb[2], rgb[3]]
      .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
      .join('');
    return hex;
  }
  const m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (m) {
    const v = m[1];
    if (v.length === 3) return v.split('').map((ch) => ch + ch).join('');
    return v;
  }
  return undefined;
}

function parseFontSizePt(raw: string): number | undefined {
  const v = raw.trim().toLowerCase();
  if (!v) return undefined;
  if (EXEC_SIZE_PT[v]) return EXEC_SIZE_PT[v];
  const keyword: Record<string, number> = {
    'xx-small': 9,
    'x-small': 10,
    small: 12,
    medium: 13,
    large: 16,
    'x-large': 20,
    'xx-large': 26,
    '-webkit-xxx-large': 32,
    'xxx-large': 32,
  };
  if (keyword[v]) return keyword[v];
  const px = v.match(/^([\d.]+)px$/);
  if (px) return Math.round(Number(px[1]) * 0.75 * 2) / 2;
  const pt = v.match(/^([\d.]+)pt$/);
  if (pt) return Number(pt[1]);
  const rem = v.match(/^([\d.]+)rem$/);
  if (rem) return Math.round(Number(rem[1]) * 12);
  return undefined;
}

interface StyleInherit {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  highlight?: string;
  fontFamily?: string;
  fontSizePt?: number;
}

function styleFromElement(el: Element, inherited: StyleInherit): StyleInherit {
  const next: StyleInherit = { ...inherited };
  const tag = el.tagName.toUpperCase();
  if (tag === 'B' || tag === 'STRONG') next.bold = true;
  if (tag === 'I' || tag === 'EM') next.italic = true;
  if (tag === 'U' || tag === 'INS') next.underline = true;

  if (tag === 'FONT') {
    const color = el.getAttribute('color');
    if (color) {
      const hex = normalizeHex(color);
      if (hex) next.color = hex;
    }
    const face = el.getAttribute('face');
    if (face) next.fontFamily = face;
    const size = el.getAttribute('size');
    if (size) {
      const pt = EXEC_SIZE_PT[size];
      if (pt) next.fontSizePt = pt;
    }
  }

  const styleRaw = el.getAttribute('style') ?? '';
  if (styleRaw) {
    const decls = styleRaw.split(';').map((d) => d.trim()).filter(Boolean);
    for (const d of decls) {
      const idx = d.indexOf(':');
      if (idx < 0) continue;
      const prop = d.slice(0, idx).trim().toLowerCase();
      const rawVal = d.slice(idx + 1).trim();
      const val = rawVal.toLowerCase();
      if (prop === 'color') {
        const hex = normalizeHex(val);
        if (hex) next.color = hex;
      } else if (prop === 'background-color' || prop === 'background') {
        // Values such as rgb(255, 229, 138) contain spaces; parse the whole value first.
        const hex = normalizeHex(rawVal) ?? normalizeHex(val.split(/\s+(?!=)/)[0]);
        if (hex && hex !== 'ffffff') next.highlight = hex;
      } else if (prop === 'font-weight') {
        if (val === 'bold' || val === 'bolder' || Number(val) >= 600) next.bold = true;
        else if (val === 'normal' || Number(val) < 600) next.bold = false;
      } else if (prop === 'font-style') {
        next.italic = val === 'italic' || val === 'oblique';
      } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
        if (val.includes('underline')) next.underline = true;
        else if (val.includes('none')) next.underline = false;
      } else if (prop === 'font-family') {
        next.fontFamily = rawVal.split(',')[0].replace(/['"]/g, '').trim() || undefined;
      } else if (prop === 'font-size') {
        const pt = parseFontSizePt(val);
        if (pt) next.fontSizePt = pt;
      }
    }
  }
  return next;
}

function styleToRun(text: string, style: StyleInherit): DocxRun {
  const run: DocxRun = { text };
  if (style.bold) run.bold = true;
  if (style.italic) run.italic = true;
  if (style.underline) run.underline = true;
  if (style.color) run.color = style.color;
  if (style.highlight) run.highlight = style.highlight;
  if (style.fontFamily) run.fontFamily = style.fontFamily;
  if (style.fontSizePt) run.fontSizePt = style.fontSizePt;
  return run;
}

function collectRuns(node: Node, inherited: StyleInherit, out: DocxRun[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent ?? '').replace(/\u00a0/g, ' ');
    if (text) out.push(styleToRun(text, inherited));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  if (tag === 'BR') {
    out.push({ text: '\n' });
    return;
  }
  if (tag === 'SCRIPT' || tag === 'STYLE') return;
  const next = styleFromElement(el, inherited);
  for (const child of Array.from(el.childNodes)) {
    collectRuns(child, next, out);
  }
}

function normalizeRuns(runs: DocxRun[]): { runs: DocxRun[]; text: string } {
  const merged: DocxRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = merged[merged.length - 1];
    if (
      last &&
      Boolean(last.bold) === Boolean(r.bold) &&
      Boolean(last.italic) === Boolean(r.italic) &&
      Boolean(last.underline) === Boolean(r.underline) &&
      last.color === r.color &&
      last.highlight === r.highlight &&
      last.fontFamily === r.fontFamily &&
      last.fontSizePt === r.fontSizePt
    ) {
      last.text += r.text;
    } else {
      merged.push({ ...r });
    }
  }
  // Collapse formatting crumbs left by contenteditable.
  for (const r of merged) {
    r.text = r.text.replace(/\u200b/g, '');
  }
  const trimmed = merged.filter((r) => r.text.length > 0);
  while (trimmed.length > 0 && trimmed[trimmed.length - 1].text === '\n') trimmed.pop();
  const text = trimmed.map((r) => r.text).join('').replace(/\n+$/g, '');
  return { runs: trimmed, text };
}

function alignFromElement(el: Element): ParagraphAlign | undefined {
  const alignAttr = (el.getAttribute('align') ?? '').toLowerCase();
  const style = (el.getAttribute('style') ?? '').toLowerCase();
  let val = alignAttr;
  const m = style.match(/text-align\s*:\s*([a-z]+)/);
  if (m) val = m[1];
  if (val === 'center') return 'CENTER';
  if (val === 'right' || val === 'end') return 'RIGHT';
  if (val === 'justify') return 'JUSTIFY';
  if (val === 'left' || val === 'start') return 'LEFT';
  return undefined;
}

function indentFromElement(el: Element): number {
  const style = (el.getAttribute('style') ?? '').toLowerCase();
  const m = style.match(/(?:margin-left|padding-left)\s*:\s*([\d.]+)px/);
  if (!m) return 0;
  const px = Number(m[1]);
  if (!Number.isFinite(px) || px < 12) return 0;
  return Math.max(0, Math.min(3, Math.round(px / 40)));
}

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some((c) => BLOCK_TAGS.has(c.tagName.toUpperCase()));
}

function parseParagraphElement(el: Element, blocks: DocxBlock[], listType?: ListType, indentExtra = 0): void {
  const tag = el.tagName.toUpperCase();
  if (tag === 'HR') {
    blocks.push({ kind: 'paragraph', paragraph: { text: '---PAGE_BREAK---' } });
    return;
  }
  if ((tag === 'UL' || tag === 'OL') && !listType) {
    const lt: ListType = tag === 'OL' ? 'NUMBER' : 'BULLET';
    const listIndent = Math.min(3, indentExtra + indentFromElement(el));
    for (const child of Array.from(el.children)) {
      if (child.tagName.toUpperCase() === 'LI') {
        parseLi(child, blocks, lt, listIndent);
      }
    }
    return;
  }
  // Inline formatting set on the block itself (for example a coloured div or a
  // bold paragraph style) applies to all runs inside it.
  const baseStyle = tag === 'LI' ? {} : styleFromElement(el, {});
  const rawRuns: DocxRun[] = [];
  for (const child of Array.from(el.childNodes)) {
    collectRuns(child, baseStyle, rawRuns);
  }
  const { runs, text } = normalizeRuns(rawRuns);
  const isHeading = /^H[1-4]$/.test(tag);
  const align = alignFromElement(el);
  const indentLevel = Math.min(3, indentExtra + indentFromElement(el));
  if (!text.trim() && runs.length === 0) {
    blocks.push({ kind: 'paragraph', paragraph: { text: '' } });
    return;
  }
  const paragraph: DocxParagraph = {
    text,
    runs,
    isHeading,
    align: align && align !== 'LEFT' ? align : undefined,
    listType,
    indentLevel: indentLevel > 0 ? indentLevel : undefined,
  };
  blocks.push({ kind: 'paragraph', paragraph });
}

function parseLi(li: Element, blocks: DocxBlock[], listType: ListType, indentExtra: number): void {
  const nested: Element[] = [];
  let inlineContainer: Element = li;
  // Split nested lists out of the li so they become child-level items.
  for (const child of Array.from(li.children)) {
    const t = child.tagName.toUpperCase();
    if (t === 'UL' || t === 'OL') nested.push(child);
  }
  if (nested.length > 0) {
    const clone = li.cloneNode(true) as Element;
    for (const child of Array.from(clone.children)) {
      const t = child.tagName.toUpperCase();
      if (t === 'UL' || t === 'OL') clone.removeChild(child);
    }
    inlineContainer = clone;
  }
  const liStyle = styleFromElement(li, {});
  const rawRuns: DocxRun[] = [];
  for (const child of Array.from(inlineContainer.childNodes)) {
    collectRuns(child, liStyle, rawRuns);
  }
  const { runs, text } = normalizeRuns(rawRuns);
  if (text.trim()) {
    blocks.push({
      kind: 'paragraph',
      paragraph: {
        text,
        runs,
        listType,
        indentLevel: indentExtra > 0 ? indentExtra : undefined,
      },
    });
  }
  for (const n of nested) {
    const nestedType: ListType = n.tagName.toUpperCase() === 'OL' ? 'NUMBER' : 'BULLET';
    for (const child of Array.from(n.children)) {
      if (child.tagName.toUpperCase() === 'LI') parseLi(child, blocks, nestedType, indentExtra + 1);
    }
  }
  void inlineContainer;
}

function parseTable(el: Element): DocxTable {
  const rows: string[][] = [];
  let headerRow = false;
  let rowIndex = 0;
  for (const tr of Array.from(el.querySelectorAll('tr'))) {
    const cells: string[] = [];
    let allHeaderCells = true;
    for (const cell of Array.from(tr.children)) {
      const tag = cell.tagName.toUpperCase();
      if (tag !== 'TD' && tag !== 'TH') continue;
      if (tag !== 'TH') allHeaderCells = false;
      cells.push((cell.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim());
    }
    if (cells.length > 0) {
      if (rowIndex === 0 && allHeaderCells) headerRow = true;
      rows.push(cells);
      rowIndex += 1;
    }
  }
  return headerRow ? { rows, headerRow: true } : { rows };
}

function walkBlocks(container: Node, blocks: DocxBlock[], inheritedIndent = 0): void {
  let looseText = '';
  const flushLoose = () => {
    if (looseText.replace(/\u00a0/g, ' ').trim()) {
      blocks.push({ kind: 'paragraph', paragraph: { text: looseText.replace(/\u00a0/g, ' ').replace(/\s+$/g, '') } });
    }
    looseText = '';
  };
  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      looseText += child.textContent ?? '';
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    flushLoose();
    const el = child as Element;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE') continue;
    if (tag === 'TABLE') {
      const table = parseTable(el);
      if (table.rows.length > 0) blocks.push({ kind: 'table', table });
    } else if (tag === 'UL' || tag === 'OL') {
      parseParagraphElement(el, blocks, undefined, inheritedIndent);
    } else if (BLOCK_TAGS.has(tag)) {
      if (hasBlockChild(el)) {
        // Wrapper blocks (blockquote / indented div) carry their indent down.
        const nextIndent = Math.min(3, inheritedIndent + indentFromElement(el));
        walkBlocks(el, blocks, nextIndent);
      } else {
        parseParagraphElement(el, blocks, undefined, inheritedIndent);
      }
    } else {
      // Inline element at top level: treat as paragraph content
      const wrapper = document.createElement('div');
      wrapper.appendChild(el.cloneNode(true));
      parseParagraphElement(wrapper, blocks);
    }
  }
  flushLoose();
}

export function htmlToDocxModel(html: string, title: string): DocxDocumentModel {
  const parser = new DOMParser();
  const dom = parser.parseFromString(`<!DOCTYPE html><html><body>${html || ''}</body></html>`, 'text/html');
  const blocks: DocxBlock[] = [];
  walkBlocks(dom.body, blocks);
  const paragraphs = blocks.filter((b): b is { kind: 'paragraph'; paragraph: DocxParagraph } => b.kind === 'paragraph').map((b) => b.paragraph);
  const tables = blocks.filter((b): b is { kind: 'table'; table: DocxTable } => b.kind === 'table').map((b) => b.table);
  return { title, blocks, paragraphs, tables };
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Converts stored plain text (directives, OCR, templates) into editor HTML.
 */
export function plainTextToEditorHtml(text: string): string {
  const lines = (text ?? '').replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let listOpen: 'UL' | 'OL' | null = null;
  const closeList = () => {
    if (listOpen) {
      out.push(`</${listOpen.toLowerCase()}>`);
      listOpen = null;
    }
  };
  for (const line of lines) {
    if (line.trim() === '---PAGE_BREAK---') {
      closeList();
      out.push('<hr class="pv-page-break" data-pv-page-break="true">');
      continue;
    }
    const bullet = line.match(/^\s*•\s?(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet) {
      if (listOpen !== 'UL') {
        closeList();
        out.push('<ul>');
        listOpen = 'UL';
      }
      out.push(`<li>${escapeHtml(bullet[1])}</li>`);
      continue;
    }
    if (numbered) {
      if (listOpen !== 'OL') {
        closeList();
        out.push('<ol>');
        listOpen = 'OL';
      }
      out.push(`<li>${escapeHtml(numbered[1])}</li>`);
      continue;
    }
    closeList();
    if (line.length === 0) out.push('<div><br></div>');
    else out.push(`<div>${escapeHtml(line)}</div>`);
  }
  closeList();
  return out.join('');
}

function runStyleToCss(run: DocxRun): string {
  const css: string[] = [];
  if (run.bold) css.push('font-weight:700');
  if (run.italic) css.push('font-style:italic');
  if (run.underline) css.push('text-decoration:underline');
  const color = run.color ? normalizeHex(`#${run.color.replace('#', '')}`) : undefined;
  if (color) css.push(`color:#${color}`);
  const highlight = run.highlight ? normalizeHex(`#${run.highlight.replace('#', '')}`) : undefined;
  if (highlight && highlight !== 'ffffff') css.push(`background-color:#${highlight}`);
  if (run.fontFamily) css.push(`font-family:'${run.fontFamily.replace(/'/g, '')}'`);
  if (run.fontSizePt && Number.isFinite(run.fontSizePt)) css.push(`font-size:${run.fontSizePt}pt`);
  return css.join(';');
}

function runsToEditorHtml(runs: DocxRun[] | undefined, fallbackText: string, fallbackBold?: boolean, fallbackItalic?: boolean): string {
  const list: DocxRun[] =
    runs && runs.length > 0 ? runs : [{ text: fallbackText, bold: fallbackBold, italic: fallbackItalic }];
  return list
    .map((run) => {
      const pieces = (run.text ?? '')
        .split('\n')
        .map((part) => escapeHtml(part))
        .join('<br>');
      if (!pieces) return '';
      const css = runStyleToCss(run);
      return css ? `<span style="${css}">${pieces}</span>` : pieces;
    })
    .join('');
}

/**
 * Converts a parsed DOCX model back into editor HTML so bold, italic,
 * underline, colour, highlight, font, size, headings, lists, alignment,
 * indents, page breaks and tables stay the same after loading or saving.
 */
export function docxModelToEditorHtml(model: DocxDocumentModel): string {
  const blocks: DocxBlock[] =
    model.blocks && model.blocks.length > 0
      ? model.blocks
      : [
          ...model.paragraphs.map((paragraph) => ({ kind: 'paragraph' as const, paragraph })),
          ...(model.tables ?? []).map((table) => ({ kind: 'table' as const, table })),
        ];
  const html: string[] = [];
  let openList: { type: ListType; items: string[] } | null = null;
  const flushList = () => {
    if (!openList) return;
    const tag = openList.type === 'NUMBER' ? 'ol' : 'ul';
    html.push(`<${tag}>${openList.items.join('')}</${tag}>`);
    openList = null;
  };

  for (const block of blocks) {
    if (block.kind === 'table') {
      flushList();
      const rows = block.table.rows
        .map((row, rowIdx) => {
          const cellTag = block.table.headerRow && rowIdx === 0 ? 'th' : 'td';
          return `<tr>${row.map((cell) => `<${cellTag}>${escapeHtml(cell)}</${cellTag}>`).join('')}</tr>`;
        })
        .join('');
      html.push(
        `<table class="pv-editor-table" border="1" cellpadding="4" style="border-collapse:collapse;width:100%;margin:6px 0">${rows}</table><div><br></div>`,
      );
      continue;
    }
    const p = block.paragraph;
    if (p.text === '---PAGE_BREAK---') {
      flushList();
      html.push('<hr class="pv-page-break" data-pv-page-break="true"><div><br></div>');
      continue;
    }
    if (p.listType) {
      if (openList && openList.type !== p.listType) flushList();
      if (!openList) openList = { type: p.listType, items: [] };
      const indentAttr = p.indentLevel ? ` style="margin-left:${p.indentLevel * 40}px"` : '';
      openList.items.push(`<li${indentAttr}>${runsToEditorHtml(p.runs, p.text, p.bold, p.italic)}</li>`);
      continue;
    }
    flushList();
    const textHtml = runsToEditorHtml(p.runs, p.text, p.bold, p.italic);
    if (!textHtml.replace(/<br>/g, '').trim()) {
      html.push('<div><br></div>');
      continue;
    }
    const css: string[] = [];
    if (p.align === 'CENTER') css.push('text-align:center');
    else if (p.align === 'RIGHT') css.push('text-align:right');
    else if (p.align === 'JUSTIFY') css.push('text-align:justify');
    if (p.indentLevel) css.push(`margin-left:${p.indentLevel * 40}px`);
    if (p.pageBreakBefore) html.push('<hr class="pv-page-break" data-pv-page-break="true">');
    const styleAttr = css.length > 0 ? ` style="${css.join(';')}"` : '';
    const tag = p.isHeading ? 'h2' : 'div';
    html.push(`<${tag}${styleAttr}>${textHtml}</${tag}>`);
  }
  flushList();
  return html.join('');
}

/**
 * Replace text across the editor while keeping every text node's formatting.
 * A match that spans several formatted nodes is merged into the first node.
 */
export function replaceTextInElementPreservingFormat(root: HTMLElement, query: string, replacement: string): number {
  if (!query) return 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    nodes.push(node as Text);
    node = walker.nextNode();
  }
  let full = '';
  const spans: Array<{ node: Text; start: number; end: number }> = [];
  for (const textNode of nodes) {
    const value = textNode.nodeValue ?? '';
    spans.push({ node: textNode, start: full.length, end: full.length + value.length });
    full += value;
  }
  const matches: Array<{ start: number; end: number }> = [];
  let from = 0;
  for (;;) {
    const idx = full.indexOf(query, from);
    if (idx < 0) break;
    matches.push({ start: idx, end: idx + query.length });
    from = idx + query.length;
  }
  if (matches.length === 0) return 0;
  for (let m = matches.length - 1; m >= 0; m--) {
    const { start, end } = matches[m];
    let inserted = false;
    for (const span of spans) {
      if (span.end <= start || span.start >= end) continue;
      const value = span.node.nodeValue ?? '';
      const localStart = Math.max(start, span.start) - span.start;
      const localEnd = Math.min(end, span.end) - span.start;
      if (!inserted) {
        span.node.nodeValue = value.slice(0, localStart) + replacement + value.slice(localEnd);
        inserted = true;
      } else {
        span.node.nodeValue = value.slice(0, localStart) + value.slice(localEnd);
      }
    }
  }
  return matches.length;
}

/**
 * Applies a text transform (for example Kruti Dev conversion) to every text
 * node so headings, sizes, colours, lists and tables keep their format.
 */
export function transformEditorTextPreservingFormat(root: HTMLElement, transform: (text: string) => string): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    nodes.push(node as Text);
    node = walker.nextNode();
  }
  for (const textNode of nodes) {
    const value = textNode.nodeValue ?? '';
    if (!value.trim()) continue;
    textNode.nodeValue = transform(value);
  }
}

/**
 * Extracts clean plain text from the contenteditable editor DOM.
 */
export function editorElementToPlainText(el: HTMLElement | null): string {
  if (!el) return '';
  const clone = el.cloneNode(true) as HTMLElement;
  for (const hr of Array.from(clone.querySelectorAll('hr'))) {
    hr.replaceWith(document.createTextNode('\n---PAGE_BREAK---\n'));
  }
  for (const tbl of Array.from(clone.querySelectorAll('table'))) {
    const rows = Array.from(tbl.querySelectorAll('tr')).map((tr) =>
      Array.from(tr.children)
        .map((c) => (c.textContent ?? '').replace(/\u00a0/g, ' ').trim())
        .join(' | '),
    );
    tbl.replaceWith(document.createTextNode(`\n${rows.join('\n')}\n`));
  }
  for (const br of Array.from(clone.querySelectorAll('br'))) {
    br.replaceWith(document.createTextNode('\n'));
  }
  for (const li of Array.from(clone.querySelectorAll('li'))) {
    li.prepend(document.createTextNode('• '));
  }
  const raw = (clone.innerText ?? clone.textContent ?? '').replace(/\u00a0/g, ' ');
  return raw
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '');
}

/**
 * Builds the HTML inserted when the officer inserts a table in the editor.
 */
export function buildEditorTableHtml(rows = 3, cols = 3): string {
  const header = `<tr>${Array.from({ length: cols }, (_, i) => `<th>Column ${i + 1}</th>`).join('')}</tr>`;
  const body = Array.from(
    { length: Math.max(0, rows - 1) },
    () => `<tr>${Array.from({ length: cols }, () => '<td><br></td>').join('')}</tr>`,
  ).join('');
  return `<table class="pv-editor-table" border="1" cellpadding="4" style="border-collapse:collapse;width:100%;margin:6px 0">${header}${body}</table><div><br></div>`;
}
